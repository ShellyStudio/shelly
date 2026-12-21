import { FILE_ICONS } from "@/assets/icons/files/registry";
import icons from "@/assets/icons/files/map.json";
import { IconComponent } from "@/interfaces/base-widgets.interface";

const names: Record<string, string> = icons.names;
const extensions: Record<string, string> = icons.extensions;
const folders: Record<string, string> = icons.folders;

const iconOfFile = (name: string): string => {
	const lower = name.toLowerCase();
	if (names[lower]) return names[lower];
	for (let dot = lower.indexOf("."); dot !== -1; dot = lower.indexOf(".", dot + 1)) {
		const found = extensions[lower.slice(dot + 1)];
		if (found) return found;
	}
	return icons.file;
}

export const fileIconOf = (path: string, kind: "file" | "folder"): IconComponent => {
	const name = path.split("/").pop() ?? path;
	const icon = kind === "folder" ? folders[name.toLowerCase()] ?? icons.folder : iconOfFile(name);
	return FILE_ICONS[icon] ?? FILE_ICONS[kind === "folder" ? icons.folder : icons.file];
}