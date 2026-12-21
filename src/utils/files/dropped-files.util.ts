export interface DroppedFile {
	folder: string;
	file: File;
}

export interface Dropped {
	folders: string[];
	files: DroppedFile[];
}

const joined = (folder: string, name: string): string => (folder ? `${folder}/${name}` : name);

const readBatch = (reader: FileSystemDirectoryReader): Promise<FileSystemEntry[]> => new Promise((resolve, reject) => reader.readEntries(resolve, reject));

const fileOf = (entry: FileSystemFileEntry): Promise<File> => new Promise((resolve, reject) => entry.file(resolve, reject));

export const droppedEntries = (data: DataTransfer): FileSystemEntry[] | null => {
	const entries = [...data.items].filter(item => item.kind === "file").map(item => item.webkitGetAsEntry());
	return entries.length > 0 && entries.every(entry => entry !== null) ? entries as FileSystemEntry[] : null;
}

export const readDropped = async (entries: FileSystemEntry[] | null, fallback: File[]): Promise<Dropped> => {
	if (!entries) return { folders: [], files: fallback.map(file => ({ folder: "", file })) };
	const dropped: Dropped = { folders: [], files: [] };
	const walk = async (entry: FileSystemEntry, folder: string): Promise<void> => {
		if (entry.isFile) {
			dropped.files.push({ folder, file: await fileOf(entry as FileSystemFileEntry) });
			return;
		}
		if (!entry.isDirectory) return;
		const path = joined(folder, entry.name);
		dropped.folders.push(path);
		const reader = (entry as FileSystemDirectoryEntry).createReader();
		for (let batch = await readBatch(reader); batch.length > 0; batch = await readBatch(reader)) {
			for (const child of batch) await walk(child, path);
		}
	}
	for (const entry of entries) await walk(entry, "");
	return dropped;
}