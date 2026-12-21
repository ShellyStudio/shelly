import clsx from "clsx";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { BoxIcon, DiceIcon } from "@/assets/icons/custom";
import { ArrowLeft2Icon, ArrowRight2Icon, LoginIcon, SendIcon } from "@/assets/icons/iconly/bold";
import projectsStyles from "./projects.module.scss";
import { dialogApi } from "@/api/dialog.api";
import { editorApi } from "@/api/editor.api";
import { githubApi } from "@/api/github.api";
import { importApi } from "@/api/import.api";
import { projectsApi } from "@/api/projects.api";
import { IconComponent } from "@/interfaces/base-widgets.interface";
import { GithubRepository } from "@/interfaces/github.interface";
import { ImportFix, ImportFolder, ImportReport } from "@/interfaces/import.interface";
import { LANGUAGE_NAMES, LANGUAGE_TEMPLATES, PROJECT_LANGUAGES, PROJECT_UIS, Project, ProjectLanguage, ProjectTemplate, ProjectUi, UI_NAMES } from "@/interfaces/projects.interface";
import {
	AutoHeightWidget, ButtonIconWidget, ButtonWidget, CrossfadeWidget, LoaderSpinnerWidget, InputFloatingWidget, NoticeWidget, PopupWidget, RevealWidget, SegmentedControlWidget, StyledTextWidget, TooltipWidget
} from "@/widget";
import { toApiError } from "@/api/http.api";
import { errorMessage } from "@/utils/api-error.util";
import { FolderTooBigError, readFolder, readPickedFolder } from "@/utils/files/import-folder.util";
import { slugOf } from "@/utils/slug.util";
import { defaultFixes, ImportReportPart, unfixedBlockers } from "./import-report.part";

const ID_PATTERN = /^[a-z][a-z0-9-]{1,31}$/;
const ID_LENGTH = 32;

const TEMPLATE_ICONS: Record<ProjectTemplate, IconComponent> = { blank: BoxIcon, accounts: LoginIcon, telegram: SendIcon }

const ADJECTIVES = ["quiet", "bright", "swift", "calm", "brave", "lucky", "sunny", "misty", "silver", "golden", "little", "cozy", "wild", "gentle", "clever", "happy"];
const NOUNS = ["river", "otter", "falcon", "meadow", "harbor", "comet", "maple", "fox", "lantern", "island", "panda", "orbit", "garden", "pixel", "cloud", "breeze"];

const pick = <T,>(items: T[]): T => items[Math.floor(Math.random() * items.length)];

const randomId = (name: string): string => {
	const tail = `${pick(NOUNS)}-${10 + Math.floor(Math.random() * 90)}`;
	const head = slugOf(name, ID_LENGTH - tail.length - 1) || pick(ADJECTIVES);
	return `${head}-${tail}`;
}

const nextFreeId = (id: string): string => {
	const match = /^(.*?)-(\d+)$/.exec(id);
	const base = match ? match[1] : id;
	const number = match ? Number(match[2]) + 1 : 2;
	return `${base.slice(0, ID_LENGTH - String(number).length - 1)}-${number}`;
}

