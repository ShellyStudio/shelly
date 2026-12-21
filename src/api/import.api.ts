import { request } from "@/api/http.api";
import { previewOr } from "@/api/mock.api";
import { ImportFix, ImportFolder, ImportReport } from "@/interfaces/import.interface";
import { Project } from "@/interfaces/projects.interface";
import { importFolderMock, importReportMock, importRepositoryMock } from "@/mock/import.mock";
import { projectMock } from "@/mock/projects.mock";

export const importApi = {
	checkRepository: (source: string): Promise<ImportReport> => previewOr(
		() => request<ImportReport>("POST", "/project-imports/check", { source }),
		() => importReportMock(source),
		1800
	),
	importRepository: (source: string, id: string, fixes: ImportFix[]): Promise<Project> => previewOr(
		() => request<Project>("POST", "/project-imports", { source, id, fixes }),
		() => importRepositoryMock(source, id),
		2500
	),
	checkFolder: (folder: ImportFolder): Promise<ImportReport> => previewOr(
		() => request<ImportReport>("POST", "/project-imports/folder/check", folder),
		() => importReportMock(folder.hint, folder),
		900
	),
	importFolder: (folder: ImportFolder, id: string, fixes: ImportFix[]): Promise<Project> => previewOr(
		() => request<Project>("POST", "/project-imports/folder", { ...folder, id, fixes }),
		() => importFolderMock(id),
		2000
	),
	updateFolder: (folder: ImportFolder, id: string, fixes: ImportFix[]): Promise<Project> => previewOr(
		() => request<Project>("POST", "/project-imports/folder/update", { ...folder, id, fixes }),
		() => projectMock(id),
		2000
	)
}