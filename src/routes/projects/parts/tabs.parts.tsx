import clsx from "clsx";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { ExternalIcon, PlusIcon } from "@/assets/icons/custom";
import { ArrowDown2Icon } from "@/assets/icons/iconly/bold";
import projectsStyles from "../projects.module.scss";
import { useLeavingList } from "@/hooks/leaving-list.use";
import { Project, ProjectDomain, ProjectEndpoint, ProjectPermission } from "@/interfaces/projects.interface";
import { ButtonWidget, CardWidget, CrossfadeWidget, NoticeWidget, RevealWidget, SegmentedControlWidget, StyledTextWidget, TagWidget, ToggleSwitchWidget, TooltipWidget } from "@/widget";
import { LEGACY_CONFIG_FILE } from "@/utils/code/shelly-toml.util";
import { fileIconOf } from "@/utils/files/file-icon.util";
import { formatRelative } from "@/utils/format.util";
import { fileRows, requiredFilesOf } from "@/utils/code/project-code.util";
import { Empty, Note, PERMISSIONS_EXAMPLE, Row, Schema } from "@/routes/projects/parts/common.parts";
import { permissionLabel } from "@/utils/permission.util";

const TreeIcon: React.FC<{ path: string; kind: "file" | "folder" }> = ({ path, kind }) => {
	const Icon = fileIconOf(path, kind);

	return (
		<Icon
			size={16}
			className={projectsStyles.tree__icon}
		/>
	);
}

TreeIcon.displayName = "Projects.TreeIcon";

export const Code: React.FC<{ project: Project; isConverting: boolean; onOpen: () => void; onConvert: () => void }> = ({ project, isConverting, onOpen, onConvert }) => {
	const { t } = useTranslation();
	const [closed, setClosed] = useState<string[]>([]);
	const isLegacy = project.configFile === LEGACY_CONFIG_FILE;
	const required = requiredFilesOf(project.files);
	const shownRows = new Set(fileRows(project.files.map(file => file.path), closed).map(row => `${row.kind}:${row.path}`));

	return (
		<CardWidget
			title={t("projects.code.title")}
			action={(
				<ButtonWidget
					variant="primary"
					size="small"
					borderRadius="12px"
					icon={ExternalIcon}
					text={t("projects.code.open")}
					onClick={onOpen}
				/>
			)}
		>
			<RevealWidget isOpen={isLegacy}>
				<NoticeWidget
					tone="warning"
					action={(
						<ButtonWidget
							variant="secondary"
							size="small"
							borderRadius="12px"
							text={t("projects.code.convert")}
							isLoading={isConverting}
							onClick={onConvert}
						/>
					)}
				>
					{t("projects.code.legacy")}
				</NoticeWidget>
			</RevealWidget>
			<div className={projectsStyles.tree}>
				{fileRows(project.files.map(file => file.path), []).map(row => {
					const indent = { paddingLeft: `calc(var(--spacing-small) + ${row.depth} * var(--spacing-extra-large))` }
					const isShown = shownRows.has(`${row.kind}:${row.path}`);
					if (row.kind === "folder") {
						const isClosed = closed.includes(row.path);
						return (
							<RevealWidget
								key={`${row.path}/`}
								isOpen={isShown}
							>
								<button
									type="button"
									aria-expanded={!isClosed}
									className={clsx(
										projectsStyles.tree__row,
										projectsStyles["tree__row--folder"]
									)}
									style={indent}
									onClick={() => setClosed(current => (isClosed ? current.filter(item => item !== row.path) : [...current, row.path]))}
								>
									<ArrowDown2Icon
										size={12}
										className={clsx(
											projectsStyles.tree__chevron,
											{
												[projectsStyles["tree__chevron--closed"]]: isClosed
											}
										)}
									/>
									<TreeIcon
									path={row.path}
									kind="folder"
								/>
									<span className={projectsStyles.tree__name}>{row.name}</span>
								</button>
							</RevealWidget>
						);
					}
					return (
						<RevealWidget
							key={row.path}
							isOpen={isShown}
						>
							<div
								className={projectsStyles.tree__row}
								style={indent}
							>
								<span className={projectsStyles.tree__chevron} />
								<TreeIcon
									path={row.path}
									kind="file"
								/>
								<span className={projectsStyles.tree__name}>{row.name}</span>
								<StyledTextWidget
									size="s12"
									weight="w400"
									className={projectsStyles.tree__text}
								>
									{t("projects.code.lines", { count: project.files.find(file => file.path === row.path)?.content.split("\n").length ?? 0 })}
								</StyledTextWidget>
								{required.includes(row.path) && <TagWidget tone="neutral">{t("projects.code.required")}</TagWidget>}
							</div>
						</RevealWidget>
					);
				})}
			</div>
			<Note>{t("projects.code.note")}</Note>
		</CardWidget>
	);
}

