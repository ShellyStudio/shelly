import clsx from "clsx";
import type JSZip from "jszip";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import viewerStyles from "./viewer.module.scss";
import { fetchBytes, ViewerHint, ViewerLoading, ViewerMessage, ViewerProps, ViewerTooBigError } from "./viewer.shared";
import { DOCUMENT_PREVIEW_BYTES } from "@/utils/files/file-preview.util";

const EMU_PER_POINT = 12700;
const LEVEL_INDENT = 457200;
const RELATIONSHIP = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

type Run = { text: string; size: number | null; isBold: boolean; isItalic: boolean; color: string | null }
type Paragraph = { runs: Run[]; align: string | null; level: number }
type Shape =
	| { kind: "text"; x: number; y: number; width: number; height: number; fill: string | null; paragraphs: Paragraph[]; isTitle: boolean }
	| { kind: "image"; x: number; y: number; width: number; height: number; src: string }
type Slide = { shapes: Shape[]; background: string | null; notes: string }
type Deck = { width: number; height: number; slides: Slide[]; urls: string[] }
type Box = { x: number; y: number; width: number; height: number }

const parseXml = (text: string): Document => new DOMParser().parseFromString(text, "application/xml");
const children = (node: Element | Document, name: string): Element[] => Array.from(node.getElementsByTagNameNS("*", name));
const first = (node: Element | Document, name: string): Element | null => node.getElementsByTagNameNS("*", name)[0] ?? null;
const direct = (node: Element, name: string): Element[] => Array.from(node.children).filter(child => child.localName === name);

const joinPath = (base: string, target: string): string => {
	const parts = base.split("/").slice(0, -1);
	for (const part of target.split("/")) {
		if (part === "..") parts.pop();
		else if (part !== ".") parts.push(part);
	}
	return parts.join("/");
}

const relationsOf = async (zip: JSZip, path: string): Promise<Map<string, { target: string; type: string }>> => {
	const relsPath = `${path.split("/").slice(0, -1).join("/")}/_rels/${path.split("/").pop()}.rels`;
	const text = await zip.file(relsPath)?.async("text");
	const map = new Map<string, { target: string; type: string }>();
	if (!text) return map;
	for (const relation of children(parseXml(text), "Relationship")) {
		map.set(relation.getAttribute("Id") ?? "", { target: joinPath(path, relation.getAttribute("Target") ?? ""), type: relation.getAttribute("Type") ?? "" });
	}
	return map;
}

const boxOf = (node: Element): Box | null => {
	const transform = direct(node, "spPr")[0]?.getElementsByTagNameNS("*", "xfrm")[0] ?? direct(node, "xfrm")[0] ?? null;
	const offset = transform && direct(transform, "off")[0];
	const extent = transform && direct(transform, "ext")[0];
	if (!offset || !extent) return null;
	return { x: Number(offset.getAttribute("x")), y: Number(offset.getAttribute("y")), width: Number(extent.getAttribute("cx")), height: Number(extent.getAttribute("cy")) }
}

const placeholderKey = (node: Element): string | null => {
	const holder = first(node, "ph");
	if (!holder) return null;
	return `${holder.getAttribute("type") ?? "body"}|${holder.getAttribute("idx") ?? ""}`;
}

const colorOf = (node: Element | null | undefined, theme: Map<string, string>): string | null => {
	const fill = node ? direct(node, "solidFill")[0] : null;
	if (!fill) return null;
	const rgb = direct(fill, "srgbClr")[0];
	if (rgb) return `#${rgb.getAttribute("val")}`;
	const scheme = direct(fill, "schemeClr")[0]?.getAttribute("val") ?? "";
	const alias: Record<string, string> = { tx1: "dk1", bg1: "lt1", tx2: "dk2", bg2: "lt2" }
	return theme.get(alias[scheme] ?? scheme) ?? null;
}

