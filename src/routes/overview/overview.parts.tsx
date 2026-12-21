import clsx from "clsx";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { CameraIcon, ChatIcon, FolderIcon, GlobeIcon, SendIcon, TimeCircleIcon, VolumeUpIcon } from "@/assets/icons/iconly/bold";
import { CloudIcon } from "@/assets/icons/custom";
import overviewStyles from "./overview.module.scss";
import { FileCategory, Overview as OverviewData, ProjectIcon } from "@/interfaces/overview.interface";
import {
	BarChartWidget, CardWidget, ChipWidget, CrossfadeWidget, ListItemWidget, ListSkeletonWidget, ListWidget, RevealWidget, SegmentedControlWidget, SegmentsWidget,
	SkeletonHeadingWidget, SkeletonLineWidget, SkeletonWidget, StatSkeletonWidget, StatWidget, StyledTextWidget, SwapWidget, TagWidget
} from "@/widget";
import { formatBytes, formatDays, formatPercent, formatRelative, formatWeekday, pickLocalized } from "@/utils/format.util";
import { fileLink } from "@/utils/files/file-link.util";

const PROJECT_ICONS = { folder: FolderIcon, camera: CameraIcon, bot: ChatIcon, music: VolumeUpIcon, globe: GlobeIcon } satisfies Record<ProjectIcon, unknown>;
const CATEGORY_COLORS: Record<FileCategory, string> = {
	photos: "var(--base-color-category-photos)",
	videos: "var(--base-color-category-videos)",
	documents: "var(--base-color-category-documents)",
	other: "var(--base-color-category-other)"
}
const FILE_LABELS: Record<FileCategory, string> = { photos: "JPG", videos: "MP4", documents: "PDF", other: "ZIP" }

const fileLabelOf = (name: string, category: FileCategory): string => {
	const extension = name.includes(".") ? name.split(".").pop() ?? "" : "";
	return extension && extension.length <= 4 ? extension.toUpperCase() : FILE_LABELS[category];
}
const CATEGORIES: FileCategory[] = ["photos", "videos", "documents", "other"];
const WEEK_DAYS = 7;

const lastDays = (count: number): number[] => Array.from({ length: count }, (_, index) => {
	const day = new Date();
	day.setHours(12, 0, 0, 0);
	day.setDate(day.getDate() - (count - 1 - index));
	return day.getTime();
});

const sameDay = (left: number, right: number): boolean => new Date(left).toDateString() === new Date(right).toDateString();

const Stats: React.FC<{ data: OverviewData }> = ({ data }) => {
	const { t, i18n } = useTranslation();
	const { stats, statsHistory } = data;
	const language = i18n.language;
	const failing = stats.projectsFailing;
	const stopped = stats.projectsTotal - stats.projectsRunning - failing;
	const projectsFoot = [
		...(failing > 0 ? [t("overview.stats.failing", { count: failing })] : []),
		...(stopped > 0 ? [t("overview.stats.stopped", { count: stopped })] : [])
	].join(" · ");

	return (
		<div className={overviewStyles.overview__stats}>
			<StatWidget
				label={t("overview.stats.free")}
				value={formatBytes(stats.totalBytes - stats.usedBytes, language)}
				suffix={t("overview.stats.of", { total: formatBytes(stats.totalBytes, language) })}
				foot={t("overview.stats.used", { percent: formatPercent(stats.usedBytes / stats.totalBytes, language), pool: stats.pool })}
				history={statsHistory.space}
			/>
			<StatWidget
				label={t("overview.stats.projects")}
				value={String(stats.projectsRunning)}
				suffix={t("overview.stats.running")}
				foot={projectsFoot || t("overview.stats.all-ok")}
				history={statsHistory.projects}
			/>
			<StatWidget
				label={t("overview.stats.snapshot")}
				value={stats.lastSnapshotAt === null ? "—" : formatRelative(stats.lastSnapshotAt, language)}
				foot={stats.snapshotsToday === null ? t("overview.stats.snapshots-off") : t("overview.stats.snapshots", { count: stats.snapshotsToday })}
				history={statsHistory.snapshots}
			/>
			<StatWidget
				label={t("overview.stats.uptime")}
				value={formatDays(Date.now() - stats.bootedAt, language)}
				foot={stats.system}
				history={statsHistory.uptime}
			/>
		</div>
	);
}

Stats.displayName = "Overview.Stats";

