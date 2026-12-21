import clsx from "clsx";
import React, { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import { ArrowDown2Icon, PaperPlusIcon, UploadIcon } from "@/assets/icons/iconly/bold";
import { FIND_FILE_SHORTCUT } from "@/constants/shortcut.constant";
import { CloseIcon, FolderPlusIcon, LoupeIcon } from "@/assets/icons/custom";
import { isStringList, useStoredState } from "@/hooks/stored-state.use";
import editorStyles from "./editor.module.scss";
import { useLeavingList } from "@/hooks/leaving-list.use";
import { useRealtimeEvent } from "@/hooks/realtime/realtime-event.use";
import { aiApi } from "@/api/ai.api";
import { terminalApi } from "@/api/terminal.api";
import { AiConnection, AiConnectionKind, AiProvider, AiMessage } from "@/interfaces/ai.interface";
import { DropdownMenuHandle } from "@/interfaces/base-widgets.interface";
import { ProjectFile, ProjectFileChange, ProjectLog } from "@/interfaces/projects.interface";
import { SdkDoc } from "@/interfaces/sdk.interface";
import { TerminalLine, TerminalOutput } from "@/interfaces/terminal.interface";
import { diffOfTab } from "@/routes/editor/editor-diff.part";
import {
	ButtonWidget, CrossfadeWidget, DropdownMenuWidget, InputSearchWidget, InputSimpleWidget, LoaderSpinnerWidget, NoticeWidget, RevealWidget, SecretFieldWidget, SegmentedControlWidget, SkeletonLineWidget, SkeletonRowsWidget, SkeletonWidget,
	StyledTextWidget, TagWidget, TextAreaWidget, ToggleSwitchWidget, TooltipWidget
} from "@/widget";
import { errorMessage } from "@/utils/api-error.util";
import { fileIconOf } from "@/utils/files/file-icon.util";
import { formatBytes, pickLocalized } from "@/utils/format.util";
import { FILE_LIMIT_BYTES, fileFromBytes, fileRows, languageOf, pathProblem, requiredFilesOf, safeFileName, sdkDocGroups } from "@/utils/code/project-code.util";

const FileIcon: React.FC<{ path: string; kind: "file" | "folder" }> = ({ path, kind }) => {
	const Icon = fileIconOf(path, kind);

	return (
		<Icon
			size={16}
			className={editorStyles.file__icon}
		/>
	);
}

FileIcon.displayName = "Editor.FileIcon";

type FileTarget = { kind: "root" | "folder" | "file"; path: string }
type FileEntry = { mode: "create" | "rename"; kind: "file" | "folder"; folder: string; from: string; name: string }
type DraggedFile = { kind: "file" | "folder"; path: string }

const DROP_REACH_PX = 12;

const folderOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "");

