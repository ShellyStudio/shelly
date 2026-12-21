import { CompletionSource } from "@codemirror/autocomplete";
import { Diagnostic } from "@codemirror/lint";
import { parse, TomlError } from "smol-toml";
import { COMPUTER_PARTS } from "@/interfaces/computer.interface";
import { PROJECT_LANGUAGES, ProjectLanguage } from "@/interfaces/projects.interface";
import { SdkDoc } from "@/interfaces/sdk.interface";
import { pickLocalized } from "@/utils/format.util";

export const CONFIG_FILE = "shelly.toml";
export const LEGACY_CONFIG_FILE = "shelly.config.ts";
export const UI_FRAMEWORKS = ["react", "vue"] as const;

const TOP_KEYS = ["id", "language", "name", "description", "icon", "neighbors"];
const ICON_PATTERN = /^(?!.*(?:^|\/)\.{1,2}(?:\/|$))[\w.-]+(?:\/[\w.-]+)*\.(png|jpe?g|webp|gif|svg|ico)$/i;
const LIST_PERMISSIONS = ["network", "volumes", "remotes", "devices", "computer", "projects"];
const NEIGHBOR_PATTERN = /^(?:(?:GET|POST|PUT|DELETE) )?(?:\/\*|\/(?:[\w~:.-]+(?:\/[\w~:.-]+)*(?:\/\*)?)?)$/;
const NEIGHBOR_LIMIT = 50;
const FLAG_PERMISSIONS = ["public", "domain", "jobs", "notifications", "gpu", "torrents"];
const UI_KEYS = ["framework", "build", "output", "window"];
const SETTING_TYPES: Record<string, string[]> = { number: ["min", "max", "default"], choice: ["options"], volume: [], toggle: [], folders: [], secret: [] }
const SECTIONS = ["permissions", "settings", "ui", "site", "widgets"];
const ID_PATTERN = /^[a-z][a-z0-9-]{1,31}$/;
const WIDGET_KEYS = ["id", "name", "page", "size", "min", "max", "resizable", "glass"];
const WIDGET_ID_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;
const WIDGET_PAGE_PATTERN = /^(?!.*(?:^|\/)\.{1,2}(?:\/|$))[\w.-]+(?:\/[\w.-]+)*\.html$/;
const WIDGET_LIMIT = 10;
const WIDGET_SIDE_MIN = 80;
const WIDGET_SIDE_MAX = 1600;
const WIDGET_HEADER = /^\s*\[\[\s*widgets\s*\]\]/;
const HEADER = /^\s*\[/;

export interface ShellyToml {
	id: unknown;
	language: unknown;
	framework: unknown;
}

const isTable = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date);

export const readShellyToml = (text: string): ShellyToml | null => {
	try {
		const parsed = parse(text) as Record<string, unknown>;
		return { id: parsed.id, language: parsed.language ?? "typescript", framework: isTable(parsed.ui) ? parsed.ui.framework : undefined }
	} catch {
		return null;
	}
}

const lineRange = (text: string, line: number): { from: number; to: number } => {
	const lines = text.split("\n");
	const index = Math.min(Math.max(line, 1), lines.length) - 1;
	const from = lines.slice(0, index).reduce((sum, item) => sum + item.length + 1, 0);
	return { from, to: from + lines[index].length }
}

const keyLine = (text: string, section: string | null, key: string): number => {
	const lines = text.split("\n");
	let current: string | null = null;
	for (const [index, line] of lines.entries()) {
		const header = /^\s*\[\s*([^\]]+?)\s*\]/.exec(line)?.[1] ?? null;
		if (header !== null) {
			current = header;
			if (section !== null && key === "" && header === section) return index + 1;
			continue;
		}
		if (current === section && new RegExp(`^\\s*"?${key.replace(/[-.]/g, "\\$&")}"?\\s*=`).test(line)) return index + 1;
	}
	return 1;
}

