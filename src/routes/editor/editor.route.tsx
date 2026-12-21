import clsx from "clsx";
import { CompletionSource } from "@codemirror/autocomplete";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "react-router-dom";
import editorStyles from "./editor.module.scss";
import { useRealtimeEvent } from "@/hooks/realtime/realtime-event.use";
import { usePanelWidth, useStoredFlag } from "@/hooks/panel-width.use";
import { isString, isStringList, useStoredState } from "@/hooks/stored-state.use";
import { CloseIcon, FormatIcon, PanelRightIcon } from "@/assets/icons/custom";
import { IS_AI_READY } from "@/constants/features.constant";
import { FORMAT_SHORTCUT } from "@/constants/shortcut.constant";
import { useRealtimeNode } from "@/hooks/realtime/realtime-node.use";
import { useRevealOnce } from "@/hooks/reveal.use";
import { projectsApi } from "@/api/projects.api";
import { widgetsApi } from "@/api/widgets.api";
import { subscribe } from "@/api/tauri.api";
import { sdkApi } from "@/api/sdk.api";
import { FileEncoding, Project, ProjectFile, ProjectFileChange, ProjectPermission } from "@/interfaces/projects.interface";
import { askablePermissions, PermissionsRequestPopup } from "@/routes/projects/parts/permissions-request.popup";
import { TypeProblem } from "@/interfaces/typescript.interface";
import { SdkDoc } from "@/interfaces/sdk.interface";
import { Editor } from "@/routes/editor/editor.parts";
import { EditorFinder, FinderMode } from "@/routes/editor/editor-finder.part";
import { DiffTarget, diffOfTab, diffTabOf, EditorDiff } from "@/routes/editor/editor-diff.part";
import { EditorGit } from "@/routes/editor/editor-git.part";
import { EditorProblems } from "@/routes/editor/editor-problems.part";
import { EditorMapChanges } from "@/routes/editor/editor-map-changes.part";
import { gitOverviewStore, useGitOverview } from "@/hooks/git-overview.use";
import { Projects } from "@/routes/projects/projects.parts";
import {
	ButtonIconWidget, ButtonWidget, CodeEditorTypes, CodeEditorWidget, NoticeWidget, RevealWidget, SegmentedControlWidget, StyledTextWidget, TagWidget, TooltipWidget
} from "@/widget";
import { errorMessage } from "@/utils/api-error.util";
import { canFormat, formatCode, projectFormatOptions } from "@/utils/code/format-code.util";
import { isTypeChecked, typescriptService } from "@/utils/code/typescript-service.util";
import { localCache } from "@/utils/local-cache.util";
import { formatBytes, pickLocalized } from "@/utils/format.util";
import { codeProblems, FILE_LIMIT_BYTES, fileBytes, SDK_SCOPES, sdkCompletions, sdkDocAt, sdkScopeOf } from "@/utils/code/project-code.util";
import { CONFIG_FILE, tomlCompletions, tomlDiagnostics } from "@/utils/code/shelly-toml.util";
import { isPythonFile, pythonDiagnostics } from "@/utils/code/ruff.util";

const FILES_WIDTH_KEY = "shelly.editor-files-width";
const FILES_WIDTH = 220;
const SIDE_OPEN_KEY = "shelly.editor-side-open";
const SIDE_SLIDE_MS = 260;

type DraftCache = { draft: Record<string, string | null>; encodings: Record<string, FileEncoding | null> }

const cachedProjectOf = (project: Project): Project => ({ ...project, values: {}, logs: [] });