const Files: React.FC<{
	files: ProjectFile[];
	active: string;
	changed: string[];
	onOpen: (path: string) => void;
	onAdd: (path: string) => void;
	onUpload: (files: ProjectFile[]) => void;
	onRename: (renames: [string, string][]) => void;
	onDelete: (paths: string[]) => void;
	onSearch: () => void;
	storageKey: string;
}> = ({ files, active, changed, onOpen, onAdd, onUpload, onRename, onDelete, onSearch, storageKey }) => {
	const { t, i18n } = useTranslation();
	const menuRef = useRef<DropdownMenuHandle>(null);
	const uploadRef = useRef<HTMLInputElement>(null);
	const uploadFolderRef = useRef("");
	const draggedRef = useRef<DraggedFile | null>(null);
	const [dropFolder, setDropFolder] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [closed, setClosed] = useStoredState<string[]>(`${storageKey}.closed`, [], isStringList);
	const [folders, setFolders] = useState<string[]>([]);
	const [target, setTarget] = useState<FileTarget>({ kind: "root", path: "" });
	const [entry, setEntry] = useState<FileEntry | null>(null);
	const paths = [...files.map(file => file.path), ...folders.map(folder => `${folder}/`)];
	const rows = fileRows(paths, closed);
	const shownRows = new Set(rows.map(row => `${row.kind}:${row.path}`));
	const rowEntries = useLeavingList(fileRows(paths, []), row => `${row.kind}:${row.path}`);
	const entered = entry ? `${entry.folder}${entry.name.trim().replace(/\/+$/, "")}` : "";
	const problem = entry?.name.trim() && entered !== entry.from ? pathProblem(entered, paths) : null;
	const activeFolder = active.includes("/") ? active.slice(0, active.lastIndexOf("/") + 1) : "";
	const inside = (folder: string) => files.map(file => file.path).filter(path => path.startsWith(`${folder}/`));
	const required = requiredFilesOf(files);
	const isLockedPath = (kind: "file" | "folder", path: string) => (kind === "file" ? required.includes(path) : inside(path).some(item => required.includes(item)));
	const isLocked = target.kind !== "root" && isLockedPath(target.kind, target.path);

	useEffect(() => {
		if (!notice) return;
		const timer = setTimeout(() => setNotice(null), 6000);
		return () => clearTimeout(timer);
	}, [notice]);

	const openFolder = (folder: string) => setClosed(current => current.filter(item => !folder.startsWith(`${item}/`)));

	const renameFolder = (from: string, to: string) => {
		setFolders(current => current.map(folder => (folder === from || folder.startsWith(`${from}/`) ? `${to}${folder.slice(from.length)}` : folder)));
		if (inside(from).length === 0) setFolders(current => (current.includes(to) ? current : [...current, to]));
		onRename(inside(from).map(path => [path, `${to}${path.slice(from.length)}`]));
	}

	const move = (dragged: DraggedFile, folder: string) => {
		const name = dragged.path.slice(dragged.path.lastIndexOf("/") + 1);
		const to = `${folder}${name}`;
		if (to === dragged.path || (dragged.kind === "folder" && folder.startsWith(`${dragged.path}/`))) return;
		if (pathProblem(to, paths)) {
			setNotice(t("editor.move-exists", { name }));
			return;
		}
		openFolder(folder);
		if (dragged.kind === "file") onRename([[dragged.path, to]]);
		else renameFolder(dragged.path, to);
	}

	const upload = async (list: File[], folder: string) => {
		setNotice(null);
		const large = list.filter(item => item.size > FILE_LIMIT_BYTES);
		const read = await Promise.all(list.filter(item => item.size <= FILE_LIMIT_BYTES).map(async item => fileFromBytes(`${folder}${safeFileName(item.name)}`, new Uint8Array(await item.arrayBuffer()))));
		if (read.length > 0) {
			openFolder(folder);
			onUpload(read);
		}
		if (large.length > 0) setNotice(t("editor.upload-too-large", { names: large.map(item => item.name).join(", "), limit: formatBytes(FILE_LIMIT_BYTES, i18n.language) }));
	}

	const pickFiles = (folder: string) => {
		uploadFolderRef.current = folder;
		uploadRef.current?.click();
	}

	const folderAt = (nav: HTMLElement, y: number): string => {
		let nearest: { folder: string; distance: number } | null = null;
		for (const row of nav.querySelectorAll<HTMLElement>("[data-drop]")) {
			if (row.closest("[inert]")) continue;
			const rect = row.getBoundingClientRect();
			const distance = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
			if (!nearest || distance < nearest.distance) nearest = { folder: row.dataset.drop ?? "", distance }
		}
		return nearest && nearest.distance <= DROP_REACH_PX ? nearest.folder : "";
	}

	const dropProps = {
		onDragOver: (event: React.DragEvent<HTMLElement>) => {
			if (!draggedRef.current && !event.dataTransfer.types.includes("Files")) return;
			event.preventDefault();
			event.dataTransfer.dropEffect = draggedRef.current ? "move" : "copy";
			setDropFolder(folderAt(event.currentTarget, event.clientY));
		},
		onDrop: (event: React.DragEvent<HTMLElement>) => {
			event.preventDefault();
			const folder = folderAt(event.currentTarget, event.clientY);
			setDropFolder(null);
			const dragged = draggedRef.current;
			draggedRef.current = null;
			if (dragged) move(dragged, folder);
			else void upload([...event.dataTransfer.files], folder);
		}
	}

	const dragProps = (dragged: DraggedFile) => ({
		draggable: !isLockedPath(dragged.kind, dragged.path) && !entry,
		onDragStart: (event: React.DragEvent) => {
			draggedRef.current = dragged;
			event.dataTransfer.effectAllowed = "move";
			event.dataTransfer.setData("text/plain", dragged.path);
		},
		onDragEnd: () => {
			draggedRef.current = null;
			setDropFolder(null);
		}
	});

	const create = (kind: "file" | "folder", folder: string) => {
		setClosed(current => current.filter(item => !folder.startsWith(`${item}/`)));
		setEntry({ mode: "create", kind, folder, from: "", name: "" });
	}

	const finish = () => {
		if (!entry) return;
		setEntry(null);
		if (!entry.name.trim() || problem || entered === entry.from) return;
		if (entry.mode === "create") {
			if (entry.kind === "file") onAdd(entered);
			else setFolders(current => [...current, entered]);
			return;
		}
		if (entry.kind === "file") {
			onRename([[entry.from, entered]]);
			return;
		}
		renameFolder(entry.from, entered);
	}

	const remove = () => {
		if (target.kind === "file") {
			onDelete([target.path]);
			return;
		}
		setFolders(current => current.filter(folder => folder !== target.path && !folder.startsWith(`${target.path}/`)));
		onDelete(inside(target.path));
	}

	const openMenu = (event: React.MouseEvent, opened: FileTarget) => {
		event.preventDefault();
		event.stopPropagation();
		flushSync(() => setTarget(opened));
		menuRef.current?.openAt(event.clientX, event.clientY);
	}

	const menuFolder = target.kind === "folder" ? `${target.path}/` : target.kind === "file" && target.path.includes("/") ? target.path.slice(0, target.path.lastIndexOf("/") + 1) : "";
	const lockedHint = isLocked ? t(target.kind === "file" ? "editor.protected" : "editor.protected-folder") : undefined;

	const field = entry && (
		<div
			key="entry"
			className={editorStyles.file__creating}
		>
			<div
				className={clsx(
					editorStyles.file__field,
					{
						[editorStyles["file__field--error"]]: !!problem
					}
				)}
				style={{ marginLeft: `calc(${entry.folder.split("/").length - 1} * var(--spacing-large))` }}
			>
				<span className={editorStyles.file__chevron} />
				<FileIcon
					path={entry.name}
					kind={entry.kind === "file" ? "file" : "folder"}
				/>
				<input
					ref={element => element?.focus()}
					data-owns-escape
					type="text"
					spellCheck={false}
					aria-label={t(entry.mode === "rename" ? "editor.menu.rename" : `editor.new-${entry.kind}`)}
					aria-invalid={!!problem}
					value={entry.name}
					onChange={event => setEntry({ ...entry, name: event.target.value })}
					onBlur={finish}
					onKeyDown={event => {
						if (event.key === "Enter" && !problem) finish();
						if (event.key === "Escape") setEntry(null);
					}}
				/>
			</div>
			<RevealWidget isOpen={!!problem}>
				<StyledTextWidget
					size="s12"
					weight="w400"
					className={editorStyles.file__problem}
				>
					{problem ? t(`editor.path-errors.${problem}`) : null}
				</StyledTextWidget>
			</RevealWidget>
		</div>
	);

	return (
		<nav
			aria-label={t("editor.files")}
			className={clsx(
				editorStyles.files,
				{
					[editorStyles["files--drop"]]: dropFolder === ""
				}
			)}
			onContextMenu={event => openMenu(event, { kind: "root", path: "" })}
			onDragLeave={event => {
				if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropFolder(null);
			}}
			{...dropProps}
		>
			<input
				ref={uploadRef}
				type="file"
				multiple
				hidden
				onChange={event => {
					const picked = [...(event.target.files ?? [])];
					event.target.value = "";
					void upload(picked, uploadFolderRef.current);
				}}
			/>
			<div className={editorStyles.files__header}>
				<StyledTextWidget
					size="s12"
					weight="w500"
					className={editorStyles.panel__title}
				>
					{t("editor.files")}
				</StyledTextWidget>
				<TooltipWidget
					text={t("editor.search")}
					shortcut={FIND_FILE_SHORTCUT}
				>
					<button
						type="button"
						aria-label={t("editor.search")}
						className={editorStyles.files__action}
						onClick={onSearch}
					>
						<LoupeIcon size={14} />
					</button>
				</TooltipWidget>
				<TooltipWidget text={t("editor.new-file")}>
					<button
						type="button"
						aria-label={t("editor.new-file")}
						className={editorStyles.files__action}
						onClick={() => create("file", activeFolder)}
					>
						<PaperPlusIcon size={14} />
					</button>
				</TooltipWidget>
				<TooltipWidget text={t("editor.new-folder")}>
					<button
						type="button"
						aria-label={t("editor.new-folder")}
						className={editorStyles.files__action}
						onClick={() => create("folder", activeFolder)}
					>
						<FolderPlusIcon size={14} />
					</button>
				</TooltipWidget>
				<TooltipWidget text={t("editor.upload")}>
					<button
						type="button"
						aria-label={t("editor.upload")}
						className={editorStyles.files__action}
						onClick={() => pickFiles(activeFolder)}
					>
						<UploadIcon size={14} />
					</button>
				</TooltipWidget>
			</div>
			<RevealWidget isOpen={!!notice}>
				<NoticeWidget>{notice}</NoticeWidget>
			</RevealWidget>
			<RevealWidget isOpen={entry?.mode === "create" && entry.folder === ""}>
				{entry?.mode === "create" && entry.folder === "" ? field : null}
			</RevealWidget>
			<TooltipWidget
				text=""
				anchorSelector="[data-file-tip]"
				textOf={anchor => anchor.dataset.fileTip ?? ""}
				className={editorStyles.files__rows}
			>
				{rowEntries.map(({ item: row, key, isPresent, isNew }) => {
					const indent = { paddingLeft: `calc(var(--spacing-small) + ${row.depth} * var(--spacing-large))` }
					const isShown = isPresent && shownRows.has(key);
					if (entry?.mode === "rename" && entry.from === row.path) return <React.Fragment key={key}>{field}</React.Fragment>;
					if (row.kind === "folder") {
						const isClosed = closed.includes(row.path);
						const isCreatingHere = entry?.mode === "create" && entry.folder === `${row.path}/`;
						return (
							<React.Fragment key={key}>
								<RevealWidget
									isOpen={isShown}
									isAppearing={isNew}
								>
									<div
										className={clsx(
											editorStyles.file,
											{
												[editorStyles["file--drop"]]: dropFolder === `${row.path}/`
											}
										)}
										onContextMenu={event => openMenu(event, { kind: "folder", path: row.path })}
										data-drop={`${row.path}/`}
									>
										<button
											type="button"
											aria-expanded={!isClosed}
										data-file-tip={row.path}
											{...dragProps({ kind: "folder", path: row.path })}
											className={editorStyles.file__name}
											style={indent}
											onClick={() => setClosed(current => (isClosed ? current.filter(item => item !== row.path) : [...current, row.path]))}
										>
											<ArrowDown2Icon
												size={12}
												className={clsx(
													editorStyles.file__chevron,
													{
														[editorStyles["file__chevron--closed"]]: isClosed
													}
												)}
											/>
											<FileIcon
												path={row.path}
												kind="folder"
											/>
											<span className={editorStyles.file__label}>{row.name}</span>
										</button>
									</div>
								</RevealWidget>
								<RevealWidget isOpen={isCreatingHere}>
									{isCreatingHere ? field : null}
								</RevealWidget>
							</React.Fragment>
						);
					}
					return (
						<RevealWidget
							key={key}
							isOpen={isShown}
							isAppearing={isNew}
						>
							<div
								className={clsx(
									editorStyles.file,
									{
										[editorStyles["file--active"]]: row.path === active,
										[editorStyles["file--changed"]]: changed.includes(row.path)
									}
								)}
								onContextMenu={event => openMenu(event, { kind: "file", path: row.path })}
								data-drop={folderOf(row.path)}
							>
								<button
									type="button"
									aria-current={row.path === active}
									{...dragProps({ kind: "file", path: row.path })}
									data-file-tip={row.path}
									className={editorStyles.file__name}
									style={indent}
									onClick={() => onOpen(row.path)}
								>
									<span className={editorStyles.file__chevron} />
									<FileIcon
										path={row.path}
										kind="file"
									/>
									<span className={editorStyles.file__label}>{row.name}</span>
								</button>
							</div>
						</RevealWidget>
					);
				})}
			</TooltipWidget>
			<DropdownMenuWidget
				ref={menuRef}
				label={t("editor.menu.label")}
				items={[
					{ label: t("editor.new-file"), onClick: () => create("file", menuFolder) },
					{ label: t("editor.new-folder"), onClick: () => create("folder", menuFolder) },
					{ label: t("editor.upload"), onClick: () => pickFiles(menuFolder) },
					...(target.kind === "root" ? [] : [
						{ divider: true as const },
						{
							label: t("editor.menu.rename"),
							disabledHint: lockedHint,
							onClick: () => setEntry({
								mode: "rename",
								kind: target.kind === "file" ? "file" : "folder",
								folder: target.path.includes("/") ? target.path.slice(0, target.path.lastIndexOf("/") + 1) : "",
								from: target.path,
								name: target.path.slice(target.path.lastIndexOf("/") + 1)
							})
						},
						{ label: t("editor.menu.delete"), isDanger: true, disabledHint: lockedHint, onClick: remove }
					])
				]}
			/>
		</nav>
	);
}

