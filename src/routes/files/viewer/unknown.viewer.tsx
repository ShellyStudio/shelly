import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import viewerStyles from "./viewer.module.scss";
import { CodeText } from "./text.viewer";
import { fetchRange, fetchText, ViewerLoading, ViewerProps } from "./viewer.shared";
import { ButtonWidget, StyledTextWidget } from "@/widget";
import { formatBytes } from "@/utils/format.util";
import { TEXT_PREVIEW_BYTES, typeLabel } from "@/utils/files/file-preview.util";

const SNIFF_BYTES = 8192;

type Sniffed = "loading" | "text" | "other" | "binary"

const sniff = (head: Uint8Array): Sniffed => {
	if (head.includes(0)) return "binary";
	try {
		new TextDecoder("utf-8", { fatal: true }).decode(head, { stream: true });
		return "text";
	} catch {
		return "other";
	}
}

export const UnknownViewer: React.FC<ViewerProps> = ({ url, entry, volume }) => {
	const { t, i18n } = useTranslation();
	const [text, setText] = useState<string | null>(null);
	const [sniffed, setSniffed] = useState<Sniffed>(entry.sizeBytes === 0 ? "text" : "loading");
	const [isLoadingText, setIsLoadingText] = useState(false);

	const showText = async () => {
		setIsLoadingText(true);
		setText(await fetchText(url, TEXT_PREVIEW_BYTES).catch(() => null));
		setIsLoadingText(false);
	}

	useEffect(() => {
		if (entry.sizeBytes === 0) {
			setText("");
			return;
		}
		let isActive = true;
		void fetchRange(url, 0, Math.min(SNIFF_BYTES, entry.sizeBytes) - 1).then(
			head => {
				if (!isActive) return;
				const found = sniff(head);
				setSniffed(found);
				if (found === "text") void showText();
			},
			() => isActive && setSniffed("other")
		);
		return () => {
			isActive = false;
		}
	}, [url, entry.sizeBytes]);

	if (sniffed === "loading" || (sniffed === "text" && text === null)) return <ViewerLoading />;
	if (text !== null) {
		return (
			<CodeText
				name={`${entry.name}.txt`}
				path={entry.path}
				text={text}
				sizeBytes={entry.sizeBytes}
			/>
		);
	}

	return (
		<div className={viewerStyles.center}>
			<span className={viewerStyles.unknown__icon}>{typeLabel(entry.name).slice(0, 6)}</span>
			<StyledTextWidget
				size="s16"
				weight="w600"
			>
				{t("files.viewer.unknown.title")}
			</StyledTextWidget>
			<StyledTextWidget
				size="s14"
				weight="w400"
				className={viewerStyles.message}
			>
				{t(sniffed === "binary" ? "files.viewer.unknown.binary" : "files.viewer.unknown.text")}
			</StyledTextWidget>
			<dl className={viewerStyles.unknown__facts}>
				<dt>{t("files.viewer.unknown.size")}</dt>
				<dd>{formatBytes(entry.sizeBytes, i18n.language)}</dd>
				<dt>{t("files.viewer.unknown.modified")}</dt>
				<dd>{new Intl.DateTimeFormat(i18n.language, { dateStyle: "long", timeStyle: "short" }).format(entry.modifiedAt)}</dd>
				<dt>{t("files.viewer.unknown.path")}</dt>
				<dd className={viewerStyles.mono}>{`${volume}/${entry.path}`}</dd>
			</dl>
			{sniffed !== "binary" && (
				<ButtonWidget
					variant="secondary"
					borderRadius="12px"
					text={t("files.viewer.unknown.as-text")}
					isLoading={isLoadingText}
					onClick={() => void showText()}
				/>
			)}
		</div>
	);
}

UnknownViewer.displayName = "Viewer.Unknown";