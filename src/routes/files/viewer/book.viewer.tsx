import clsx from "clsx";
import DOMPurify from "dompurify";
import type JSZip from "jszip";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import viewerStyles from "./viewer.module.scss";
import { Segmented } from "./text.viewer";
import { decodeLoose, fetchBytes, ViewerHint, ViewerLoading, ViewerMessage, ViewerProps, ViewerSeparator, ViewerTool, ViewerTools, ViewerTooBigError } from "./viewer.shared";
import { ArrowLeftIcon, ArrowRightIcon } from "./viewer-icons";
import { DOCUMENT_PREVIEW_BYTES } from "@/utils/files/file-preview.util";

type Chapter = { path: string; title: string | null }
type Book = { zip: JSZip; title: string | null; author: string | null; spine: string[]; toc: Chapter[] }
type Theme = "light" | "sepia" | "dark"

const FONT_SIZES = [14, 16, 18, 20, 22, 26];

const SmallerIcon: React.FC = () => <span className={viewerStyles.book__letter}>A−</span>;
const BiggerIcon: React.FC = () => <span className={viewerStyles.book__letter}>A+</span>;

const parseXml = (text: string): Document => new DOMParser().parseFromString(text, "application/xml");

const joinPath = (base: string, target: string): string => {
	const parts = base.split("/").slice(0, -1);
	for (const part of decodeLoose(target).split("/")) {
		if (part === "..") parts.pop();
		else if (part && part !== ".") parts.push(part);
	}
	return parts.join("/");
}

const loadBook = async (bytes: ArrayBuffer): Promise<Book> => {
	const { default: JSZipClass } = await import("jszip");
	const zip = await JSZipClass.loadAsync(bytes);
	const container = parseXml(await zip.file("META-INF/container.xml")?.async("text") ?? "");
	const opfPath = container.getElementsByTagNameNS("*", "rootfile")[0]?.getAttribute("full-path") ?? "";
	const opf = parseXml(await zip.file(opfPath)?.async("text") ?? "");
	const manifest = new Map<string, { href: string; type: string; properties: string }>();
	for (const item of Array.from(opf.getElementsByTagNameNS("*", "item"))) {
		manifest.set(item.getAttribute("id") ?? "", { href: joinPath(opfPath, item.getAttribute("href") ?? ""), type: item.getAttribute("media-type") ?? "", properties: item.getAttribute("properties") ?? "" });
	}
	const spine = Array.from(opf.getElementsByTagNameNS("*", "itemref")).map(item => manifest.get(item.getAttribute("idref") ?? "")?.href).filter((href): href is string => !!href);
	const toc: Chapter[] = [];
	const nav = [...manifest.values()].find(item => item.properties.split(" ").includes("nav"));
	const ncxId = opf.getElementsByTagNameNS("*", "spine")[0]?.getAttribute("toc") ?? "";
	if (nav) {
		const document = new DOMParser().parseFromString(await zip.file(nav.href)?.async("text") ?? "", "text/html");
		const list = Array.from(document.querySelectorAll("nav")).find(element => (element.getAttribute("epub:type") ?? element.getAttribute("type")) === "toc") ?? document.querySelector("nav");
		for (const link of Array.from(list?.querySelectorAll("a") ?? [])) toc.push({ path: joinPath(nav.href, link.getAttribute("href") ?? ""), title: link.textContent?.trim() || null });
	} else if (manifest.get(ncxId)) {
		const ncxPath = manifest.get(ncxId)?.href ?? "";
		const ncx = parseXml(await zip.file(ncxPath)?.async("text") ?? "");
		for (const point of Array.from(ncx.getElementsByTagNameNS("*", "navPoint"))) {
			const source = point.getElementsByTagNameNS("*", "content")[0]?.getAttribute("src") ?? "";
			toc.push({ path: joinPath(ncxPath, source), title: point.getElementsByTagNameNS("*", "text")[0]?.textContent?.trim() || null });
		}
	}
	const meta = (name: string) => opf.getElementsByTagNameNS("*", name)[0]?.textContent?.trim() || null;
	return { zip, title: meta("title"), author: meta("creator"), spine, toc }
}

