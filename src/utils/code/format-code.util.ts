import type { Options, Plugin } from "prettier";
import { formatPython, isPythonFile } from "@/utils/code/ruff.util";

interface Formatter {
	parser: string;
	plugins: () => Promise<Plugin[]>;
}

const ESTREE = () => import("prettier/plugins/estree").then(module => module.default as Plugin);
const scripts = (parser: string, load: () => Promise<Plugin>): Formatter => ({ parser, plugins: () => Promise.all([load(), ESTREE()]) });
const plain = (parser: string, load: () => Promise<Plugin>): Formatter => ({ parser, plugins: () => load().then(plugin => [plugin]) });

const TYPESCRIPT = () => import("prettier/plugins/typescript").then(module => module.default as Plugin);
const BABEL = () => import("prettier/plugins/babel").then(module => module.default as Plugin);
const POSTCSS = () => import("prettier/plugins/postcss").then(module => module.default as Plugin);
const MARKDOWN = () => import("prettier/plugins/markdown").then(module => module.default as Plugin);
const YAML = () => import("prettier/plugins/yaml").then(module => module.default as Plugin);
const HTML = () => import("prettier/plugins/html").then(module => module.default as Plugin);
const HTML_WITH_SCRIPTS = (): Promise<Plugin[]> => Promise.all([HTML(), BABEL(), TYPESCRIPT(), POSTCSS(), ESTREE()]);

const FORMATTERS: [RegExp, Formatter][] = [
	[/\.(ts|tsx|mts|cts)$/, scripts("typescript", TYPESCRIPT)],
	[/\.(js|jsx|mjs|cjs)$/, scripts("babel", BABEL)],
	[/(^|\/)package\.json$/, scripts("json-stringify", BABEL)],
	[/\.(json|jsonc|json5)$/, scripts("json", BABEL)],
	[/\.css$/, plain("css", POSTCSS)],
	[/\.scss$/, plain("scss", POSTCSS)],
	[/\.less$/, plain("less", POSTCSS)],
	[/\.(md|markdown)$/, plain("markdown", MARKDOWN)],
	[/\.(yml|yaml)$/, plain("yaml", YAML)],
	[/\.(html|htm)$/, { parser: "html", plugins: HTML_WITH_SCRIPTS }],
	[/\.vue$/, { parser: "vue", plugins: HTML_WITH_SCRIPTS }]
];

const DEFAULTS: Options = { useTabs: true, tabWidth: 4, printWidth: 120, trailingComma: "none", arrowParens: "avoid" }
export const canFormat = (path: string): boolean => isPythonFile(path) || FORMATTERS.some(([pattern]) => pattern.test(path.toLowerCase()));

export const projectFormatOptions = (config: string | null): Options => {
	if (!config) return DEFAULTS;
	try {
		const parsed: unknown = JSON.parse(config);
		return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? { ...DEFAULTS, ...parsed as Options } : DEFAULTS;
	} catch {
		return DEFAULTS;
	}
}

export const formatCode = async (path: string, content: string, options: Options): Promise<string> => {
	if (isPythonFile(path)) return formatPython(content);
	const formatter = FORMATTERS.find(([pattern]) => pattern.test(path.toLowerCase()))?.[1];
	if (!formatter) return content;
	const [{ format }, plugins] = await Promise.all([import("prettier/standalone"), formatter.plugins()]);
	const own = Object.fromEntries(Object.entries(options).filter(([key]) => key !== "plugins" && key !== "parser")) as Options;
	return format(content, { ...own, parser: formatter.parser, plugins, filepath: path });
}