const Projects: React.FC<{ data: OverviewData }> = ({ data }) => {
	const { t, i18n } = useTranslation();

	return (
		<CardWidget
			title={t("overview.projects.title")}
			action={<ChipWidget to="/projects">{t("overview.all")}</ChipWidget>}
		>
			<CrossfadeWidget swapKey={data.projects.length === 0 ? "empty" : "list"}>
				{data.projects.length === 0 ? (
					<StyledTextWidget
						size="s14"
						weight="w400"
						className={overviewStyles.overview__note}
					>
						{t("overview.projects.empty")}
					</StyledTextWidget>
				) : (
					<ListWidget>
						{data.projects.map(project => (
							<ListItemWidget
								key={project.id}
								to={`/projects/${encodeURIComponent(project.id)}`}
								icon={PROJECT_ICONS[project.icon]}
								iconTone="dark"
								image={project.logo}
								title={pickLocalized(project.name, i18n.language)}
								text={pickLocalized(project.description, i18n.language)}
								side={(
									<TagWidget
										tone={project.isFailing ? "warning" : project.isRunning ? "success" : "neutral"}
										isPlain
										hasDot
									>
										{t(`overview.projects.${project.isFailing ? "failing" : project.isRunning ? "running" : "stopped"}`)}
									</TagWidget>
								)}
							/>
						))}
					</ListWidget>
				)}
			</CrossfadeWidget>
		</CardWidget>
	);
}

Projects.displayName = "Overview.Projects";

const Tasks: React.FC<{ data: OverviewData }> = ({ data }) => {
	const { t, i18n } = useTranslation();

	return (
		<CardWidget
			title={t("overview.tasks.title")}
			action={<ChipWidget to="/tasks">{t("overview.all")}</ChipWidget>}
		>
			<CrossfadeWidget swapKey={data.tasks.length === 0 ? "empty" : "list"}>
				{data.tasks.length === 0 ? (
					<StyledTextWidget
						size="s14"
						weight="w400"
						className={overviewStyles.overview__note}
					>
						{t("overview.tasks.empty")}
					</StyledTextWidget>
				) : (
					<ListWidget>
						{data.tasks.map(task => (
							<ListItemWidget
								key={task.id}
								to={`/tasks?open=${encodeURIComponent(task.id)}`}
								icon={TimeCircleIcon}
								title={task.name}
								text={[
									pickLocalized(task.project, i18n.language),
									pickLocalized(task.schedule, i18n.language),
									...(task.isOk === null ? [] : [t(`overview.tasks.${task.isOk ? "ok" : "failed"}`)])
								].join(" · ")}
								side={task.lastRunAt === null ? t("overview.tasks.not-yet") : formatRelative(task.lastRunAt, i18n.language)}
							/>
						))}
					</ListWidget>
				)}
			</CrossfadeWidget>
		</CardWidget>
	);
}

Tasks.displayName = "Overview.Tasks";

const Storage: React.FC<{ data: OverviewData }> = ({ data }) => {
	const { t, i18n } = useTranslation();
	const { storage } = data;
	const language = i18n.language;
	const hasFiles = CATEGORIES.some(category => storage.byCategory[category] > 0);

	return (
		<CardWidget
			title={t("overview.storage.title")}
			action={(
				storage.layout === null ? (
					<TagWidget tone="neutral">{t("overview.storage.plain")}</TagWidget>
				) : (
					<TagWidget tone={storage.layout === "single" || storage.isDegraded ? "warning" : "success"}>
						{[
							storage.layout === "single" ? null : t(`overview.storage.layouts.${storage.layout}`, { count: storage.groupCount ?? 0 }),
							t("overview.storage.disks", { count: storage.diskCount ?? 0 }),
							storage.layout === "single" ? t("overview.storage.unprotected") : storage.isDegraded ? t("overview.storage.degraded") : null
						].filter(Boolean).join(" · ")}
					</TagWidget>
				)
			)}
		>
			<div className={overviewStyles.overview__total}>
				<small>{t("overview.storage.used")}</small>
				<b>
					{t("overview.storage.used-value", {
						used: formatBytes(storage.usedBytes, language),
						percent: formatPercent(storage.usedBytes / storage.totalBytes, language),
						total: formatBytes(storage.totalBytes, language)
					})}
				</b>
			</div>
			<CrossfadeWidget swapKey={hasFiles ? "segments" : "empty"}>
				{hasFiles ? (
					<SegmentsWidget
						segments={CATEGORIES.map(category => ({
							label: t(`overview.categories.${category}`),
							value: formatBytes(storage.byCategory[category], language),
							weight: storage.byCategory[category],
							color: CATEGORY_COLORS[category]
						}))}
					/>
				) : (
					<StyledTextWidget
						size="s14"
						weight="w400"
						className={overviewStyles.overview__note}
					>
						{t("overview.storage.no-files")}
					</StyledTextWidget>
				)}
			</CrossfadeWidget>
			<RevealWidget isOpen={data.remotes.length > 0}>
				<div className={overviewStyles.overview__remotes}>
					<StyledTextWidget
						size="s12"
						weight="w400"
						className={overviewStyles.overview__note}
					>
						{t("overview.storage.remotes")}
					</StyledTextWidget>
					{data.remotes.map(remote => (
						<div
							key={remote.name}
							className={overviewStyles.overview__remote}
						>
							<span
								aria-hidden
								className={overviewStyles["overview__remote-icon"]}
							>
								<CloudIcon size={16} />
							</span>
							<StyledTextWidget
								size="s14"
								weight="w500"
							>
								{remote.name}
							</StyledTextWidget>
							<StyledTextWidget
								size="s12"
								weight="w400"
								className={overviewStyles.overview__note}
							>
								{[
									"R2",
									formatBytes(remote.usedBytes, language),
									t("overview.storage.objects", { count: remote.objects, formatted: new Intl.NumberFormat(language).format(remote.objects) })
								].join(" · ")}
							</StyledTextWidget>
						</div>
					))}
				</div>
			</RevealWidget>
		</CardWidget>
	);
}