Code.displayName = "Projects.Code";

export const Api: React.FC<{ endpoints: ProjectEndpoint[]; canBePublic: boolean; onChange: (endpoint: ProjectEndpoint, isPublic: boolean) => void }> = ({
	endpoints, canBePublic, onChange
}) => {
	const { t, i18n } = useTranslation();

	return (
		<CardWidget title={t("projects.api.title")}>
			{endpoints.length > 0 ? (
				<div className={projectsStyles.rows}>
					{endpoints.map(endpoint => {
						const isLocked = !canBePublic && !endpoint.isPublic;
						const toggle = (
							<ToggleSwitchWidget
								label={t("projects.api.make-public", { path: endpoint.path })}
								isChecked={endpoint.isPublic}
								isDisabled={isLocked}
								onChange={isPublic => onChange(endpoint, isPublic)}
							/>
						);
						return (
							<Row
								key={endpoint.id}
								isMonospace
								title={(
									<>
										<span className={projectsStyles.row__method}>{endpoint.method ?? "WS"}</span>
										{endpoint.path}
									</>
								)}
								text={t("projects.api.requests", { count: endpoint.requestsToday, formatted: new Intl.NumberFormat(i18n.language).format(endpoint.requestsToday) })}
								side={(
									<>
										<TagWidget tone={endpoint.isPublic ? "warning" : "neutral"}>{t(endpoint.isPublic ? "projects.api.public" : "projects.api.private")}</TagWidget>
										{isLocked ? <TooltipWidget text={t("projects.api.needs-permission")}>{toggle}</TooltipWidget> : toggle}
									</>
								)}
							/>
						);
					})}
				</div>
			) : <Empty>{t("projects.api.empty")}</Empty>}
			<Note>{t("projects.api.note")}</Note>
		</CardWidget>
	);
}

Api.displayName = "Projects.Api";

export const Domains: React.FC<{
	domains: ProjectDomain[];
	isEdge: boolean;
	canAdd: boolean;
	removing: string | null;
	onAdd: () => void;
	onRecord: (domain: ProjectDomain) => void;
	onRemove: (domain: ProjectDomain) => void;
}> = ({ domains, isEdge, canAdd, removing, onAdd, onRecord, onRemove }) => {
	const { t, i18n } = useTranslation();
	const add = (
		<ButtonWidget
			variant="secondary"
			size="small"
			borderRadius="12px"
			icon={PlusIcon}
			text={t("projects.domains.add")}
			isDisabled={!canAdd}
			onClick={onAdd}
		/>
	);

	const domainRows = useLeavingList(domains, domain => domain.name);

	return (
		<CardWidget
			title={t("projects.domains.title")}
			action={canAdd ? add : <TooltipWidget text={t("projects.domains.needs-permission")}>{add}</TooltipWidget>}
		>
			<CrossfadeWidget swapKey={domains.length > 0 ? "list" : "empty"}>
				{domains.length > 0 ? (
					<div
						className={clsx(
							projectsStyles.rows,
							projectsStyles["rows--animated"]
						)}
					>
						{domainRows.map(({ item: domain, key, isPresent, isNew }) => (
							<RevealWidget
								key={key}
								isOpen={isPresent}
								isAppearing={isNew}
							>
								<Row
									isMonospace
									title={domain.name}
									text={t("projects.domains.added", { time: formatRelative(domain.addedAt, i18n.language) })}
									side={(
										<>
											<TagWidget tone="neutral">{t(isEdge ? "projects.domains.via-edge" : "projects.domains.via-tunnel")}</TagWidget>
											<TagWidget
												tone={domain.state === "active" ? "success" : "warning"}
												hasDot
											>
												{t(`projects.domains.states.${domain.state}`)}
											</TagWidget>
											<ButtonWidget
												variant="secondary"
												size="small"
												borderRadius="12px"
												text={t("projects.domains.record.open")}
												onClick={() => onRecord(domain)}
											/>
											<ButtonWidget
												variant="secondary"
												size="small"
												borderRadius="12px"
												text={t("projects.domains.remove")}
												isLoading={removing === domain.name}
												isDisabled={removing !== null && removing !== domain.name}
												onClick={() => onRemove(domain)}
											/>
										</>
									)}
								/>
							</RevealWidget>
						))}
					</div>
				) : <Empty>{t("projects.domains.empty")}</Empty>}
			</CrossfadeWidget>
			<Note>{t("projects.domains.note")}</Note>
		</CardWidget>
	);
}