const widgetLine = (text: string, index: number, key: string): number => {
	const lines = text.split("\n");
	let seen = -1;
	for (const [number, line] of lines.entries()) {
		if (!WIDGET_HEADER.test(line)) continue;
		seen += 1;
		if (seen !== index) continue;
		for (let next = number + 1; next < lines.length && !HEADER.test(lines[next]); next += 1) {
			if (key && new RegExp(`^\\s*"?${key}"?\\s*=`).test(lines[next])) return next + 1;
		}
		return number + 1;
	}
	return 1;
}

type WidgetSide = { width: number; height: number }

const widgetSize = (value: unknown, where: string, fail: (message: string) => void): WidgetSide | null => {
	if (value === undefined) return null;
	if (!isTable(value)) {
		fail(`${where} must be a table like { width = 320, height = 160 }`);
		return null;
	}
	const extra = Object.keys(value).find(key => key !== "width" && key !== "height");
	if (extra) fail(`${where}.${extra} is not a known key — use width, height`);
	const isSide = (side: unknown): side is number => typeof side === "number" && Number.isInteger(side) && side >= WIDGET_SIDE_MIN && side <= WIDGET_SIDE_MAX;
	if (!isSide(value.width) || !isSide(value.height)) {
		fail(`${where}: width and height must be whole numbers from ${WIDGET_SIDE_MIN} to ${WIDGET_SIDE_MAX}`);
		return null;
	}
	return { width: value.width, height: value.height }
}