Storage.displayName = "Overview.Storage";

const Actions: React.FC<{ data: OverviewData }> = ({ data }) => {
	const { t } = useTranslation();
	const isZfs = data.storage.layout !== null;
	const actions = [
		...(isZfs ? [["snapshot", "/storage"], ["check", "/storage"]] as const : []),
		...(data.projects.length > 0 ? [["restart", "/projects"]] as const : [])
	];

	return (
		<CardWidget
			title={t("overview.actions.title")}
			isDark
		>
			{actions.length > 0 && (
				<div className={overviewStyles.overview__pills}>
					{actions.map(([action, to]) => (
						<Link
							key={action}
							to={to}
							className={overviewStyles.overview__pill}
						>
							{t(`overview.actions.${action}`)}
						</Link>
					))}
				</div>
			)}
			<div
				className={clsx(
					overviewStyles.overview__terminal,
					{
						[overviewStyles["overview__terminal--alone"]]: actions.length === 0
					}
				)}
			>
				<div className={overviewStyles["overview__terminal-head"]}>
					<span>{t("overview.actions.terminal")}</span>
					<span>{t("overview.actions.soon")}</span>
				</div>
				<div className={overviewStyles["overview__terminal-input"]}>
					<span>{isZfs ? "zpool status" : "df -h"}</span>
					<span className={overviewStyles.overview__send}>
						<SendIcon size={15} />
					</span>
				</div>
			</div>
		</CardWidget>
	);
}

Actions.displayName = "Overview.Actions";

const Load: React.FC<{ data: OverviewData }> = ({ data }) => {
	const { t, i18n } = useTranslation();
	const language = i18n.language;
	const [metric, setMetric] = useState<"cpu" | "memory">("cpu");
	const measured = metric === "cpu" ? data.cpuWeek : data.memory.week;
	const days = lastDays(WEEK_DAYS);
	const week = days.map(day => measured.find(entry => sameDay(entry.day, day))?.percent ?? null);
	const today = days.length - 1;
	const bars = days.map((time, index) => {
		const day = formatWeekday(time, language);
		const percent = week[index];
		return {
			label: day,
			value: percent,
			tip: percent === null ? t("overview.load.no-data", { day }) : t("overview.load.tip", { day, percent: formatPercent(percent / 100, language) })
		}
	});

	return (
		<CardWidget
			title={t("overview.load.title")}
			action={(
				<SegmentedControlWidget
					label={t("overview.load.metric")}
					size="small"
					options={[{ value: "cpu", label: t("overview.load.cpu") }, { value: "memory", label: t("overview.load.memory") }]}
					value={metric}
					onChange={setMetric}
				/>
			)}
		>
			<BarChartWidget
				label={t(`overview.load.${metric}`)}
				bars={bars}
				highlight={today}
				axis={[100, 75, 50, 25, 0].map(value => formatPercent(value / 100, language))}
			/>
			<StyledTextWidget
				size="s12"
				weight="w400"
				className={overviewStyles.overview__note}
			>
				<SwapWidget swapKey={metric}>
					{metric === "cpu"
						? t("overview.load.now-cpu", { percent: formatPercent((week[today] ?? 0) / 100, language) })
						: t("overview.load.now-memory", {
							used: formatBytes(data.memory.usedBytes, language),
							total: formatBytes(data.memory.totalBytes, language),
							percent: formatPercent(data.memory.usedBytes / data.memory.totalBytes, language)
						})}
				</SwapWidget>
			</StyledTextWidget>
		</CardWidget>
	);
}

