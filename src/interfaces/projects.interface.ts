export const PROJECT_LANGUAGES = ["typescript", "python"] as const;
export type ProjectLanguage = typeof PROJECT_LANGUAGES[number];
export const LANGUAGE_NAMES: Record<ProjectLanguage, string> = { typescript: "TypeScript", python: "Python" }
export const PROJECT_TEMPLATES = ["blank", "accounts", "telegram"] as const;
export type ProjectTemplate = typeof PROJECT_TEMPLATES[number];
export const LANGUAGE_TEMPLATES: Record<ProjectLanguage, ProjectTemplate[]> = { typescript: ["blank", "accounts", "telegram"], python: ["blank", "telegram"] }
export const PROJECT_UIS = ["html", "react", "vue"] as const;
export type ProjectUi = typeof PROJECT_UIS[number];
export const UI_NAMES: Record<ProjectUi, string> = { html: "HTML", react: "React", vue: "Vue" }

import { Localized } from "@/interfaces/localized.interface";
import { ProjectIcon } from "@/interfaces/overview.interface";

interface SettingBase {
	key: string;
	label: Localized;
	hint: Localized;
}

export type SettingField =
	| SettingBase & { kind: "volume" }
	| SettingBase & { kind: "number"; min: number; max: number; unit: Localized }
	| SettingBase & { kind: "toggle" }
	| SettingBase & { kind: "choice"; options: { value: string; label: Localized }[] }
	| SettingBase & { kind: "folders" }
	| SettingBase & { kind: "secret" }

export type SettingValue = string | number | boolean | string[];
export type SettingValues = Record<string, SettingValue>;
export type ProjectTab = "interface" | "code" | "map" | "settings" | "api" | "domains" | "logs" | "permissions";

export type FileEncoding = "base64";

export interface ProjectFile {
	path: string;
	content: string;
	encoding?: FileEncoding;
}

export interface ProjectFileChange {
	path: string;
	content: string | null;
	encoding?: FileEncoding;
}

export interface ProjectDeploy {
	version: string;
	startedAt: number;
	newPermissions?: string[];
}

export interface ProjectEndpoint {
	id: string;
	kind: "http" | "ws";
	method: string | null;
	path: string;
	isPublic: boolean;
	requestsToday: number;
}

export interface DnsRecord {
	type: "CNAME";
	name: string;
	value: string;
}

export interface ProjectDomain {
	name: string;
	record: DnsRecord;
	state: "active" | "pending";
	addedAt: number;
}

export interface ProjectEdgeProblem {
	code: string;
	file?: string;
	domain?: string;
	text?: string;
}

export interface ProjectEdge {
	state: "deploying" | "live" | "error";
	version: string | null;
	files: number;
	bytes: number;
	deployedAt: number | null;
	problem: ProjectEdgeProblem | null;
}

export interface ProjectSeoPage {
	path: string;
	kind: "preview" | "page" | null;
	cache: number | null;
	requests: number;
	errors: number;
	averageMs: number | null;
}

export interface ProjectSeo {
	isIndexed: boolean;
	pages: ProjectSeoPage[];
	hasSitemap: boolean;
	sitemapCount: number | null;
}

export type SeoWarning = "no-page" | "no-title" | "long-description" | "no-description" | "no-image" | "noindex";

export interface SeoPreview {
	url: string;
	status: number;
	ms: number;
	title: string | null;
	description: string | null;
	image: string | null;
	isProjectPage: boolean;
	isNoindex: boolean;
	warnings: SeoWarning[];
}

export type LogLevel = "info" | "warning" | "error";

export interface ProjectLog {
	id: number;
	time: number;
	level: LogLevel;
	text: string;
}

export type PermissionKind = "volume" | "remote" | "device" | "public" | "domain" | "jobs" | "notify" | "network" | "gpu" | "project" | "torrent" | "computer";

export interface ProjectPermission {
	key: string;
	kind: PermissionKind;
	target: string | null;
	isGranted: boolean;
}

export interface ProjectWindow {
	width: number;
	height: number;
	minWidth?: number;
	minHeight?: number;
	titlebar?: boolean;
}

export interface WidgetSize {
	width: number;
	height: number;
}

export interface ProjectWidget {
	id: string;
	name: Localized;
	page: string;
	size: WidgetSize;
	min: WidgetSize;
	max: WidgetSize;
	isResizable: boolean;
	glass: number | null;
}

export interface Project {
	id: string;
	icon: ProjectIcon;
	name: Localized;
	description: Localized;
	isRunning: boolean;
	isFailing: boolean;
	version: string;
	language: ProjectLanguage;
	configFile: string;
	startedAt: number | null;
	schema: SettingField[];
	values: SettingValues;
	savedSecrets?: string[];
	schemaSource: string;
	permissionsSource: string;
	files: ProjectFile[];
	siteLogo: string | null;
	customLogo: string | null;
	iconPath: string | null;
	endpoints: ProjectEndpoint[];
	domains: ProjectDomain[];
	edge: ProjectEdge | null;
	logs: ProjectLog[];
	permissions: ProjectPermission[];
	site: { isPublic: boolean; areFilesOpen: boolean; addresses: string[] }
	limits: ProjectLimits;
	widgets?: ProjectWidget[];
	window?: ProjectWindow | null;
}

export interface ProjectLimits {
	livePages: number;
	sockets: number;
}

export interface Projects {
	projects: Project[];
	volumes: string[];
}