Files.displayName = "Editor.Files";

const Tabs: React.FC<{ tabs: string[]; active: string; changed: string[]; onOpen: (path: string) => void; onClose: (path: string) => void }> = ({ tabs, active, changed, onOpen, onClose }) => {
	const { t } = useTranslation();
	const listRef = useRef<HTMLDivElement>(null);
	const tabEntries = useLeavingList(tabs, tab => tab);

	useEffect(() => {
		listRef.current?.querySelector<HTMLElement>("[aria-selected=true]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [active]);

	return (
		<TooltipWidget
			text=""
			anchorSelector="[data-file-tip]"
			textOf={anchor => anchor.dataset.fileTip ?? ""}
			className={editorStyles.tabs__tips}
		>
			<div
				ref={listRef}
				role="tablist"
				aria-label={t("editor.tabs")}
				className={editorStyles.tabs}
				onWheel={event => {
					if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
					event.currentTarget.scrollLeft += event.deltaY;
				}}
			>
				{tabEntries.map(({ item: tab, key, isPresent, isNew }) => {
					const diff = diffOfTab(tab);
					const filePath = diff?.path ?? tab;
					return (
						<RevealWidget
							key={key}
							isOpen={isPresent}
							isAppearing={isNew}
							isHorizontal
						>
							<div
								data-file-tip={diff ? t(diff.ref === "work" ? "editor.diff.tip-work" : "editor.diff.tip-commit", { path: diff.path, hash: diff.ref.slice(0, 7) }) : tab}
								className={clsx(
									editorStyles.tab,
									{
										[editorStyles["tab--active"]]: tab === active,
										[editorStyles["tab--changed"]]: changed.includes(tab),
										[editorStyles["tab--diff"]]: !!diff
									}
								)}
								onAuxClick={event => {
									if (event.button !== 1) return;
									event.preventDefault();
									onClose(tab);
								}}
							>
								<button
									type="button"
									role="tab"
									aria-selected={tab === active}
									className={editorStyles.tab__name}
									onClick={() => onOpen(tab)}
								>
									<FileIcon
										path={filePath}
										kind="file"
									/>
									{filePath.slice(filePath.lastIndexOf("/") + 1)}
									{diff && <span className={editorStyles.tab__ref}>{diff.ref === "work" ? t("editor.diff.work-short") : diff.ref.slice(0, 7)}</span>}
								</button>
								<button
									type="button"
									aria-label={t("editor.close-tab", { name: filePath })}
									className={editorStyles.tab__close}
									onClick={() => onClose(tab)}
								>
									<CloseIcon size={12} />
								</button>
							</div>
						</RevealWidget>
					);
				})}
			</div>
		</TooltipWidget>
	);
}

Tabs.displayName = "Editor.Tabs";

const RUN_ID_LENGTH = 16;

const newRunId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(RUN_ID_LENGTH)), byte => "abcdefghijklmnopqrstuvwxyz0123456789"[byte % 36]).join("");

const Terminal: React.FC<{ project: string; files: ProjectFile[]; isOffline: boolean; onFilesChanged: () => void; onGitUsed: () => void }> = ({ project, files, isOffline, onFilesChanged, onGitUsed }) => {
	const { t } = useTranslation();
	const [lines, setLines] = useState<TerminalLine[]>([]);
	const [command, setCommand] = useState("");
	const [history, setHistory] = useState<string[]>([]);
	const [cursor, setCursor] = useState<number | null>(null);
	const [isRunning, setIsRunning] = useState(false);
	const [partial, setPartial] = useState<string | null>(null);
	const runIdRef = useRef<string | null>(null);
	const linesRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		const list = linesRef.current;
		if (!list) return;
		const isNearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
		if (isNearBottom || lines[lines.length - 1]?.tone === "command") list.scrollTo({ top: list.scrollHeight });
	}, [lines, isRunning]);

	useRealtimeEvent("terminal:output", data => {
		const output = data as TerminalOutput;
		if (output.project !== project || output.runId !== runIdRef.current) return;
		setLines(current => [...current, ...output.lines.map(line => ({ text: line.text, tone: line.stream === "stderr" ? "muted" as const : "plain" as const }))]);
		setPartial(output.partial ?? null);
	});

	const answer = (isEnd = false) => {
		const runId = runIdRef.current;
		if (!runId) return;
		const text = isEnd ? command : `${command}\n`;
		setCommand("");
		void terminalApi.input(project, runId, text, isEnd).catch(() => undefined);
	}

	const stop = () => {
		const runId = runIdRef.current;
		if (runId) void terminalApi.stop(project, runId).catch(() => undefined);
	}

	const run = async () => {
		const entered = command.trim();
		if (!entered || isRunning || isOffline) return;
		setCommand("");
		setCursor(null);
		setHistory(current => (current[current.length - 1] === entered ? current : [...current, entered]));
		if (entered === "clear") {
			setLines([]);
			return;
		}
		const runId = newRunId();
		runIdRef.current = runId;
		setLines(current => [...current, { text: `${project} $ ${entered}`, tone: "command" }]);
		setIsRunning(true);
		try {
			const result = await terminalApi.run(project, runId, entered, files);
			const notes: TerminalLine[] = [];
			if (result.isTruncated) notes.push({ text: t("editor.terminal.truncated"), tone: "muted" });
			if (result.isTimedOut) notes.push({ text: t("editor.terminal.timed-out"), tone: "error" });
			else if (result.isStopped) notes.push({ text: t("editor.terminal.stopped"), tone: "muted" });
			else if (result.exitCode !== 0) notes.push({ text: t("editor.terminal.failed", { code: result.exitCode }), tone: "error" });
			setLines(current => [...current, ...(result.lines ?? []), ...notes]);
			if (result.filesChanged) onFilesChanged();
			else if (/(^|[;&|]\s*)git\b/.test(entered.trim())) onGitUsed();
		} catch (caught) {
			setLines(current => [...current, { text: errorMessage(caught), tone: "error" }]);
		} finally {
			runIdRef.current = null;
			setPartial(null);
			setIsRunning(false);
			inputRef.current?.focus();
		}
	}

	const recall = (step: number) => {
		if (history.length === 0) return;
		const next = Math.min(Math.max((cursor ?? history.length) + step, 0), history.length);
		setCursor(next === history.length ? null : next);
		setCommand(next === history.length ? "" : history[next]);
	}

	return (
		<div
			ref={linesRef}
			data-selectable
			className={editorStyles.logs__lines}
			onClick={() => !window.getSelection()?.toString() && inputRef.current?.focus()}
		>
			{lines.length === 0 && <span className={editorStyles.terminal__hint}>{t(isOffline ? "editor.terminal.offline" : `editor.terminal.hints.${languageOf(files)}`)}</span>}
			{lines.map((line, index) => (
				<span
					key={index}
					className={clsx(
						editorStyles.terminal__line,
						editorStyles[`terminal__line--${line.tone}`]
					)}
				>
					{line.text}
				</span>
			))}
			<form
				className={editorStyles.terminal__prompt}
				onSubmit={event => {
					event.preventDefault();
					if (isRunning) answer();
					else void run();
				}}
			>
				{isRunning ? partial && <span className={editorStyles.terminal__question}>{partial}</span> : <span className={editorStyles.log__time}>{project} $</span>}
				<input
					ref={inputRef}
					type="text"
					spellCheck={false}
					autoComplete="off"
					aria-label={t(isRunning ? "editor.terminal.answer" : "editor.terminal.input")}
					readOnly={isOffline}
					value={command}
					onChange={event => setCommand(event.target.value)}
					onKeyDown={event => {
						if (event.key === "c" && event.ctrlKey && isRunning && !window.getSelection()?.toString()) {
							event.preventDefault();
							stop();
						}
						if (event.key === "d" && event.ctrlKey && isRunning) {
							event.preventDefault();
							answer(true);
						}
						if (isRunning) return;
						if (event.key === "ArrowUp") {
							event.preventDefault();
							recall(-1);
						}
						if (event.key === "ArrowDown") {
							event.preventDefault();
							recall(1);
						}
					}}
				/>
				<RevealWidget
					isOpen={isRunning}
					isHorizontal
				>
					<button
						type="button"
						className={editorStyles.terminal__stop}
						onClick={stop}
					>
						{t("editor.terminal.stop")}
					</button>
				</RevealWidget>
			</form>
		</div>
	);
}