const placeholdersOf = (document: Document | null): Map<string, Box> => {
	const map = new Map<string, Box>();
	if (!document) return map;
	for (const shape of children(document, "sp")) {
		const key = placeholderKey(shape);
		const box = boxOf(shape);
		if (!key || !box) continue;
		map.set(key, box);
		map.set(`${key.split("|")[0]}|`, map.get(`${key.split("|")[0]}|`) ?? box);
	}
	return map;
}

const loadDeck = async (bytes: ArrayBuffer): Promise<Deck> => {
	const { default: JSZipClass } = await import("jszip");
	const zip = await JSZipClass.loadAsync(bytes);
	const presentation = parseXml(await zip.file("ppt/presentation.xml")?.async("text") ?? "");
	const size = first(presentation, "sldSz");
	const width = Number(size?.getAttribute("cx") ?? 9144000);
	const height = Number(size?.getAttribute("cy") ?? 5143500);
	const relations = await relationsOf(zip, "ppt/presentation.xml");
	const theme = new Map<string, string>();
	const themeText = await zip.file("ppt/theme/theme1.xml")?.async("text");
	const scheme = themeText ? first(parseXml(themeText), "clrScheme") : null;
	for (const color of scheme ? Array.from(scheme.children) : []) {
		const value = first(color, "srgbClr")?.getAttribute("val") ?? first(color, "sysClr")?.getAttribute("lastClr");
		if (value) theme.set(color.localName, `#${value}`);
	}
	const urls: string[] = [];
	const slides: Slide[] = [];
	const readDocument = async (path: string | undefined): Promise<Document | null> => {
		const text = path ? await zip.file(path)?.async("text") : null;
		return text ? parseXml(text) : null;
	}
	for (const id of children(presentation, "sldId")) {
		const path = relations.get(id.getAttributeNS(RELATIONSHIP, "id") ?? id.getAttribute("r:id") ?? "")?.target;
		const slideDocument = await readDocument(path);
		if (!path || !slideDocument) continue;
		const slideRelations = await relationsOf(zip, path);
		const layoutPath = [...slideRelations.values()].find(relation => relation.type.endsWith("/slideLayout"))?.target;
		const layout = await readDocument(layoutPath);
		const masterPath = layoutPath ? [...(await relationsOf(zip, layoutPath)).values()].find(relation => relation.type.endsWith("/slideMaster"))?.target : undefined;
		const master = await readDocument(masterPath);
		const holders = new Map([...placeholdersOf(master), ...placeholdersOf(layout)]);
		const shapes: Shape[] = [];
		const walk = async (node: Element, map: (box: Box) => Box) => {
			for (const child of Array.from(node.children)) {
				if (child.localName === "grpSp") {
					const transform = first(child, "xfrm");
					const offset = transform && direct(transform, "off")[0];
					const extent = transform && direct(transform, "ext")[0];
					const childOffset = transform && direct(transform, "chOff")[0];
					const childExtent = transform && direct(transform, "chExt")[0];
					if (offset && extent && childOffset && childExtent) {
						const scaleX = Number(extent.getAttribute("cx")) / (Number(childExtent.getAttribute("cx")) || 1);
						const scaleY = Number(extent.getAttribute("cy")) / (Number(childExtent.getAttribute("cy")) || 1);
						await walk(child, box => map({
							x: Number(offset.getAttribute("x")) + (box.x - Number(childOffset.getAttribute("x"))) * scaleX,
							y: Number(offset.getAttribute("y")) + (box.y - Number(childOffset.getAttribute("y"))) * scaleY,
							width: box.width * scaleX,
							height: box.height * scaleY
						}));
					} else await walk(child, map);
				}
				if (child.localName === "sp") {
					const key = placeholderKey(child);
					if (key?.startsWith("sldNum") || key?.startsWith("dt") || key?.startsWith("ftr")) continue;
					const box = boxOf(child) ?? (key ? holders.get(key) ?? holders.get(`${key.split("|")[0]}|`) : null);
					const body = direct(child, "txBody")[0];
					if (!box) continue;
					const isTitle = !!key && /^(title|ctrTitle)/.test(key);
					const paragraphs: Paragraph[] = (body ? direct(body, "p") : []).map(paragraph => {
						const properties = direct(paragraph, "pPr")[0];
						return {
							align: properties?.getAttribute("algn") ?? null,
							level: Number(properties?.getAttribute("lvl") ?? 0),
							runs: [...direct(paragraph, "r"), ...direct(paragraph, "fld")].map(run => {
								const runProperties = direct(run, "rPr")[0];
								return {
									text: direct(run, "t")[0]?.textContent ?? "",
									size: runProperties?.getAttribute("sz") ? Number(runProperties.getAttribute("sz")) / 100 : null,
									isBold: runProperties?.getAttribute("b") === "1",
									isItalic: runProperties?.getAttribute("i") === "1",
									color: colorOf(runProperties, theme)
								}
							})
						}
					});
					shapes.push({ kind: "text", ...map(box), fill: colorOf(direct(child, "spPr")[0], theme), paragraphs, isTitle });
				}
				if (child.localName === "pic") {
					const box = boxOf(child);
					const embed = first(child, "blip")?.getAttributeNS(RELATIONSHIP, "embed") ?? "";
					const target = slideRelations.get(embed)?.target;
					const file = target ? zip.file(target) : null;
					if (!box || !file) continue;
					const src = URL.createObjectURL(await file.async("blob"));
					urls.push(src);
					shapes.push({ kind: "image", ...map(box), src });
				}
			}
		}
		const tree = first(slideDocument, "spTree");
		if (tree) await walk(tree, box => box);
		const background = colorOf(first(slideDocument, "bgPr"), theme) ?? colorOf(first(layout ?? slideDocument, "bgPr"), theme) ?? colorOf(first(master ?? slideDocument, "bgPr"), theme);
		const notesPath = [...slideRelations.values()].find(relation => relation.type.endsWith("/notesSlide"))?.target;
		const notesDocument = await readDocument(notesPath);
		const notes = notesDocument ? children(notesDocument, "sp").filter(shape => placeholderKey(shape)?.startsWith("body")).map(shape => children(shape, "p").map(paragraph => children(paragraph, "t").map(text => text.textContent).join("")).join("\n")).join("\n").trim() : "";
		slides.push({ shapes, background, notes });
	}
	return { width, height, slides, urls }
}

