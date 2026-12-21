import clsx from "clsx";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import projectsStyles from "./projects.module.scss";
import { primeCache, useCachedState } from "@/hooks/cached-state.use";
import { markRevealed, useRevealOnce } from "@/hooks/reveal.use";
import { useRealtimeEvent } from "@/hooks/realtime/realtime-event.use";
import { useRealtimeNode } from "@/hooks/realtime/realtime-node.use";
import { editorApi } from "@/api/editor.api";
import { isPreview } from "@/api/mock.api";
import { projectWindowApi } from "@/api/project-window.api";
import { projectsApi } from "@/api/projects.api";
import { widgetsApi } from "@/api/widgets.api";
import { askablePermissions, PermissionsRequestPopup } from "@/routes/projects/parts/permissions-request.popup";
import { Project, ProjectDomain, ProjectEndpoint, ProjectLimits, ProjectPermission, Projects as ProjectsData, ProjectTab, SettingValues } from "@/interfaces/projects.interface";
import { CreateProjectPopup } from "@/routes/projects/create-project.popup";
import { Projects } from "@/routes/projects/projects.parts";
import { ActionsWidget, ButtonWidget, CardWidget, CrossfadeWidget, InputFloatingWidget, NoticeWidget, PopupWidget, RevealWidget, SegmentedControlWidget, SkeletonRevealOnceWidget, SkeletonWidget, SwapWidget, TagWidget } from "@/widget";
import { errorMessage } from "@/utils/api-error.util";
import { pickLocalized } from "@/utils/format.util";
import { forgetStorage } from "@/utils/page-storage.util";
import { projectInterface } from "@/utils/code/project-code.util";
import { hasErrors, isSame } from "@/utils/project-settings.util";

let lastProjectId: string | null = null;

const TABS: ProjectTab[] = ["interface", "code", "map", "settings", "api", "domains", "logs", "permissions"];

