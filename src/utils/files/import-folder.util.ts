import { PickedFolder } from "@/interfaces/dialog.interface";
import { ImportFolder } from "@/interfaces/import.interface";
import { ProjectFile } from "@/interfaces/projects.interface";
import { FILE_LIMIT_BYTES, fileFromBytes, pathProblem } from "@/utils/code/project-code.util";

const SKIPPED_FOLDERS = new Set(["node_modules", ".git", "dist", ".next", ".nuxt", ".turbo", ".cache", ".vite", ".svelte-kit", "coverage"]);
export const FOLDER_PAYLOAD_LIMIT = 60_000_000;
export const FOLDER_FILE_LIMIT = 5000;
const PATH_LIMIT = 200;
const SKIPPED_PATH_LIMIT = 300;

export class FolderTooBigError extends Error {}

interface FolderEntry {
	path: string;
	size: number;
	bytes: () => Promise<Uint8Array>;
}

const collect = async (hint: string, entries: FolderEntry[]): Promise<ImportFolder> => {
	const files: ProjectFile[] = [];
	const skipped: string[] = [];
	let payload = 0;
	for (const entry of entries) {
		const parts = entry.path.split("/").filter(Boolean);
		if (parts.length === 0 || parts.slice(0, -1).some(part => SKIPPED_FOLDERS.has(part))) continue;
		const path = parts.join("/");
		if (entry.size > FILE_LIMIT_BYTES || path.length > PATH_LIMIT || pathProblem(path, []) === "invalid") {
			if (skipped.length < FOLDER_FILE_LIMIT) skipped.push(path.slice(0, SKIPPED_PATH_LIMIT));
			continue;
		}
		const file = fileFromBytes(path, await entry.bytes());
		payload += file.content.length;
		files.push(file);
		if (payload > FOLDER_PAYLOAD_LIMIT || files.length > FOLDER_FILE_LIMIT) throw new FolderTooBigError();
	}
	return { files: files.sort((left, right) => left.path.localeCompare(right.path)), skipped, hint: (hint || "project").slice(0, 100) }
}

const decoded = (base64: string): Uint8Array => Uint8Array.from(atob(base64), letter => letter.charCodeAt(0));

export const readFolder = (list: FileList): Promise<ImportFolder> => {
	const entries = [...list];
	return collect(entries[0]?.webkitRelativePath.split("/")[0] ?? "", entries.map(entry => ({
		path: entry.webkitRelativePath.split("/").slice(1).join("/"),
		size: entry.size,
		bytes: async () => new Uint8Array(await entry.arrayBuffer())
	})));
}

export const readPickedFolder = (folder: PickedFolder): Promise<ImportFolder> => collect(folder.name, folder.files.map(file => ({
	path: file.path,
	size: file.base64 === null ? Number.MAX_SAFE_INTEGER : file.sizeBytes,
	bytes: async () => decoded(file.base64 ?? "")
})));