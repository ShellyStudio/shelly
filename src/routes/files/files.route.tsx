import clsx from "clsx";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PlusIcon } from "@/assets/icons/custom";
import { CLEAR_SELECTION_SHORTCUT } from "@/constants/shortcut.constant";
import filesStyles from "./files.module.scss";
import { primeCache, useCachedState } from "@/hooks/cached-state.use";
import { useRealtimeNode } from "@/hooks/realtime/realtime-node.use";
import { useRevealOnce } from "@/hooks/reveal.use";
import { dialogApi } from "@/api/dialog.api";
import { devicesApi } from "@/api/devices.api";
import { filesApi } from "@/api/files.api";
import { Device } from "@/interfaces/devices.interface";
import { Remote } from "@/routes/devices/remote.part";
import { FileEntry, FileShare, FileUpload, FileVolume, TrashEntry } from "@/interfaces/files.interface";
import { FileViewerPopup } from "@/routes/files/viewer/file-viewer.popup";
import { Files, SelectMode } from "@/routes/files/files.parts";
import {
	ButtonWidget, CardWidget, CrossfadeWidget, InputFloatingWidget, InputSearchWidget, NoticeWidget, PopupWidget, RevealWidget, SelectOptionWidget, SkeletonRevealWidget,
	StyledTextWidget
} from "@/widget";
import { toApiError } from "@/api/http.api";
import { errorMessage } from "@/utils/api-error.util";
import { formatBytes } from "@/utils/format.util";
import { droppedEntries, readDropped } from "@/utils/files/dropped-files.util";

type Naming = { mode: "folder" } | { mode: "rename"; entry: FileEntry }

const SHARE_DAYS = ["1", "7", "30"];
const SLOW_LOADING_MS = 300;

const joinPath = (folder: string, name: string): string => (folder ? `${folder}/${name}` : name);
const parentOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const canMove = (entry: FileEntry, folder: string): boolean => folder !== parentOf(entry.path) && folder !== entry.path && !folder.startsWith(`${entry.path}/`);