const SlideView: React.FC<{ deck: Deck; slide: Slide; width: number }> = ({ deck, slide, width }) => {
	const scale = width / deck.width;
	const position = (shape: Shape): React.CSSProperties => ({ left: shape.x * scale, top: shape.y * scale, width: shape.width * scale, height: shape.height * scale });

	return (
		<div
			className={viewerStyles.slide}
			style={{ width, height: deck.height * scale, background: slide.background ?? "#FFFFFF" }}
		>
			{slide.shapes.map((shape, index) => (shape.kind === "image" ? (
				<img
					key={index}
					src={shape.src}
					alt=""
					className={viewerStyles.slide__image}
					style={position(shape)}
				/>
			) : (
				<div
					key={index}
					className={viewerStyles.slide__shape}
					style={{ ...position(shape), background: shape.fill ?? undefined, justifyContent: shape.isTitle ? "center" : "flex-start" }}
				>
					{shape.paragraphs.map((paragraph, line) => (
						<p
							key={line}
							style={{ textAlign: paragraph.align === "ctr" ? "center" : paragraph.align === "r" ? "right" : "left", paddingLeft: paragraph.level * LEVEL_INDENT * scale }}
						>
							{paragraph.runs.length === 0 ? " " : paragraph.runs.map((run, part) => (
								<span
									key={part}
									style={{
										fontSize: (run.size ?? (shape.isTitle ? 40 : 20)) * EMU_PER_POINT * scale,
										fontWeight: run.isBold || shape.isTitle ? 700 : 400,
										fontStyle: run.isItalic ? "italic" : undefined,
										color: run.color ?? "#1F2937"
									}}
								>
									{run.text}
								</span>
							))}
						</p>
					))}
				</div>
			)))}
		</div>
	);
}

