import { CompletionSource } from "@codemirror/autocomplete";
import { Project, PROJECT_LANGUAGES, ProjectFile, ProjectLanguage } from "@/interfaces/projects.interface";
import { SdkDoc, SdkModule } from "@/interfaces/sdk.interface";
import { pickLocalized } from "@/utils/format.util";
import { CONFIG_FILE, LEGACY_CONFIG_FILE, readShellyToml, UI_FRAMEWORKS } from "@/utils/code/shelly-toml.util";

export { UI_FRAMEWORKS } from "@/utils/code/shelly-toml.util";

export const INTERFACE_FILE = "ui/index.html";
const REQUIRED_FILES: Record<ProjectLanguage, string[]> = {
	typescript: [CONFIG_FILE, "src/main.ts", "package.json"],
	python: [CONFIG_FILE, "src/main.py"]
}

export const languageOf = (files: ProjectFile[]): ProjectLanguage => {
	const written = readShellyToml(files.find(file => file.path === CONFIG_FILE)?.content ?? "")?.language;
	return PROJECT_LANGUAGES.find(language => language === written) ?? "typescript";
}

export const requiredFilesOf = (files: ProjectFile[]): string[] => REQUIRED_FILES[languageOf(files)];

export type CodeProblem = "package-json" | "sdk-dependency" | "config-missing" | "config-legacy" | "config-syntax" | "config-id" | "ui-framework" | "ui-package";
export type UiFramework = typeof UI_FRAMEWORKS[number];
export type PathProblem = "invalid" | "exists";
export const FILE_LIMIT_BYTES = 10_000_000;
const UTF8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export const fileBytes = (file: ProjectFile): number => (
	file.encoding === "base64" ? Math.floor(file.content.replace(/=+$/, "").length * 3 / 4) : new TextEncoder().encode(file.content).length
);

const TRANSLIT: Record<string, string> = {
	"\u0430": "a", "\u0431": "b", "\u0432": "v", "\u0433": "g", "\u0491": "g", "\u0434": "d", "\u0435": "e", "\u0451": "e", "\u0454": "ye", "\u0436": "zh", "\u0437": "z", "\u0438": "i", "\u0456": "i", "\u0457": "yi", "\u0439": "i", "\u043a": "k", "\u043b": "l", "\u043c": "m", "\u043d": "n", "\u043e": "o", "\u043f": "p", "\u0440": "r", "\u0441": "s", "\u0442": "t", "\u0443": "u", "\u0444": "f", "\u0445": "kh", "\u0446": "ts", "\u0447": "ch", "\u0448": "sh", "\u0449": "shch", "\u044a": "", "\u044b": "y", "\u044c": "", "\u044d": "e", "\u044e": "yu", "\u044f": "ya"
}

export const safeFileName = (name: string): string => {
	const latin = [...name].map(char => {
		const lower = char.toLowerCase();
		return lower in TRANSLIT ? TRANSLIT[lower] : char;
	}).join("");
	const cleaned = latin.normalize("NFKD").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
	return cleaned && !/^\.+$/.test(cleaned) ? cleaned : "file";
}

export const fileFromBytes = (path: string, bytes: Uint8Array): ProjectFile => {
	if (!bytes.includes(0)) {
		try {
			return { path, content: UTF8.decode(bytes) }
		} catch {
			return base64File(path, bytes);
		}
	}
	return base64File(path, bytes);
}

const base64File = (path: string, bytes: Uint8Array): ProjectFile => {
	let binary = "";
	for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
	return { path, content: btoa(binary), encoding: "base64" }
}

export interface FileRow {
	kind: "folder" | "file";
	path: string;
	name: string;
	depth: number;
}

export const fileRows = (paths: string[], closed: string[], folder = "", depth = 0): FileRow[] => {
	const inside = paths.filter(path => path.startsWith(folder));
	const folders = [...new Set(inside.flatMap(path => (path.slice(folder.length).includes("/") ? [path.slice(folder.length).split("/")[0]] : [])))].sort();
	const files = inside.filter(path => path.length > folder.length && !path.slice(folder.length).includes("/")).sort();
	return [
		...folders.flatMap(name => {
			const path = `${folder}${name}`;
			return [{ kind: "folder" as const, path, name, depth }, ...(closed.includes(path) ? [] : fileRows(paths, closed, `${path}/`, depth + 1))];
		}),
		...files.map(path => ({ kind: "file" as const, path, name: path.slice(folder.length), depth }))
	];
}

export const projectInterface = (project: Project): string | null => project.files.find(file => file.path === INTERFACE_FILE)?.content ?? null;

export const pathProblem = (path: string, paths: string[]): PathProblem | null => {
	if (!/^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/.test(path) || path.split("/").some(part => /^\.+$/.test(part))) return "invalid";
	return paths.some(existing => existing === path || existing.startsWith(`${path}/`)) ? "exists" : null;
}

const hasDependency = (manifest: string | undefined, name: string): boolean => {
	try {
		const parsed: unknown = JSON.parse(manifest ?? "");
		const dependencies = typeof parsed === "object" && parsed !== null ? (parsed as { dependencies?: Record<string, unknown> }).dependencies : undefined;
		return typeof dependencies?.[name] === "string";
	} catch {
		return false;
	}
}