export const tomlDiagnostics = (text: string): Diagnostic[] => {
	let parsed: Record<string, unknown>;
	try {
		parsed = parse(text) as Record<string, unknown>;
	} catch (error) {
		const line = error instanceof TomlError ? error.line : 1;
		return [{ ...lineRange(text, line), severity: "error", message: (error instanceof Error ? error.message : String(error)).split("\n")[0], source: "TOML" }];
	}
	const found: Diagnostic[] = [];
	const report = (section: string | null, key: string, message: string) => found.push({ ...lineRange(text, keyLine(text, section, key)), severity: "error", message, source: "shelly.toml" });
	const known = (table: Record<string, unknown>, keys: string[], section: string | null) => {
		for (const key of Object.keys(table)) if (!keys.includes(key)) report(section, key, `${key} is not a known key — use ${keys.join(", ")}`);
	}
	known(parsed, [...TOP_KEYS, ...SECTIONS], null);
	if (typeof parsed.id !== "string" || !ID_PATTERN.test(parsed.id)) report(null, "id", "id must be 2–32 small latin letters, digits or -");
	if (parsed.icon !== undefined && (typeof parsed.icon !== "string" || !ICON_PATTERN.test(parsed.icon))) report(null, "icon", "icon must be a picture inside the project, like icon.png or assets/logo.svg (png, jpg, webp, gif, svg or ico)");
	if (parsed.language !== undefined && !PROJECT_LANGUAGES.includes(parsed.language as ProjectLanguage)) report(null, "language", `language can be ${PROJECT_LANGUAGES.join(" or ")}`);
	if (parsed.neighbors !== undefined) {
		const isRight = (rule: unknown) => typeof rule === "string" && NEIGHBOR_PATTERN.test(rule) && !rule.split("/").some(part => part === "." || part === ".." || part === "__shelly");
		if (!Array.isArray(parsed.neighbors) || parsed.neighbors.length > NEIGHBOR_LIMIT || !parsed.neighbors.every(isRight)) report(null, "neighbors", `neighbors must be a list of up to ${NEIGHBOR_LIMIT} paths, like ["GET /rate", "/files/*"]`);
	}
	if (parsed.permissions !== undefined) {
		if (!isTable(parsed.permissions)) report(null, "permissions", "permissions must be a table: [permissions]");
		else {
			known(parsed.permissions, [...LIST_PERMISSIONS, ...FLAG_PERMISSIONS], "permissions");
			for (const key of LIST_PERMISSIONS) {
				const value = parsed.permissions[key];
				if (value !== undefined && (!Array.isArray(value) || !value.every(item => typeof item === "string"))) report("permissions", key, `${key} must be a list of text, like ["${key === "network" ? "api.example.com" : key === "volumes" ? "tank/files" : key === "computer" ? "cpu" : "name"}"]`);
				else if (key === "computer" && Array.isArray(value)) {
					const wrong = value.find(item => !(COMPUTER_PARTS as readonly unknown[]).includes(item));
					if (wrong !== undefined) report("permissions", key, `computer: "${String(wrong)}" must be one of ${COMPUTER_PARTS.join(", ")}`);
				}
			}
			for (const key of FLAG_PERMISSIONS) {
				const value = parsed.permissions[key];
				if (value !== undefined && typeof value !== "boolean") report("permissions", key, `${key} must be true or false`);
			}
		}
	}
	if (parsed.settings !== undefined) {
		if (!isTable(parsed.settings)) report(null, "settings", "settings must be a table: [settings]");
		else for (const [key, raw] of Object.entries(parsed.settings)) {
			if (!isTable(raw) || typeof raw.type !== "string") {
				report("settings", key, `${key} must be a table with a type, like { type = "toggle" }`);
				continue;
			}
			const extras = SETTING_TYPES[raw.type];
			if (!extras) {
				report("settings", key, `type can be ${Object.keys(SETTING_TYPES).join(", ")}`);
				continue;
			}
			const extra = Object.keys(raw).find(name => name !== "type" && !extras.includes(name));
			if (extra) report("settings", key, `${extra} does not fit type ${raw.type} — use ${["type", ...extras].join(", ")}`);
			if (raw.type === "number" && !(typeof raw.min === "number" && typeof raw.max === "number" && typeof raw.default === "number" && raw.min <= raw.default && raw.default <= raw.max)) report("settings", key, "a number needs min ≤ default ≤ max");
			if (raw.type === "choice" && !(Array.isArray(raw.options) && raw.options.length > 0 && raw.options.every(item => typeof item === "string"))) report("settings", key, "options must be a list of text, like [\"fast\", \"slow\"]");
		}
	}
	if (parsed.ui !== undefined) {
		if (!isTable(parsed.ui)) report(null, "ui", "ui must be a table: [ui]");
		else {
			known(parsed.ui, UI_KEYS, "ui");
			if (parsed.ui.framework !== undefined && !UI_FRAMEWORKS.includes(parsed.ui.framework as typeof UI_FRAMEWORKS[number])) report("ui", "framework", "framework can be only react or vue");
			if (parsed.ui.output !== undefined && parsed.ui.build === undefined) report("ui", "output", "output works only together with build");
			const window = parsed.ui.window;
			const isSide = (side: unknown) => side === undefined || (typeof side === "number" && Number.isInteger(side) && side >= 320 && side <= 3840);
			if (window !== undefined && typeof window !== "boolean" && !(isTable(window) && Object.keys(window).every(name => name === "width" || name === "height" || name === "titlebar") && isSide(window.width) && isSide(window.height) && (window.titlebar === undefined || typeof window.titlebar === "boolean"))) report("ui", "window", "window must be true or { width = 1100, height = 720, titlebar = false } with sides from 320 to 3840; titlebar = false hides the system title bar");
		}
	}
	if (parsed.site !== undefined) {
		if (!isTable(parsed.site)) report(null, "site", "site must be a table: [site]");
		else {
			known(parsed.site, ["index"], "site");
			if (parsed.site.index !== undefined && typeof parsed.site.index !== "boolean") report("site", "index", "index must be true or false");
		}
	}
	if (parsed.widgets !== undefined) {
		const widgets = parsed.widgets;
		if (!Array.isArray(widgets) || !widgets.every(isTable)) report(null, "widgets", "widgets must be a list of tables: [[widgets]]");
		else {
			if (widgets.length > WIDGET_LIMIT) found.push({ ...lineRange(text, widgetLine(text, WIDGET_LIMIT, "")), severity: "error", message: `a project can have up to ${WIDGET_LIMIT} widgets`, source: "shelly.toml" });
			const seen = new Set<string>();
			widgets.forEach((widget, index) => {
				const fail = (key: string) => (message: string) => found.push({ ...lineRange(text, widgetLine(text, index, key)), severity: "error", message, source: "shelly.toml" });
				for (const key of Object.keys(widget)) if (!WIDGET_KEYS.includes(key)) fail(key)(`${key} is not a known key — use ${WIDGET_KEYS.join(", ")}`);
				const { id, page } = widget;
				if (typeof id !== "string" || !WIDGET_ID_PATTERN.test(id)) fail("id")("id must be 1–32 small latin letters, digits or -, like now-playing");
				else if (seen.has(id)) fail("id")(`id "${id}" is already used by another widget`);
				else seen.add(id);
				if (typeof page !== "string" || page.length > 200 || !WIDGET_PAGE_PATTERN.test(page)) fail("page")(`page must be an .html page inside ui, like widgets/${typeof id === "string" && WIDGET_ID_PATTERN.test(id) ? id : "clock"}.html`);
				const size = widgetSize(widget.size, "size", fail("size"));
				if (widget.size === undefined) fail("")("size is needed, like size = { width = 320, height = 160 }");
				const resizable = widget.resizable ?? true;
				if (typeof resizable !== "boolean") fail("resizable")("resizable must be true or false");
				const glass = widget.glass;
				if (glass !== undefined && typeof glass !== "boolean") {
					if (!isTable(glass)) fail("glass")("glass must be true, false or a table like { opacity = 0.4 }");
					else {
						for (const key of Object.keys(glass)) if (key !== "opacity") fail("glass")(`glass.${key} is not a known key — use opacity`);
						const opacity = glass.opacity;
						if (opacity !== undefined && (typeof opacity !== "number" || !Number.isFinite(opacity) || opacity < 0 || opacity > 1)) fail("glass")("glass.opacity must be a number from 0 to 1");
					}
				}
				const min = widgetSize(widget.min, "min", fail("min"));
				const max = widgetSize(widget.max, "max", fail("max"));
				if (size && min && (min.width > size.width || min.height > size.height)) fail("min")("min must not be bigger than size");
				if (size && max && (max.width < size.width || max.height < size.height)) fail("max")("max must not be smaller than size");
			});
		}
	}
	return found;
}

