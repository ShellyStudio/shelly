import clsx from "clsx";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import viewerStyles from "./viewer.module.scss";
import { fetchBytes, ViewerLoading, ViewerMessage, ViewerProps, ViewerSeparator, ViewerTool, ViewerTools, ViewerTooBigError } from "./viewer.shared";
import { InfoIcon, RotateIcon, ZoomInIcon, ZoomOutIcon } from "./viewer-icons";
import { DOCUMENT_PREVIEW_BYTES, extensionOf } from "@/utils/files/file-preview.util";

const ZOOM_STEPS = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
const EXIF_KINDS = ["jpg", "jpeg", "heic", "heif", "tif", "tiff", "png", "webp", "avif"];
const TRANSPARENT_KINDS = ["png", "webp", "gif", "svg", "avif", "ico"];

type Fact = { label: string; value: string }

const numberOf = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

const exposureOf = (seconds: number): string => (seconds >= 1 ? `${seconds}"` : `1/${Math.round(1 / seconds)}`);

const factsOf = async (source: string | ArrayBuffer, language: string, t: (key: string, options?: Record<string, unknown>) => string): Promise<Fact[]> => {
	const exifr = await import("exifr");
	const found = await exifr.parse(source, { gps: true, tiff: true, exif: true, xmp: false, icc: false, iptc: false }).catch(() => null) as Record<string, unknown> | null;
	if (!found) return [];
	const facts: Fact[] = [];
	const taken = found.DateTimeOriginal ?? found.CreateDate;
	if (taken instanceof Date) facts.push({ label: t("files.viewer.image.taken"), value: new Intl.DateTimeFormat(language, { dateStyle: "long", timeStyle: "short" }).format(taken) });
	const make = typeof found.Make === "string" ? found.Make.trim() : "";
	const model = typeof found.Model === "string" ? found.Model.trim() : "";
	const camera = make && model.toLowerCase().startsWith(make.toLowerCase()) ? model : [make, model].filter(Boolean).join(" ");
	if (camera) facts.push({ label: t("files.viewer.image.camera"), value: camera });
	const focal = numberOf(found.FocalLength);
	const aperture = numberOf(found.FNumber);
	const lens = [typeof found.LensModel === "string" ? found.LensModel : "", focal ? t("files.viewer.image.focal", { value: Math.round(focal) }) : "", aperture ? `f/${aperture}` : ""].filter(Boolean).join(" · ");
	if (lens) facts.push({ label: t("files.viewer.image.lens"), value: lens });
	const exposure = numberOf(found.ExposureTime);
	const iso = numberOf(found.ISO);
	const shot = [exposure ? exposureOf(exposure) : "", iso ? `ISO ${iso}` : ""].filter(Boolean).join(" · ");
	if (shot) facts.push({ label: t("files.viewer.image.exposure"), value: shot });
	const latitude = numberOf(found.latitude);
	const longitude = numberOf(found.longitude);
	if (latitude !== null && longitude !== null) facts.push({ label: t("files.viewer.image.place"), value: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}` });
	return facts;
}

const Picture: React.FC<{ src: string; entry: ViewerProps["entry"]; exifSource: string | ArrayBuffer | null }> = ({ src, entry, exifSource }) => {
	const { t, i18n } = useTranslation();
	const frameRef = useRef<HTMLDivElement>(null);
	const imageRef = useRef<HTMLImageElement>(null);
	const dragRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
	const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
	const [frame, setFrame] = useState({ width: 0, height: 0 });
	const [zoom, setZoom] = useState<number | null>(null);
	const [rotation, setRotation] = useState(0);
	const [offset, setOffset] = useState({ left: 0, top: 0 });
	const [isInfo, setIsInfo] = useState(false);
	const [facts, setFacts] = useState<Fact[] | null>(null);
	const [isFailed, setIsFailed] = useState(false);

	useEffect(() => {
		const element = frameRef.current;
		if (!element) return;
		const observer = new ResizeObserver(() => setFrame({ width: element.clientWidth, height: element.clientHeight }));
		observer.observe(element);
		return () => observer.disconnect();
	}, []);

	useEffect(() => {
		const image = imageRef.current;
		if (!image?.complete) return;
		let isActive = true;
		void image.decode().then(
			() => isActive && setNatural({ width: image.naturalWidth || 512, height: image.naturalHeight || 512 }),
			() => isActive && setIsFailed(true)
		);
		return () => {
			isActive = false;
		}
	}, [src]);

	useEffect(() => {
		if (!isInfo || facts !== null) return;
		if (!exifSource) {
			setFacts([]);
			return;
		}
		void factsOf(exifSource, i18n.language, t).then(setFacts);
	}, [isInfo, facts, exifSource, i18n.language, t]);

	const isTurned = rotation % 180 !== 0;
	const width = natural ? (isTurned ? natural.height : natural.width) : 0;
	const height = natural ? (isTurned ? natural.width : natural.height) : 0;
	const fit = natural && frame.width ? Math.min((frame.width - 32) / width, (frame.height - 32) / height, 1) : 1;
	const scale = zoom ?? fit;

	const zoomTo = (value: number | null) => {
		setZoom(value);
		if (value === null) setOffset({ left: 0, top: 0 });
	}

	const step = (direction: 1 | -1) => {
		const found = direction > 0 ? ZOOM_STEPS.find(item => item > scale + 0.001) : [...ZOOM_STEPS].reverse().find(item => item < scale - 0.001);
		zoomTo(found ?? scale);
	}

	const exifFacts = facts ?? [];
	const baseFacts: Fact[] = natural ? [{ label: t("files.viewer.image.size"), value: `${natural.width} × ${natural.height} · ${t("files.viewer.image.megapixels", { value: new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(natural.width * natural.height / 1_000_000) })}` }] : [];

	if (isFailed) return <ViewerMessage text={t("files.viewer.failed")} />;

	return (
		<>
			<ViewerTools>
				<ViewerTool
					icon={ZoomOutIcon}
					label={t("files.viewer.zoom-out")}
					onClick={() => step(-1)}
				/>
				<button
					type="button"
					className={viewerStyles.zoom}
					onClick={() => zoomTo(zoom === null ? 1 : null)}
				>
					{zoom === null ? t("files.viewer.fit") : `${Math.round(scale * 100)}%`}
				</button>
				<ViewerTool
					icon={ZoomInIcon}
					label={t("files.viewer.zoom-in")}
					onClick={() => step(1)}
				/>
				<ViewerTool
					icon={RotateIcon}
					label={t("files.viewer.rotate")}
					onClick={() => {
						setRotation(current => current + 90);
						zoomTo(null);
					}}
				/>
				<ViewerSeparator />
				<ViewerTool
					icon={InfoIcon}
					label={t("files.viewer.image.info")}
					isPressed={isInfo}
					onClick={() => setIsInfo(current => !current)}
				/>
			</ViewerTools>
			<div className={viewerStyles.picture}>
				<div
					ref={frameRef}
					className={clsx(
						viewerStyles.picture__frame,
						{
							[viewerStyles["picture__frame--movable"]]: scale > fit + 0.001,
							[viewerStyles["picture__frame--checkered"]]: TRANSPARENT_KINDS.includes(extensionOf(entry.name))
						}
					)}
					onWheel={event => {
						if (!natural) return;
						const next = Math.min(8, Math.max(0.05, scale * (event.deltaY < 0 ? 1.15 : 1 / 1.15)));
						zoomTo(Math.abs(next - fit) < 0.02 ? null : next);
					}}
					onDoubleClick={() => zoomTo(zoom === null ? 1 : null)}
					onPointerDown={event => {
						if (scale <= fit + 0.001) return;
						event.currentTarget.setPointerCapture(event.pointerId);
						dragRef.current = { x: event.clientX, y: event.clientY, ...offset }
					}}
					onPointerMove={event => {
						const drag = dragRef.current;
						if (drag) setOffset({ left: drag.left + event.clientX - drag.x, top: drag.top + event.clientY - drag.y });
					}}
					onPointerUp={() => {
						dragRef.current = null;
					}}
				>
					{!natural && <ViewerLoading />}
					<img
						ref={imageRef}
						src={src}
						alt={entry.name}
						draggable={false}
						className={viewerStyles.picture__image}
						style={{
							width: natural?.width,
							height: natural?.height,
							opacity: natural ? 1 : 0,
							transform: `translate(-50%, -50%) translate(${offset.left}px, ${offset.top}px) rotate(${rotation}deg) scale(${scale})`
						}}
						onLoad={event => setNatural({ width: event.currentTarget.naturalWidth || 512, height: event.currentTarget.naturalHeight || 512 })}
						onError={() => setIsFailed(true)}
					/>
				</div>
				{isInfo && (
					<aside className={viewerStyles.facts}>
						<strong>{t("files.viewer.image.info")}</strong>
						{facts === null && <ViewerLoading />}
						{[...baseFacts, ...exifFacts].map(fact => (
							<div
								key={fact.label}
								className={viewerStyles.facts__item}
							>
								<span>{fact.label}</span>
								<span>{fact.value}</span>
							</div>
						))}
						{facts !== null && exifFacts.length === 0 && <span className={viewerStyles.muted}>{t("files.viewer.image.no-exif")}</span>}
					</aside>
				)}
			</div>
		</>
	);
}

Picture.displayName = "Viewer.Picture";

export const ImageViewer: React.FC<ViewerProps> = ({ url, entry }) => (
	<Picture
		src={url}
		entry={entry}
		exifSource={EXIF_KINDS.includes(extensionOf(entry.name)) ? url : null}
	/>
);

ImageViewer.displayName = "Viewer.Image";

const toJpeg = async (bytes: ArrayBuffer, extension: string): Promise<Blob> => {
	if (extension === "heic" || extension === "heif") {
		const { default: heic2any } = await import("heic2any");
		const converted = await heic2any({ blob: new Blob([bytes]), toType: "image/jpeg", quality: 0.9 });
		return Array.isArray(converted) ? converted[0] : converted;
	}
	const UTIF = await import("utif2");
	const pages = UTIF.decode(bytes);
	const page = pages[0];
	UTIF.decodeImage(bytes, page);
	const pixels = UTIF.toRGBA8(page);
	const canvas = document.createElement("canvas");
	canvas.width = page.width;
	canvas.height = page.height;
	const context = canvas.getContext("2d");
	if (!context) throw new Error("canvas");
	context.putImageData(new ImageData(new Uint8ClampedArray(pixels), page.width, page.height), 0, 0);
	return new Promise((resolve, reject) => canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error("canvas"))), "image/jpeg", 0.92));
}

export const RasterViewer: React.FC<ViewerProps> = ({ url, entry }) => {
	const { t } = useTranslation();
	const [state, setState] = useState<{ status: "loading" } | { status: "ready"; src: string; bytes: ArrayBuffer } | { status: "failed"; isTooBig: boolean }>({ status: "loading" });

	useEffect(() => {
		let isActive = true;
		let made: string | null = null;
		void (async () => {
			try {
				const bytes = await fetchBytes(url, entry.sizeBytes, DOCUMENT_PREVIEW_BYTES);
				const blob = await toJpeg(bytes, extensionOf(entry.name));
				if (!isActive) return;
				made = URL.createObjectURL(blob);
				setState({ status: "ready", src: made, bytes });
			} catch (caught) {
				if (isActive) setState({ status: "failed", isTooBig: caught instanceof ViewerTooBigError });
			}
		})();
		return () => {
			isActive = false;
			if (made) URL.revokeObjectURL(made);
		}
	}, [url, entry.sizeBytes, entry.name]);

	if (state.status === "loading") return <ViewerLoading text={t("files.viewer.converting")} />;
	if (state.status === "failed") return <ViewerMessage text={t(state.isTooBig ? "files.viewer.too-big" : "files.viewer.failed")} />;
	return (
		<Picture
			src={state.src}
			entry={entry}
			exifSource={state.bytes}
		/>
	);
}

RasterViewer.displayName = "Viewer.Raster";