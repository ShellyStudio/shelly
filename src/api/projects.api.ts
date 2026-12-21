import { request } from "@/api/http.api";
import { previewOr } from "@/api/mock.api";
import { command } from "@/api/tauri.api";
import { ProjectFlows, ProjectMapView, ProjectModules } from "@/interfaces/project-map.interface";
import { Project, ProjectDeploy, ProjectDomain, ProjectEdge, ProjectFileChange, ProjectLanguage, ProjectLimits, Projects, ProjectSeo, ProjectTemplate, ProjectUi, SeoPreview, SettingValues } from "@/interfaces/projects.interface";
import { projectFlowsMock } from "@/mock/project-flows.mock";
import { projectMapMock, projectMapPreviewMock, projectModulesMock } from "@/mock/project-map.mock";
import { deployMock, domainCheckMock, domainMock, edgeMock, projectMock, projectsMock, seoMock, seoPreviewMock } from "@/mock/projects.mock";

const at = (id: string): string => `/projects/${encodeURIComponent(id)}`;

export const projectsApi = {
	list: (): Promise<Projects> => previewOr(() => request<Projects>("GET", "/projects"), () => projectsMock()),
	get: (id: string): Promise<Project> => previewOr(() => request<Project>("GET", at(id)), () => projectMock(id)),
	map: (id: string): Promise<ProjectMapView> => previewOr(() => request<ProjectMapView>("GET", `${at(id)}/map`), () => projectMapMock(id), 400),
	previewMap: (id: string, changes: ProjectFileChange[]): Promise<ProjectMapView> => previewOr(
		() => request<ProjectMapView>("POST", `${at(id)}/map/preview`, { changes }),
		() => projectMapPreviewMock(id, changes),
		500
	),
	flows: (id: string): Promise<ProjectFlows> => previewOr(() => request<ProjectFlows>("GET", `${at(id)}/flows`), () => projectFlowsMock(), 400),
	modules: (id: string): Promise<ProjectModules> => previewOr(() => request<ProjectModules>("GET", `${at(id)}/modules`), () => projectModulesMock(), 400),
	save: (id: string, values: SettingValues): Promise<SettingValues> => previewOr(
		() => request<{ values: SettingValues }>("POST", `${at(id)}/settings`, { values }).then(result => result.values), () => values, 700
	),
	setRunning: (id: string, isRunning: boolean): Promise<boolean> => previewOr(
		() => request<{ isRunning: boolean }>("POST", `${at(id)}/running`, { isRunning }).then(result => result.isRunning), () => isRunning, 900
	),
	restart: (id: string): Promise<number> => previewOr(
		() => request<{ startedAt: number }>("POST", `${at(id)}/restart`).then(result => result.startedAt), () => Date.now(), 1200
	),
	deploy: (id: string, version: string, changes: ProjectFileChange[]): Promise<ProjectDeploy> => previewOr(
		() => request<ProjectDeploy>("POST", `${at(id)}/deploy`, { version, changes }), () => deployMock(version, changes), 1600
	),
	convertConfig: (id: string): Promise<ProjectDeploy> => previewOr(
		() => request<ProjectDeploy>("POST", `${at(id)}/config/convert`), () => deployMock("0.1.0", []), 900
	),
	setPermission: (id: string, permission: string, isGranted: boolean): Promise<boolean> => previewOr(
		() => request<{ isGranted: boolean }>("POST", `${at(id)}/permissions`, { key: permission, isGranted }).then(result => result.isGranted), () => isGranted, 500
	),
	create: (id: string, name: string, template: ProjectTemplate, language: ProjectLanguage, ui: ProjectUi): Promise<Project> => previewOr(
		() => request<Project>("POST", "/projects", { id, name, template, language, ui }), () => {
			const base = projectsMock().projects[0];
			return { ...base, id, name: { en: name, ru: name }, permissions: base.permissions.map(permission => ({ ...permission, isGranted: false })) }
		}, 700
	),
	remove: (id: string): Promise<void> => previewOr(() => request<void>("DELETE", at(id)), () => undefined, 700),
	setLimits: (id: string, limits: ProjectLimits): Promise<ProjectLimits> => previewOr(
		() => request<ProjectLimits>("POST", `${at(id)}/limits`, limits), () => limits, 900
	),
	setLogo: (id: string, logo: string | null): Promise<string | null> => previewOr(
		() => request<{ logo: string | null }>("POST", `${at(id)}/logo`, { logo }).then(result => result.logo), () => logo, 600
	),
	setEndpointPublic: (id: string, endpoint: string, isPublic: boolean): Promise<boolean> => previewOr(
		() => request<{ isPublic: boolean }>("POST", `${at(id)}/endpoints`, { endpoint, isPublic }).then(result => result.isPublic), () => isPublic, 500
	),
	setSitePublic: (id: string, isPublic: boolean): Promise<boolean> => previewOr(
		() => request<{ isPublic: boolean }>("POST", `${at(id)}/site`, { isPublic }).then(result => result.isPublic), () => isPublic, 500
	),
	setSiteFiles: (id: string, isOpen: boolean): Promise<boolean> => previewOr(
		() => request<{ isOpen: boolean }>("POST", `${at(id)}/site/files`, { isOpen }).then(result => result.isOpen), () => isOpen, 500
	),
	openSite: (url: string): Promise<void> => command<void>("site_open", { url }, async () => {
		window.open(url, "_blank");
	}),
	addDomain: (id: string, name: string): Promise<ProjectDomain> => previewOr(() => request<ProjectDomain>("POST", `${at(id)}/domains`, { name }), () => domainMock(name), 1000),
	checkDomain: (id: string, name: string): Promise<ProjectDomain["state"]> => previewOr(
		() => request<{ state: ProjectDomain["state"] }>("POST", `${at(id)}/domains/check`, { name }).then(result => result.state), () => domainCheckMock(name), 1200
	),
	setEdge: (id: string, isOn: boolean): Promise<ProjectEdge | null> => previewOr(
		() => request<{ edge: ProjectEdge | null }>("POST", `${at(id)}/edge`, { isOn }).then(result => result.edge), () => edgeMock(isOn), 1500
	),
	redeployEdge: (id: string): Promise<ProjectEdge> => previewOr(
		() => request<{ edge: ProjectEdge }>("POST", `${at(id)}/edge/deploy`).then(result => result.edge), () => edgeMock(true) as ProjectEdge, 1500
	),
	seo: (id: string): Promise<ProjectSeo> => previewOr(
		() => request<{ seo: ProjectSeo }>("GET", `${at(id)}/seo`).then(result => result.seo), () => seoMock(id), 400
	),
	seoPreview: (id: string, path: string): Promise<SeoPreview> => previewOr(
		() => request<SeoPreview>("GET", `${at(id)}/seo/preview?path=${encodeURIComponent(path)}`), () => seoPreviewMock(path), 700
	),
	removeDomain: (id: string, name: string): Promise<void> => previewOr(() => request<void>("DELETE", `${at(id)}/domains/${encodeURIComponent(name)}`), () => undefined, 700),
	openPage: (id: string): Promise<string | null> => command<string>("project_page_open", { project: id }).catch(() => null),
	closePage: (url: string): void => void command("project_page_close", { url }).catch(() => undefined),
	watchLive: (id: string): Promise<void> => previewOr(() => request<{ until: number }>("POST", `${at(id)}/live`).then(() => undefined), () => undefined, 100),
	unwatchLive: (id: string): void => void previewOr(() => request<void>("DELETE", `${at(id)}/live`), () => undefined, 100).catch(() => undefined),
	openInBrowser: (id: string, theme: "light" | "dark", language: string): Promise<void> => command<void>("project_open_in_browser", { project: id, theme, language })
}