export const codeProblems = (id: string, files: ProjectFile[]): CodeProblem[] => {
	const problems: CodeProblem[] = [];
	const manifest = files.find(file => file.path === "package.json")?.content ?? "";
	const config = files.find(file => file.path === CONFIG_FILE)?.content;
	if (languageOf(files) === "typescript") {
		try {
			const parsed: unknown = JSON.parse(manifest);
			const dependencies = typeof parsed === "object" && parsed !== null ? (parsed as { dependencies?: Record<string, unknown> }).dependencies : undefined;
			if (typeof dependencies?.["@shelly/sdk"] !== "string") problems.push("sdk-dependency");
		} catch {
			problems.push("package-json");
		}
	}
	if (config === undefined) {
		problems.push(files.some(file => file.path === LEGACY_CONFIG_FILE) ? "config-legacy" : "config-missing");
		return problems;
	}
	const parsed = readShellyToml(config);
	if (!parsed) {
		problems.push("config-syntax");
		return problems;
	}
	if (parsed.id !== id) problems.push("config-id");
	const framework = parsed.framework;
	if (framework !== undefined) {
		if (typeof framework !== "string" || !UI_FRAMEWORKS.includes(framework as UiFramework)) problems.push("ui-framework");
		else if (!hasDependency(files.find(file => file.path === "ui/package.json")?.content, framework)) problems.push("ui-package");
	}
	return problems;
}

export const sdkCompletions = (docs: SdkDoc[], settingKeys: string[], language: string): CompletionSource => context => {
	const member = context.matchBefore(/\b\w+\.\w*$/);
	if (member) {
		const name = member.text.slice(0, member.text.indexOf("."));
		const options = name === "settings"
			? settingKeys.map(label => ({ label, type: "property" }))
			: docs.filter(doc => doc.name.startsWith(`${name}.`)).map(doc => ({
				label: doc.name.slice(name.length + 1),
				detail: doc.signature.slice(doc.signature.indexOf("(")),
				info: pickLocalized(doc.summary, language),
				type: "method"
			}));
		return options.length > 0 ? { from: member.from + name.length + 1, options, validFor: /^\w*$/ } : null;
	}
	const word = context.matchBefore(/\w+$/);
	if (!word && !context.explicit) return null;
	return {
		from: word ? word.from : context.pos,
		options: [...new Set(docs.map(doc => doc.name.split(".")[0]))].map(label => {
			const doc = docs.find(item => item.name === label);
			return { label, detail: doc ? doc.signature.slice(label.length) : "@shelly/sdk", info: doc ? pickLocalized(doc.summary, language) : undefined, type: doc ? "function" : "variable" }
		}),
		validFor: /^\w*$/
	}
}

export type SdkDocGroupKey = "config" | "server" | "page" | "react" | "vue";

export interface SdkDocGroup {
	key: SdkDocGroupKey;
	hint: string;
	sections: { key: string; docs: SdkDoc[] }[];
}

const SDK_GROUPS: { key: SdkDocGroupKey; hint: string; module: SdkModule }[] = [
	{ key: "config", hint: CONFIG_FILE, module: "shelly.toml" },
	{ key: "server", hint: "@shelly/sdk", module: "@shelly/sdk" },
	{ key: "page", hint: "@shelly/sdk/ui", module: "@shelly/sdk/ui" },
	{ key: "react", hint: "@shelly/sdk/react", module: "@shelly/sdk/react" },
	{ key: "vue", hint: "@shelly/sdk/vue", module: "@shelly/sdk/vue" }
];

const CONFIG_ORDER = ["project", "permissions", "settings", "ui", "widgets"];

const SECTION_ORDER = [
	"settings", "api", "storage", "volume", "media", "http", "request", "live", "socket", "jobs", "gpu", "torrents", "journal", "database", "store",
	"devices", "server", "projects", "notifications", "project", "app", "log", "useApi", "useLive", "useSocket", "useMedia", "useAppTheme"
];

const sectionRank = (order: string[], key: string): number => {
	const index = order.indexOf(key);
	return index === -1 ? order.length : index;
}

const sectionOf = (doc: SdkDoc): string => doc.name.split(".")[0];

export const sdkDocGroups = (docs: SdkDoc[]): SdkDocGroup[] => SDK_GROUPS.flatMap(group => {
	const own = docs.filter(doc => doc.module === group.module);
	const order = group.key === "config" ? CONFIG_ORDER : SECTION_ORDER;
	const keys = [...new Set(own.map(sectionOf))].sort((left, right) => sectionRank(order, left) - sectionRank(order, right));
	return own.length > 0 ? [{ key: group.key, hint: group.hint, sections: keys.map(key => ({ key, docs: own.filter(doc => sectionOf(doc) === key) })) }] : [];
});

export const SDK_SCOPES: SdkModule[][] = [["@shelly/sdk"], ["@shelly/sdk/ui"], ["@shelly/sdk/ui", "@shelly/sdk/react"], ["@shelly/sdk/ui", "@shelly/sdk/vue"], ["shelly.toml"]];

export const sdkScopeOf = (path: string): SdkModule[] => {
	if (path === CONFIG_FILE) return SDK_SCOPES[4];
	if (!path.startsWith("ui/")) return SDK_SCOPES[0];
	if (/\.(jsx|tsx)$/.test(path)) return SDK_SCOPES[2];
	if (path.endsWith(".vue")) return SDK_SCOPES[3];
	return SDK_SCOPES[1];
}

export const sdkDocAt = (docs: SdkDoc[], text: string): SdkDoc | null => docs.find(doc => doc.name === text) ?? docs.find(doc => text.endsWith(`.${doc.name}`)) ?? null;