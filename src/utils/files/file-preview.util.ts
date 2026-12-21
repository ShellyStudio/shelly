import { LanguageDescription } from "@codemirror/language";
import { languages } from "@codemirror/language-data";

export type PreviewKind =
	| "image" | "raster" | "video" | "audio" | "subtitles" | "pdf" | "code" | "markdown" | "json" | "table"
	| "docx" | "sheet" | "slides" | "book" | "archive" | "font" | "model" | "unknown";

const EXTENSIONS: Partial<Record<PreviewKind, string[]>> = {
	image: ["jpg", "jpeg", "png", "gif", "webp", "avif", "bmp", "ico", "svg"],
	raster: ["heic", "heif", "tif", "tiff"],
	video: ["mp4", "m4v", "webm", "mov", "mkv", "ogv"],
	audio: ["mp3", "m4a", "aac", "ogg", "oga", "opus", "wav", "flac"],
	subtitles: ["srt", "vtt"],
	pdf: ["pdf"],
	markdown: ["md", "markdown"],
	json: ["json", "jsonc", "json5", "geojson", "webmanifest", "ndjson", "jsonl"],
	table: ["csv", "tsv"],
	docx: ["docx"],
	sheet: ["xlsx", "xls", "ods"],
	slides: ["pptx"],
	book: ["epub"],
	archive: ["zip", "tar", "tgz", "gz"],
	font: ["ttf", "otf", "woff", "woff2"],
	model: ["glb", "gltf", "stl", "obj"],
	code: ["txt", "log", "env", "conf", "cfg", "ini", "m3u", "m3u8", "nfo", "gitignore", "dockerignore", "editorconfig", "lock"]
}

export const TEXT_PREVIEW_BYTES = 2 * 1024 * 1024;
export const DOCUMENT_PREVIEW_BYTES = 96 * 1024 * 1024;

export const extensionOf = (name: string): string => (name.includes(".") ? name.slice(name.lastIndexOf(".") + 1).toLowerCase() : "");

export const previewKind = (name: string): PreviewKind => {
	const lower = name.toLowerCase();
	if (/\.tar\.(gz|xz|bz2)$/.test(lower)) return lower.endsWith(".gz") ? "archive" : "unknown";
	const extension = extensionOf(name);
	const found = (Object.keys(EXTENSIONS) as PreviewKind[]).find(kind => EXTENSIONS[kind]?.includes(extension));
	if (found) return found === "subtitles" ? "code" : found;
	return LanguageDescription.matchFilename(languages, name) ? "code" : "unknown";
}

export const typeLabel = (name: string): string => {
	const lower = name.toLowerCase();
	if (lower.endsWith(".tar.gz")) return "TAR.GZ";
	return extensionOf(name).toUpperCase() || "—";
}

export const languageName = (name: string): string | null => LanguageDescription.matchFilename(languages, name)?.name ?? null;