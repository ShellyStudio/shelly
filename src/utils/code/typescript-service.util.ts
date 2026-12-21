import { TypeCompletions, TypeDiagnostic, TypeInfo, TypeProblem, TypeRequest, TypeResponse } from "@/interfaces/typescript.interface";

let worker: Worker | null = null;
let nextId = 0;
const waiting = new Map<number, (result: TypeResponse["result"]) => void>();

const send = <T extends TypeResponse["result"]>(request: TypeRequest): Promise<T> => {
	if (!worker) {
		worker = new Worker(new URL("../../workers/typescript.worker.ts", import.meta.url), { type: "module" });
		worker.onmessage = (event: MessageEvent<TypeResponse>) => {
			waiting.get(event.data.id)?.(event.data.result);
			waiting.delete(event.data.id);
		}
	}
	const id = ++nextId;
	return new Promise(resolve => {
		waiting.set(id, result => resolve(result as T));
		worker?.postMessage({ id, request });
	});
}

export const isTypeChecked = (path: string): boolean => /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/.test(path);

export const typescriptService = {
	sync: (files: Record<string, string>): Promise<null> => send({ kind: "sync", files }),
	diagnostics: (path: string, text: string): Promise<TypeDiagnostic[] | null> => send({ kind: "diagnostics", path, text }),
	completions: (path: string, text: string, position: number): Promise<TypeCompletions | null> => send({ kind: "completions", path, text, position }),
	info: (path: string, text: string, position: number): Promise<TypeInfo | null> => send({ kind: "info", path, text, position }),
	problems: (): Promise<TypeProblem[] | null> => send({ kind: "problems" })
}