Terminal.displayName = "Editor.Terminal";

const Logs: React.FC<{ logs: ProjectLog[] }> = ({ logs }) => {
	const { i18n } = useTranslation();
	const time = new Intl.DateTimeFormat(i18n.language, { hour: "2-digit", minute: "2-digit", second: "2-digit" });

	return (
		<div
			data-selectable
			className={editorStyles.logs__lines}
		>
			{logs.map(line => (
				<div
					key={line.id}
					className={clsx(
						editorStyles.log,
						editorStyles[`log--${line.level}`]
					)}
				>
					<span className={editorStyles.log__time}>{time.format(line.time)}</span>
					<span>{line.text}</span>
				</div>
			))}
		</div>
	);
}

Logs.displayName = "Editor.Logs";

const VIDEO_TYPES: Record<string, string> = {
	mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", m4v: "video/mp4", ogv: "video/ogg"
}

const IMAGE_TYPES: Record<string, string> = {
	png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", ico: "image/x-icon", bmp: "image/bmp"
}

const Binary: React.FC<{ file: ProjectFile }> = ({ file }) => {
	const { t, i18n } = useTranslation();
	const extension = file.path.split(".").pop()?.toLowerCase() ?? "";
	const type = IMAGE_TYPES[extension];
	const video = VIDEO_TYPES[extension];
	const size = Math.floor(file.content.replace(/=+$/, "").length * 3 / 4);

	return (
		<div className={editorStyles.binary}>
			{type && (
				<img
					alt=""
					src={`data:${type};base64,${file.content}`}
					className={editorStyles.binary__image}
				/>
			)}
			{video && (
				<video
					src={`data:${video};base64,${file.content}`}
					controls
					muted
					playsInline
					preload="metadata"
					className={editorStyles.binary__image}
				/>
			)}
			<StyledTextWidget
				size="s14"
				weight="w400"
				className={editorStyles.binary__text}
			>
				{t("editor.binary", { size: formatBytes(size, i18n.language) })}
			</StyledTextWidget>
		</div>
	);
}

