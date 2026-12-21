import clsx from "clsx";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import editorStyles from "./editor.module.scss";
import { gitApi } from "@/api/git.api";
import { BranchIcon, PlusIcon } from "@/assets/icons/custom";
import { gitOverviewStore, GitOverviewState } from "@/hooks/git-overview.use";
import { EditorRemote } from "@/routes/editor/editor-remote.part";
import { GitBranch, GitChange, GitCommitFiles } from "@/interfaces/git.interface";
import { DropdownMenuEntry } from "@/interfaces/base-widgets.interface";
import {
	ButtonWidget, CrossfadeWidget, DropdownMenuWidget, LoaderSpinnerWidget, NoticeWidget, RevealWidget, StyledTextWidget, TextAreaWidget
} from "@/widget";
import { errorMessage } from "@/utils/api-error.util";
import { formatRelative } from "@/utils/format.util";
import { GitGraphRow, gitGraph } from "@/utils/code/git-graph.util";

const LANE_PX = 14;
const ROW_PX = 44;
const DOT_RADIUS = 4;
const LANE_COLORS = ["var(--base-color-accent)", "#2F80ED", "#16A34A", "#D97706", "#9333EA", "#0891B2"];
const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

const laneX = (lane: number): number => LANE_PX / 2 + lane * LANE_PX;
const colorOf = (lane: number): string => LANE_COLORS[lane % LANE_COLORS.length];

const Changes: React.FC<{ changes: GitChange[]; onOpen: (path: string) => void }> = ({ changes, onOpen }) => {
	const { t } = useTranslation();
	return (
		<ul className={editorStyles.git__changes}>
			{changes.map(change => (
				<li key={change.path}>
					<button
						type="button"
						className={editorStyles.git__change}
						title={t("editor.git.show-diff")}
						onClick={() => onOpen(change.path)}
					>
						<span
							className={clsx(
								editorStyles.git__kind,
								editorStyles[`git__kind--${change.kind}`]
							)}
							title={t(`editor.git.kinds.${change.kind}`)}
						>
							{t(`editor.git.letters.${change.kind}`)}
						</span>
						<span className={editorStyles.git__path}>
							{change.path.includes("/") && <span className={editorStyles.git__folder}>{change.path.slice(0, change.path.lastIndexOf("/") + 1)}</span>}
							{change.path.slice(change.path.lastIndexOf("/") + 1)}
						</span>
					</button>
				</li>
			))}
		</ul>
	);
}

const GraphCell: React.FC<{ row: GitGraphRow; width: number }> = ({ row, width }) => {
	const middle = ROW_PX / 2;
	const curve = (from: number, to: number, y1: number, y2: number) => (
		from === to
			? `M${laneX(from)} ${y1}V${y2}`
			: `M${laneX(from)} ${y1}C${laneX(from)} ${(y1 + y2) / 2} ${laneX(to)} ${(y1 + y2) / 2} ${laneX(to)} ${y2}`
	);
	return (
		<svg
			aria-hidden
			width={width * LANE_PX}
			height={ROW_PX}
			className={editorStyles.git__graph}
		>
			{row.top.map(([from, to]) => (
				<path
					key={`t${from}-${to}`}
					d={curve(from, to, 0, middle)}
					stroke={colorOf(from)}
				/>
			))}
			{row.bottom.map(([from, to]) => (
				<path
					key={`b${from}-${to}`}
					d={curve(from, to, middle, ROW_PX)}
					stroke={colorOf(to)}
				/>
			))}
			<circle
				cx={laneX(row.lane)}
				cy={middle}
				r={DOT_RADIUS}
				fill={colorOf(row.lane)}
			/>
		</svg>
	);
}

const Branches: React.FC<{
	branches: GitBranch[];
	current: string;
	busy: string | null;
	switchHint: string | undefined;
	onSwitch: (name: string) => void;
	onCreate: () => void;
	onDelete: (name: string) => void;
}> = ({ branches, current, busy, switchHint, onSwitch, onCreate, onDelete }) => {
	const { t } = useTranslation();
	const others = branches.filter(branch => !branch.isCurrent);
	const items: DropdownMenuEntry[] = [
		...branches.map(branch => ({
			label: branch.name,
			isChecked: branch.isCurrent,
			disabledHint: branch.isCurrent ? undefined : switchHint,
			onClick: () => {
				if (!branch.isCurrent) onSwitch(branch.name);
			}
		})),
		{ divider: true as const },
		{ label: t("editor.git.new-branch"), icon: PlusIcon, onClick: onCreate },
		...(others.length > 0 ? [{ divider: true as const }, ...others.map(branch => ({ label: t("editor.git.delete-branch", { name: branch.name }), isDanger: true, onClick: () => onDelete(branch.name) }))] : [])
	];

	return (
		<DropdownMenuWidget
			variant="plain"
			label={t("editor.git.branches")}
			trigger={(
				<span className={editorStyles.git__branch}>
					{busy ? (
						<LoaderSpinnerWidget
							size={12}
							borderWidth={2}
						/>
					) : (
						<BranchIcon size={14} />
					)}
					<span className={editorStyles["git__branch-name"]}>{busy ?? current}</span>
				</span>
			)}
			items={items}
		/>
	);
}