export const EditorRoute: React.FC<{ isOffline?: boolean }> = ({ isOffline = false }) => {
	const { t, i18n } = useTranslation();
	const { id } = useParams();
	const [project, setProject] = useState<Project | null>(null);
	const [isMissing, setIsMissing] = useState(false);
	const [sdkDocs, setDocs] = useState<SdkDoc[]>([]);
	const [tabs, setTabs] = useStoredState<string[]>(`shelly.editor.${id}.tabs`, [], isStringList);
	const [path, setPath] = useStoredState<string>(`shelly.editor.${id}.active`, "", isString);
	const isFirstOpenRef = useRef(true);
	const [diff, setDiff] = useState<DiffTarget | null>(null);
	const [isDiffActive, setIsDiffActive] = useState(false);

	const openFile = useCallback((opened: string) => {
		setTabs(current => (current.includes(opened) ? current : [...current, opened]));
		setPath(opened);
		setIsDiffActive(false);
	}, [setTabs, setPath]);
	const filesPanel = usePanelWidth(FILES_WIDTH_KEY, FILES_WIDTH, 160, 520, 0.4);
	const [isSideOpen, setIsSideOpen] = useStoredFlag(SIDE_OPEN_KEY, true);
	const [isSideLaidOut, setIsSideLaidOut] = useState(isSideOpen);
	const [isSideAway, setIsSideAway] = useState(!isSideOpen);
	const [isSideClipped, setIsSideClipped] = useState(false);
	const [isSideInstant, setIsSideInstant] = useState(false);
	const sideTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const sideFrameRef = useRef(0);

	useEffect(() => () => {
		clearTimeout(sideTimerRef.current);
		cancelAnimationFrame(sideFrameRef.current);
	}, []);

	const nextFrame = (run: () => void) => {
		cancelAnimationFrame(sideFrameRef.current);
		sideFrameRef.current = requestAnimationFrame(() => {
			sideFrameRef.current = requestAnimationFrame(run);
		});
	}

	const toggleSide = () => {
		clearTimeout(sideTimerRef.current);
		cancelAnimationFrame(sideFrameRef.current);
		if (isSideOpen) {
			setIsSideOpen(false);
			setIsSideInstant(true);
			setIsSideClipped(true);
			setIsSideLaidOut(false);
			nextFrame(() => {
				setIsSideInstant(false);
				setIsSideClipped(false);
				setIsSideAway(true);
			});
			return;
		}
		setIsSideOpen(true);
		setIsSideInstant(false);
		setIsSideClipped(true);
		setIsSideAway(false);
		sideTimerRef.current = setTimeout(() => {
			setIsSideInstant(true);
			setIsSideLaidOut(true);
			setIsSideClipped(false);
			nextFrame(() => setIsSideInstant(false));
		}, SIDE_SLIDE_MS);
	}
	const [reveal, setReveal] = useState<{ line: number; key: number } | null>(() => {
		const line = Number(new URLSearchParams(window.location.search).get("line"));
		return line > 0 ? { line, key: 1 } : null;
	});
	const [draft, setDraft] = useState<Record<string, string | null>>({});
	const [draftEncodings, setDraftEncodings] = useState<Record<string, FileEncoding | null>>({});
	const [revision, setRevision] = useState(0);
	const [isDeploying, setIsDeploying] = useState(false);
	const [isDeployed, setIsDeployed] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [side, setSide] = useState<"docs" | "ai" | "git">("docs");
	const [permissionRequest, setPermissionRequest] = useState<ProjectPermission[] | null>(null);
	const [searchParams, setSearchParams] = useSearchParams();
	const [askPrompt, setAskPrompt] = useState<string | null>(null);

	useEffect(() => {
		const ask = searchParams.get("ask");
		if (!ask || !IS_AI_READY) return;
		setSide("ai");
		setAskPrompt(ask);
		setSearchParams(current => {
			const next = new URLSearchParams(current);
			next.delete("ask");
			return next;
		}, { replace: true });
	}, [searchParams, setSearchParams]);
	const [bottom, setBottom] = useState<"terminal" | "logs" | "problems">("terminal");
	const [typeProblems, setTypeProblems] = useState<TypeProblem[]>([]);
	const [finder, setFinder] = useState<FinderMode | null>(null);
	const [lastFinder, setLastFinder] = useState<FinderMode>("files");
	const [isCacheChecked, setIsCacheChecked] = useState(false);
	const isFreshRef = useRef(false);
	const isDraftRestoredRef = useRef(false);
	const load = useCallback(async () => {
		const found = (await projectsApi.list()).projects.find(item => item.id === id) ?? null;
		if (found) void localCache.set(`project:${id}`, cachedProjectOf(found));
		if (found && !isFreshRef.current) {
			isFreshRef.current = true;
			setProject(found);
			setRevision(current => current + 1);
		}
		setIsMissing(!found);
	}, [id]);
	const { status } = useRealtimeNode("projects", load);
	const isServerDown = isOffline || status === "error";
	const git = useGitOverview(id ?? "", !!project && !isServerDown, project?.version ?? "");

	useEffect(() => {
		void Promise.all([localCache.get<Project>(`project:${id}`), localCache.get<DraftCache>(`draft:${id}`)]).then(([cached, saved]) => {
			if (saved) {
				setDraft(current => ({ ...saved.draft, ...current }));
				setDraftEncodings(current => ({ ...saved.encodings, ...current }));
			}
			isDraftRestoredRef.current = true;
			if (cached && !isFreshRef.current) {
				setProject(current => current ?? cached);
			}
			setIsCacheChecked(true);
		});
	}, [id]);

	useEffect(() => {
		if (!isDraftRestoredRef.current) return;
		const timer = setTimeout(() => {
			if (Object.keys(draft).length === 0) void localCache.remove(`draft:${id}`);
			else void localCache.set(`draft:${id}`, { draft, encodings: draftEncodings });
		}, 300);
		return () => clearTimeout(timer);
	}, [draft, draftEncodings, id]);
	useRealtimeEvent("projects:updated", () => void load().catch(() => undefined));

	useEffect(() => {
		if (!project) return;
		let isCurrent = true;
		const timer = setTimeout(() => {
			const texts: Record<string, string> = Object.fromEntries(project.files.filter(item => !item.encoding).map(item => [item.path, item.content]));
			for (const [changed, content] of Object.entries(draft)) {
				if (content === null || draftEncodings[changed]) delete texts[changed];
				else texts[changed] = content;
			}
			void typescriptService.sync(texts).then(() => (isCurrent ? typescriptService.problems() : undefined)).then(found => {
				if (isCurrent && found !== undefined) setTypeProblems(found ?? []);
			});
		}, bottom === "problems" ? 400 : 1500);
		return () => {
			isCurrent = false;
			clearTimeout(timer);
		}
	}, [project, draft, draftEncodings, bottom]);
	const isRevealed = useRevealOnce("editor", id, !!project);

	useEffect(() => {
		void sdkApi.docs().then(setDocs).catch(() => undefined);
	}, []);

	useEffect(() => {
		if (!project || !isFirstOpenRef.current) return;
		isFirstOpenRef.current = false;
		const asked = new URLSearchParams(window.location.search).get("file");
		if (asked) openFile(asked);
		else if (tabs.length === 0 && project.files[0]) openFile(project.files[0].path);
	}, [project, tabs.length, openFile]);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
			const key = event.key.toLowerCase();
			const mode: FinderMode | null = key === "p" && !event.shiftKey ? "files" : key === "f" && event.shiftKey ? "text" : null;
			if (!mode) return;
			event.preventDefault();
			setFinder(mode);
			setLastFinder(mode);
		}
		window.addEventListener("keydown", onKeyDown, { capture: true });
		return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
	}, []);

	useEffect(() => subscribe<{ project: string; prompt: string }>("editor:ask", ask => {
		if (ask.project !== id || !IS_AI_READY) return;
		setSide("ai");
		setAskPrompt(ask.prompt);
	}), [id]);

	useEffect(() => subscribe<{ project: string; file: string; line: number }>("editor:reveal", place => {
		if (place.project !== id) return;
		openFile(place.file);
		setReveal(current => ({ line: place.line, key: (current?.key ?? 0) + 1 }));
	}), [id, openFile]);

	const projectLanguage = project?.language ?? "typescript";
	const docs = useMemo(() => sdkDocs.map(doc => {
		const variant = doc.variants[projectLanguage];
		return variant ? { ...doc, signature: variant.signature, example: variant.example } : doc;
	}), [sdkDocs, projectLanguage]);
	const settingKeys = project?.schema.map(field => field.key).join(",") ?? "";
	const pageSettingKeys = project?.schema.filter(field => field.kind !== "secret").map(field => field.key).join(",") ?? "";
	const scopes = useMemo(() => new Map(SDK_SCOPES.map(scope => {
		const own = docs.filter(doc => scope.includes(doc.module));
		const keys = scope.includes("@shelly/sdk/ui") ? pageSettingKeys : settingKeys;
		const completions = scope.includes("shelly.toml") ? tomlCompletions(own, i18n.language) : sdkCompletions(own, keys ? keys.split(",") : [], i18n.language);
		return [scope.join("+"), { docs: own, completions }];
	})), [docs, settingKeys, pageSettingKeys, i18n.language]);
	const scopeOf = (path: string): { docs: SdkDoc[]; completions: CompletionSource } => scopes.get(sdkScopeOf(path).join("+")) as { docs: SdkDoc[]; completions: CompletionSource }

	if (!project || !isRevealed) {
		const isUnavailable = isMissing || (isServerDown && isCacheChecked && !project);
		return (
			<main className={editorStyles.editor}>
				{isUnavailable ? <NoticeWidget tone="warning">{t(isMissing ? "editor.missing" : "editor.offline-empty")}</NoticeWidget> : <Editor.Skeleton />}
			</main>
		);
	}

	const encodingOf = (filePath: string): FileEncoding | null => (
		filePath in draftEncodings ? draftEncodings[filePath] : project.files.find(item => item.path === filePath)?.encoding ?? null
	);
	const withEncoding = (filePath: string, content: string): ProjectFile => {
		const encoding = encodingOf(filePath);
		return encoding ? { path: filePath, content, encoding } : { path: filePath, content }
	}
	const files: ProjectFile[] = [
		...project.files.filter(file => draft[file.path] !== null).map(file => withEncoding(file.path, draft[file.path] ?? file.content)),
		...Object.entries(draft).flatMap(([added, content]) => (content !== null && !project.files.some(file => file.path === added) ? [withEncoding(added, content)] : []))
	];
	const textFiles = files.filter(item => !item.encoding);
	const changes: ProjectFileChange[] = Object.entries(draft).flatMap(([changed, content]): ProjectFileChange[] => {
		const original = project.files.find(item => item.path === changed);
		if (content === null) return original ? [{ path: changed, content: null }] : [];
		return original?.content !== content || (original?.encoding ?? null) !== encodingOf(changed) ? [withEncoding(changed, content)] : [];
	});
	const problems = [
		...codeProblems(project.id, textFiles).map(problem => t(`editor.problems.${problem}`, { id: project.id })),
		...files.filter(item => fileBytes(item) > FILE_LIMIT_BYTES).map(item => t("editor.problems.too-large", { path: item.path, limit: formatBytes(FILE_LIMIT_BYTES, i18n.language) }))
	];
	const openTabs = tabs.filter(tab => files.some(item => item.path === tab));
	const isShowingDiff = isDiffActive && !!diff;
	const file = openTabs.includes(path) ? files.find(item => item.path === path) : files.find(item => item.path === openTabs[openTabs.length - 1]);

	const formatFile = async (target: ProjectFile, content: string): Promise<string | null> => {
		if (!canFormat(target.path)) return null;
		const config = files.find(item => item.path === ".prettierrc" || item.path === ".prettierrc.json")?.content ?? null;
		try {
			const formatted = await formatCode(target.path, content, projectFormatOptions(config));
			setError(null);
			return formatted;
		} catch (caught) {
			setError(t("editor.format-failed", { message: caught instanceof Error ? caught.message.split("\n")[0] : String(caught) }));
			return null;
		}
	}

	const formatOpened = async () => {
		if (!file || file.encoding) return;
		const formatted = await formatFile(file, file.content);
		if (formatted === null || formatted === file.content) return;
		touch({ [file.path]: formatted });
		setRevision(current => current + 1);
	}

	const typesOf = (filePath: string): CodeEditorTypes | undefined => (filePath === CONFIG_FILE ? {
		diagnostics: async text => tomlDiagnostics(text),
		completions: async () => null,
		info: async () => null
	} : isPythonFile(filePath) ? {
		diagnostics: pythonDiagnostics,
		completions: async () => null,
		info: async () => null
	} : isTypeChecked(filePath) ? {
		diagnostics: async text => ((await typescriptService.diagnostics(filePath, text)) ?? []).map(item => ({
			from: Math.min(item.from, text.length),
			to: Math.min(Math.max(item.to, item.from), text.length),
			severity: item.severity,
			message: item.message,
			source: `TS${item.code}`
		})),
		completions: (text, position) => typescriptService.completions(filePath, text, position),
		info: (text, position) => typescriptService.info(filePath, text, position)
	} : undefined);

	const closeTab = (closing: string) => {
		const index = openTabs.indexOf(closing);
		const rest = openTabs.filter(tab => tab !== closing);
		setTabs(rest);
		if (closing === file?.path) setPath(rest[Math.min(index, rest.length - 1)] ?? "");
	}

	const touch = (changed: Record<string, string | null>, encodings: Record<string, FileEncoding | null> = {}) => {
		setError(null);
		setIsDeployed(false);
		setDraft(current => ({ ...current, ...changed }));
		setDraftEncodings(current => ({ ...current, ...encodings }));
	}

	const deploy = async () => {
		setIsDeploying(true);
		setError(null);
		try {
			const deployed = await projectsApi.deploy(project.id, project.version, changes);
			setProject({ ...project, ...deployed, isRunning: true, files });
			if (deployed.newPermissions && deployed.newPermissions.length > 0) {
				const asked = deployed.newPermissions;
				void projectsApi.get(project.id).then(found => setPermissionRequest(askablePermissions(found.permissions, asked))).catch(() => undefined);
			}
			setDraft({});
			setDraftEncodings({});
			setRevision(current => current + 1);
			setIsDeployed(true);
			void widgetsApi.reloadProject(project.id).catch(() => undefined);
			void localCache.set(`project:${project.id}`, cachedProjectOf({ ...project, ...deployed, files }));
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsDeploying(false);
		}
	}

	const deployButton = (
		<ButtonWidget
			variant="primary"
			size="small"
			borderRadius="12px"
			text={t("editor.deploy")}
			isLoading={isDeploying}
			isDisabled={changes.length === 0 || problems.length > 0 || isServerDown}
			onClick={() => void deploy()}
		/>
	);
	const deployHint = isServerDown ? t("editor.offline-deploy") : changes.length > 0 && problems.length > 0 ? t("editor.blocked") : null;

	return (
		<main className={clsx(
			editorStyles.editor,
			editorStyles["editor--revealed"]
		)}>
			<header className={editorStyles.bar}>
				<span
					aria-hidden
					className={editorStyles.bar__logo}
				>
					<Projects.Logo
						project={project}
						size={18}
					/>
				</span>
				<StyledTextWidget
					as="h1"
					size="s16"
					weight="w600"
				>
					{pickLocalized(project.name, i18n.language)}
				</StyledTextWidget>
				<TagWidget tone="neutral">{t("editor.version", { version: project.version })}</TagWidget>
				<span className={editorStyles.bar__actions}>
					<RevealWidget
						isOpen={changes.length > 0}
						isHorizontal
					>
						<TagWidget tone="warning">{t("editor.changed", { count: changes.length })}</TagWidget>
					</RevealWidget>
					<RevealWidget
						isOpen={isDeployed}
						isHorizontal
					>
						<TagWidget
							tone="success"
							hasDot
						>
							{t("editor.deployed", { version: project.version })}
						</TagWidget>
					</RevealWidget>
					<EditorMapChanges
						project={project}
						changes={changes}
						stamp={draft}
						isDisabled={isServerDown}
						onOpen={(opened, line) => {
							openFile(opened);
							setReveal(current => ({ line, key: (current?.key ?? 0) + 1 }));
						}}
					/>
					<ButtonWidget
						variant="secondary"
						size="small"
						borderRadius="12px"
						text={t("editor.reset")}
						isDisabled={changes.length === 0 || isDeploying}
						onClick={() => {
							setError(null);
							setDraft({});
							setDraftEncodings({});
							setRevision(current => current + 1);
						}}
					/>
					{deployHint ? <TooltipWidget text={deployHint}>{deployButton}</TooltipWidget> : deployButton}
				</span>
			</header>
			<div
				ref={filesPanel.containerRef}
				className={clsx(
					editorStyles.body,
					{
						[editorStyles["body--resizing"]]: filesPanel.isDragging,
						[editorStyles["body--side-hidden"]]: !isSideLaidOut,
						[editorStyles["body--side-away"]]: isSideAway,
						[editorStyles["body--side-clipped"]]: isSideClipped,
						[editorStyles["body--side-instant"]]: isSideInstant
					}
				)}
				style={{ "--files-width": `${filesPanel.width}px` } as React.CSSProperties}
			>
				<div
					role="separator"
					aria-orientation="vertical"
					aria-label={t("editor.resize-files")}
					aria-valuenow={filesPanel.width}
					tabIndex={0}
					className={clsx(
						editorStyles.resizer,
						{
							[editorStyles["resizer--active"]]: filesPanel.isDragging
						}
					)}
					{...filesPanel.handleProps}
				/>
				<Editor.Files
					files={files}
					onSearch={() => setFinder(lastFinder)}
					active={file?.path ?? ""}
					changed={changes.map(change => change.path)}
					storageKey={`shelly.editor.${id}`}
					onOpen={openFile}
					onAdd={added => {
						touch({ [added]: "" }, { [added]: null });
						openFile(added);
					}}
					onUpload={uploaded => {
						touch(
							Object.fromEntries(uploaded.map(item => [item.path, item.content])),
							Object.fromEntries(uploaded.map(item => [item.path, item.encoding ?? null]))
						);
						openFile(uploaded[0].path);
					}}
					onRename={renames => {
						touch(
							Object.fromEntries(renames.flatMap(([from, to]) => [[from, null], [to, files.find(item => item.path === from)?.content ?? ""]])),
							Object.fromEntries(renames.map(([from, to]) => [to, encodingOf(from)]))
						);
						const renamed = new Map(renames);
						setTabs(current => current.map(tab => renamed.get(tab) ?? tab));
						if (file && renamed.has(file.path)) setPath(renamed.get(file.path) ?? file.path);
					}}
					onDelete={removed => {
						touch(Object.fromEntries(removed.map(item => [item, null])));
						setTabs(current => current.filter(tab => !removed.includes(tab)));
					}}
				/>
				<div className={editorStyles.center}>
					<div className={editorStyles.center__editor}>
						<div className={editorStyles.center__tabs}>
							<Editor.Tabs
								tabs={diff ? [...openTabs, diffTabOf(diff)] : openTabs}
								active={isDiffActive && diff ? diffTabOf(diff) : file?.path ?? ""}
								changed={changes.map(change => change.path)}
								onOpen={opened => {
									if (diffOfTab(opened)) {
										setIsDiffActive(true);
										return;
									}
									setIsDiffActive(false);
									setPath(opened);
								}}
								onClose={closing => {
									if (diffOfTab(closing)) {
										setDiff(null);
										setIsDiffActive(false);
										return;
									}
									closeTab(closing);
								}}
							/>
							{!isShowingDiff && file && !file.encoding && canFormat(file.path) && (
								<TooltipWidget
									text={t("editor.format")}
									shortcut={FORMAT_SHORTCUT}
								>
									<ButtonIconWidget
										variant="tertiary"
										icon={FormatIcon}
										label={t("editor.format")}
										size={18}
										className={editorStyles.center__action}
										onClick={() => void formatOpened()}
									/>
								</TooltipWidget>
							)}
						</div>
						<div className={editorStyles.center__file}>
							{isShowingDiff && diff && (
								<EditorDiff
									project={project.id}
									target={diff}
								/>
							)}
							{!isShowingDiff && !file && (
								<StyledTextWidget
									size="s14"
									weight="w400"
									className={editorStyles.center__empty}
								>
									{t("editor.no-tabs")}
								</StyledTextWidget>
							)}
							{!isShowingDiff && file?.encoding && <Editor.Binary file={file} />}
							{!isShowingDiff && file && !file.encoding && (
								<CodeEditorWidget
									path={file.path}
									content={file.content}
									original={project.files.find(item => item.path === file.path)?.content ?? ""}
									revision={revision}
									label={t("editor.content", { path: file.path })}
									reveal={file.path === path ? reveal : null}
									completions={scopeOf(file.path).completions}
									hover={text => {
										const doc = sdkDocAt(scopeOf(file.path).docs, text);
										return doc ? { title: doc.signature, text: pickLocalized(doc.summary, i18n.language) } : null;
									}}
									types={typesOf(file.path)}
									onFormat={content => formatFile(file, content)}
									onChange={content => touch({ [file.path]: content })}
								/>
							)}
						</div>
					</div>
					<RevealWidget isOpen={isServerDown}>
						<div className={editorStyles.center__error}>
							<NoticeWidget tone="warning">{t("editor.offline")}</NoticeWidget>
						</div>
					</RevealWidget>
					<RevealWidget isOpen={problems.length > 0 || !!error}>
						<div className={editorStyles.center__error}>
							<NoticeWidget>{error ?? problems.join(" ")}</NoticeWidget>
						</div>
					</RevealWidget>
					<section className={editorStyles.logs}>
						<div className={editorStyles.logs__tabs}>
							<SegmentedControlWidget
								label={t("editor.bottom.label")}
								size="small"
								options={[
									{ value: "terminal", label: t("editor.bottom.terminal") },
									{ value: "problems", label: t("editor.bottom.problems"), badge: typeProblems.length },
									{ value: "logs", label: t("editor.bottom.logs") }
								]}
								value={bottom}
								onChange={setBottom}
							/>
						</div>
						<div className={clsx(
							editorStyles.side__panel,
							{
								[editorStyles["side__panel--hidden"]]: bottom !== "terminal"
							}
						)}>
							<Editor.Terminal
								project={project.id}
								files={textFiles}
								isOffline={isServerDown}
								onFilesChanged={() => {
									isFreshRef.current = false;
									void load().catch(() => undefined);
									void gitOverviewStore.refresh(project.id);
								}}
								onGitUsed={() => void gitOverviewStore.refresh(project.id)}
							/>
						</div>
						{bottom === "problems" && (
							<EditorProblems
								problems={typeProblems}
								onOpen={(opened, line) => {
									openFile(opened);
									setReveal(current => ({ line, key: (current?.key ?? 0) + 1 }));
								}}
							/>
						)}
						{bottom === "logs" && <Editor.Logs logs={project.logs} />}
					</section>
				</div>
				<aside className={editorStyles.side}>
					<div className={editorStyles.side__head}>
						<div
							inert={!isSideOpen}
							aria-hidden={!isSideOpen}
							className={editorStyles.side__tabs}
						>
							<SegmentedControlWidget
								label={t("editor.side.label")}
								options={[
									{ value: "docs", label: t("editor.side.docs") },
									...(IS_AI_READY ? [{ value: "ai" as const, label: t("editor.side.ai") }] : []),
									{ value: "git", label: t("editor.side.git"), badge: git.overview?.status.changes.length }
								]}
								value={side}
								onChange={setSide}
							/>
						</div>
						<TooltipWidget text={t(isSideOpen ? "editor.side.hide" : "editor.side.show")}>
							<ButtonIconWidget
								variant="tertiary"
								icon={PanelRightIcon}
								label={t(isSideOpen ? "editor.side.hide" : "editor.side.show")}
								size={20}
								className={editorStyles.side__toggle}
								onClick={toggleSide}
							/>
						</TooltipWidget>
					</div>
					<div
						inert={!isSideOpen}
						aria-hidden={!isSideOpen}
						className={editorStyles.side__content}
					>
						<div className={clsx(
							editorStyles.side__panel,
							{
								[editorStyles["side__panel--hidden"]]: side !== "docs"
							}
						)}>
							<Editor.Docs docs={docs} />
						</div>
						<div className={clsx(
							editorStyles.side__panel,
							{
								[editorStyles["side__panel--hidden"]]: side !== "git"
							}
						)}>
							{side === "git" && (
								<EditorGit
									project={project.id}
									state={git}
									isOffline={isServerDown}
									draftCount={changes.length}
									onPulled={() => {
										isFreshRef.current = false;
										void load().catch(() => undefined);
									}}
									onOpenDiff={(diffPath, ref) => {
										setDiff({ path: diffPath, ref });
										setIsDiffActive(true);
									}}
								/>
							)}
						</div>
						<div className={clsx(
							editorStyles.side__panel,
							{
								[editorStyles["side__panel--hidden"]]: side !== "ai"
							}
						)}>
							<Editor.Ai
								project={project.id}
								files={textFiles}
								initialPrompt={askPrompt}
								onApply={applied => {
									const snapshot = draft;
									const encodings = draftEncodings;
									touch(Object.fromEntries(applied.map(change => [change.path, change.content])), Object.fromEntries(applied.map(change => [change.path, null])));
									const shown = applied.find(change => change.content !== null)?.path;
									if (shown) openFile(shown);
									setRevision(current => current + 1);
									return () => {
										setDraft(snapshot);
										setDraftEncodings(encodings);
										setRevision(current => current + 1);
									}
								}}
							/>
						</div>
					</div>
				</aside>
			</div>
			<EditorFinder
				isOpen={finder !== null}
				mode={finder ?? lastFinder}
				files={files}
				recent={openTabs}
				onModeChange={mode => {
					setFinder(mode);
					setLastFinder(mode);
				}}
				onClose={() => setFinder(null)}
				onOpen={(opened, line) => {
					setFinder(null);
					openFile(opened);
					if (line !== null) setReveal(current => ({ line, key: (current?.key ?? 0) + 1 }));
				}}
			/>
			<PermissionsRequestPopup
				projectId={permissionRequest && permissionRequest.length > 0 ? project.id : null}
				permissions={permissionRequest ?? []}
				onDone={() => setPermissionRequest(null)}
			/>
		</main>
	);
}