SlideView.displayName = "Viewer.Slide";

export const SlidesViewer: React.FC<ViewerProps> = ({ url, entry }) => {
	const { t } = useTranslation();
	const stageRef = useRef<HTMLDivElement>(null);
	const [deck, setDeck] = useState<Deck | null>(null);
	const [error, setError] = useState<"failed" | "too-big" | null>(null);
	const [current, setCurrent] = useState(0);
	const [stage, setStage] = useState({ width: 0, height: 0 });

	useEffect(() => {
		let isActive = true;
		let loaded: Deck | null = null;
		void (async () => {
			try {
				loaded = await loadDeck(await fetchBytes(url, entry.sizeBytes, DOCUMENT_PREVIEW_BYTES));
				if (isActive) setDeck(loaded);
				else loaded.urls.forEach(item => URL.revokeObjectURL(item));
			} catch (caught) {
				if (isActive) setError(caught instanceof ViewerTooBigError ? "too-big" : "failed");
			}
		})();
		return () => {
			isActive = false;
			loaded?.urls.forEach(item => URL.revokeObjectURL(item));
		}
	}, [url, entry.sizeBytes]);

	useEffect(() => {
		const element = stageRef.current;
		if (!element) return;
		const observer = new ResizeObserver(() => setStage({ width: element.clientWidth, height: element.clientHeight }));
		observer.observe(element);
		return () => observer.disconnect();
	}, [deck]);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (!deck) return;
			if (event.key === "ArrowDown" || event.key === "PageDown") setCurrent(index => Math.min(deck.slides.length - 1, index + 1));
			if (event.key === "ArrowUp" || event.key === "PageUp") setCurrent(index => Math.max(0, index - 1));
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [deck]);

	if (error) return <ViewerMessage text={t(error === "too-big" ? "files.viewer.too-big" : "files.viewer.office.failed")} />;
	if (!deck) return <ViewerLoading />;
	if (deck.slides.length === 0) return <ViewerMessage text={t("files.viewer.office.no-slides")} />;
	const slide = deck.slides[current];
	const ratio = deck.height / deck.width;
	const width = Math.max(200, Math.min(stage.width - 32, (stage.height - 32) / ratio));

	return (
		<>
			<ViewerHint>{t("files.viewer.office.slide", { index: current + 1, count: deck.slides.length })} · {t("files.viewer.office.simplified")}</ViewerHint>
			<div className={viewerStyles.slides}>
				<nav className={clsx(
					viewerStyles.scroll,
					viewerStyles.slides__strip
				)}>
					{deck.slides.map((item, index) => (
						<button
							key={index}
							type="button"
							aria-label={t("files.viewer.office.slide", { index: index + 1, count: deck.slides.length })}
							aria-current={index === current}
							className={viewerStyles.slides__thumb}
							onClick={() => setCurrent(index)}
						>
							<span>{index + 1}</span>
							<SlideView
								deck={deck}
								slide={item}
								width={120}
							/>
						</button>
					))}
				</nav>
				<div className={viewerStyles.slides__main}>
					<div
						ref={stageRef}
						className={viewerStyles.slides__stage}
					>
						{stage.width > 0 && (
							<SlideView
								deck={deck}
								slide={slide}
								width={width}
							/>
						)}
					</div>
					{slide.notes && (
						<p className={viewerStyles.slides__notes}>
							<span className={viewerStyles.muted}>{t("files.viewer.office.notes")}</span> {slide.notes}
						</p>
					)}
				</div>
			</div>
		</>
	);
}

SlidesViewer.displayName = "Viewer.Slides";