Load.displayName = "Overview.Load";

const Files: React.FC<{ data: OverviewData }> = ({ data }) => {
	const { t, i18n } = useTranslation();
	const language = i18n.language;

	return (
		<CardWidget
			title={t("overview.files.title")}
			action={<ChipWidget to="/files">{t("overview.all")}</ChipWidget>}
		>
			<CrossfadeWidget swapKey={data.recentFiles.length === 0 ? "empty" : "list"}>
				{data.recentFiles.length === 0 ? (
					<StyledTextWidget
						size="s14"
						weight="w400"
						className={overviewStyles.overview__note}
					>
						{t("overview.files.empty")}
					</StyledTextWidget>
				) : (
					<ListWidget>
						{data.recentFiles.map(file => (
							<ListItemWidget
								key={file.id}
								icon={fileLabelOf(file.name, file.category)}
								iconColor={CATEGORY_COLORS[file.category]}
								iconTextColor={file.category === "photos" ? "var(--base-color-category-photos-text)" : undefined}
								title={file.name}
								text={`${formatBytes(file.sizeBytes, language)} · ${t(`overview.categories.${file.category}`)}`}
								side={formatRelative(file.modifiedAt, language)}
								to={fileLink(file.volume, file.path)}
							/>
						))}
					</ListWidget>
				)}
			</CrossfadeWidget>
		</CardWidget>
	);
}

Files.displayName = "Overview.Files";

const SKELETON_BARS = [52, 70, 36, 58, 64, 46, 90];

const SkeletonListCard: React.FC<{ heading: number; side: number }> = ({ heading, side }) => (
	<CardWidget>
		<SkeletonHeadingWidget
			width={heading}
			action={44}
			actionHeight={26}
		/>
		<ListSkeletonWidget
			rows={5}
			side={side}
		/>
	</CardWidget>
);

SkeletonListCard.displayName = "Overview.SkeletonListCard";

const Skeleton: React.FC = () => (
	<>
		<div className={overviewStyles.overview__stats}>
			{[0, 1, 2, 3].map(index => <StatSkeletonWidget key={index} />)}
		</div>
		<div className={overviewStyles.overview__grid}>
			<SkeletonListCard
				heading={80}
				side={64}
			/>
			<SkeletonListCard
				heading={70}
				side={84}
			/>
			<CardWidget>
				<SkeletonHeadingWidget
					width={100}
					action={150}
					actionHeight={22}
				/>
				<SkeletonWidget
					height={76}
					rounded="12px"
				/>
				<span className={overviewStyles.overview__skeleton}>
					<SkeletonWidget height={12} />
					<SkeletonWidget
						height={8}
						rounded="pill"
					/>
					<SkeletonWidget
						width="80%"
						height={10}
					/>
				</span>
			</CardWidget>
		</div>
		<div className={overviewStyles.overview__grid}>
			<CardWidget>
				<SkeletonHeadingWidget
					width={140}
					actionHeight={22}
				/>
				<SkeletonWidget
					height={95}
					rounded="12px"
					className={overviewStyles["overview__skeleton-terminal"]}
				/>
			</CardWidget>
			<CardWidget>
				<SkeletonHeadingWidget
					width={150}
					action={160}
					actionHeight={36}
				/>
				<span className={overviewStyles["overview__skeleton-chart"]}>
					{SKELETON_BARS.map((height, index) => (
						<SkeletonWidget
							key={index}
							height={Math.round(height * 1.8)}
						/>
					))}
				</span>
				<SkeletonLineWidget
					width="54%"
					box={16}
				/>
			</CardWidget>
			<SkeletonListCard
				heading={130}
				side={84}
			/>
		</div>
	</>
);

Skeleton.displayName = "Overview.Skeleton";

export const Overview = { Stats, Projects, Tasks, Storage, Actions, Load, Files, Skeleton }