Binary.displayName = "Editor.Binary";

const Docs: React.FC<{ docs: SdkDoc[] }> = ({ docs }) => {
	const { t, i18n } = useTranslation();
	const language = i18n.language;
	const [query, setQuery] = useState("");
	const [opened, setOpened] = useState<string | null>(null);
	const [isPlannedHidden, setIsPlannedHidden] = useStoredState("editor.docs.hide-planned", false, (value): value is boolean => typeof value === "boolean");
	const needle = query.trim().toLowerCase();
	const shown = isPlannedHidden ? docs.filter(doc => !doc.isPlanned) : docs;
	const found = needle ? shown.filter(doc => `${doc.name} ${pickLocalized(doc.summary, language)}`.toLowerCase().includes(needle)) : shown;
	const plannedCount = docs.filter(doc => doc.isPlanned).length;
	const listRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		listRef.current?.scrollTo({ top: 0 });
	}, [needle]);

	return (
		<>
			<InputSearchWidget
				borderRadius="12px"
				value={query}
				placeholder={t("editor.docs.search")}
				clearLabel={t("editor.docs.clear")}
				className={editorStyles.docs__search}
				onChange={setQuery}
			/>
			{plannedCount > 0 && (
				<div className={editorStyles.docs__filter}>
					<StyledTextWidget
						size="s12"
						weight="w400"
						className={editorStyles.doc__text}
					>
						{t("editor.docs.hidePlanned", { count: plannedCount })}
					</StyledTextWidget>
					<ToggleSwitchWidget
						label={t("editor.docs.hidePlanned", { count: plannedCount })}
						isChecked={isPlannedHidden}
						onChange={setIsPlannedHidden}
					/>
				</div>
			)}
			<div
				ref={listRef}
				className={editorStyles.docs__list}
			>
				{found.length === 0 && (
					<StyledTextWidget
						size="s12"
						weight="w400"
						className={editorStyles.docs__empty}
					>
						{t("editor.docs.empty")}
					</StyledTextWidget>
				)}
				{sdkDocGroups(found).map(group => (
					<section
						key={group.key}
						className={editorStyles.docs__group}
					>
						<div className={editorStyles.docs__heading}>
							<StyledTextWidget
								size="s14"
								weight="w600"
							>
								{t(`editor.docs.groups.${group.key}`)}
							</StyledTextWidget>
							<span className={editorStyles.docs__hint}>{group.hint}</span>
						</div>
						{group.sections.map(section => (
							<div
								key={section.key}
								className={editorStyles.docs__section}
							>
								{group.sections.length > 1 && (
									<StyledTextWidget
										size="s12"
										weight="w500"
										className={editorStyles.docs__subheading}
									>
										{t(`editor.docs.sections.${group.key === "config" ? `config-${section.key}` : section.key}`)}
									</StyledTextWidget>
								)}
								{section.docs.map(doc => {
									const docKey = `${doc.module}:${doc.name}`;
									const isOpen = opened === docKey;
									return (
										<div
											key={docKey}
											className={clsx(
												editorStyles.doc,
												{
													[editorStyles["doc--open"]]: isOpen
												}
											)}
										>
											<button
												type="button"
												aria-expanded={isOpen}
												className={editorStyles.doc__header}
												onClick={() => setOpened(isOpen ? null : docKey)}
											>
												<span className={editorStyles.doc__title}>
													<span className={editorStyles.doc__name}>{doc.name}</span>
													{doc.isPlanned && <span className={editorStyles.doc__planned}>{t("editor.docs.planned")}</span>}
												</span>
												<StyledTextWidget
													size="s12"
													weight="w400"
													className={editorStyles.doc__text}
												>
													{pickLocalized(doc.summary, language)}
												</StyledTextWidget>
											</button>
											<RevealWidget isOpen={isOpen}>
												<div className={editorStyles.doc__body}>
													<pre className={editorStyles.doc__code}>{doc.signature}</pre>
													{doc.parameters.map(parameter => (
														<StyledTextWidget
															key={parameter.name}
															size="s12"
															weight="w400"
															className={editorStyles.doc__text}
														>
															<b>{parameter.name}</b> — {pickLocalized(parameter.text, language)}
														</StyledTextWidget>
													))}
													{doc.permission && (
														<span>
															<TagWidget tone="warning">{t("editor.docs.permission", { permission: t(`editor.docs.permissions.${doc.permission}`) })}</TagWidget>
														</span>
													)}
													<pre className={editorStyles.doc__code}>{doc.example}</pre>
												</div>
											</RevealWidget>
										</div>
									);
								})}
							</div>
						))}
					</section>
				))}
			</div>
		</>
	);
}