export const FilesRoute: React.FC = () => {
	const { t, i18n } = useTranslation();
	const [params, setParams] = useSearchParams();
	const navigate = useNavigate();
	const [volumes, setVolumes] = useCachedState<FileVolume[]>("files");
	const [reloads, setReloads] = useState(0);
	const [selected, setSelected] = useState<string[]>([]);
	const anchorRef = useRef<string | null>(null);
	const [query, setQuery] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [isRemoving, setIsRemoving] = useState(false);
	const [isUploading, setIsUploading] = useState(false);
	const [restoring, setRestoring] = useState<number | null>(null);
	const [naming, setNaming] = useState<Naming | null>(null);
	const [name, setName] = useState("");
	const [nameError, setNameError] = useState<string | null>(null);
	const [isNaming, setIsNaming] = useState(false);
	const [sharing, setSharing] = useState<FileEntry | null>(null);
	const [casting, setCasting] = useState<FileEntry | null>(null);
	const [castDevices, setCastDevices] = useState<Device[] | null>(null);
	const [castingTo, setCastingTo] = useState<string | null>(null);
	const [castError, setCastError] = useState<string | null>(null);
	const [remote, setRemote] = useState<Device | null>(null);
	const [shareDays, setShareDays] = useState("7");
	const [share, setShare] = useState<FileShare | null>(null);
	const [openShares, setOpenShares] = useState(0);
	const [isClosingShares, setIsClosingShares] = useState(false);
	const [isSharing, setIsSharing] = useState(false);
	const [isCopied, setIsCopied] = useState(false);
	const [isEmptying, setIsEmptying] = useState(false);
	const [isConfirmingEmpty, setIsConfirmingEmpty] = useState(false);
	const nameRef = useRef<HTMLInputElement>(null);
	const uploadRef = useRef<HTMLInputElement>(null);
	const [isDownloading, setIsDownloading] = useState(false);
	const [viewing, setViewing] = useState<FileEntry | null>(null);
	const [dropTarget, setDropTarget] = useState<string | null>(null);
	const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number; name: string } | null>(null);
	const draggedRef = useRef<FileEntry[] | null>(null);
	const load = useCallback(async () => {
		const found = await filesApi.volumes();
		setVolumes(found);
		await Promise.all(found.flatMap(item => [
			filesApi.list(item.name, "").then(list => primeCache(`files:${item.name}:`, list)).catch(() => undefined),
			filesApi.trash(item.name).then(list => primeCache(`files-trash:${item.name}`, list)).catch(() => undefined)
		]));
	}, []);
	const { status } = useRealtimeNode("files", load);
	const volume = params.get("volume") ?? volumes?.[0]?.name ?? "";
	const path = params.get("path") ?? "";
	const isTrash = params.get("view") === "trash";
	const opening = params.get("open");
	const [entries, setEntries] = useCachedState<FileEntry[]>(`files:${volume}:${path}`);
	const [trash, setTrash] = useCachedState<TrashEntry[]>(`files-trash:${volume}`);
	const [isSlow, setIsSlow] = useState(false);
	const isRevealed = useRevealOnce("section", "files", !!volumes && (volumes.length === 0 || (isTrash ? !!trash : !!entries)));
	const lastEntries = useRef<FileEntry[] | null>(null);
	const lastTrash = useRef<TrashEntry[] | null>(null);
	if (entries) lastEntries.current = entries;
	if (trash) lastTrash.current = trash;
	const isMissing = isTrash ? !trash : !entries;
	const shownEntries = entries ?? (isSlow ? null : lastEntries.current);
	const shownTrash = trash ?? (isSlow ? null : lastTrash.current);

	useEffect(() => {
		setIsSlow(false);
		if (!isMissing) return;
		const timer = setTimeout(() => setIsSlow(true), SLOW_LOADING_MS);
		return () => clearTimeout(timer);
	}, [volume, path, isTrash, isMissing]);

	useEffect(() => {
		if (!volume) return;
		let isActive = true;
		setError(null);
		const request = isTrash ? filesApi.trash(volume).then(items => isActive && setTrash(items)) : filesApi.list(volume, path).then(items => isActive && setEntries(items));
		void request.catch(caught => isActive && setError(errorMessage(caught)));
		return () => {
			isActive = false;
		}
	}, [volume, path, isTrash, reloads]);

	useEffect(() => {
		setSelected([]);
		anchorRef.current = null;
		setQuery("");
	}, [volume, path, isTrash]);

	useEffect(() => {
		if (naming) nameRef.current?.focus();
	}, [naming]);

	useEffect(() => {
		if (!opening || !entries) return;
		const found = entries.find(entry => entry.path === opening);
		if (found) {
			setSelected([found.path]);
			anchorRef.current = found.path;
			if (found.kind === "file") setViewing(found);
		}
		setParams(current => {
			const next = new URLSearchParams(current);
			next.delete("open");
			return next;
		}, { replace: true });
	}, [opening, entries]);

	const open = (next: { volume?: string; path?: string; isTrash?: boolean }) => {
		setParams({
			volume: next.volume ?? volume,
			...(next.path ? { path: next.path } : {}),
			...(next.isTrash ? { view: "trash" } : {})
		});
	}

	const openEntry = (entry: FileEntry) => {
		if (entry.kind === "folder") open({ path: entry.path });
		else setViewing(entry);
	}

	const reload = () => {
		setReloads(current => current + 1);
		void filesApi.volumes().then(setVolumes).catch(() => undefined);
	}

	const uploadDropped = async (entries: FileSystemEntry[] | null, fallback: File[], folder: string) => {
		setError(null);
		setIsUploading(true);
		try {
			const dropped = await readDropped(entries, fallback);
			for (const created of dropped.folders) {
				await filesApi.createFolder(volume, joinPath(folder, created)).catch(caught => {
					if (toApiError(caught).code !== "file-exists") throw caught;
				});
			}
			for (const [index, item] of dropped.files.entries()) {
				setUploadProgress({ done: index, total: dropped.files.length, name: item.file.name });
				await filesApi.uploadDropped(volume, joinPath(folder, item.folder), item.file);
			}
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setUploadProgress(null);
			setIsUploading(false);
			reload();
		}
	}

	const move = async (moved: FileEntry[], folder: string) => {
		if (!moved.every(entry => canMove(entry, folder))) return;
		setError(null);
		try {
			for (const entry of moved) await filesApi.rename(volume, entry.path, joinPath(folder, entry.name));
			setSelected([]);
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			reload();
		}
	}

	const dragProps = (entry: FileEntry) => ({
		draggable: true,
		onDragStart: (event: React.DragEvent) => {
			draggedRef.current = selected.includes(entry.path) ? shown.filter(item => selected.includes(item.path)) : [entry];
			event.dataTransfer.effectAllowed = "move";
			event.dataTransfer.setData("text/plain", entry.name);
		},
		onDragEnd: () => {
			draggedRef.current = null;
			setDropTarget(null);
		}
	});

	const dropProps = (folder: string) => ({
		onDragOver: (event: React.DragEvent) => {
			const dragged = draggedRef.current;
			if (!dragged && !event.dataTransfer.types.includes("Files")) return;
			if (dragged && !dragged.every(entry => canMove(entry, folder))) return;
			event.preventDefault();
			event.stopPropagation();
			event.dataTransfer.dropEffect = dragged ? "move" : "copy";
			setDropTarget(folder);
		},
		onDragLeave: (event: React.DragEvent) => {
			if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
			setDropTarget(current => (current === folder ? null : current));
		},
		onDrop: (event: React.DragEvent) => {
			event.preventDefault();
			event.stopPropagation();
			setDropTarget(null);
			const dragged = draggedRef.current;
			draggedRef.current = null;
			if (dragged) void move(dragged, folder);
			else void uploadDropped(droppedEntries(event.dataTransfer), [...event.dataTransfer.files], folder);
		}
	});
	const needle = query.trim().toLowerCase();
	const shown = (shownEntries ?? []).filter(entry => entry.name.toLowerCase().includes(needle)).sort((first, second) => (
		first.kind === second.kind ? first.name.localeCompare(second.name, i18n.language) : first.kind === "folder" ? -1 : 1
	));
	const entered = name.trim();
	const isNameValid = !!entered && !/[\\/]/.test(entered) && entered !== "." && entered !== "..";

	const submitName = async () => {
		if (!naming || !isNameValid || isNaming) return;
		setIsNaming(true);
		setNameError(null);
		try {
			const target = path ? `${path}/${entered}` : entered;
			if (naming.mode === "folder") await filesApi.createFolder(volume, target);
			else if (target !== naming.entry.path) await filesApi.rename(volume, naming.entry.path, target);
			setNaming(null);
			setSelected([target]);
			reload();
		} catch (caught) {
			setNameError(errorMessage(caught));
		} finally {
			setIsNaming(false);
		}
	}

	const download = async (entry: FileEntry) => {
		setIsDownloading(true);
		setError(null);
		try {
			await filesApi.download(volume, entry.path, t("files.download-title"));
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsDownloading(false);
		}
	}

	const downloadMany = async (picked: FileEntry[]) => {
		const files = picked.filter(entry => entry.kind === "file");
		if (files.length === 0) return;
		if (files.length === 1) return download(files[0]);
		setIsDownloading(true);
		setError(null);
		try {
			await filesApi.downloadMany(volume, files.map(entry => entry.path), t("files.selection.download-title"));
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsDownloading(false);
		}
	}

	const removeMany = async (picked: FileEntry[]) => {
		setIsRemoving(true);
		setError(null);
		try {
			for (const entry of picked) await filesApi.remove(volume, entry.path);
			setSelected([]);
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsRemoving(false);
			reload();
		}
	}

	const picked = shown.filter(entry => selected.includes(entry.path));
	const pickedFiles = picked.filter(entry => entry.kind === "file");

	useEffect(() => {
		if (isTrash) return;
		const onKeyDown = (event: KeyboardEvent) => {
			const target = event.target;
			if ((target instanceof Element && target.closest("input, textarea, [contenteditable=true]")) || document.querySelector("[data-modal-overlay]")) return;
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
				event.preventDefault();
				setSelected(shown.map(entry => entry.path));
			}
			if (event.key === "Escape") setSelected([]);
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isTrash, shown]);

	const select = (entry: FileEntry, mode: SelectMode) => {
		const anchor = anchorRef.current;
		if (mode === "range" && anchor) {
			const from = shown.findIndex(item => item.path === anchor);
			const to = shown.findIndex(item => item.path === entry.path);
			if (from >= 0 && to >= 0) {
				setSelected(shown.slice(Math.min(from, to), Math.max(from, to) + 1).map(item => item.path));
				return;
			}
		}
		anchorRef.current = entry.path;
		if (mode === "toggle") setSelected(current => (current.includes(entry.path) ? current.filter(item => item !== entry.path) : [...current, entry.path]));
		else setSelected([entry.path]);
	}

	const pickAndUpload = async () => {
		const picked = await dialogApi.pickFiles(t("files.upload-title")).catch(() => []);
		await upload(picked);
	}

	const upload = async (files: FileList | FileUpload[] | null) => {
		if (!files || files.length === 0) return;
		setIsUploading(true);
		setError(null);
		try {
			await filesApi.upload(volume, path, [...files].map(file => ({
				name: file.name,
				sizeBytes: "sizeBytes" in file ? file.sizeBytes : file.size,
				path: "path" in file && typeof file.path === "string" ? file.path : undefined
			})));
			reload();
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsUploading(false);
		}
	}

	const createShare = async () => {
		if (!sharing) return;
		setIsSharing(true);
		try {
			setShare(await filesApi.share(volume, sharing.path, Number(shareDays)));
			setOpenShares(count => count + 1);
		} finally {
			setIsSharing(false);
		}
	}

	const restore = async (item: TrashEntry) => {
		setRestoring(item.id);
		setError(null);
		try {
			await filesApi.restore(item.id);
			reload();
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setRestoring(null);
		}
	}

	const emptyTrash = async () => {
		setIsEmptying(true);
		try {
			await filesApi.emptyTrash(volume);
			setIsConfirmingEmpty(false);
			reload();
		} finally {
			setIsEmptying(false);
		}
	}

	const startCast = (entry: FileEntry) => {
		setCasting(entry);
		setCastError(null);
		setCastDevices(null);
		void devicesApi.list().then(setCastDevices).catch(caught => {
			setCastDevices([]);
			setCastError(errorMessage(caught));
		});
	}

	const cast = async (device: Device) => {
		if (!casting) return;
		setCastingTo(device.name);
		setCastError(null);
		try {
			await devicesApi.control(device.name, "play", { volume, path: casting.path, title: casting.name });
			setCasting(null);
			setRemote(device);
		} catch (caught) {
			setCastError(errorMessage(caught));
		} finally {
			setCastingTo(null);
		}
	}

	const startShare = (entry: FileEntry) => {
		setShare(null);
		setIsCopied(false);
		setOpenShares(0);
		setSharing(entry);
		void filesApi.shareCount(volume, entry.path).then(({ count }) => setOpenShares(count)).catch(() => undefined);
	}

	const closeShares = async () => {
		if (!sharing) return;
		setIsClosingShares(true);
		try {
			await filesApi.closeShares(volume, sharing.path);
			setOpenShares(0);
			setShare(null);
		} finally {
			setIsClosingShares(false);
		}
	}

	const startRename = (entry: FileEntry) => {
		setNameError(null);
		setName(entry.name);
		setNaming({ mode: "rename", entry });
	}

	return (
		<main>
			<div className={filesStyles.files__hello}>
				<h1>{t("files.title")}</h1>
				<p>{t("files.subtitle")}</p>
			</div>
			<RevealWidget isOpen={status === "error" && !volumes}>
				<NoticeWidget
					tone="warning"
					action={(
						<ButtonWidget
							variant="secondary"
							size="small"
							borderRadius="12px"
							text={t("common.retry")}
							onClick={() => void load().catch(() => undefined)}
						/>
					)}
				>
					{t("files.failed")}
				</NoticeWidget>
			</RevealWidget>
			<SkeletonRevealWidget
				ready={isRevealed && !!volumes}
				skeleton={status === "error" ? null : <Files.Skeleton />}
			>
				{volumes && volumes.length === 0 && (
					<CardWidget title={t("files.no-volumes.title")}>
						<StyledTextWidget
							size="s14"
							weight="w400"
							className={filesStyles.files__note}
						>
							{t("files.no-volumes.text")}
						</StyledTextWidget>
						<div className={filesStyles.files__actions}>
							<ButtonWidget
								variant="primary"
								borderRadius="12px"
								text={t("files.no-volumes.projects")}
								onClick={() => navigate("/projects")}
							/>
							<ButtonWidget
								variant="secondary"
								borderRadius="12px"
								text={t("files.no-volumes.storage")}
								onClick={() => navigate("/storage")}
							/>
						</div>
					</CardWidget>
				)}
				{volumes && volumes.length > 0 && (
					<div className={filesStyles.files__grid}>
						<Files.Places
							volumes={volumes}
							volume={volume}
							isTrash={isTrash}
							onOpen={(opened, trashOpened) => open({ volume: opened, isTrash: trashOpened })}
						/>
						<CardWidget>
							{isTrash ? (
								<div className={filesStyles.toolbar}>
									<StyledTextWidget
										as="h2"
										size="s16"
										weight="w600"
										className={filesStyles.toolbar__title}
									>
										{t("files.trash.heading", { volume })}
									</StyledTextWidget>
									<ButtonWidget
										variant="secondary"
										size="small"
										borderRadius="12px"
										text={t("files.trash.empty")}
										isDisabled={!trash || trash.length === 0}
										onClick={() => setIsConfirmingEmpty(true)}
									/>
								</div>
							) : (
								<div className={filesStyles.toolbar}>
									<Files.Breadcrumbs
										volume={volume}
										path={path}
										dropTarget={dropTarget}
										dropProps={dropProps}
										onOpen={opened => open({ path: opened })}
									/>
									<InputSearchWidget
										borderRadius="12px"
										size="compact"
										value={query}
										placeholder={t("files.search")}
										clearLabel={t("files.search-clear")}
										className={filesStyles.toolbar__search}
										onChange={setQuery}
									/>
									<ButtonWidget
										variant="secondary"
										size="small"
										borderRadius="12px"
										icon={PlusIcon}
										text={t("files.new-folder")}
										onClick={() => {
											setNameError(null);
											setName("");
											setNaming({ mode: "folder" });
										}}
									/>
									<ButtonWidget
										variant="primary"
										size="small"
										borderRadius="12px"
										text={t("files.upload")}
										isLoading={isUploading}
										onClick={() => (dialogApi.isAvailable() ? void pickAndUpload() : uploadRef.current?.click())}
									/>
									<input
										ref={uploadRef}
										hidden
										multiple
										type="file"
										onChange={event => {
											void upload(event.target.files);
											event.target.value = "";
										}}
									/>
								</div>
							)}
							<RevealWidget isOpen={!!error}>
								<div className={filesStyles.error}>
									<NoticeWidget>{error}</NoticeWidget>
								</div>
							</RevealWidget>
							<RevealWidget isOpen={!isTrash && picked.length > 1}>
								<div className={filesStyles.selection}>
									<StyledTextWidget
										size="s14"
										weight="w600"
									>
										{t("files.selection.count", { count: picked.length })}
									</StyledTextWidget>
									<StyledTextWidget
										size="s12"
										weight="w400"
										className={filesStyles.text}
									>
										{formatBytes(picked.reduce((sum, entry) => sum + entry.sizeBytes, 0), i18n.language)}
									</StyledTextWidget>
									<span className={filesStyles.selection__actions}>
										{pickedFiles.length > 0 && (
											<ButtonWidget
												variant="secondary"
												size="small"
												borderRadius="12px"
												text={t("files.selection.download", { count: pickedFiles.length })}
												isLoading={isDownloading}
												onClick={() => void downloadMany(pickedFiles)}
											/>
										)}
										<ButtonWidget
											variant="secondary"
											size="small"
											borderRadius="12px"
											text={t("files.selection.remove", { count: picked.length })}
											isLoading={isRemoving}
											onClick={() => void removeMany(picked)}
										/>
										<ButtonWidget
											variant="tertiary"
											size="small"
											borderRadius="12px"
											text={t("files.selection.clear")}
											shortcut={CLEAR_SELECTION_SHORTCUT}
											onClick={() => setSelected([])}
										/>
									</span>
								</div>
							</RevealWidget>
							<RevealWidget isOpen={!!uploadProgress}>
								<div className={filesStyles.error}>
									<NoticeWidget tone="neutral">{uploadProgress && t("files.drop.progress", { done: uploadProgress.done + 1, total: uploadProgress.total, name: uploadProgress.name })}</NoticeWidget>
								</div>
							</RevealWidget>
							<div
								className={clsx(
									filesStyles.dropzone,
									{
										[filesStyles["dropzone--active"]]: !isTrash && dropTarget === path
									}
								)}
								{...(isTrash ? {} : dropProps(path))}
							>
								<CrossfadeWidget swapKey={`${volume}:${path}:${isTrash ? "trash" : "files"}:${(isTrash ? !shownTrash : !shownEntries) ? "loading" : (isTrash ? shownTrash?.length : shown.length) ? "list" : "empty"}`}>
									{(isTrash ? !shownTrash : !shownEntries) && !error && <Files.Rows isTrash={isTrash} />}
									{isTrash && shownTrash && (shownTrash.length > 0 ? (
										<Files.Trash
											items={shownTrash}
											busy={restoring}
											onRestore={item => void restore(item)}
										/>
									) : (
										<StyledTextWidget
											size="s14"
											weight="w400"
											className={filesStyles.empty}
										>
											{t("files.trash.none")}
										</StyledTextWidget>
									))}
									{!isTrash && shownEntries && (shown.length > 0 ? (
										<Files.List
											entries={shown}
											dropTarget={dropTarget}
											dragProps={dragProps}
											dropProps={dropProps}
											selected={selected}
											onSelect={select}
											onOpen={openEntry}
											onDownload={picked => void downloadMany(picked)}
											onShare={startShare}
											onCast={startCast}
											onRename={startRename}
											onRemove={picked => void removeMany(picked)}
										/>
									) : (
										<StyledTextWidget
											size="s14"
											weight="w400"
											className={filesStyles.empty}
										>
											{t(needle ? "files.list.not-found" : "files.list.empty")}
										</StyledTextWidget>
									))}
								</CrossfadeWidget>
								{!isTrash && dropTarget === path && <span className={filesStyles.dropzone__hint}>{t("files.drop.hint")}</span>}
							</div>
							<RevealWidget isOpen={isTrash}>
								<StyledTextWidget
									size="s12"
									weight="w400"
									className={filesStyles.note}
								>
									{t("files.trash.note")}
								</StyledTextWidget>
							</RevealWidget>
						</CardWidget>
					</div>
				)}
			</SkeletonRevealWidget>
			<PopupWidget
				isOpen={!!naming}
				title={t(naming?.mode === "rename" ? "files.rename.title" : "files.folder.title")}
				subtitle={naming?.mode === "rename" ? naming.entry.name : undefined}
				closeLabel={t("files.close")}
				footer={(
					<>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							text={t("files.cancel")}
							onClick={() => setNaming(null)}
						/>
						<ButtonWidget
							variant="primary"
							borderRadius="12px"
							type="submit"
							form="files-name-form"
							text={t(naming?.mode === "rename" ? "files.rename.submit" : "files.folder.submit")}
							isLoading={isNaming}
							isDisabled={!isNameValid}
						/>
					</>
				)}
				onClose={() => setNaming(null)}
			>
				{naming && (
					<form
						id="files-name-form"
						className={filesStyles.popup__form}
						onSubmit={event => {
							event.preventDefault();
							void submitName();
						}}
					>
						<InputFloatingWidget
							ref={nameRef}
							type="text"
							name="name"
							placeholder={t("files.name")}
							value={name}
							isError={!!entered && !isNameValid}
							errorMessage={entered && !isNameValid ? t("files.name-invalid") : undefined}
							onChange={event => {
								setNameError(null);
								setName(event.target.value);
							}}
						/>
						<RevealWidget isOpen={!!nameError}>
							<NoticeWidget>{nameError}</NoticeWidget>
						</RevealWidget>
					</form>
				)}
			</PopupWidget>
			<PopupWidget
				isOpen={!!sharing}
				title={t("files.share.title")}
				subtitle={sharing?.name}
				closeLabel={t("files.close")}
				footer={share ? (
					<>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							text={t("files.share.done")}
							onClick={() => setSharing(null)}
						/>
						<ButtonWidget
							variant="primary"
							borderRadius="12px"
							text={t(isCopied ? "files.share.copied" : "files.share.copy")}
							onClick={() => void navigator.clipboard.writeText(share.url).then(() => setIsCopied(true)).catch(() => undefined)}
						/>
					</>
				) : (
					<>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							text={t("files.cancel")}
							onClick={() => setSharing(null)}
						/>
						<ButtonWidget
							variant="primary"
							borderRadius="12px"
							text={t("files.share.create")}
							isLoading={isSharing}
							onClick={() => void createShare().catch(() => undefined)}
						/>
					</>
				)}
				onClose={() => setSharing(null)}
			>
				{sharing && (
					<div className={filesStyles.popup__form}>
						<RevealWidget isOpen={!!share}>
							<div className={filesStyles.share__group}>
								<pre
									data-selectable
									className={filesStyles.share__url}
								>
									{share?.url}
								</pre>
								<StyledTextWidget
									size="s12"
									weight="w400"
									className={filesStyles.text}
								>
									{t("files.share.expires", { time: t("files.share.days-value", { count: Number(shareDays) }) })}
								</StyledTextWidget>
							</div>
						</RevealWidget>
						<RevealWidget isOpen={!share}>
							<div className={filesStyles.share__group}>
								<SelectOptionWidget
									label={t("files.share.days")}
									options={SHARE_DAYS.map(value => ({ value, label: t("files.share.days-value", { count: Number(value) }) }))}
									value={shareDays}
									onChange={setShareDays}
								/>
								<StyledTextWidget
									size="s12"
									weight="w400"
									className={filesStyles.text}
								>
									{t("files.share.hint")}
								</StyledTextWidget>
							</div>
						</RevealWidget>
						<RevealWidget isOpen={openShares > 0}>
							<div className={filesStyles.share__open}>
								<StyledTextWidget
									size="s12"
									weight="w500"
									className={filesStyles.text}
								>
									{t("files.share.open", { count: openShares })}
								</StyledTextWidget>
								<ButtonWidget
									variant="secondary"
									borderRadius="12px"
									text={t("files.share.close-all")}
									isLoading={isClosingShares}
									onClick={() => void closeShares().catch(() => undefined)}
								/>
							</div>
						</RevealWidget>
					</div>
				)}
			</PopupWidget>
			<PopupWidget
				isOpen={isConfirmingEmpty}
				title={t("files.trash.confirm-title")}
				subtitle={volume}
				closeLabel={t("files.close")}
				tone="danger"
				footer={(
					<>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							text={t("files.cancel")}
							onClick={() => setIsConfirmingEmpty(false)}
						/>
						<ButtonWidget
							variant="danger"
							borderRadius="12px"
							text={t("files.trash.empty")}
							isLoading={isEmptying}
							onClick={() => void emptyTrash().catch(() => undefined)}
						/>
					</>
				)}
				onClose={() => setIsConfirmingEmpty(false)}
			>
				<StyledTextWidget
					size="s14"
					weight="w400"
					className={filesStyles.text}
				>
					{t("files.trash.confirm-text", { count: trash?.length ?? 0 })}
				</StyledTextWidget>
			</PopupWidget>
			<PopupWidget
				isOpen={!!casting}
				title={t("files.cast.title")}
				subtitle={casting?.name}
				closeLabel={t("files.close")}
				onClose={() => setCasting(null)}
			>
				<div className={filesStyles.cast}>
					{castDevices === null && (
						<StyledTextWidget
							size="s14"
							weight="w400"
							className={filesStyles.text}
						>
							{t("files.cast.loading")}
						</StyledTextWidget>
					)}
					{castDevices && castDevices.length === 0 && !castError && (
						<StyledTextWidget
							size="s14"
							weight="w400"
							className={filesStyles.text}
						>
							{t("files.cast.empty")}
						</StyledTextWidget>
					)}
					{castDevices?.map(device => (
						<button
							key={device.name}
							type="button"
							disabled={!device.isOnline || castingTo !== null}
							className={filesStyles.cast__device}
							onClick={() => void cast(device)}
						>
							<span className={filesStyles.cast__name}>{device.name}</span>
							<span className={filesStyles.text}>
								{castingTo === device.name ? t("files.cast.starting") : [device.title, device.isOnline ? device.model : t("devices.states.offline")].join(" · ")}
							</span>
						</button>
					))}
					{castError && <NoticeWidget tone="danger">{castError}</NoticeWidget>}
				</div>
			</PopupWidget>
			<Remote
				device={remote}
				onClose={() => setRemote(null)}
			/>
			<FileViewerPopup
				volume={volume}
				entry={viewing}
				siblings={shown}
				isDownloading={isDownloading}
				onDownload={entry => void download(entry)}
				onShare={startShare}
				onNavigate={setViewing}
				onClose={() => setViewing(null)}
			/>
		</main>
	);
}