const sectionAt = (text: string): string | null => {
	const headers = [...text.matchAll(/^\s*\[\[?\s*([^\]]+?)\s*\]/gm)];
	return headers.length > 0 ? headers[headers.length - 1][1] : null;
}

const VALUES: Record<string, string[]> = { language: [...PROJECT_LANGUAGES], framework: [...UI_FRAMEWORKS], type: Object.keys(SETTING_TYPES) }

export const tomlCompletions = (docs: SdkDoc[], language: string): CompletionSource => context => {
	const line = context.state.doc.lineAt(context.pos);
	const before = line.text.slice(0, context.pos - line.from);
	const value = /\b(language|framework|type)\s*=\s*"(\w*)$/.exec(before);
	if (value) {
		return { from: context.pos - value[2].length, options: VALUES[value[1]].map(label => ({ label, type: "enum" })), validFor: /^\w*$/ }
	}
	const header = /^\s*\[(\w*)$/.exec(before);
	if (header) return { from: context.pos - header[1].length, options: SECTIONS.filter(label => label !== "widgets").map(label => ({ label, type: "namespace" })), validFor: /^\w*$/ }
	const key = /^\s*(\w*)$/.exec(before);
	if (!key) return null;
	if (!key[1] && !context.explicit) return null;
	const section = sectionAt(context.state.doc.sliceString(0, line.from));
	const prefix = section === null ? "project" : section;
	const options = section === "settings"
		? []
		: docs.filter(doc => doc.module === "shelly.toml" && doc.name.startsWith(`${prefix}.`)).map(doc => ({
			label: doc.name.slice(prefix.length + 1),
			detail: doc.signature,
			info: pickLocalized(doc.summary, language),
			type: "property"
		}));
	return options.length > 0 ? { from: context.pos - key[1].length, options, validFor: /^\w*$/ } : null;
}