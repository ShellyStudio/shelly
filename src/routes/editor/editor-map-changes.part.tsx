import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { projectsApi } from "@/api/projects.api";
import { ProjectMapView } from "@/interfaces/project-map.interface";
import { Project, ProjectFileChange } from "@/interfaces/projects.interface";
import { MapChangesList } from "@/routes/projects/parts/map-changes.part";
import { ButtonWidget, PopupWidget, RevealWidget } from "@/widget";
import { changeCount, hasMapChanges } from "@/utils/map/map-changes.util";

const PREVIEW_DELAY_MS = 800;

export const EditorMapChanges: React.FC<{
	project: Project;
	changes: ProjectFileChange[];
	stamp: unknown;
	isDisabled: boolean;
	onOpen: (file: string, line: number) => void;
}> = ({ project, changes, stamp, isDisabled, onOpen }) => {
	const { t } = useTranslation();
	const [preview, setPreview] = useState<ProjectMapView | null>(null);
	const [isOpen, setIsOpen] = useState(false);
	const found = hasMapChanges(preview?.changes) ? preview?.changes ?? null : null;

	useEffect(() => {
		if (changes.length === 0 || isDisabled) {
			setPreview(null);
			return;
		}
		let isActive = true;
		const timer = setTimeout(() => {
			void projectsApi.previewMap(project.id, changes).then(result => {
				if (isActive) setPreview(result);
			}).catch(() => {
				if (isActive) setPreview(null);
			});
		}, PREVIEW_DELAY_MS);
		return () => {
			isActive = false;
			clearTimeout(timer);
		}
	}, [stamp, project.id, project.version, isDisabled]);

	useEffect(() => {
		if (!found) setIsOpen(false);
	}, [found]);

	return (
		<>
			<RevealWidget
				isOpen={!!found}
				isHorizontal
			>
				<ButtonWidget
					variant="secondary"
					size="small"
					borderRadius="12px"
					text={t("editor.map-changes.button", { count: found ? changeCount(found) : 0 })}
					onClick={() => setIsOpen(true)}
				/>
			</RevealWidget>
			<PopupWidget
				isOpen={isOpen && !!found}
				title={t("editor.map-changes.title")}
				subtitle={t("editor.map-changes.subtitle", { version: project.version })}
				closeLabel={t("editor.map-changes.close")}
				onClose={() => setIsOpen(false)}
			>
				{preview && found && (
					<MapChangesList
						map={preview}
						changes={found}
						onOpen={(file, line) => {
							setIsOpen(false);
							onOpen(file, line);
						}}
					/>
				)}
			</PopupWidget>
		</>
	);
}