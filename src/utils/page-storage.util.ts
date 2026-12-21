const PREFIX = "shelly.page-storage.";
const KEY_LENGTH = 100;
const VALUE_LENGTH = 64 * 1024;
const TOTAL_LENGTH = 512 * 1024;
const KEY_LIMIT = 200;

export interface StorageAsk {
	action: "get" | "set" | "remove";
	key: string;
	value: string | null;
}

export interface StorageAnswer {
	value?: string | null;
	error?: string;
}

export const storageAskOf = (data: { action?: unknown; key?: unknown; value?: unknown }): StorageAsk | null => {
	if (data.action !== "get" && data.action !== "set" && data.action !== "remove") return null;
	if (typeof data.key !== "string" || data.key.length === 0 || data.key.length > KEY_LENGTH) return null;
	if (data.action === "set" && (typeof data.value !== "string" || data.value.length > VALUE_LENGTH)) return null;
	return { action: data.action, key: data.key, value: typeof data.value === "string" ? data.value : null }
}

const read = (project: string): Record<string, string> => {
	try {
		const found = JSON.parse(localStorage.getItem(PREFIX + project) ?? "{}") as unknown;
		return found && typeof found === "object" && !Array.isArray(found) ? found as Record<string, string> : {}
	} catch {
		return {}
	}
}

export const answerStorage = (project: string, ask: StorageAsk): StorageAnswer => {
	const values = read(project);
	if (ask.action === "get") return { value: values[ask.key] ?? null }
	if (ask.action === "remove") delete values[ask.key];
	else values[ask.key] = ask.value ?? "";
	if (Object.keys(values).length > KEY_LIMIT) return { error: "storage-full" }
	const text = JSON.stringify(values);
	if (text.length > TOTAL_LENGTH) return { error: "storage-full" }
	try {
		if (Object.keys(values).length === 0) localStorage.removeItem(PREFIX + project);
		else localStorage.setItem(PREFIX + project, text);
		return { value: null }
	} catch {
		return { error: "storage-full" }
	}
}

export const forgetStorage = (project: string) => {
	try {
		localStorage.removeItem(PREFIX + project);
	} catch {
		return;
	}
}