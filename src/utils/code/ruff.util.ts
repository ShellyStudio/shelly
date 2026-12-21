import type { Diagnostic } from "@codemirror/lint";
import type { Workspace } from "@astral-sh/ruff-wasm-web";
import ruffWasm from "@astral-sh/ruff-wasm-web/ruff_wasm_bg.wasm?url";

interface RuffDiagnostic {
	code: string | null;
	message: string;
	start_location: { row: number; column: number };
	end_location: { row: number; column: number };
}

let loading: Promise<Workspace> | null = null;

const workspace = (): Promise<Workspace> => {
	loading ??= import("@astral-sh/ruff-wasm-web").then(async ruff => {
		await ruff.default({ module_or_path: ruffWasm });
		return new ruff.Workspace({ ...ruff.Workspace.defaultSettings(), "line-length": 120 }, ruff.PositionEncoding.Utf16);
	}).catch(error => {
		loading = null;
		throw error;
	});
	return loading;
}

export const isPythonFile = (path: string): boolean => /\.pyi?$/i.test(path);

const offsetOf = (starts: number[], length: number, row: number, column: number): number => Math.min((starts[row - 1] ?? length) + column - 1, length);

export const pythonDiagnostics = async (text: string): Promise<Diagnostic[]> => {
	const found = (await workspace()).check(text) as RuffDiagnostic[];
	const starts = [0];
	for (let index = 0; index < text.length; index++) if (text[index] === "\n") starts.push(index + 1);
	return found.map(item => {
		const from = offsetOf(starts, text.length, item.start_location.row, item.start_location.column);
		const to = offsetOf(starts, text.length, item.end_location.row, item.end_location.column);
		return { from, to: Math.max(to, from), severity: item.code && /^(E9|F821|F822|F823)/.test(item.code) ? "error" : "warning", message: item.message, source: item.code ? `Ruff ${item.code}` : "Ruff" }
	});
}

export const formatPython = async (text: string): Promise<string> => (await workspace()).format(text);