const chapterHtml = async (book: Book, path: string, urls: string[]): Promise<string> => {
	const text = await book.zip.file(path)?.async("text") ?? "";
	const document = new DOMParser().parseFromString(text, "text/html");
	for (const image of Array.from(document.querySelectorAll("img, image"))) {
		const attribute = image.hasAttribute("src") ? "src" : image.hasAttribute("href") ? "href" : "xlink:href";
		const source = image.getAttribute(attribute) ?? "";
		const file = book.zip.file(joinPath(path, source));
		if (!file) {
			image.removeAttribute(attribute);
			continue;
		}
		const url = URL.createObjectURL(await file.async("blob"));
		urls.push(url);
		image.setAttribute(attribute, url);
	}
	return DOMPurify.sanitize(document.body.innerHTML, { FORBID_TAGS: ["style", "link", "form", "input", "iframe", "object", "embed"], FORBID_ATTR: ["style"], ADD_ATTR: ["xlink:href"], ALLOWED_URI_REGEXP: /^(?:blob:|https?:|#|[^:]*$)/i });
}

const savedKey = (volume: string, path: string): string => `shelly.viewer.book:${volume}:${path}`;

const writeSaved = (key: string, chapter: number) => {
	try {
		localStorage.setItem(key, String(chapter));
	} catch {
		return;
	}
}

const readSaved = (key: string): number => {
	try {
		return Number(localStorage.getItem(key)) || 0;
	} catch {
		return 0;
	}
}

export const BookViewer: React.FC<ViewerProps> = ({ url, entry, volume }) => {
	const { t } = useTranslation();
	const key = savedKey(volume, entry.path);
	const pageRef = useRef<HTMLDivElement>(null);
	const anchorRef = useRef<string | null>(null);
	const [book, setBook] = useState<Book | null>(null);
	const [error, setError] = useState<"failed" | "too-big" | null>(null);
	const [chapter, setChapter] = useState(() => readSaved(key));
	const [html, setHtml] = useState<string | null>(null);
	const [theme, setTheme] = useState<Theme>("sepia");
	const [fontSize, setFontSize] = useState(18);

	useEffect(() => {
		let isActive = true;
		void (async () => {
			try {
				const loaded = await loadBook(await fetchBytes(url, entry.sizeBytes, DOCUMENT_PREVIEW_BYTES));
				if (!isActive) return;
				setChapter(current => Math.min(current, Math.max(0, loaded.spine.length - 1)));
				setBook(loaded);
			} catch (caught) {
				if (isActive) setError(caught instanceof ViewerTooBigError ? "too-big" : "failed");
			}
		})();
		return () => {
			isActive = false;
		}
	}, [url, entry.sizeBytes]);

	useEffect(() => {
		if (!book || !book.spine[chapter]) return;
		let isActive = true;
		const urls: string[] = [];
		setHtml(null);
		void chapterHtml(book, book.spine[chapter], urls).then(made => {
			if (isActive) setHtml(made);
		}, () => {
			if (isActive) setError("failed");
		});
		writeSaved(key, chapter);
		return () => {
			isActive = false;
			urls.forEach(item => URL.revokeObjectURL(item));
		}
	}, [book, chapter, key]);

	useEffect(() => {
		if (html === null) return;
		const anchor = anchorRef.current;
		anchorRef.current = null;
		const target = anchor ? pageRef.current?.querySelector(`[id="${CSS.escape(anchor)}"]`) : null;
		if (target) target.scrollIntoView();
		else pageRef.current?.scrollTo({ top: 0 });
	}, [html]);

	if (error) return <ViewerMessage text={t(error === "too-big" ? "files.viewer.too-big" : "files.viewer.office.failed")} />;
	if (!book) return <ViewerLoading />;
	if (book.spine.length === 0) return <ViewerMessage text={t("files.viewer.failed")} />;

	const goToPath = (path: string) => {
		const [file, anchor] = path.split("#");
		const index = book.spine.indexOf(file);
		if (index < 0) return;
		if (index !== chapter) {
			anchorRef.current = anchor ?? null;
			setChapter(index);
		} else if (anchor) pageRef.current?.querySelector(`[id="${CSS.escape(anchor)}"]`)?.scrollIntoView();
	}
	const currentPath = book.spine[chapter];
	const progress = Math.round((chapter + 1) / book.spine.length * 100);

	return (
		<>
			<ViewerTools>
				<ViewerTool
					icon={SmallerIcon}
					label={t("files.viewer.book.smaller")}
					onClick={() => setFontSize(current => FONT_SIZES[Math.max(0, FONT_SIZES.indexOf(current) - 1)])}
				/>
				<ViewerTool
					icon={BiggerIcon}
					label={t("files.viewer.book.bigger")}
					onClick={() => setFontSize(current => FONT_SIZES[Math.min(FONT_SIZES.length - 1, FONT_SIZES.indexOf(current) + 1)])}
				/>
				<ViewerSeparator />
				<Segmented
					label={t("files.viewer.book.theme")}
					value={theme}
					options={[{ value: "light", label: t("files.viewer.book.light") }, { value: "sepia", label: t("files.viewer.book.sepia") }, { value: "dark", label: t("files.viewer.book.dark") }]}
					onChange={setTheme}
				/>
			</ViewerTools>
			<ViewerHint>
				<span className={viewerStyles.book__progress}>
					<span style={{ width: `${progress}%` }} />
				</span>
				{[book.author, t("files.viewer.book.progress", { progress })].filter(Boolean).join(" · ")}
			</ViewerHint>
			<div className={viewerStyles.book}>
				{book.toc.length > 0 && (
					<nav className={clsx(
						viewerStyles.scroll,
						viewerStyles.book__toc
					)}>
						<span className={viewerStyles.audio__caption}>{t("files.viewer.book.contents")}</span>
						{book.toc.map((item, index) => (
							<button
								key={`${item.path}:${index}`}
								type="button"
								aria-current={item.path.split("#")[0] === currentPath}
								onClick={() => goToPath(item.path)}
							>
								{item.title ?? item.path.split("/").pop()}
							</button>
						))}
					</nav>
				)}
				<div className={viewerStyles.book__main}>
					<div
						ref={pageRef}
						className={clsx(
							viewerStyles.scroll,
							viewerStyles.book__page,
							viewerStyles[`book__page--${theme}`]
						)}
						onClick={event => {
							const link = (event.target as HTMLElement).closest("a");
							if (!link) return;
							event.preventDefault();
							const href = link.getAttribute("href") ?? "";
							if (/^https?:\/\//i.test(href)) window.open(href, "_blank", "noopener");
							else if (href.startsWith("#")) pageRef.current?.querySelector(`[id="${CSS.escape(href.slice(1))}"]`)?.scrollIntoView();
							else goToPath(joinPath(currentPath, href));
						}}
					>
						{html === null ? (
							<ViewerLoading />
						) : (
							<article
								className={viewerStyles.book__text}
								style={{ fontSize }}
								dangerouslySetInnerHTML={{ __html: html }}
							/>
						)}
					</div>
					<div className={viewerStyles.book__nav}>
						<ViewerTool
							icon={ArrowLeftIcon}
							label={t("files.viewer.book.previous")}
							isDisabled={chapter === 0}
							onClick={() => setChapter(current => Math.max(0, current - 1))}
						/>
						<span className={viewerStyles.muted}>{t("files.viewer.book.chapter", { index: chapter + 1, count: book.spine.length })}</span>
						<ViewerTool
							icon={ArrowRightIcon}
							label={t("files.viewer.book.next")}
							isDisabled={chapter >= book.spine.length - 1}
							onClick={() => setChapter(current => Math.min(book.spine.length - 1, current + 1))}
						/>
					</div>
				</div>
			</div>
		</>
	);
}

BookViewer.displayName = "Viewer.Book";