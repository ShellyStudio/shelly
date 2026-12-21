import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { ExternalIcon } from "@/assets/icons/custom";
import projectsStyles from "../projects.module.scss";
import { toApiError } from "@/api/http.api";
import { projectsApi } from "@/api/projects.api";
import { Project, ProjectEdge } from "@/interfaces/projects.interface";
import { Note, Row } from "@/routes/projects/parts/common.parts";
import { errorMessage } from "@/utils/api-error.util";
import { formatBytes, formatRelative } from "@/utils/format.util";
import { ButtonWidget, CardWidget, NoticeWidget, RevealWidget, TagWidget, ToggleSwitchWidget } from "@/widget";

type EdgeTone = "success" | "warning" | "neutral";

const TONES: Record<ProjectEdge["state"] | "off", EdgeTone> = { off: "neutral", deploying: "warning", live: "success", error: "warning" }

export const Edge: React.FC<{ project: Project; onChange: (edge: ProjectEdge | null) => void }> = ({ project, onChange }) => {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	const [isBusy, setIsBusy] = useState(false);
	const [failure, setFailure] = useState<{ text: string; isRights: boolean } | null>(null);
	const edge = project.edge;
	const state = edge?.state ?? "off";
	const hasSite = project.site.isPublic;
	const hasDomain = project.domains.length > 0;
	const canTurnOn = hasSite && hasDomain;
	const site = project.domains.find(domain => domain.state === "active")?.name ?? null;

	const run = async (action: () => Promise<ProjectEdge | null>) => {
		setIsBusy(true);
		setFailure(null);
		try {
			onChange(await action());
		} catch (caught) {
			setFailure({ text: errorMessage(caught), isRights: toApiError(caught).code === "edge-rights" });
		} finally {
			setIsBusy(false);
		}
	}

	const problem = edge?.state === "error" && edge.problem ? errorMessage({ status: 400, code: edge.problem.code, details: edge.problem }) : null;

	return (
		<CardWidget
			title={t("projects.edge.title")}
			action={(
				<TagWidget
					tone={TONES[state]}
					hasDot
				>
					{t(`projects.edge.states.${state}`)}
				</TagWidget>
			)}
		>
			<div className={projectsStyles.rows}>
				<Row
					title={t("projects.edge.switch")}
					text={t("projects.edge.text")}
					side={(
						<ToggleSwitchWidget
							label={t("projects.edge.switch")}
							isChecked={!!edge}
							isDisabled={isBusy || (!edge && !canTurnOn)}
							onChange={isOn => void run(() => projectsApi.setEdge(project.id, isOn))}
						/>
					)}
				/>
				<RevealWidget isOpen={!!edge && edge.state !== "error"}>
					<Row
						title={t(edge?.state === "deploying" ? "projects.edge.deploying" : "projects.edge.version", { version: edge?.version?.slice(0, 7) ?? "" })}
						text={edge && edge.state === "live"
							? t("projects.edge.details", { files: edge.files, size: formatBytes(edge.bytes, i18n.language), time: edge.deployedAt ? formatRelative(edge.deployedAt, i18n.language) : "" })
							: t("projects.edge.deploying-text")}
						side={(
							<>
								{site && (
									<ButtonWidget
										variant="secondary"
										size="small"
										borderRadius="12px"
										icon={ExternalIcon}
										text={t("projects.edge.open")}
										onClick={() => void projectsApi.openSite(`https://${site}/`).catch(() => undefined)}
									/>
								)}
								<ButtonWidget
									variant="secondary"
									size="small"
									borderRadius="12px"
									text={t("projects.edge.redeploy")}
									isLoading={isBusy || edge?.state === "deploying"}
									isDisabled={isBusy || edge?.state === "deploying"}
									onClick={() => void run(() => projectsApi.redeployEdge(project.id))}
								/>
							</>
						)}
					/>
				</RevealWidget>
			</div>
			<RevealWidget isOpen={!!problem}>
				<NoticeWidget
					tone="warning"
					action={(
						<ButtonWidget
							variant="secondary"
							size="small"
							borderRadius="12px"
							text={t("projects.edge.retry")}
							isLoading={isBusy}
							onClick={() => void run(() => projectsApi.redeployEdge(project.id))}
						/>
					)}
				>
					{problem}
				</NoticeWidget>
			</RevealWidget>
			<RevealWidget isOpen={!!failure}>
				<NoticeWidget
					tone="warning"
					action={failure?.isRights ? (
						<ButtonWidget
							variant="secondary"
							size="small"
							borderRadius="12px"
							text={t("projects.edge.rights")}
							onClick={() => navigate("/settings")}
						/>
					) : undefined}
				>
					{failure?.text}
				</NoticeWidget>
			</RevealWidget>
			<Note>{!edge && !canTurnOn ? t(hasSite ? "projects.edge.needs-domain" : "projects.edge.needs-site") : t("projects.edge.note")}</Note>
		</CardWidget>
	);
}

Edge.displayName = "Projects.Edge";