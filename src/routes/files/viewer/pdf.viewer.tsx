import clsx from "clsx";
import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import viewerStyles from "./viewer.module.scss";
import { fetchBytes, ViewerHint, ViewerLoading, ViewerMessage, ViewerProps, ViewerSeparator, ViewerTool, ViewerTools, ViewerTooBigError } from "./viewer.shared";
import { ZoomInIcon, ZoomOutIcon } from "./viewer-icons";
import { DOCUMENT_PREVIEW_BYTES } from "@/utils/files/file-preview.util";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
const THUMB_WIDTH = 84;

type Document = pdfjs.PDFDocumentProxy

const useVisible = (ref: React.RefObject<HTMLElement | null>, margin: string): boolean => {
	const [isVisible, setIsVisible] = useState(false);

	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		const observer = new IntersectionObserver(([found]) => {
			if (found.isIntersecting) setIsVisible(true);
		}, { rootMargin: margin });
		observer.observe(element);
		return () => observer.disconnect();
	}, [ref, margin]);

	return isVisible;
}

const Thumb: React.FC<{ document: Document; number: number; isActive: boolean; ratio: number; onPick: () => void }> = ({ document, number, isActive, ratio, onPick }) => {
	const { t } = useTranslation();
	const boxRef = useRef<HTMLButtonElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const isVisible = useVisible(boxRef, "200px");

	useEffect(() => {
		if (!isVisible) return;
		let task: pdfjs.RenderTask | null = null;
		void document.getPage(number).then(page => {
			const canvas = canvasRef.current;
			if (!canvas) return;
			const viewport = page.getViewport({ scale: THUMB_WIDTH * 2 / page.getViewport({ scale: 1 }).width });
			canvas.width = viewport.width;
			canvas.height = viewport.height;
			task = page.render({ canvas, viewport });
			void task.promise.catch(() => undefined);
		}).catch(() => undefined);
		return () => task?.cancel();
	}, [isVisible, document, number]);

	useEffect(() => {
		if (isActive) boxRef.current?.scrollIntoView({ block: "nearest" });
	}, [isActive]);

	return (
		<button
			ref={boxRef}
			type="button"
			aria-label={t("files.viewer.pdf.page", { page: number })}
			aria-current={isActive}
			className={viewerStyles.pdf__thumb}
			onClick={onPick}
		>
			<canvas
				ref={canvasRef}
				style={{ width: THUMB_WIDTH, height: THUMB_WIDTH * ratio }}
			/>
			<span>{number}</span>
		</button>
	);
}

Thumb.displayName = "Viewer.PdfThumb";

const Page: React.FC<{ document: Document; number: number; scale: number; width: number; ratio: number; query: string; onVisible: (number: number) => void }> = ({ document, number, scale, width, ratio, query, onVisible }) => {
	const boxRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const textRef = useRef<HTMLDivElement>(null);
	const isVisible = useVisible(boxRef, "600px");

	useEffect(() => {
		const element = boxRef.current;
		if (!element) return;
		const observer = new IntersectionObserver(([found]) => {
			if (found.intersectionRatio > 0.4) onVisible(number);
		}, { threshold: [0.4] });
		observer.observe(element);
		return () => observer.disconnect();
	}, [number, onVisible]);

	useEffect(() => {
		if (!isVisible) return;
		let isActive = true;
		let task: pdfjs.RenderTask | null = null;
		let layer: pdfjs.TextLayer | null = null;
		void document.getPage(number).then(async page => {
			const canvas = canvasRef.current;
			const text = textRef.current;
			if (!canvas || !text || !isActive) return;
			const viewport = page.getViewport({ scale });
			const pixels = window.devicePixelRatio || 1;
			canvas.width = Math.floor(viewport.width * pixels);
			canvas.height = Math.floor(viewport.height * pixels);
			task = page.render({ canvas, viewport, transform: pixels === 1 ? undefined : [pixels, 0, 0, pixels, 0, 0] });
			await task.promise.catch(() => undefined);
			if (!isActive) return;
			text.replaceChildren();
			layer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport });
			await layer.render().catch(() => undefined);
			if (isActive) text.dispatchEvent(new Event("shelly-text"));
		}).catch(() => undefined);
		return () => {
			isActive = false;
			task?.cancel();
			layer?.cancel();
		}
	}, [isVisible, document, number, scale]);

	useEffect(() => {
		const text = textRef.current;
		if (!text) return;
		const mark = () => {
			const needle = query.toLowerCase();
			for (const span of Array.from(text.querySelectorAll("span"))) {
				span.classList.toggle(viewerStyles.pdf__hit, !!needle && (span.textContent ?? "").toLowerCase().includes(needle));
			}
		}
		mark();
		text.addEventListener("shelly-text", mark);
		return () => text.removeEventListener("shelly-text", mark);
	}, [query]);

	const shownWidth = width * scale;

	return (
		<div
			ref={boxRef}
			data-page={number}
			className={viewerStyles.pdf__page}
			style={{ width: shownWidth, height: shownWidth * ratio, "--total-scale-factor": scale, "--scale-round-x": "1px", "--scale-round-y": "1px" } as React.CSSProperties}
		>
			<canvas
				ref={canvasRef}
				style={{ width: "100%", height: "100%" }}
			/>
			<div
				ref={textRef}
				className="textLayer"
			/>
		</div>
	);
}

