import React, { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useParams } from "react-router-dom";
import { IS_AI_READY } from "@/constants/features.constant";
import settingsStyles from "./settings.module.scss";
import { useCachedState } from "@/hooks/cached-state.use";
import { useRealtimeNode } from "@/hooks/realtime/realtime-node.use";
import { useRevealOnce } from "@/hooks/reveal.use";
import { settingsApi } from "@/api/settings.api";
import { NotificationKey, Session, Settings as SettingsData, SettingsSection } from "@/interfaces/settings.interface";
import { GpuSection } from "@/routes/settings/gpu.part";
import { Settings } from "@/routes/settings/settings.parts";
import { ButtonWidget, CrossfadeWidget, NoticeWidget, PopupWidget, RevealWidget, SkeletonRevealWidget, StyledTextWidget } from "@/widget";
import { downloadRecoveryCodes } from "@/utils/server/recovery-codes.util";
import { serverName } from "@/utils/server/server-name.util";

const SECTIONS: SettingsSection[] = ["security", "sessions", "server", "gpu", ...(IS_AI_READY ? ["ai" as const] : []), "github", "notifications", "app"];

export const SettingsRoute: React.FC = () => {
	const { t } = useTranslation();
	const { section: sectionParam } = useParams();
	const section = SECTIONS.find(item => item === sectionParam) ?? "security";
	const [data, setData] = useCachedState<SettingsData>("settings");
	const [busy, setBusy] = useState<string | null>(null);
	const [codes, setCodes] = useState<string[] | null>(null);
	const [isCreatingCodes, setIsCreatingCodes] = useState(false);
	const [isDownloaded, setIsDownloaded] = useState(false);
	const [isConfirmingRestart, setIsConfirmingRestart] = useState(false);
	const [isRestarting, setIsRestarting] = useState(false);
	const load = useCallback(async () => {
		setData(await settingsApi.get());
	}, []);
	const { status } = useRealtimeNode("settings", load);
	const isRevealed = useRevealOnce("section", "settings", !!data);

	const createCodes = async () => {
		setIsCreatingCodes(true);
		try {
			const created = await settingsApi.recoveryCodes();
			setIsDownloaded(false);
			setCodes(created);
			setData(current => current && { ...current, security: { ...current.security, recoveryCodesLeft: created.length } });
		} finally {
			setIsCreatingCodes(false);
		}
	}

	const endSession = async (session: Session) => {
		setBusy(session.id);
		try {
			await settingsApi.endSession(session.id);
			setData(current => current && { ...current, sessions: current.sessions.filter(item => item.id !== session.id) });
		} finally {
			setBusy(null);
		}
	}

	const endOthers = async () => {
		setBusy("others");
		try {
			await settingsApi.endOtherSessions();
			setData(current => current && { ...current, sessions: current.sessions.filter(item => item.isCurrent) });
		} finally {
			setBusy(null);
		}
	}

	const setNotification = async (key: NotificationKey, isEnabled: boolean) => {
		const apply = (value: boolean) => setData(current => current && { ...current, notifications: { ...current.notifications, [key]: value } });
		apply(isEnabled);
		try {
			apply(await settingsApi.setNotification(key, isEnabled));
		} catch {
			apply(!isEnabled);
		}
	}

	const restart = async () => {
		setIsRestarting(true);
		try {
			const startedAt = await settingsApi.restartServer();
			setData(current => current && { ...current, server: { ...current.server, startedAt } });
			setIsConfirmingRestart(false);
		} finally {
			setIsRestarting(false);
		}
	}


	return (
		<main>
			{section !== sectionParam && (
				<Navigate
					to={`/settings/${section}`}
					replace
				/>
			)}
			<div className={settingsStyles.settings__hello}>
				<h1>{t("settings.title")}</h1>
				<p>{t(IS_AI_READY ? "settings.subtitle" : "settings.subtitle-basic")}</p>
			</div>
			<RevealWidget isOpen={status === "error" && !data}>
				<NoticeWidget
					tone="warning"
					action={(
						<ButtonWidget
							variant="secondary"
							size="small"
							borderRadius="12px"
							text={t("common.retry")}
							onClick={() => void load().catch(() => undefined)}
						/>
					)}
				>
					{t("settings.failed")}
				</NoticeWidget>
			</RevealWidget>
			<SkeletonRevealWidget
				ready={isRevealed && !!data}
				skeleton={status === "error" ? null : (
					<Settings.Skeleton
						section={section}
						sections={SECTIONS.length}
					/>
				)}
			>
				{data && (
					<div className={settingsStyles.settings__grid}>
						<Settings.Sections sections={SECTIONS} />
						<CrossfadeWidget
							swapKey={section}
							className={settingsStyles.settings__content}
						>
							{section === "security" && (
								<Settings.Security
									security={data.security}
									isCreatingCodes={isCreatingCodes}
									onCodes={() => void createCodes().catch(() => undefined)}
								/>
							)}
							{section === "sessions" && (
								<Settings.Sessions
									sessions={data.sessions}
									busy={busy}
									onEnd={session => void endSession(session).catch(() => undefined)}
									onEndOthers={() => void endOthers().catch(() => undefined)}
								/>
							)}
							{section === "server" && (
								<Settings.Server
									server={data.server}
									tunnel={data.tunnel}
									onRename={async name => {
										const renamed = await settingsApi.renameServer(name);
										setData(current => current && { ...current, server: { ...current.server, name: renamed } });
										serverName.set(renamed);
									}}
									onTunnel={tunnel => setData(current => current && { ...current, tunnel })}
									onRestart={() => setIsConfirmingRestart(true)}
								/>
							)}
							{section === "server" && <Settings.Backup />}
							{section === "gpu" && <GpuSection />}
							{IS_AI_READY && section === "ai" && <Settings.Ai />}
							{section === "github" && <Settings.Github />}
							{section === "notifications" && (
								<Settings.Notifications
									notifications={data.notifications}
									onChange={(key, isEnabled) => void setNotification(key, isEnabled)}
								/>
							)}
							{section === "app" && <Settings.App />}
						</CrossfadeWidget>
					</div>
				)}
			</SkeletonRevealWidget>
			<PopupWidget
				isOpen={!!codes}
				title={t("settings.security.codes.popup-title")}
				subtitle={t("settings.security.codes.popup-text")}
				closeLabel={t("settings.close")}
				footer={(
					<>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							text={t(isDownloaded ? "settings.security.codes.downloaded" : "settings.security.codes.download")}
							onClick={() => codes && data && void downloadRecoveryCodes(codes, data.server.address).then(isSaved => isSaved && setIsDownloaded(true)).catch(() => undefined)}
						/>
						<ButtonWidget
							variant="primary"
							borderRadius="12px"
							text={t("settings.security.codes.saved")}
							onClick={() => setCodes(null)}
						/>
					</>
				)}
				onClose={() => setCodes(null)}
			>
				{codes && (
					<div
						data-selectable
						className={settingsStyles.codes}
					>
						{codes.map(code => <span key={code}>{code}</span>)}
					</div>
				)}
			</PopupWidget>
			<PopupWidget
				isOpen={isConfirmingRestart}
				title={t("settings.server.restart-title")}
				closeLabel={t("settings.close")}
				tone="danger"
				footer={(
					<>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							text={t("settings.cancel")}
							onClick={() => setIsConfirmingRestart(false)}
						/>
						<ButtonWidget
							variant="danger"
							borderRadius="12px"
							text={t("settings.server.restart-button")}
							isLoading={isRestarting}
							onClick={() => void restart().catch(() => undefined)}
						/>
					</>
				)}
				onClose={() => setIsConfirmingRestart(false)}
			>
				<StyledTextWidget
					size="s14"
					weight="w400"
					className={settingsStyles.text}
				>
					{t("settings.server.restart-confirm")}
				</StyledTextWidget>
			</PopupWidget>
		</main>
	);
}