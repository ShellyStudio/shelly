import React, { Suspense, lazy, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import viewerStyles from "./viewer.module.scss";
import { ViewerLoading, ViewerMessage, ViewerProps, ViewerSlots, ViewerTool } from "./viewer.shared";
import { ArrowLeftIcon, ArrowRightIcon } from "./viewer-icons";
import { filesApi } from "@/api/files.api";
import { FileEntry } from "@/interfaces/files.interface";
import { ButtonWidget, PopupWidget } from "@/widget";
import { formatBytes } from "@/utils/format.util";
import { PreviewKind, previewKind, typeLabel } from "@/utils/files/file-preview.util";

class ViewerBoundary extends React.Component<{ text: string; action: string; children: React.ReactNode }, { isBroken: boolean }> {
	state = { isBroken: false }

	static getDerivedStateFromError() {
		return { isBroken: true }
	}

	render() {
		if (!this.state.isBroken) return this.props.children;
		return (
			<ViewerMessage text={this.props.text}>
				<ButtonWidget
					variant="secondary"
					size="small"
					borderRadius="12px"
					text={this.props.action}
					onClick={() => window.location.reload()}
				/>
			</ViewerMessage>
		);
	}
}

const VIEWERS: Record<PreviewKind, React.LazyExoticComponent<React.FC<ViewerProps>>> = {
	image: lazy(() => import("./image.viewer").then(module => ({ default: module.ImageViewer }))),
	raster: lazy(() => import("./image.viewer").then(module => ({ default: module.RasterViewer }))),
	video: lazy(() => import("./video.viewer").then(module => ({ default: module.VideoViewer }))),
	audio: lazy(() => import("./audio.viewer").then(module => ({ default: module.AudioViewer }))),
	subtitles: lazy(() => import("./text.viewer").then(module => ({ default: module.CodeViewer }))),
	code: lazy(() => import("./text.viewer").then(module => ({ default: module.CodeViewer }))),
	markdown: lazy(() => import("./text.viewer").then(module => ({ default: module.MarkdownViewer }))),
	json: lazy(() => import("./json.viewer").then(module => ({ default: module.JsonViewer }))),
	table: lazy(() => import("./table.viewer").then(module => ({ default: module.TableViewer }))),
	pdf: lazy(() => import("./pdf.viewer").then(module => ({ default: module.PdfViewer }))),
	docx: lazy(() => import("./office.viewer").then(module => ({ default: module.DocxViewer }))),
	sheet: lazy(() => import("./office.viewer").then(module => ({ default: module.SheetViewer }))),
	slides: lazy(() => import("./slides.viewer").then(module => ({ default: module.SlidesViewer }))),
	book: lazy(() => import("./book.viewer").then(module => ({ default: module.BookViewer }))),
	archive: lazy(() => import("./archive.viewer").then(module => ({ default: module.ArchiveViewer }))),
	font: lazy(() => import("./font.viewer").then(module => ({ default: module.FontViewer }))),
	model: lazy(() => import("./model.viewer").then(module => ({ default: module.ModelViewer }))),
	unknown: lazy(() => import("./unknown.viewer").then(module => ({ default: module.UnknownViewer })))
}

type Opened = { status: "loading" } | { status: "ready"; url: string; key: string } | { status: "unavailable"; key: string }

const isTyping = (target: EventTarget | null): boolean => (
	target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || !!target.closest(".cm-editor"))
);