Page.displayName = "Viewer.PdfPage";

export const PdfViewer: React.FC<ViewerProps> = ({ url, entry }) => {
	const { t } = useTranslation();
	const scrollRef = useRef<HTMLDivElement>(null);
	const [document, setDocument] = useState<Document | null>(null);
	const [ratios, setRatios] = useState<number[]>([]);
	const [widths, setWidths] = useState<number[]>([]);
	const [baseWidth, setBaseWidth] = useState(600);
	const [error, setError] = useState<"failed" | "too-big" | null>(null);
	const [zoom, setZoom] = useState<number | null>(null);
	const [frameWidth, setFrameWidth] = useState(0);
	const [current, setCurrent] = useState(1);
	const [typed, setTyped] = useState("1");
	const [query, setQuery] = useState("");
	const [hits, setHits] = useState<number[] | null>(null);

	useEffect(() => {
		let isActive = true;
		let task: pdfjs.PDFDocumentLoadingTask | null = null;
		void (async () => {
			try {
				const bytes = await fetchBytes(url, entry.sizeBytes, DOCUMENT_PREVIEW_BYTES);
				if (!isActive) return;
				task = pdfjs.getDocument({ data: new Uint8Array(bytes) });
				const loaded = await task.promise;
				const sizes = await Promise.all(Array.from({ length: loaded.numPages }, (_, index) => loaded.getPage(index + 1).then(page => page.getViewport({ scale: 1 }))));
				if (!isActive) return;
				setBaseWidth(Math.max(...sizes.map(size => size.width)));
				setRatios(sizes.map(size => size.height / size.width));
				setWidths(sizes.map(size => size.width));
				setDocument(loaded);
			} catch (caught) {
				if (isActive) setError(caught instanceof ViewerTooBigError ? "too-big" : "failed");
			}
		})();
		return () => {
			isActive = false;
			void task?.destroy();
		}
	}, [url, entry.sizeBytes]);

	useEffect(() => {
		const element = scrollRef.current;
		if (!element) return;
		const observer = new ResizeObserver(() => setFrameWidth(element.clientWidth));
		observer.observe(element);
		return () => observer.disconnect();
	}, [document]);

	useEffect(() => setTyped(String(current)), [current]);

	useEffect(() => {
		const needle = query.trim().toLowerCase();
		if (!document || !needle) {
			setHits(null);
			return;
		}
		let isActive = true;
		const timer = setTimeout(() => {
			void (async () => {
				const found: number[] = [];
				for (let number = 1; number <= document.numPages; number++) {
					const content = await (await document.getPage(number)).getTextContent();
					const text = content.items.map(item => ("str" in item ? item.str : "")).join(" ").toLowerCase();
					if (text.includes(needle)) found.push(number);
					if (!isActive) return;
				}
				setHits(found);
				if (found[0]) goTo(found[0]);
			})().catch(() => undefined);
		}, 300);
		return () => {
			isActive = false;
			clearTimeout(timer);
		}
	}, [query, document]);

	const fit = frameWidth ? Math.max(0.3, (frameWidth - 48) / baseWidth) : 1;
	const scale = zoom ?? fit;
	const onVisible = useMemo(() => (number: number) => setCurrent(number), []);

	const goTo = (number: number) => {
		const target = scrollRef.current?.querySelector(`[data-page="${number}"]`);
		target?.scrollIntoView({ block: "start" });
		setCurrent(number);
	}

	const step = (direction: 1 | -1) => {
		const found = direction > 0 ? ZOOM_STEPS.find(item => item > scale + 0.01) : [...ZOOM_STEPS].reverse().find(item => item < scale - 0.01);
		setZoom(found ?? scale);
	}

	if (error) return <ViewerMessage text={t(error === "too-big" ? "files.viewer.too-big" : "files.viewer.failed")} />;
	if (!document) return <ViewerLoading />;
	const pages = Array.from({ length: document.numPages }, (_, index) => index + 1);

	return (
		<>
			<ViewerTools>
				<label className={viewerStyles.pdf__go}>
					<span className={viewerStyles.muted}>{t("files.viewer.pdf.page-label")}</span>
					<input
						value={typed}
						inputMode="numeric"
						aria-label={t("files.viewer.pdf.page-label")}
						onChange={event => setTyped(event.target.value.replace(/\D/g, ""))}
						onKeyDown={event => {
							if (event.key === "Enter") goTo(Math.min(Math.max(1, Number(typed) || 1), document.numPages));
						}}
					/>
					<span className={viewerStyles.muted}>{t("files.viewer.pdf.of", { count: document.numPages })}</span>
				</label>
				<ViewerSeparator />
				<ViewerTool
					icon={ZoomOutIcon}
					label={t("files.viewer.zoom-out")}
					onClick={() => step(-1)}
				/>
				<button
					type="button"
					className={viewerStyles.zoom}
					onClick={() => setZoom(null)}
				>
					{zoom === null ? t("files.viewer.pdf.fit-width") : `${Math.round(scale * 100)}%`}
				</button>
				<ViewerTool
					icon={ZoomInIcon}
					label={t("files.viewer.zoom-in")}
					onClick={() => step(1)}
				/>
				<ViewerSeparator />
				<input
					type="search"
					value={query}
					placeholder={t("files.viewer.pdf.search")}
					aria-label={t("files.viewer.pdf.search")}
					className={viewerStyles.search}
					onChange={event => setQuery(event.target.value)}
					onKeyDown={event => {
						if (event.key !== "Enter" || !hits?.length) return;
						goTo(hits.find(number => number > current) ?? hits[0]);
					}}
				/>
			</ViewerTools>
			{hits && <ViewerHint>{hits.length ? t("files.viewer.pdf.hits", { count: hits.length, pages: hits.slice(0, 8).join(", ") }) : t("files.viewer.pdf.no-hits")}</ViewerHint>}
			<div className={viewerStyles.pdf}>
				<nav
					aria-label={t("files.viewer.pdf.pages")}
					className={clsx(
						viewerStyles.scroll,
						viewerStyles.pdf__thumbs
					)}
				>
					{pages.map(number => (
						<Thumb
							key={number}
							document={document}
							number={number}
							ratio={ratios[number - 1] ?? 1.41}
							isActive={number === current}
							onPick={() => goTo(number)}
						/>
					))}
				</nav>
				<div
					ref={scrollRef}
					className={clsx(
						viewerStyles.scroll,
						viewerStyles.pdf__pages
					)}
				>
					{pages.map(number => (
						<Page
							key={number}
							document={document}
							number={number}
							scale={scale}
							width={widths[number - 1] ?? baseWidth}
							ratio={ratios[number - 1] ?? 1.41}
							query={query.trim()}
							onVisible={onVisible}
						/>
					))}
				</div>
			</div>
		</>
	);
}

PdfViewer.displayName = "Viewer.Pdf";