Docs.displayName = "Editor.Docs";

const Ai: React.FC<{ project: string; files: ProjectFile[]; initialPrompt?: string | null; onApply: (changes: ProjectFileChange[]) => () => void }> = ({ project, files, initialPrompt, onApply }) => {
	const { t, i18n } = useTranslation();
	const [connection, setConnection] = useState<AiConnection | null | undefined>(undefined);
	const [provider, setProvider] = useState<AiProvider>("claude");
	const [kind, setKind] = useState<AiConnectionKind>("subscription");
	const [key, setKey] = useState("");
	const [isConnecting, setIsConnecting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [messages, setMessages] = useState<AiMessage[]>([]);
	const [prompt, setPrompt] = useState("");
	const [isThinking, setIsThinking] = useState(false);
	const undoRef = useRef<{ id: number; undo: () => void } | null>(null);
	const [undoable, setUndoable] = useState<number | null>(null);
	const listRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		void aiApi.connection().then(setConnection).catch(() => setConnection(null));
	}, []);

	useEffect(() => {
		if (initialPrompt) setPrompt(initialPrompt);
	}, [initialPrompt]);

	useEffect(() => {
		listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
	}, [messages.length, isThinking]);

	const connect = async () => {
		setIsConnecting(true);
		setError(null);
		try {
			setConnection(await aiApi.connect(provider, kind, key));
			setKey("");
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsConnecting(false);
		}
	}

	const ask = async () => {
		const text = prompt.trim();
		if (!text || isThinking) return;
		setPrompt("");
		setError(null);
		setMessages(current => [...current, { id: current.length + 1, author: "owner", text, changed: [] }]);
		setIsThinking(true);
		try {
			const reply = await aiApi.ask(project, text, files);
			const undo = reply.changes.length > 0 ? onApply(reply.changes) : null;
			setMessages(current => {
				const id = current.length + 1;
				undoRef.current = undo ? { id, undo } : null;
				setUndoable(undo ? id : null);
				return [...current, { id, author: "ai", text: pickLocalized(reply.text, i18n.language), changed: reply.changes.map(change => change.path) }];
			});
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsThinking(false);
		}
	}

	const state = connection === undefined ? "loading" : connection ? "chat" : "connect";
	const wrap = (body: React.ReactNode) => (
		<CrossfadeWidget
			swapKey={state}
			className={editorStyles.ai__state}
		>
			{body}
		</CrossfadeWidget>
	);

	if (connection === undefined) {
		return wrap(
			<LoaderSpinnerWidget
				size={20}
				borderWidth={2}
			/>
		);
	}

	if (!connection) {
		return wrap(
			<form
				className={editorStyles.ai__connect}
				onSubmit={event => {
					event.preventDefault();
					void connect();
				}}
			>
				<StyledTextWidget
					size="s14"
					weight="w500"
				>
					{t("editor.ai.connect.title")}
				</StyledTextWidget>
				<StyledTextWidget
					size="s12"
					weight="w400"
					className={editorStyles.doc__text}
				>
					{t("editor.ai.scope")}
				</StyledTextWidget>
				<SegmentedControlWidget
					label={t("editor.ai.connect.provider")}
					options={[{ value: "claude", label: t("editor.ai.providers.claude") }, { value: "codex", label: t("editor.ai.providers.codex") }]}
					value={provider}
					onChange={value => {
						setError(null);
						setProvider(value);
					}}
				/>
				<SegmentedControlWidget
					label={t("editor.ai.connect.kind")}
					options={[{ value: "subscription", label: t("editor.ai.connect.subscription") }, { value: "api-key", label: t("editor.ai.connect.api-key") }]}
					value={kind}
					onChange={value => {
						setError(null);
						setKind(value);
					}}
				/>
				<RevealWidget isOpen={kind === "api-key"}>
					<SecretFieldWidget
						isFloating={false}
						name="key"
						placeholder={t(`editor.ai.connect.key.${provider}`)}
						value={key}
						onChange={event => {
							setError(null);
							setKey(event.target.value);
						}}
					/>
				</RevealWidget>
				<RevealWidget isOpen={kind !== "api-key"}>
					<StyledTextWidget
						size="s12"
						weight="w400"
						className={editorStyles.doc__text}
					>
						{t(`editor.ai.connect.subscription-hint.${provider}`)}
					</StyledTextWidget>
				</RevealWidget>
				<RevealWidget isOpen={!!error}>
					<NoticeWidget>{error}</NoticeWidget>
				</RevealWidget>
				<ButtonWidget
					variant="primary"
					borderRadius="12px"
					type="submit"
					text={t(kind === "subscription" ? "editor.ai.connect.sign-in" : "editor.ai.connect.submit")}
					isLoading={isConnecting}
					isDisabled={kind === "api-key" && !key.trim()}
				/>
			</form>
		);
	}

	return wrap(
		<>
			<div className={editorStyles.ai__account}>
				<StyledTextWidget
					size="s12"
					weight="w400"
					className={editorStyles.doc__text}
				>
					{t(`editor.ai.connected.${connection.kind}`, { provider: t(`editor.ai.providers.${connection.provider}`), label: connection.label })}
				</StyledTextWidget>
				<ButtonWidget
					variant="secondary"
					size="small"
					borderRadius="12px"
					text={t("editor.ai.disconnect")}
					onClick={() => {
						setConnection(null);
						void aiApi.disconnect().catch(() => undefined);
					}}
				/>
			</div>
			<div
				ref={listRef}
				className={editorStyles.ai__messages}
			>
				<RevealWidget isOpen={messages.length === 0}>
					<StyledTextWidget
						size="s12"
						weight="w400"
						className={editorStyles.doc__text}
					>
						{t("editor.ai.scope")}
					</StyledTextWidget>
				</RevealWidget>
				{messages.map(message => (
					<div
						key={message.id}
						className={clsx(
							editorStyles.message,
							editorStyles[`message--${message.author}`]
						)}
					>
						<StyledTextWidget
							size="s14"
							weight="w400"
							className={editorStyles.message__text}
						>
							{message.text}
						</StyledTextWidget>
						{message.changed.length > 0 && (
							<span className={editorStyles.message__changed}>
								{message.changed.map(path => <TagWidget key={path} tone="warning">{path}</TagWidget>)}
								<RevealWidget
									isOpen={undoable === message.id}
									isHorizontal
								>
									<ButtonWidget
										variant="secondary"
										size="small"
										borderRadius="12px"
										text={t("editor.ai.undo")}
										onClick={() => {
											undoRef.current?.undo();
											undoRef.current = null;
											setUndoable(null);
										}}
									/>
								</RevealWidget>
							</span>
						)}
					</div>
				))}
				<RevealWidget isOpen={isThinking}>
					<StyledTextWidget
						size="s12"
						weight="w400"
						className={clsx(
							editorStyles.doc__text,
							editorStyles.thinking
						)}
					>
						{t("editor.ai.thinking")}
					</StyledTextWidget>
				</RevealWidget>
			</div>
			<RevealWidget isOpen={!!error}>
				<NoticeWidget>{error}</NoticeWidget>
			</RevealWidget>
			<form
				className={editorStyles.ai__form}
				onSubmit={event => {
					event.preventDefault();
					void ask();
				}}
				onKeyDown={event => {
					if (event.key !== "Enter" || event.shiftKey) return;
					event.preventDefault();
					void ask();
				}}
			>
				<TextAreaWidget
					name="prompt"
					rows={2}
					maxHeight={140}
					placeholder={t("editor.ai.placeholder")}
					value={prompt}
					onChange={event => setPrompt(event.target.value)}
				/>
				<ButtonWidget
					variant="primary"
					size="small"
					borderRadius="12px"
					type="submit"
					text={t("editor.ai.send")}
					isLoading={isThinking}
					isDisabled={!prompt.trim()}
				/>
			</form>
		</>
	);
}

