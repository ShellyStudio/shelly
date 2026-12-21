import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ExternalIcon } from "@/assets/icons/custom";
import projectsStyles from "../projects.module.scss";
import seoStyles from "./seo.module.scss";
import { projectsApi } from "@/api/projects.api";
import { Project, ProjectEdge, ProjectSeo, ProjectSeoPage, SeoPreview } from "@/interfaces/projects.interface";
import { Note, Row } from "@/routes/projects/parts/common.parts";
import { errorMessage } from "@/utils/api-error.util";
import { pickLocalized } from "@/utils/format.util";
import { ButtonWidget, CardWidget, InputFloatingWidget, NoticeWidget, RevealWidget, StyledTextWidget, TagWidget } from "@/widget";

const CACHE_UNITS: [number, string][] = [[86400, "days"], [3600, "hours"], [60, "minutes"], [1, "seconds"]];

const samplePath = (pages: ProjectSeoPage[]): string => (pages[0]?.path ?? "/").replace(/:[^/]+/g, "1");

const breadcrumbOf = (url: string): string => {
	try {
		const parsed = new URL(url);
		return [`${parsed.protocol}//${parsed.host}`, ...parsed.pathname.split("/").filter(Boolean)].join(" › ");
	} catch {
		return url;
	}
}

export const Seo: React.FC<{ project: Project; onEdge: (edge: ProjectEdge) => void }> = ({ project, onEdge }) => {
	const { t, i18n } = useTranslation();
	const [seo, setSeo] = useState<ProjectSeo | null>(null);
	const [path, setPath] = useState("");
	const [preview, setPreview] = useState<SeoPreview | null>(null);
	const [isPreviewing, setIsPreviewing] = useState(false);
	const [isResetting, setIsResetting] = useState(false);
	const [failure, setFailure] = useState<string | null>(null);
	const site = project.domains.find(domain => domain.state === "active")?.name ?? null;
	const siteName = pickLocalized(project.name, i18n.language);
	const number = new Intl.NumberFormat(i18n.language);

	useEffect(() => {
		let isActive = true;
		setSeo(null);
		setPreview(null);
		void projectsApi.seo(project.id).then(found => {
			if (!isActive) return;
			setSeo(found);
			setPath(samplePath(found.pages));
		}).catch(() => undefined);
		return () => {
			isActive = false;
		}
	}, [project.id, project.version]);

	if (!seo || (seo.pages.length === 0 && !seo.hasSitemap)) return null;

	const cacheText = (seconds: number | null): string => {
		if (seconds === null) return t("projects.seo.cache-unknown");
		if (seconds === 0) return t("projects.seo.cache-none");
		const [size, unit] = CACHE_UNITS.find(([step]) => seconds % step === 0 && seconds >= step) ?? [1, "seconds"];
		return t(`projects.seo.cache.${unit}`, { count: seconds / size });
	}

	const show = async () => {
		const asked = path.trim();
		setIsPreviewing(true);
		setFailure(null);
		try {
			setPreview(await projectsApi.seoPreview(project.id, asked.startsWith("/") ? asked : `/${asked}`));
		} catch (caught) {
			setPreview(null);
			setFailure(errorMessage(caught));
		} finally {
			setIsPreviewing(false);
		}
	}

	const reset = async () => {
		setIsResetting(true);
		setFailure(null);
		try {
			onEdge(await projectsApi.redeployEdge(project.id));
		} catch (caught) {
			setFailure(errorMessage(caught));
		} finally {
			setIsResetting(false);
		}
	}

	return (
		<CardWidget
			title={t("projects.seo.title")}
			action={(
				<TagWidget
					tone={seo.isIndexed ? "success" : "neutral"}
					hasDot
				>
					{t(seo.isIndexed ? "projects.seo.indexed" : "projects.seo.hidden")}
				</TagWidget>
			)}
		>
			<div className={projectsStyles.rows}>
				{seo.pages.map(page => (
					<Row
						key={page.path}
						isMonospace
						title={(
							<>
								<span className={projectsStyles.row__method}>PAGE</span>
								{page.path}
							</>
						)}
						text={[
							t(`projects.seo.kinds.${page.kind ?? "unknown"}`),
							cacheText(page.cache),
							t("projects.seo.requests", { count: page.requests, formatted: number.format(page.requests) }),
							...(page.averageMs === null ? [] : [t("projects.seo.ms", { ms: page.averageMs })])
						].join(" · ")}
						side={page.errors > 0 ? <TagWidget tone="warning">{t("projects.seo.errors", { count: page.errors })}</TagWidget> : null}
					/>
				))}
				{seo.hasSitemap && (
					<Row
						isMonospace
						title="sitemap.xml"
						text={seo.sitemapCount === null ? t("projects.seo.sitemap-unread") : t("projects.seo.sitemap-count", { count: seo.sitemapCount, formatted: number.format(seo.sitemapCount) })}
						side={site && seo.isIndexed ? (
							<ButtonWidget
								variant="secondary"
								size="small"
								borderRadius="12px"
								icon={ExternalIcon}
								text={t("projects.seo.open-sitemap")}
								onClick={() => void projectsApi.openSite(`https://${site}/sitemap.xml`).catch(() => undefined)}
							/>
						) : null}
					/>
				)}
				{project.edge?.state === "live" && (
					<Row
						title={t("projects.seo.edge-cache")}
						text={t("projects.seo.edge-cache-text")}
						side={(
							<ButtonWidget
								variant="secondary"
								size="small"
								borderRadius="12px"
								text={t("projects.seo.reset")}
								isLoading={isResetting}
								isDisabled={isResetting}
								onClick={() => void reset()}
							/>
						)}
					/>
				)}
			</div>
			<form
				className={seoStyles.ask}
				onSubmit={event => {
					event.preventDefault();
					void show();
				}}
			>
				<div className={seoStyles.ask__path}>
					<InputFloatingWidget
						type="text"
						name="seo-path"
						placeholder={t("projects.seo.path")}
						value={path}
						onChange={event => setPath(event.target.value)}
					/>
				</div>
				<ButtonWidget
					type="submit"
					variant="secondary"
					borderRadius="12px"
					text={t("projects.seo.show")}
					isLoading={isPreviewing}
					isDisabled={isPreviewing || path.trim() === ""}
				/>
			</form>
			<RevealWidget isOpen={!!failure}>
				<NoticeWidget tone="warning">{failure}</NoticeWidget>
			</RevealWidget>
			<RevealWidget isOpen={!!preview}>
				{preview && (
					<div className={seoStyles.preview}>
						<div className={seoStyles.preview__head}>
							<StyledTextWidget
								size="s12"
								weight="w500"
								className={seoStyles.preview__label}
							>
								{t("projects.seo.as-search")}
							</StyledTextWidget>
							<TagWidget
								tone={preview.status < 400 ? "success" : "warning"}
								hasDot
							>
								{t("projects.seo.status", { status: preview.status, ms: preview.ms })}
							</TagWidget>
						</div>
						<div className={seoStyles.google}>
							<span className={seoStyles.google__site}>{siteName}</span>
							<span className={seoStyles.google__url}>{breadcrumbOf(preview.url)}</span>
							<span className={seoStyles.google__title}>{preview.title ?? t("projects.seo.no-title")}</span>
							<span className={seoStyles.google__text}>{preview.description ?? t("projects.seo.no-description")}</span>
						</div>
						<StyledTextWidget
							size="s12"
							weight="w500"
							className={seoStyles.preview__label}
						>
							{t("projects.seo.as-link")}
						</StyledTextWidget>
						<div className={seoStyles.link}>
							<span className={seoStyles.link__site}>{siteName}</span>
							{preview.title && <span className={seoStyles.link__title}>{preview.title}</span>}
							{preview.description && <span className={seoStyles.link__text}>{preview.description}</span>}
							{preview.image && (
								<img
									alt=""
									src={preview.image}
									className={seoStyles.link__image}
								/>
							)}
						</div>
						{preview.warnings.length > 0 && (
							<ul className={seoStyles.warnings}>
								{preview.warnings.map(warning => (
									<li key={warning}>
										<StyledTextWidget
											size="s12"
											weight="w400"
										>
											{t(`projects.seo.warnings.${warning}`)}
										</StyledTextWidget>
									</li>
								))}
							</ul>
						)}
					</div>
				)}
			</RevealWidget>
			<Note>{t(seo.isIndexed ? "projects.seo.note" : "projects.seo.note-hidden")}</Note>
		</CardWidget>
	);
}

Seo.displayName = "Projects.Seo";