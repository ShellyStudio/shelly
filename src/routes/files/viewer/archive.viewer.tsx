import clsx from "clsx";
import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import viewerStyles from "./viewer.module.scss";
import { ArchiveItem, ArchiveTooBigError, readTar, readTarGz, readZip } from "./archive.util";
import { ViewerHint, ViewerLoading, ViewerMessage, ViewerProps } from "./viewer.shared";
import { FileIcon, FolderIcon, LockIcon } from "./viewer-icons";
import { formatBytes } from "@/utils/format.util";
import { extensionOf } from "@/utils/files/file-preview.util";

type Folder = { name: string; path: string; folders: Map<string, Folder>; files: ArchiveItem[]; sizeBytes: number; count: number }

const treeOf = (items: ArchiveItem[]): Folder => {
	const root: Folder = { name: "", path: "", folders: new Map(), files: [], sizeBytes: 0, count: 0 }
	const folderAt = (parts: string[]): Folder => {
		let folder = root;
		for (const [index, part] of parts.entries()) {
			const known = folder.folders.get(part);
			const next = known ?? { name: part, path: parts.slice(0, index + 1).join("/"), folders: new Map(), files: [], sizeBytes: 0, count: 0 }
			if (!known) folder.folders.set(part, next);
			folder = next;
		}
		return folder;
	}
	for (const item of items) {
		const parts = item.path.split("/").filter(Boolean);
		if (item.isFolder) {
			folderAt(parts);
			continue;
		}
		const chain: Folder[] = [root, ...parts.slice(0, -1).map((_, index) => folderAt(parts.slice(0, index + 1)))];
		chain[chain.length - 1].files.push(item);
		for (const parent of chain) {
			parent.sizeBytes += item.sizeBytes;
			parent.count += 1;
		}
	}
	return root;
}

const Row: React.FC<{ folder: Folder; depth: number; closed: Set<string>; onToggle: (path: string) => void }> = ({ folder, depth, closed, onToggle }) => {
	const { i18n } = useTranslation();
	const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: "short", timeStyle: "short" });
	const folders = [...folder.folders.values()].sort((first, second) => first.name.localeCompare(second.name, i18n.language));
	const files = [...folder.files].sort((first, second) => first.path.localeCompare(second.path, i18n.language));

	return (
		<>
			{folders.map(child => {
				const isClosed = closed.has(child.path);
				return (
					<React.Fragment key={child.path}>
						<button
							type="button"
							aria-expanded={!isClosed}
							className={viewerStyles.archive__row}
							style={{ paddingLeft: 10 + depth * 20 }}
							onClick={() => onToggle(child.path)}
						>
							<span className={viewerStyles.json__arrow}>{isClosed ? "▸" : "▾"}</span>
							<FolderIcon
								size={16}
								className={viewerStyles.archive__folder}
							/>
							<span className={viewerStyles.archive__name}>{child.name}</span>
							<span className={viewerStyles.archive__size}>{formatBytes(child.sizeBytes, i18n.language)}</span>
							<span className={viewerStyles.archive__date} />
						</button>
						{!isClosed && (
							<Row
								folder={child}
								depth={depth + 1}
								closed={closed}
								onToggle={onToggle}
							/>
						)}
					</React.Fragment>
				);
			})}
			{files.map(file => (
				<div
					key={file.path}
					className={viewerStyles.archive__row}
					style={{ paddingLeft: 10 + depth * 20 }}
				>
					<span className={viewerStyles.json__arrow} />
					{file.isEncrypted ? <LockIcon size={16} /> : <FileIcon size={16} />}
					<span className={viewerStyles.archive__name}>{file.path.split("/").pop()}</span>
					<span className={viewerStyles.archive__size}>{formatBytes(file.sizeBytes, i18n.language)}</span>
					<span className={viewerStyles.archive__date}>{file.modifiedAt ? date.format(file.modifiedAt) : ""}</span>
				</div>
			))}
		</>
	);
}

Row.displayName = "Viewer.ArchiveRow";

export const ArchiveViewer: React.FC<ViewerProps> = ({ url, entry }) => {
	const { t, i18n } = useTranslation();
	const [items, setItems] = useState<ArchiveItem[] | null>(null);
	const [progress, setProgress] = useState(0);
	const [error, setError] = useState<"failed" | "too-big" | null>(null);
	const [closed, setClosed] = useState<Set<string>>(new Set());
	const lower = entry.name.toLowerCase();
	const isZip = extensionOf(entry.name) === "zip";
	const isGzip = /\.(tgz|gz)$/.test(lower);

	useEffect(() => {
		let isActive = true;
		const read = isZip ? readZip(url, entry.sizeBytes) : isGzip ? readTarGz(url, entry.sizeBytes, ratio => isActive && setProgress(ratio)) : readTar(url, entry.sizeBytes);
		void read.then(
			found => {
				if (!isActive) return;
				setItems(found);
				const tree = treeOf(found);
				if (tree.folders.size === 1 && tree.files.length === 0) return;
				setClosed(new Set(found.filter(item => item.isFolder || item.path.includes("/")).map(item => item.path.split("/").slice(0, 1).join("/"))));
			},
			caught => isActive && setError(caught instanceof ArchiveTooBigError ? "too-big" : "failed")
		);
		return () => {
			isActive = false;
		}
	}, [url, entry.sizeBytes, isZip, isGzip]);

	const tree = useMemo(() => (items ? treeOf(items) : null), [items]);

	if (error) return <ViewerMessage text={t(error === "too-big" ? "files.viewer.too-big" : "files.viewer.archive.failed")} />;
	if (!items || !tree) return <ViewerLoading text={isGzip && progress > 0 ? t("files.viewer.archive.reading", { progress: Math.round(progress * 100) }) : undefined} />;
	if (items.length === 0) return <ViewerMessage text={t(isGzip ? "files.viewer.archive.single" : "files.viewer.archive.empty")} />;
	const isEncrypted = items.some(item => item.isEncrypted);

	return (
		<>
			<ViewerHint>
				{[
					t("files.viewer.archive.files", { count: tree.count }),
					t("files.viewer.archive.unpacked", { size: formatBytes(tree.sizeBytes, i18n.language) }),
					isEncrypted ? t("files.viewer.archive.encrypted") : null
				].filter(Boolean).join(" · ")}
			</ViewerHint>
			<div className={viewerStyles.archive}>
				<div className={viewerStyles.archive__head}>
					<span className={viewerStyles.archive__name}>{t("files.viewer.archive.name")}</span>
					<span className={viewerStyles.archive__size}>{t("files.viewer.archive.size")}</span>
					<span className={viewerStyles.archive__date}>{t("files.viewer.archive.modified")}</span>
				</div>
				<div className={clsx(
					viewerStyles.scroll,
					viewerStyles.archive__list
				)}>
					<Row
						folder={tree}
						depth={0}
						closed={closed}
						onToggle={path => setClosed(current => {
							const next = new Set(current);
							if (next.has(path)) next.delete(path);
							else next.add(path);
							return next;
						})}
					/>
				</div>
			</div>
		</>
	);
}

ArchiveViewer.displayName = "Viewer.Archive";