export const EditorGit: React.FC<{
	project: string;
	state: GitOverviewState;
	isOffline: boolean;
	draftCount: number;
	onPulled: () => void;
	onOpenDiff: (path: string, ref: string) => void;
}> = ({ project, state, isOffline, draftCount, onPulled, onOpenDiff }) => {
	const { t, i18n } = useTranslation();
	const [message, setMessage] = useState("");
	const [isCommitting, setIsCommitting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [opened, setOpened] = useState<string | null>(null);
	const [details, setDetails] = useState<Record<string, GitCommitFiles>>({});
	const [busyBranch, setBusyBranch] = useState<string | null>(null);
	const [isNaming, setIsNaming] = useState(false);
	const [branchName, setBranchName] = useState("");
	const nameRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (isNaming) requestAnimationFrame(() => nameRef.current?.focus());
	}, [isNaming]);

	if (isOffline) return <NoticeWidget tone="warning">{t("editor.git.offline")}</NoticeWidget>;

	const { overview } = state;
	const status = overview?.status ?? null;
	const changes = status?.changes ?? [];
	const canCommit = !!message.trim() && changes.length > 0 && !isCommitting;

	const commit = async () => {
		if (!canCommit) return;
		setIsCommitting(true);
		setError(null);
		try {
			await gitApi.commit(project, message.trim());
			setMessage("");
			await gitOverviewStore.refresh(project);
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsCommitting(false);
		}
	}

	const branchAction = async (name: string, run: () => Promise<void>) => {
		setBusyBranch(name);
		setError(null);
		try {
			await run();
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setBusyBranch(null);
		}
	}

	const switchBranch = (name: string) => void branchAction(name, async () => {
		gitOverviewStore.put(project, await gitApi.switchBranch(project, name));
		onPulled();
	});

	const createBranch = () => {
		const name = branchName.trim();
		if (!name) return;
		void branchAction(name, async () => {
			gitOverviewStore.put(project, await gitApi.createBranch(project, name));
			setBranchName("");
			setIsNaming(false);
		});
	}

	const deleteBranch = (name: string) => void branchAction(name, async () => {
		gitOverviewStore.put(project, await gitApi.deleteBranch(project, name));
	});

	const toggle = (hash: string) => {
		setOpened(current => (current === hash ? null : hash));
		if (!details[hash]) void gitApi.commitFiles(project, hash).then(files => setDetails(current => ({ ...current, [hash]: files }))).catch(() => undefined);
	}

	const switchHint = draftCount > 0 ? t("editor.git.switch-drafts") : changes.length > 0 ? t("editor.git.switch-dirty") : undefined;
	const graph = gitGraph(overview?.commits ?? []);

	return (
		<CrossfadeWidget
			swapKey={overview ? "ready" : "loading"}
			className={editorStyles.git__frame}
		>
			{!overview || !status ? (
				<div className={editorStyles.git__loading}>
					{state.error ? (
						<NoticeWidget>{state.error}</NoticeWidget>
					) : (
						<LoaderSpinnerWidget
							size={20}
							borderWidth={2}
						/>
					)}
				</div>
			) : (
				<div className={editorStyles.git}>
					<EditorRemote
						project={project}
						status={status}
						onStatus={next => gitOverviewStore.putStatus(project, next)}
						onPulled={() => {
							onPulled();
							void gitOverviewStore.refresh(project);
						}}
					/>
					<div className={editorStyles.git__head}>
						<StyledTextWidget
							size="s14"
							weight="w600"
						>
							{changes.length > 0 ? t("editor.git.changes-count", { count: changes.length }) : t("editor.git.changes")}
						</StyledTextWidget>
						<Branches
							branches={overview.branches}
							current={status.branch}
							busy={busyBranch}
							switchHint={switchHint}
							onSwitch={switchBranch}
							onCreate={() => setIsNaming(true)}
							onDelete={deleteBranch}
						/>
					</div>
					<RevealWidget isOpen={isNaming}>
						<form
							className={editorStyles.git__naming}
							onSubmit={event => {
								event.preventDefault();
								createBranch();
							}}
						>
							<input
								ref={nameRef}
								type="text"
								name="branch"
								autoComplete="off"
								spellCheck={false}
								maxLength={100}
								aria-label={t("editor.git.branch-name")}
								placeholder={t("editor.git.branch-name")}
								className={editorStyles["git__branch-input"]}
								value={branchName}
								onChange={event => setBranchName(event.target.value.replace(/\s+/g, "-"))}
								onKeyDown={event => {
									if (event.key !== "Escape") return;
									event.preventDefault();
									event.stopPropagation();
									setIsNaming(false);
									setBranchName("");
								}}
							/>
							<ButtonWidget
								variant="secondary"
								size="small"
								borderRadius="12px"
								type="submit"
								text={t("editor.git.create-branch")}
								isLoading={!!busyBranch && busyBranch === branchName.trim()}
								isDisabled={!branchName.trim()}
							/>
						</form>
					</RevealWidget>
					<CrossfadeWidget swapKey={changes.length > 0 ? "changes" : "clean"}>
						{changes.length > 0 ? (
							<Changes
								changes={changes}
								onOpen={path => onOpenDiff(path, "work")}
							/>
						) : (
							<StyledTextWidget
								size="s12"
								weight="w400"
								className={editorStyles.doc__text}
							>
								{t("editor.git.clean")}
							</StyledTextWidget>
						)}
					</CrossfadeWidget>
					<form
						className={editorStyles.ai__form}
						onSubmit={event => {
							event.preventDefault();
							void commit();
						}}
						onKeyDown={event => {
							if (event.key !== "Enter" || !(IS_MAC ? event.metaKey : event.ctrlKey)) return;
							event.preventDefault();
							void commit();
						}}
					>
						<TextAreaWidget
							name="message"
							rows={2}
							maxHeight={120}
							placeholder={t("editor.git.message")}
							value={message}
							onChange={event => {
								setError(null);
								setMessage(event.target.value);
							}}
						/>
						<RevealWidget isOpen={draftCount > 0}>
							<NoticeWidget tone="warning">{t("editor.git.drafts", { count: draftCount })}</NoticeWidget>
						</RevealWidget>
						<RevealWidget isOpen={!!error}>
							<NoticeWidget>{error}</NoticeWidget>
						</RevealWidget>
						<ButtonWidget
							variant="primary"
							size="small"
							borderRadius="12px"
							type="submit"
							text={t("editor.git.commit")}
							isLoading={isCommitting}
							isDisabled={!message.trim() || changes.length === 0}
						/>
						<StyledTextWidget
							size="s12"
							weight="w400"
							className={editorStyles.git__shortcut}
						>
							{t("editor.git.commit-shortcut", { keys: IS_MAC ? "⌘+Enter" : "Ctrl+Enter" })}
						</StyledTextWidget>
					</form>
					<StyledTextWidget
						size="s14"
						weight="w600"
					>
						{t("editor.git.history")}
					</StyledTextWidget>
					<ol className={editorStyles.git__log}>
						{graph.rows.map(row => {
							const isOpened = opened === row.commit.hash;
							return (
								<li
									key={row.commit.hash}
									className={editorStyles.git__entry}
								>
									<button
										type="button"
										aria-expanded={isOpened}
										className={clsx(
											editorStyles.git__commit,
											{
												[editorStyles["git__commit--opened"]]: isOpened
											}
										)}
										onClick={() => toggle(row.commit.hash)}
									>
										<GraphCell
											row={row}
											width={graph.width}
										/>
										<span className={editorStyles.git__text}>
											<span className={editorStyles.git__subject}>
												{row.commit.refs.map(ref => (
													<span
														key={ref}
														className={editorStyles.git__ref}
													>
														{ref}
													</span>
												))}
												<span className={editorStyles.git__title}>{row.commit.subject}</span>
											</span>
											<span className={editorStyles.git__meta}>
												{`${row.commit.hash.slice(0, 7)} · ${row.commit.author} · ${formatRelative(row.commit.time, i18n.language)}`}
											</span>
										</span>
									</button>
									<RevealWidget isOpen={isOpened}>
										<div
											className={editorStyles.git__files}
											style={{ paddingLeft: graph.width * LANE_PX + 8 }}
										>
											<svg
												aria-hidden
												width={graph.width * LANE_PX}
												className={editorStyles.git__through}
											>
												{[...new Set(row.bottom.map(([, target]) => target))].map(lane => (
													<line
														key={lane}
														x1={laneX(lane)}
														x2={laneX(lane)}
														y1="0"
														y2="100%"
														stroke={colorOf(lane)}
													/>
												))}
											</svg>
											{details[row.commit.hash] ? (
												<Changes
													changes={details[row.commit.hash].changes}
													onOpen={path => onOpenDiff(path, row.commit.hash)}
												/>
											) : (
												<LoaderSpinnerWidget
													size={16}
													borderWidth={2}
												/>
											)}
										</div>
									</RevealWidget>
								</li>
							);
						})}
					</ol>
				</div>
			)}
		</CrossfadeWidget>
	);
}

EditorGit.displayName = "Editor.Git";