export const FileViewerPopup: React.FC<{
	volume: string;
	entry: FileEntry | null;
	siblings: FileEntry[];
	isDownloading: boolean;
	onDownload: (entry: FileEntry) => void;
	onShare: (entry: FileEntry) => void;
	onNavigate: (entry: FileEntry) => void;
	onClose: () => void;
}> = ({ volume, entry, siblings, isDownloading, onDownload, onShare, onNavigate, onClose }) => {
	const { t, i18n } = useTranslation();
	const [opened, setOpened] = useState<Opened>({ status: "loading" });
	const [attempt, setAttempt] = useState(0);
	const openedPathRef = useRef<string | null>(null);
	const [tools, setTools] = useState<HTMLElement | null>(null);
	const [hint, setHint] = useState<HTMLElement | null>(null);
	const kind = entry ? previewKind(entry.name) : "unknown";
	const Viewer = VIEWERS[kind];
	const files = siblings.filter(item => item.kind === "file");
	const index = entry ? files.findIndex(item => item.path === entry.path) : -1;
	const previous = index > 0 ? files[index - 1] : null;
	const next = index >= 0 && index < files.length - 1 ? files[index + 1] : null;

	useEffect(() => {
		if (!entry) return;
		let isActive = true;
		let url: string | null = null;
		const key = `${volume}:${entry.path}`;
		const isReopen = openedPathRef.current === key;
		openedPathRef.current = key;
		if (!isReopen) setOpened({ status: "loading" });
		void filesApi.previewOpen(volume, entry.path).catch(() => null).then(found => {
			if (!isActive) {
				if (found) filesApi.previewClose(found);
				return;
			}
			url = found;
			setOpened(found ? { status: "ready", url: found, key } : { status: "unavailable", key });
		});
		return () => {
			isActive = false;
			if (url) filesApi.previewClose(url);
		}
	}, [volume, entry?.path, attempt]);

	useEffect(() => {
		if (!entry) return;
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.altKey || event.ctrlKey || event.metaKey || isTyping(event.target)) return;
			const target = event.key === "ArrowLeft" ? previous : event.key === "ArrowRight" ? next : null;
			if (!target) return;
			event.preventDefault();
			onNavigate(target);
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [entry, previous, next, onNavigate]);

	const openedKey = entry ? `${volume}:${entry.path}` : null;
	const shown: Opened = opened.status !== "loading" && opened.key !== openedKey ? { status: "loading" } : opened;
	const modified = entry ? new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(entry.modifiedAt) : "";

	return (
		<PopupWidget
			isOpen={!!entry}
			title={entry?.name ?? ""}
			subtitle={entry ? [formatBytes(entry.sizeBytes, i18n.language), typeLabel(entry.name), modified].join(" · ") : undefined}
			closeLabel={t("files.viewer.close")}
			size="viewer"
			actions={<span ref={setTools} className={viewerStyles.tools} />}
			footer={entry && (
				<>
					<span
						ref={setHint}
						className={viewerStyles.hint}
					/>
					{files.length > 1 && index >= 0 && (
						<span className={viewerStyles.pager}>
							<ViewerTool
								icon={ArrowLeftIcon}
								label={t("files.viewer.previous")}
								isDisabled={!previous}
								onClick={() => previous && onNavigate(previous)}
							/>
							<span className={viewerStyles.muted}>{t("files.viewer.position", { index: index + 1, count: files.length })}</span>
							<ViewerTool
								icon={ArrowRightIcon}
								label={t("files.viewer.next")}
								isDisabled={!next}
								onClick={() => next && onNavigate(next)}
							/>
						</span>
					)}
					<ButtonWidget
						variant="secondary"
						borderRadius="12px"
						text={t("files.actions.share")}
						onClick={() => onShare(entry)}
					/>
					<ButtonWidget
						variant="primary"
						borderRadius="12px"
						text={t("files.actions.download")}
						isLoading={isDownloading}
						onClick={() => onDownload(entry)}
					/>
				</>
			)}
			onClose={onClose}
		>
			<ViewerSlots.Provider value={{ tools, hint }}>
				<div className={viewerStyles.body}>
					{shown.status === "loading" && <ViewerLoading />}
					{shown.status === "unavailable" && <ViewerMessage text={t("files.viewer.unavailable")} />}
					{shown.status === "ready" && entry && (
						<ViewerBoundary
							key={entry.path}
							text={t("files.viewer.load-failed")}
							action={t("files.viewer.reload")}
						>
							<Suspense fallback={<ViewerLoading />}>
								<Viewer
									key={entry.path}
									url={shown.url}
									entry={entry}
									volume={volume}
									siblings={files}
									onOpen={onNavigate}
									onReopen={() => setAttempt(current => current + 1)}
								/>
							</Suspense>
						</ViewerBoundary>
					)}
				</div>
			</ViewerSlots.Provider>
		</PopupWidget>
	);
}