export const CreateProjectPopup: React.FC<{ isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose }) => {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const [name, setName] = useState("");
	const [id, setId] = useState<string | null>(null);
	const [template, setTemplate] = useState<ProjectTemplate>("blank");
	const [language, setLanguage] = useState<ProjectLanguage>("typescript");
	const [ui, setUi] = useState<ProjectUi>("html");
	const shown = LANGUAGE_TEMPLATES[language].map(value => ({ value, icon: TEMPLATE_ICONS[value] }));
	const canPickUi = template === "blank";
	const [mode, setMode] = useState<"template" | "repository" | "folder">("template");
	const [source, setSource] = useState("");
	const [folder, setFolder] = useState<ImportFolder | null>(null);
	const [isReading, setIsReading] = useState(false);
	const [report, setReport] = useState<ImportReport | null>(null);
	const [fixes, setFixes] = useState<ImportFix[]>([]);
	const [importId, setImportId] = useState("");
	const folderRef = useRef<HTMLInputElement>(null);
	const [repositories, setRepositories] = useState<GithubRepository[] | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [existing, setExisting] = useState<string | null>(null);
	const [isUpdating, setIsUpdating] = useState(false);
	const [isCreating, setIsCreating] = useState(false);
	const nameRef = useRef<HTMLInputElement>(null);
	const stripRef = useRef<HTMLDivElement>(null);
	const [edges, setEdges] = useState({ isAtStart: true, isAtEnd: false });

	const measureEdges = () => {
		const strip = stripRef.current;
		if (!strip) return;
		setEdges({ isAtStart: strip.scrollLeft <= 1, isAtEnd: strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1 });
	}

	const scrollStrip = (direction: 1 | -1) => {
		const strip = stripRef.current;
		const card = strip?.firstElementChild as HTMLElement | null;
		if (!strip || !card) return;
		const step = card.offsetWidth + parseFloat(getComputedStyle(strip).columnGap || "0");
		strip.scrollBy({ left: direction * step, behavior: "smooth" });
	}

	useEffect(() => {
		const strip = stripRef.current;
		if (!isOpen || !strip) return;
		measureEdges();
		const observer = new ResizeObserver(measureEdges);
		observer.observe(strip);
		return () => observer.disconnect();
	}, [isOpen]);
	const shownId = id ?? slugOf(name);
	const idProblem = shownId && !ID_PATTERN.test(shownId) ? t("projects.create.id-invalid") : undefined;
	const importIdProblem = importId && !ID_PATTERN.test(importId) ? t("projects.create.id-invalid") : undefined;
	const isImport = mode !== "template";
	const isReady = report
		? ID_PATTERN.test(importId) && unfixedBlockers(report, fixes).length === 0
		: mode === "repository" ? source.trim().length > 2 : mode === "folder" ? !!folder && !isReading : !!name.trim() && ID_PATTERN.test(shownId);

	useEffect(() => {
		if (!isOpen || mode !== "repository" || repositories) return;
		void githubApi.account().then(account => (account ? githubApi.repositories() : [])).then(setRepositories).catch(() => setRepositories([]));
	}, [isOpen, mode, repositories]);

	useEffect(() => {
		if (!isOpen) return;
		setName("");
		setId(null);
		setTemplate("blank");
		setLanguage("typescript");
		setUi("html");
		setMode("template");
		setSource("");
		setFolder(null);
		setReport(null);
		setFixes([]);
		setImportId("");
		setRepositories(null);
		setError(null);
		setExisting(null);
		const frame = requestAnimationFrame(() => nameRef.current?.focus());
		return () => cancelAnimationFrame(frame);
	}, [isOpen]);

	const forgetReport = () => {
		setError(null);
		setExisting(null);
		setReport(null);
	}

	const opened = (project: Project) => {
		onClose();
		navigate(`/projects/${project.id}/code`, { state: { askPermissions: project.id } });
		void editorApi.open(project.id).catch(() => undefined);
	}

	const update = async () => {
		if (!existing || !folder || isUpdating) return;
		setIsUpdating(true);
		setError(null);
		try {
			opened(await importApi.updateFolder(folder, existing, fixes));
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsUpdating(false);
		}
	}

	const loadFolder = async (read: () => Promise<ImportFolder | null>) => {
		setIsReading(true);
		try {
			const found = await read();
			if (!found) return;
			forgetReport();
			setFolder(found);
		} catch (caught) {
			setFolder(null);
			const isTooBig = caught instanceof FolderTooBigError || toApiError(caught).code === "folder-too-big";
			setError(isTooBig ? t("projects.create.folder-too-big") : errorMessage(caught));
		} finally {
			setIsReading(false);
			if (folderRef.current) folderRef.current.value = "";
		}
	}

	const pickFolder = (list: FileList | null) => {
		if (!list || list.length === 0) return;
		void loadFolder(() => readFolder(list));
	}

	const chooseFolder = () => {
		if (!dialogApi.isAvailable()) {
			folderRef.current?.click();
			return;
		}
		void loadFolder(async () => {
			const picked = await dialogApi.pickFolder(t("projects.create.folder-pick"));
			return picked ? readPickedFolder(picked) : null;
		});
	}

	const check = async () => {
		const found = mode === "repository" ? await importApi.checkRepository(source.trim()) : await importApi.checkFolder(folder as ImportFolder);
		setReport(found);
		setFixes(defaultFixes(found));
		setImportId(found.id);
	}

	const create = async () => {
		if (!isReady || isCreating) return;
		setIsCreating(true);
		setError(null);
		try {
			if (isImport && !report) {
				await check();
				return;
			}
			const created = mode === "repository"
				? await importApi.importRepository(source.trim(), importId, fixes)
				: mode === "folder" ? await importApi.importFolder(folder as ImportFolder, importId, fixes) : await projectsApi.create(shownId, name.trim(), template, language, canPickUi ? ui : "html");
			opened(created);
		} catch (caught) {
			const failure = toApiError(caught);
			if (isImport && failure.code === "already-exists" && typeof failure.details.id === "string") {
				setExisting(mode === "folder" ? failure.details.id : null);
				setImportId(nextFreeId(failure.details.id));
				setError(t(mode === "folder" ? "projects.create.clone-taken-folder" : "projects.create.clone-taken", { id: failure.details.id }));
				return;
			}
			setError(errorMessage(caught));
		} finally {
			setIsCreating(false);
		}
	}

	return (
		<PopupWidget
			isOpen={isOpen}
			title={t("projects.create.title")}
			subtitle={t(report ? "projects.create.subtitle-report" : `projects.create.subtitle-${mode}`)}
			closeLabel={t("projects.create.close")}
			footer={(
				<>
					<ButtonWidget
						variant="secondary"
						borderRadius="12px"
						text={t(report ? "projects.create.back" : "projects.create.cancel")}
						onClick={report ? forgetReport : onClose}
					/>
					<ButtonWidget
						variant="primary"
						borderRadius="12px"
						type="submit"
						form="create-project-form"
						text={t(report ? "projects.create.import" : isImport ? "projects.create.check" : "projects.create.submit")}
						isLoading={isCreating}
						isDisabled={!isReady}
					/>
				</>
			)}
			onClose={onClose}
		>
			<form
				id="create-project-form"
				className={projectsStyles.create}
				onSubmit={event => {
					event.preventDefault();
					void create();
				}}
			>
				<SegmentedControlWidget
					label={t("projects.create.mode")}
					options={[
						{ value: "template", label: t("projects.create.modes.template") },
						{ value: "repository", label: t("projects.create.modes.repository") },
						{ value: "folder", label: t("projects.create.modes.folder") }
					]}
					value={mode}
					onChange={value => {
						forgetReport();
						setMode(value);
					}}
				/>
				<AutoHeightWidget>
					<CrossfadeWidget swapKey={report ? "report" : mode}>
						{report ? (
							<ImportReportPart
								report={report}
								fixes={fixes}
								id={importId}
								idProblem={importIdProblem}
								onFixes={setFixes}
								onId={value => {
									setError(null);
									setImportId(value);
								}}
							/>
						) : mode === "folder" ? (
							<div className={projectsStyles.folder}>
								<input
									ref={folderRef}
									type="file"
									multiple
									tabIndex={-1}
									className={projectsStyles.folder__input}
									onChange={event => pickFolder(event.target.files)}
									{...{ webkitdirectory: "" }}
								/>
								<ButtonWidget
									variant="secondary"
									borderRadius="12px"
									text={t(folder ? "projects.create.folder-change" : "projects.create.folder-pick")}
									isLoading={isReading}
									onClick={chooseFolder}
								/>
								{folder && (
									<StyledTextWidget
										size="s12"
										weight="w500"
										className={projectsStyles.create__hint}
									>
										{t("projects.create.folder-picked", { name: folder.hint, count: folder.files.length })}
									</StyledTextWidget>
								)}
								<StyledTextWidget
									size="s12"
									weight="w400"
									className={projectsStyles.create__hint}
								>
									{t("projects.create.folder-hint")}
								</StyledTextWidget>
							</div>
						) : mode === "repository" ? (
							<div className={projectsStyles.clone}>
								<InputFloatingWidget
									type="text"
									name="project-source"
									maxLength={300}
									placeholder={t("projects.create.source")}
									value={source}
									onChange={event => {
										forgetReport();
										setSource(event.target.value);
									}}
								/>
								<StyledTextWidget
									size="s12"
									weight="w400"
									className={projectsStyles.create__hint}
								>
									{t("projects.create.source-hint")}
								</StyledTextWidget>
								<RevealWidget isOpen={repositories === null}>
									<div className={projectsStyles.clone__loading}>
										<LoaderSpinnerWidget
											size={18}
											borderWidth={2}
										/>
									</div>
								</RevealWidget>
								<RevealWidget isOpen={!!repositories && repositories.length === 0}>
									<StyledTextWidget
										size="s12"
										weight="w400"
										className={projectsStyles.clone__empty}
									>
										{t("projects.create.no-repositories")}
									</StyledTextWidget>
								</RevealWidget>
								<RevealWidget isOpen={!!repositories && repositories.length > 0}>
									<ul className={projectsStyles.clone__list}>
										{(repositories ?? []).map(repository => (
											<li key={repository.fullName}>
												<button
													type="button"
													aria-pressed={source === repository.fullName}
													className={clsx(
														projectsStyles.clone__option,
														{
															[projectsStyles["clone__option--chosen"]]: source === repository.fullName
														}
													)}
													onMouseDown={event => {
														if (document.activeElement instanceof HTMLInputElement && document.activeElement.name === "project-source") event.preventDefault();
													}}
													onClick={() => {
														forgetReport();
														setSource(repository.fullName);
													}}
												>
													<span className={projectsStyles.clone__name}>{repository.fullName}</span>
													<span className={projectsStyles.clone__kind}>{t(repository.isPrivate ? "editor.git.private" : "editor.git.public")}</span>
												</button>
											</li>
										))}
									</ul>
								</RevealWidget>
							</div>
						) : (
							<div className={projectsStyles.create__template}>
							<SegmentedControlWidget
								label={t("projects.create.language")}
								options={PROJECT_LANGUAGES.map(value => ({ value, label: LANGUAGE_NAMES[value] }))}
								value={language}
								onChange={value => {
									setLanguage(value);
									setTemplate(LANGUAGE_TEMPLATES[value][0]);
									stripRef.current?.scrollTo({ left: 0 });
									requestAnimationFrame(measureEdges);
								}}
							/>
							<div className={projectsStyles.carousel}>
								<ButtonIconWidget
									variant="tertiary"
									icon={ArrowLeft2Icon}
									label={t("projects.create.previous")}
									size={16}
									tabIndex={-1}
									isDisabled={edges.isAtStart}
									className={clsx(
										projectsStyles.carousel__button,
										projectsStyles[`carousel__button--previous`],
										{
											[projectsStyles["carousel__button--hidden"]]: edges.isAtStart
										}
									)}
									onClick={() => scrollStrip(-1)}
								/>
								<div
									ref={stripRef}
									role="radiogroup"
									aria-label={t("projects.create.template")}
									className={projectsStyles.templates}
									onScroll={measureEdges}
									onWheel={event => {
										const list = event.currentTarget;
										if (Math.abs(event.deltaX) > Math.abs(event.deltaY) || list.scrollWidth <= list.clientWidth) return;
										list.scrollLeft += event.deltaY;
									}}
								>
									{shown.map(({ value, icon: Icon }, index) => (
										<button
											key={value}
											type="button"
											role="radio"
											aria-checked={template === value}
											tabIndex={template === value ? 0 : -1}
											className={projectsStyles.template}
											onClick={() => setTemplate(value)}
											onKeyDown={event => {
												if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
												event.preventDefault();
												const next = shown[(index + (event.key === "ArrowRight" ? 1 : shown.length - 1)) % shown.length];
												setTemplate(next.value);
												const card = event.currentTarget.parentElement?.children[shown.indexOf(next)] as HTMLElement | undefined;
												card?.focus({ preventScroll: true });
												card?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
											}}
										>
											<span
												aria-hidden
												className={projectsStyles.template__icon}
											>
												<Icon size={18} />
											</span>
											<StyledTextWidget
												size="s14"
												weight="w600"
											>
												{t(`projects.create.templates.${value}.title`)}
											</StyledTextWidget>
											<StyledTextWidget
												size="s12"
												weight="w400"
												className={projectsStyles.template__text}
											>
												{t(`projects.create.templates.${value}.text`)}
											</StyledTextWidget>
										</button>
									))}
								</div>
								<ButtonIconWidget
									variant="tertiary"
									icon={ArrowRight2Icon}
									label={t("projects.create.next")}
									size={16}
									tabIndex={-1}
									isDisabled={edges.isAtEnd}
									className={clsx(
										projectsStyles.carousel__button,
										projectsStyles[`carousel__button--next`],
										{
											[projectsStyles["carousel__button--hidden"]]: edges.isAtEnd
										}
									)}
									onClick={() => scrollStrip(1)}
								/>
							</div>
							<SegmentedControlWidget
								label={t("projects.create.ui")}
								options={PROJECT_UIS.map(value => ({
									value,
									label: UI_NAMES[value],
									disabledHint: canPickUi || value === "html" ? undefined : t("projects.create.ui-own")
								}))}
								value={canPickUi ? ui : "html"}
								onChange={setUi}
							/>
							<InputFloatingWidget
								ref={nameRef}
								type="text"
								name="project-name"
								maxLength={40}
								placeholder={t("projects.create.name")}
								value={name}
								onChange={event => {
									setError(null);
									setName(event.target.value);
								}}
							/>
							<div className={projectsStyles.create__field}>
								<InputFloatingWidget
									type="text"
									name="project-id"
									maxLength={32}
									placeholder={t("projects.create.id")}
									value={shownId}
									isError={!!idProblem}
									errorMessage={idProblem}
									iconRight={(
										<TooltipWidget text={t("projects.create.random-hint")}>
											<ButtonIconWidget
												icon={DiceIcon}
												label={t("projects.create.random")}
												size={20}
												onClick={() => {
													setError(null);
													setId(randomId(name));
												}}
											/>
										</TooltipWidget>
									)}
									onChange={event => {
										setError(null);
										setId(event.target.value.toLowerCase());
									}}
								/>
								<StyledTextWidget
									size="s12"
									weight="w400"
									className={projectsStyles.create__hint}
								>
									{t("projects.create.id-hint", { id: shownId || "my-project" })}
								</StyledTextWidget>
							</div>
							</div>
						)}
					</CrossfadeWidget>
				</AutoHeightWidget>
				<RevealWidget isOpen={!!error}>
					<NoticeWidget
						tone={existing ? "warning" : "danger"}
						action={existing ? (
							<ButtonWidget
								variant="secondary"
								borderRadius="12px"
								text={t("projects.create.update-existing", { id: existing })}
								isLoading={isUpdating}
								onClick={() => void update()}
							/>
						) : undefined}
					>
						{error}
					</NoticeWidget>
				</RevealWidget>
			</form>
		</PopupWidget>
	);
}