export const ProjectsRoute: React.FC = () => {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	const location = useLocation();
	const [permissionRequest, setPermissionRequest] = useState<ProjectPermission[] | null>(null);
	const [isConverting, setIsConverting] = useState(false);
	const { id: idParam, tab: tabParam } = useParams();
	const tab = TABS.find(item => item === tabParam) ?? "settings";
	const [data, setData] = useCachedState<ProjectsData>("projects");
	const [reloadedFor, setReloadedFor] = useState<string | null>(null);
	const isUnknown = !!data && !data.projects.some(item => item.id === idParam);
	const isCheckingUnknown = isUnknown && !!idParam && reloadedFor !== idParam;
	const id = !data || !isUnknown || isCheckingUnknown
		? idParam
		: (data.projects.find(item => item.id === lastProjectId) ?? data.projects[0])?.id;
	const [project, setProject] = useCachedState<Project>(`project:${id ?? ""}`);
	const [edited, setEdited] = useState<{ id: string; values: SettingValues } | null>(null);
	const [isSaving, setIsSaving] = useState(false);
	const [isSaved, setIsSaved] = useState(false);
	const [busy, setBusy] = useState<"start" | "stop" | "restart" | "logo" | null>(null);
	const [domain, setDomain] = useState<string | null>(null);
	const [domainError, setDomainError] = useState<string | null>(null);
	const [isAddingDomain, setIsAddingDomain] = useState(false);
	const [removingDomain, setRemovingDomain] = useState<string | null>(null);
	const [recordOf, setRecordOf] = useState<string | null>(null);
	const [isChecking, setIsChecking] = useState(false);
	const [copied, setCopied] = useState<string | null>(null);
	const [isDeleting, setIsDeleting] = useState(false);
	const [isRemoving, setIsRemoving] = useState(false);
	const [deleteError, setDeleteError] = useState<string | null>(null);
	const [isCreating, setIsCreating] = useState(false);
	const [isSwitchingSite, setIsSwitchingSite] = useState(false);
	const domainRef = useRef<HTMLInputElement>(null);
	const load = useCallback(async () => {
		const found = await projectsApi.list();
		setData(found);
		await Promise.all(found.projects.map(item => (
			projectsApi.get(item.id).then(details => primeCache(`project:${item.id}`, details)).catch(() => undefined)
		)));
	}, []);
	const { status } = useRealtimeNode("projects", load);
	useRealtimeEvent("projects:updated", () => {
		void load().catch(() => undefined);
		if (id) void projectsApi.get(id).then(setProject).catch(() => undefined);
	});
	const listed = data?.projects.find(item => item.id === id) ?? null;
	const isPageLoaded = !!data && (data.projects.length === 0 || (!!listed && !!project));
	const isPageRevealed = useRevealOnce("section", "projects", isPageLoaded);
	if (isPageRevealed && listed) markRevealed("project", listed.id);
	const draft = project && edited?.id === project.id ? edited.values : project?.values ?? {}
	const setDraft = (values: SettingValues) => project && setEdited({ id: project.id, values });

	useEffect(() => {
		if (id) lastProjectId = id;
	}, [id]);

	useEffect(() => {
		if (!isCheckingUnknown || !idParam) return;
		void load().catch(() => undefined).finally(() => setReloadedFor(idParam));
	}, [isCheckingUnknown, idParam, load]);

	useEffect(() => {
		const asked = (location.state as { askPermissions?: string } | null)?.askPermissions;
		if (!asked || !project || project.id !== asked) return;
		setPermissionRequest(askablePermissions(project.permissions));
		navigate(location.pathname, { replace: true, state: null });
	}, [location.state, project?.id]);

	useEffect(() => {
		setIsSaved(false);
		if (!id || !listed) return;
		let isActive = true;
		void projectsApi.get(id).then(found => isActive && setProject(found)).catch(() => undefined);
		return () => {
			isActive = false;
		}
	}, [id, !!listed]);

	useEffect(() => {
		if (domain !== null) domainRef.current?.focus();
	}, [domain !== null]);

	useEffect(() => {
		if (!isSaved) return;
		const timer = setTimeout(() => setIsSaved(false), 2500);
		return () => clearTimeout(timer);
	}, [isSaved]);

	const update = (changes: Partial<Project> | ((project: Project) => Partial<Project>)) => {
		const apply = (item: Project): Project => ({ ...item, ...(typeof changes === "function" ? changes(item) : changes) });
		setProject(current => current && apply(current));
		setData(current => current && { ...current, projects: current.projects.map(item => (item.id === id ? apply(item) : item)) });
	}

	const setEndpointPublic = async (endpoint: ProjectEndpoint, isPublic: boolean) => {
		if (!project) return;
		const apply = (value: boolean) => update(current => ({ endpoints: current.endpoints.map(item => (item.id === endpoint.id ? { ...item, isPublic: value } : item)) }));
		apply(isPublic);
		try {
			apply(await projectsApi.setEndpointPublic(project.id, endpoint.id, isPublic));
		} catch {
			apply(endpoint.isPublic);
		}
	}

	const convertConfig = async () => {
		if (!project) return;
		setIsConverting(true);
		try {
			await projectsApi.convertConfig(project.id);
			setProject(await projectsApi.get(project.id));
		} finally {
			setIsConverting(false);
		}
	}

	const setSitePublic = async (isPublic: boolean) => {
		if (!project) return;
		setIsSwitchingSite(true);
		try {
			await projectsApi.setSitePublic(project.id, isPublic);
			setProject(await projectsApi.get(project.id));
		} finally {
			setIsSwitchingSite(false);
		}
	}

	const setSiteFiles = async (isOpen: boolean) => {
		if (!project) return;
		setIsSwitchingSite(true);
		try {
			await projectsApi.setSiteFiles(project.id, isOpen);
			setProject(await projectsApi.get(project.id));
		} finally {
			setIsSwitchingSite(false);
		}
	}

	const setPermission = async (permission: ProjectPermission, isGranted: boolean) => {
		if (!project) return;
		const apply = (value: boolean) => update(current => ({ permissions: current.permissions.map(item => (item.key === permission.key ? { ...item, isGranted: value } : item)) }));
		apply(isGranted);
		try {
			apply(await projectsApi.setPermission(project.id, permission.key, isGranted));
		} catch {
			apply(permission.isGranted);
		}
	}

	const addDomain = async () => {
		if (!project || domain === null || isAddingDomain) return;
		const name = domain.trim().toLowerCase();
		if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(name)) {
			setDomainError(t("projects.domains.form.invalid"));
			return;
		}
		setIsAddingDomain(true);
		setDomainError(null);
		try {
			const added = await projectsApi.addDomain(project.id, name);
			update(current => ({ domains: [...current.domains.filter(item => item.name !== added.name), added] }));
			setDomain(null);
			setRecordOf(added.name);
		} catch (caught) {
			setDomainError(errorMessage(caught));
		} finally {
			setIsAddingDomain(false);
		}
	}

	const checkDomain = async (name: string) => {
		if (!project) return;
		setIsChecking(true);
		try {
			const state = await projectsApi.checkDomain(project.id, name);
			update(current => ({ domains: current.domains.map(item => (item.name === name ? { ...item, state } : item)) }));
		} finally {
			setIsChecking(false);
		}
	}

	const copy = (key: string, text: string) => {
		void navigator.clipboard.writeText(text).then(() => setCopied(key)).catch(() => undefined);
	}

	const setLogo = async (logo: string | null) => {
		if (!project) return;
		setBusy("logo");
		try {
			const saved = await projectsApi.setLogo(project.id, logo);
			update({ customLogo: saved });
			if (!isPreview()) setProject(await projectsApi.get(project.id));
		} finally {
			setBusy(null);
		}
	}

	const setLimits = async (limits: ProjectLimits) => {
		if (!project) return;
		update({ limits: await projectsApi.setLimits(project.id, limits) });
	}

	const removeDomain = async (removed: ProjectDomain) => {
		if (!project) return;
		setRemovingDomain(removed.name);
		try {
			await projectsApi.removeDomain(project.id, removed.name);
			update(current => ({ domains: current.domains.filter(item => item.name !== removed.name) }));
		} finally {
			setRemovingDomain(null);
		}
	}

	const save = async () => {
		if (!project) return;
		setIsSaving(true);
		try {
			const values = await projectsApi.save(project.id, draft);
			update({ values });
			setDraft(values);
			setIsSaved(true);
		} finally {
			setIsSaving(false);
		}
	}

	const run = async (isRunning: boolean) => {
		if (!project) return;
		setBusy(isRunning ? "start" : "stop");
		try {
			const running = await projectsApi.setRunning(project.id, isRunning);
			update({ isRunning: running, startedAt: running ? Date.now() : null });
		} finally {
			setBusy(null);
		}
	}

	const remove = async () => {
		if (!project || isRemoving) return;
		setIsRemoving(true);
		setDeleteError(null);
		try {
			await projectsApi.remove(project.id);
			void projectWindowApi.forget(project.id);
			forgetStorage(project.id);
			setData(current => current && { ...current, projects: current.projects.filter(item => item.id !== project.id) });
			setProject(null);
			setIsDeleting(false);
			navigate("/projects", { replace: true });
		} catch (caught) {
			setDeleteError(errorMessage(caught));
		} finally {
			setIsRemoving(false);
		}
	}

	const restart = async () => {
		if (!project) return;
		setBusy("restart");
		try {
			update({ startedAt: await projectsApi.restart(project.id) });
			void widgetsApi.reloadProject(project.id).catch(() => undefined);
		} finally {
			setBusy(null);
		}
	}

	const isChanged = !!project && !isSame(draft, project.values);
	const isInvalid = !!project && hasErrors(project.schema, draft);
	const volume = project?.schema.some(field => field.kind === "volume") ? String(project.values.volume ?? "") : null;
	const shownDomain = project?.domains.find(item => item.name === recordOf) ?? null;

	return (
		<main>
			<div className={projectsStyles.projects__hello}>
				<h1>
					<SwapWidget swapKey={isPageRevealed && data ? (listed ? `project:${listed.id}` : "title") : "skeleton"}>
						{isPageRevealed && data ? (listed ? pickLocalized(listed.name, i18n.language) : t("projects.title")) : (
							<SkeletonWidget
								width={200}
								height={30}
								rounded="12px"
								className={projectsStyles.title__skeleton}
							/>
						)}
					</SwapWidget>
				</h1>
				<p>{t("projects.subtitle")}</p>
			</div>
			<RevealWidget isOpen={status === "error" && !data}>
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
					{t("projects.failed")}
				</NoticeWidget>
			</RevealWidget>
			{listed && id !== idParam && (
				<Navigate
					to={`/projects/${listed.id}`}
					replace
				/>
			)}
			<RevealWidget isOpen={isPageRevealed && !!data && data.projects.length === 0}>
				<CardWidget title={t("projects.empty.title")}>
					<div className={projectsStyles["projects__empty"]}>
						<p>{t("projects.empty.text")}</p>
						<ButtonWidget
							variant="primary"
							borderRadius="12px"
							text={t("projects.empty.create")}
							onClick={() => setIsCreating(true)}
						/>
					</div>
				</CardWidget>
			</RevealWidget>
			{!isPageRevealed && status !== "error" && <Projects.Skeleton tab={tab} />}
			{isPageRevealed && data && listed && (
				<div className={projectsStyles.projects__tabs}>
					<SegmentedControlWidget
						label={t("projects.tabs.label")}
						options={TABS.map(value => ({
							value,
							label: t(`projects.tabs.${value}`),
							disabledHint: value === "interface" && !projectInterface(project ?? listed) && !(project ?? listed).permissions.some(permission => permission.kind === "public") ? t("projects.tabs.no-interface") : undefined
						}))}
						value={tab}
						onChange={value => navigate(value === "settings" ? `/projects/${listed.id}` : `/projects/${listed.id}/${value}`, { replace: true })}
					/>
				</div>
			)}
			{isPageRevealed && data && listed && (
				<div className={projectsStyles.projects__grid}>
					<Projects.List
						projects={data.projects}
						tab={tab}
					/>
					<SkeletonRevealOnceWidget
						key={listed.id}
						scope="project"
						id={listed.id}
						isLoaded={!!project}
						skeleton={<Projects.DetailSkeleton tab={tab} />}
						className={projectsStyles.projects__detail}
						slotClassName={projectsStyles["projects__detail-slot"]}
					>
						{project && (
							<>
								<CrossfadeWidget
									swapKey={`${project.id}:${tab}`}
									className={clsx(
										projectsStyles.projects__pane,
										{
											[projectsStyles.projects__wide]: tab === "interface" || tab === "map"
										}
									)}
								>
									{tab === "interface" && (
										<Projects.Interface
											project={project}
											isSwitching={isSwitchingSite}
											onSite={isPublic => void setSitePublic(isPublic).catch(() => undefined)}
											onSiteFiles={isOpen => void setSiteFiles(isOpen).catch(() => undefined)}
											onEditor={() => void editorApi.open(project.id).catch(() => undefined)}
										/>
									)}
									{tab === "code" && (
										<Projects.Code
											project={project}
											isConverting={isConverting}
											onOpen={() => void editorApi.open(project.id).catch(() => undefined)}
											onConvert={() => void convertConfig().catch(() => undefined)}
										/>
									)}
									{tab === "map" && (
										<Projects.Map
											project={project}
											onOpen={(file, line) => void editorApi.open(project.id, { file, line }).catch(() => undefined)}
										/>
									)}
									{tab === "api" && (
										<Projects.Api
											endpoints={project.endpoints}
											canBePublic={project.permissions.some(permission => permission.kind === "public")}
											onChange={(endpoint, isPublic) => void setEndpointPublic(endpoint, isPublic)}
										/>
									)}
									{tab === "domains" && (
										<Projects.Domains
											domains={project.domains}
											isEdge={project.edge?.state === "live"}
											canAdd={project.permissions.some(permission => permission.kind === "public")}
											removing={removingDomain}
											onAdd={() => {
												setDomainError(null);
												setDomain("");
											}}
											onRecord={shown => {
									setCopied(null);
									setRecordOf(shown.name);
								}}
								onRemove={removed => void removeDomain(removed).catch(() => undefined)}
										/>
									)}
									{tab === "domains" && (
										<Projects.Edge
											project={project}
											onChange={edge => update({ edge })}
										/>
									)}
									{tab === "domains" && (
										<Projects.Seo
											project={project}
											onEdge={edge => update({ edge })}
										/>
									)}
									{tab === "logs" && <Projects.Logs logs={project.logs} />}
									{tab === "permissions" && (
										<Projects.Permissions
											permissions={project.permissions}
											source={project.permissionsSource}
											onChange={(permission, granted) => void setPermission(permission, granted)}
											onInterface={() => navigate(`/projects/${project.id}/interface`, { replace: true })}
										/>
									)}
									{tab === "settings" && (
										<CardWidget
											title={t("projects.settings.title")}
											action={(
												<TagWidget
													tone={project.isRunning ? "success" : "neutral"}
													hasDot
												>
													{t(project.isRunning ? "projects.running" : "projects.stopped")}
												</TagWidget>
											)}
										>
											{project.schema.length === 0 ? <Projects.SettingsEmpty /> : (
												<>
													<div className={projectsStyles.form}>
														{project.schema.map(field => (
															<Projects.Field
																key={field.key}
																field={field}
																value={draft[field.key]}
																volumes={data.volumes}
																isSecretSaved={project.savedSecrets?.includes(field.key) ?? false}
																onChange={value => {
																	setIsSaved(false);
																	if (field.kind === "secret" && value === "") {
																		const { [field.key]: _cleared, ...rest } = draft;
																		setDraft(rest);
																		return;
																	}
																	setDraft({ ...draft, [field.key]: value });
																}}
															/>
														))}
													</div>
													<ActionsWidget
														status={isSaved ? t("projects.settings.saved") : null}
														className={projectsStyles.form__actions}
													>
														<ButtonWidget
															variant="secondary"
															borderRadius="12px"
															text={t("projects.settings.reset")}
															isDisabled={!isChanged || isSaving}
															onClick={() => setDraft(project.values)}
														/>
														<ButtonWidget
															variant="primary"
															borderRadius="12px"
															text={t("projects.settings.save")}
															isLoading={isSaving}
															isDisabled={!isChanged || isInvalid}
															onClick={() => void save().catch(() => undefined)}
														/>
													</ActionsWidget>
													<Projects.Schema
														source={project.schemaSource}
														note={t("projects.schema.note")}
													/>
												</>
											)}
										</CardWidget>
									)}
									{tab === "settings" && (
										<Projects.Limits
											limits={project.limits}
											isRunning={project.isRunning}
											onSave={setLimits}
										/>
									)}
								</CrossfadeWidget>
								{tab !== "interface" && tab !== "map" && (
									<div className={projectsStyles.projects__side}>
										<Projects.Status
											project={project}
											volume={volume}
											busy={busy}
											onRun={isRunning => void run(isRunning).catch(() => undefined)}
											onRestart={() => void restart().catch(() => undefined)}
											onDelete={() => {
												setDeleteError(null);
												setIsDeleting(true);
											}}
											onLogo={logo => void setLogo(logo).catch(() => undefined)}
										/>
									</div>
								)}
							</>
						)}
					</SkeletonRevealOnceWidget>
				</div>
			)}
			<PopupWidget
				isOpen={domain !== null}
				title={t("projects.domains.form.title")}
				subtitle={t("projects.domains.form.subtitle")}
				closeLabel={t("projects.close")}
				footer={(
					<>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							text={t("projects.cancel")}
							onClick={() => setDomain(null)}
						/>
						<ButtonWidget
							variant="primary"
							borderRadius="12px"
							type="submit"
							form="project-domain-form"
							text={t("projects.domains.form.submit")}
							isLoading={isAddingDomain}
							isDisabled={!domain?.trim()}
						/>
					</>
				)}
				onClose={() => setDomain(null)}
			>
				{domain !== null && (
					<form
						id="project-domain-form"
						className={projectsStyles.popup__form}
						onSubmit={event => {
							event.preventDefault();
							void addDomain();
						}}
					>
						<InputFloatingWidget
							ref={domainRef}
							type="text"
							name="domain"
							placeholder={t("projects.domains.form.name")}
							value={domain}
							onChange={event => {
								setDomainError(null);
								setDomain(event.target.value);
							}}
						/>
						<RevealWidget isOpen={!!domainError}>
							<NoticeWidget>{domainError}</NoticeWidget>
						</RevealWidget>
					</form>
				)}
			</PopupWidget>
			<PopupWidget
				isOpen={!!shownDomain}
				title={t("projects.domains.record.title")}
				subtitle={shownDomain?.name}
				closeLabel={t("projects.close")}
				footer={(
					<>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							text={t("projects.close")}
							onClick={() => setRecordOf(null)}
						/>
						<ButtonWidget
							variant="primary"
							borderRadius="12px"
							text={t("projects.domains.record.check")}
							isLoading={isChecking}
							isDisabled={shownDomain?.state === "active"}
							onClick={() => shownDomain && void checkDomain(shownDomain.name).catch(() => undefined)}
						/>
					</>
				)}
				onClose={() => setRecordOf(null)}
			>
				{shownDomain && (
					<div className={projectsStyles.popup__form}>
						<Projects.Note>{t("projects.domains.record.text")}</Projects.Note>
						<div className={projectsStyles.record}>
							{([["type", shownDomain.record.type], ["name", shownDomain.record.name], ["value", shownDomain.record.value]] as const).map(([key, value]) => (
								<div
									key={key}
									className={projectsStyles.record__row}
								>
									<Projects.Note>{t(`projects.domains.record.${key}`)}</Projects.Note>
									<span
										data-selectable
										className={projectsStyles.record__value}
									>
										{value}
									</span>
									{key !== "type" && (
										<ButtonWidget
											variant="secondary"
											size="small"
											borderRadius="12px"
											text={t(copied === key ? "projects.domains.record.copied" : "projects.domains.record.copy")}
											onClick={() => copy(key, value)}
										/>
									)}
								</div>
							))}
						</div>
						<TagWidget
							tone={shownDomain.state === "active" ? "success" : "warning"}
							hasDot
						>
							{t(`projects.domains.record.states.${shownDomain.state}`)}
						</TagWidget>
					</div>
				)}
			</PopupWidget>
			<PopupWidget
				isOpen={isDeleting && !!project}
				title={t("projects.delete.title", { name: project ? pickLocalized(project.name, i18n.language) : "" })}
				subtitle={t("projects.delete.subtitle")}
				closeLabel={t("projects.delete.close")}
				footer={(
					<>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							text={t("projects.delete.cancel")}
							onClick={() => setIsDeleting(false)}
						/>
						<ButtonWidget
							variant="danger"
							borderRadius="12px"
							text={t("projects.delete.submit")}
							isLoading={isRemoving}
							onClick={() => void remove()}
						/>
					</>
				)}
				onClose={() => setIsDeleting(false)}
			>
				<div className={projectsStyles.create}>
					<NoticeWidget tone="warning">{t("projects.delete.kept")}</NoticeWidget>
					<RevealWidget isOpen={!!deleteError}>
						<NoticeWidget>{deleteError}</NoticeWidget>
					</RevealWidget>
				</div>
			</PopupWidget>
			<CreateProjectPopup
				isOpen={isCreating}
				onClose={() => setIsCreating(false)}
			/>
			<PermissionsRequestPopup
				projectId={project && permissionRequest && permissionRequest.length > 0 ? project.id : null}
				permissions={permissionRequest ?? []}
				onDone={granted => {
					setPermissionRequest(null);
					if (granted.length > 0) update(current => ({ permissions: current.permissions.map(permission => (granted.includes(permission.key) ? { ...permission, isGranted: true } : permission)) }));
				}}
			/>
		</main>
	);
}