Domains.displayName = "Projects.Domains";

export const Logs: React.FC<{ logs: Project["logs"] }> = ({ logs }) => {
	const { t, i18n } = useTranslation();
	const [filter, setFilter] = useState<"all" | "problems">("all");
	const lines = filter === "all" ? logs : logs.filter(line => line.level !== "info");
	const time = new Intl.DateTimeFormat(i18n.language, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });

	return (
		<CardWidget
			title={t("projects.logs.title")}
			action={(
				<SegmentedControlWidget
					label={t("projects.logs.filter")}
					options={[{ value: "all", label: t("projects.logs.all") }, { value: "problems", label: t("projects.logs.problems") }]}
					value={filter}
					onChange={setFilter}
				/>
			)}
		>
			{lines.length > 0 ? (
				<div
					data-selectable
					className={projectsStyles.logs}
				>
					{lines.map(line => (
						<div
							key={line.id}
							className={clsx(
								projectsStyles.log,
								projectsStyles[`log--${line.level}`]
							)}
						>
							<span className={projectsStyles.log__time}>{time.format(line.time)}</span>
							<span className={projectsStyles.log__level}>{t(`projects.logs.levels.${line.level}`)}</span>
							<span className={projectsStyles.log__text}>{line.text}</span>
						</div>
					))}
				</div>
			) : <Empty>{t("projects.logs.empty")}</Empty>}
			<Note>{t("projects.logs.note")}</Note>
		</CardWidget>
	);
}

Logs.displayName = "Projects.Logs";

export const Permissions: React.FC<{
	permissions: ProjectPermission[];
	source: string;
	onChange: (permission: ProjectPermission, isGranted: boolean) => void;
	onInterface: () => void;
}> = ({ permissions, source, onChange, onInterface }) => {
	const { t } = useTranslation();

	return (
		<CardWidget title={t("projects.permissions.title")}>
			{permissions.length === 0 && (
				<>
					<Empty>{t("projects.permissions.empty")}</Empty>
					<Schema
						source={PERMISSIONS_EXAMPLE}
						title={t("projects.schema.how-title")}
						note={t("projects.schema.how-permissions")}
					/>
				</>
			)}
			<div className={projectsStyles.rows}>
				{permissions.map(permission => (
					<Row
						key={permission.key}
						title={permissionLabel(t, permission)}
						text={t(permission.kind === "public" ? "projects.permissions.public-elsewhere" : `projects.permissions.hints.${permission.kind}`)}
						side={permission.kind === "public" ? (
							<ButtonWidget
								variant="secondary"
								size="small"
								borderRadius="12px"
								text={t("projects.permissions.to-interface")}
								onClick={onInterface}
							/>
						) : (
							<ToggleSwitchWidget
								label={permissionLabel(t, permission)}
								isChecked={permission.isGranted}
								onChange={isGranted => onChange(permission, isGranted)}
							/>
						)}
					/>
				))}
			</div>
			{permissions.length > 0 && (
				<Schema
					source={source}
					note={t("projects.schema.permissions-note")}
				/>
			)}
			<Note>{t("projects.permissions.note")}</Note>
		</CardWidget>
	);
}

Permissions.displayName = "Projects.Permissions";