Ai.displayName = "Editor.Ai";

const Skeleton: React.FC = () => (
	<>
		<div className={editorStyles.bar}>
			<SkeletonWidget
				width={32}
				height={32}
				rounded="12px"
			/>
			<SkeletonWidget
				width={160}
				height={18}
			/>
			<SkeletonWidget
				width={88}
				height={22}
				rounded="4px"
			/>
			<span className={editorStyles.bar__actions}>
				<SkeletonWidget
					width={100}
					height={36}
					rounded="12px"
				/>
				<SkeletonWidget
					width={108}
					height={36}
					rounded="12px"
				/>
			</span>
		</div>
		<div className={editorStyles.body}>
			<div className={editorStyles.files}>
				<div className={editorStyles.files__header}>
					<span className={editorStyles.panel__title}>
						<SkeletonLineWidget
							width={90}
							height={12}
							box={24}
						/>
					</span>
					{[0, 1, 2, 3].map(index => (
						<span
							key={index}
							className={editorStyles["files__skeleton-action"]}
						>
							<SkeletonWidget
								width={14}
								height={14}
							/>
						</span>
					))}
				</div>
				<span className={editorStyles["files__skeleton-rows"]}>
					<SkeletonRowsWidget
						rows={6}
						icon={14}
						lines={1}
						rowHeight={34}
						gap={0}
					/>
				</span>
			</div>
			<div className={editorStyles.center}>
				<div className={editorStyles.center__editor}>
					<div className={editorStyles.tabs}>
						<SkeletonWidget
							width={140}
							height={34}
							rounded="12px"
						/>
					</div>
					<div className={editorStyles.center__file}>
						<SkeletonWidget rounded="12px" />
					</div>
				</div>
				<div className={editorStyles.logs}>
					<SkeletonWidget
						width={254}
						height={36}
						rounded="12px"
					/>
					<SkeletonRowsWidget
						rows={3}
						lines={1}
						gap={14}
					/>
				</div>
			</div>
			<div className={editorStyles.side}>
				<div className={editorStyles.side__head}>
					<div className={editorStyles.side__tabs}>
						<SkeletonWidget
							height={46}
							rounded="12px"
						/>
					</div>
					<SkeletonWidget
						width={46}
						height={46}
						rounded="12px"
					/>
				</div>
				<SkeletonWidget
					height={46}
					rounded="12px"
				/>
				<SkeletonRowsWidget
					rows={6}
					gap={22}
				/>
			</div>
		</div>
	</>
);

Skeleton.displayName = "Editor.Skeleton";

export const Editor = { Files, Tabs, Terminal, Logs, Docs, Ai, Binary, Skeleton }