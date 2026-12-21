import DOMPurify from "dompurify";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import viewerStyles from "./viewer.module.scss";
import { copyText, decodeLoose, fetchText, folderOf, resolvePath, ViewerHint, ViewerLoading, ViewerMessage, ViewerProps, ViewerSeparator, ViewerTool, ViewerTools } from "./viewer.shared";
import { CopyIcon, WrapIcon } from "./viewer-icons";
import { filesApi } from "@/api/files.api";
import { CodeEditorWidget } from "@/widget";
import { formatBytes } from "@/utils/format.util";
import { extensionOf, languageName, TEXT_PREVIEW_BYTES } from "@/utils/files/file-preview.util";

type Loaded = { status: "loading" } | { status: "ready"; text: string } | { status: "failed" }

export const useText = (url: string): Loaded => {
	const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });

	useEffect(() => {
		let isActive = true;
		void fetchText(url, TEXT_PREVIEW_BYTES).then(
			text => isActive && setLoaded({ status: "ready", text }),
			() => isActive && setLoaded({ status: "failed" })
		);
		return () => {
			isActive = false;
		}
	}, [url]);

	return loaded;
}

export const Segmented = <T extends string>({ value, options, label, onChange }: { value: T; options: { value: T; label: string }[]; label: string; onChange: (value: T) => void }) => (
	<span
		role="group"
		aria-label={label}
		className={viewerStyles.segmented}
	>
		{options.map(option => (
			<button
				key={option.value}
				type="button"
				aria-pressed={option.value === value}
				onClick={() => onChange(option.value)}
			>
				{option.label}
			</button>
		))}
	</span>
);

export const CodeText: React.FC<{ name: string; path: string; text: string; sizeBytes: number; hasTools?: boolean }> = ({ name, path, text, sizeBytes, hasTools = true }) => {
	const { t, i18n } = useTranslation();
	const [isWrapped, setIsWrapped] = useState(true);
	const lines = useMemo(() => text.split("\n").length, [text]);
	const reveal = extensionOf(name) === "log" ? { line: lines, key: 1 } : null;
	const facts = [languageName(name), t("files.viewer.text.lines", { count: lines })].filter(Boolean).join(" · ");

	return (
		<>
			<ViewerHint>{sizeBytes > TEXT_PREVIEW_BYTES ? t("files.viewer.cut", { size: formatBytes(TEXT_PREVIEW_BYTES, i18n.language) }) : facts}</ViewerHint>
			{hasTools && (
				<ViewerTools>
					<ViewerTool
						icon={WrapIcon}
						label={t("files.viewer.text.wrap")}
						isPressed={isWrapped}
						onClick={() => setIsWrapped(current => !current)}
					/>
					<ViewerTool
						icon={CopyIcon}
						label={t("files.viewer.text.copy")}
						onClick={() => copyText(text)}
					/>
				</ViewerTools>
			)}
			<div className={viewerStyles.code}>
				<CodeEditorWidget
					key={String(isWrapped)}
					path={path}
					content={text}
					revision={0}
					label={name}
					reveal={reveal}
					isReadOnly
					isWrapped={isWrapped}
				/>
			</div>
		</>
	);
}

CodeText.displayName = "Viewer.CodeText";

export const CodeViewer: React.FC<ViewerProps> = ({ url, entry }) => {
	const { t } = useTranslation();
	const loaded = useText(url);

	if (loaded.status === "loading") return <ViewerLoading />;
	if (loaded.status === "failed") return <ViewerMessage text={t("files.viewer.failed")} />;
	return (
		<CodeText
			name={entry.name}
			path={entry.path}
			text={loaded.text}
			sizeBytes={entry.sizeBytes}
		/>
	);
}

CodeViewer.displayName = "Viewer.Code";

const Rendered: React.FC<{ text: string; volume: string; folder: string }> = ({ text, volume, folder }) => {
	const articleRef = useRef<HTMLElement>(null);
	const [html, setHtml] = useState("");

	useEffect(() => {
		let isActive = true;
		void import("marked").then(({ marked }) => {
			const made = marked.parse(text, { gfm: true, async: false });
			if (isActive) setHtml(DOMPurify.sanitize(made, { FORBID_TAGS: ["style", "form", "input", "iframe"], FORBID_ATTR: ["style"] }));
		});
		return () => {
			isActive = false;
		}
	}, [text]);

	useEffect(() => {
		const article = articleRef.current;
		if (!article || !html) return;
		const opened: string[] = [];
		let isActive = true;
		for (const image of Array.from(article.querySelectorAll("img"))) {
			const source = image.getAttribute("src") ?? "";
			const path = resolvePath(folder, source);
			if (path === null) {
				if (!/^https?:/i.test(source)) image.removeAttribute("src");
				continue;
			}
			image.removeAttribute("src");
			void filesApi.previewOpen(volume, path).catch(() => null).then(url => {
				if (!url) return;
				if (!isActive) return filesApi.previewClose(url);
				opened.push(url);
				image.src = url;
			});
		}
		return () => {
			isActive = false;
			opened.forEach(url => filesApi.previewClose(url));
		}
	}, [html, volume, folder]);

	return (
		<div className={viewerStyles.scroll}>
			<article
				ref={articleRef}
				className={viewerStyles.markdown}
				dangerouslySetInnerHTML={{ __html: html }}
				onClick={event => {
					const link = (event.target as HTMLElement).closest("a");
					if (!link) return;
					event.preventDefault();
					const href = link.getAttribute("href") ?? "";
					if (href.startsWith("#")) document.getElementById(decodeLoose(href.slice(1)))?.scrollIntoView({ behavior: "smooth" });
					else if (/^https?:\/\//i.test(href)) window.open(href, "_blank", "noopener");
				}}
			/>
		</div>
	);
}

Rendered.displayName = "Viewer.Rendered";

export const MarkdownViewer: React.FC<ViewerProps> = ({ url, entry, volume }) => {
	const { t } = useTranslation();
	const loaded = useText(url);
	const [mode, setMode] = useState<"preview" | "text">("preview");

	if (loaded.status === "loading") return <ViewerLoading />;
	if (loaded.status === "failed") return <ViewerMessage text={t("files.viewer.failed")} />;
	return (
		<>
			<ViewerTools>
				<Segmented
					label={t("files.viewer.mode")}
					value={mode}
					options={[{ value: "preview", label: t("files.viewer.text.preview") }, { value: "text", label: t("files.viewer.text.source") }]}
					onChange={setMode}
				/>
				<ViewerSeparator />
				<ViewerTool
					icon={CopyIcon}
					label={t("files.viewer.text.copy")}
					onClick={() => copyText(loaded.text)}
				/>
			</ViewerTools>
			{mode === "preview" ? (
				<>
					<ViewerHint>{t("files.viewer.text.links")}</ViewerHint>
					<Rendered
						text={loaded.text}
						volume={volume}
						folder={folderOf(entry.path)}
					/>
				</>
			) : (
				<CodeText
					name={entry.name}
					path={entry.path}
					text={loaded.text}
					sizeBytes={entry.sizeBytes}
					hasTools={false}
				/>
			)}
		</>
	);
}

MarkdownViewer.displayName = "Viewer.Markdown";