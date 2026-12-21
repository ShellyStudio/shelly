import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import projectsStyles from "../projects.module.scss";
import { projectsApi } from "@/api/projects.api";
import { ProjectPermission } from "@/interfaces/projects.interface";
import { ButtonWidget, CheckboxWidget, NoticeWidget, PopupWidget, StyledTextWidget } from "@/widget";
import { errorMessage } from "@/utils/api-error.util";
import { permissionLabel } from "@/utils/permission.util";

export const askablePermissions = (permissions: ProjectPermission[], keys?: string[]): ProjectPermission[] => permissions.filter(permission => (
	!permission.isGranted && permission.kind !== "public" && (!keys || keys.includes(permission.key))
));

export const PermissionsRequestPopup: React.FC<{
	projectId: string | null;
	permissions: ProjectPermission[];
	onDone: (granted: string[]) => void;
}> = ({ projectId, permissions, onDone }) => {
	const { t } = useTranslation();
	const [chosen, setChosen] = useState<Set<string>>(() => new Set());
	const [isGranting, setIsGranting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const isOpen = !!projectId && permissions.length > 0;
	const kinds = [...new Set(permissions.map(permission => permission.kind))];

	useEffect(() => {
		setChosen(new Set(permissions.map(permission => permission.key)));
		setError(null);
	}, [projectId, permissions.map(permission => permission.key).join(",")]);

	const grant = async () => {
		if (!projectId) return;
		setIsGranting(true);
		setError(null);
		const granted: string[] = [];
		try {
			for (const permission of permissions.filter(item => chosen.has(item.key))) {
				await projectsApi.setPermission(projectId, permission.key, true);
				granted.push(permission.key);
			}
			onDone(granted);
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsGranting(false);
		}
	}

	return (
		<PopupWidget
			isOpen={isOpen}
			title={t("projects.permissions.request.title")}
			subtitle={projectId ?? undefined}
			closeLabel={t("projects.permissions.request.later")}
			footer={(
				<>
					<ButtonWidget
						variant="secondary"
						borderRadius="12px"
						text={t("projects.permissions.request.later")}
						isDisabled={isGranting}
						onClick={() => onDone([])}
					/>
					<ButtonWidget
						variant="primary"
						borderRadius="12px"
						text={t("projects.permissions.request.allow", { count: chosen.size })}
						isLoading={isGranting}
						isDisabled={chosen.size === 0}
						onClick={() => void grant()}
					/>
				</>
			)}
			onClose={() => onDone([])}
		>
			<div className={projectsStyles.request}>
				<StyledTextWidget
					size="s14"
					weight="w400"
					className={projectsStyles.request__text}
				>
					{t("projects.permissions.request.text")}
				</StyledTextWidget>
				{kinds.map(kind => (
					<div
						key={kind}
						className={projectsStyles.request__group}
					>
						<StyledTextWidget
							size="s12"
							weight="w400"
							className={projectsStyles.request__hint}
						>
							{t(`projects.permissions.hints.${kind}`)}
						</StyledTextWidget>
						{permissions.filter(permission => permission.kind === kind).map(permission => (
							<CheckboxWidget
								key={permission.key}
								isChecked={chosen.has(permission.key)}
								text={permissionLabel(t, permission)}
								onChange={isChecked => setChosen(current => {
									const next = new Set(current);
									if (isChecked) next.add(permission.key);
									else next.delete(permission.key);
									return next;
								})}
							/>
						))}
					</div>
				))}
				{error && <NoticeWidget tone="danger">{error}</NoticeWidget>}
			</div>
		</PopupWidget>
	);
}

PermissionsRequestPopup.displayName = "Projects.PermissionsRequestPopup";