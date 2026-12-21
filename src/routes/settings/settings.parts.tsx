import clsx from "clsx";
import React, { useEffect, useState } from "react";
import { useCachedState, useCachedValue } from "@/hooks/cached-state.use";
import { useTranslation } from "react-i18next";
import { NavLink, useNavigate } from "react-router-dom";
import settingsStyles from "./settings.module.scss";
import { IS_MAC } from "@/constants/shortcut.constant";
import { Theme, useTheme } from "@/hooks/theme.use";
import { accessApi } from "@/api/access.api";
import { aiApi } from "@/api/ai.api";
import { appApi, DeviceNotifications } from "@/api/app.api";
import { autostartApi, AutostartState } from "@/api/autostart.api";
import { gpuHelperApi } from "@/api/gpu-helper.api";
import { AgentKind, agentsApi, AgentsState } from "@/api/agents.api";
import { installApi, LocalMemory } from "@/api/install.api";
import { islandApi, IslandState } from "@/api/island.api";
import { serverApi } from "@/api/server.api";
import { backupApi } from "@/api/backup.api";
import { ExternalIcon } from "@/assets/icons/custom";
import { useGpuHelper } from "@/hooks/gpu-helper.use";
import { useLeavingList } from "@/hooks/leaving-list.use";
import { useRealtimeEvent } from "@/hooks/realtime/realtime-event.use";
import { appUpdatesStore, useAppUpdates } from "@/hooks/app-updates.use";
import { coreUpdatesStore, useCoreUpdates } from "@/hooks/core-updates.use";
import { settingsApi } from "@/api/settings.api";
import { updatesApi } from "@/api/updates.api";
import { UpdateChannel } from "@/interfaces/updates.interface";
import { CoreUpdatePopup, useAppInstall, useAppVersion } from "@/layout/updates/updates.layout";
import { Access as AccessData } from "@/interfaces/access.interface";
import { githubApi } from "@/api/github.api";
import { GithubAccount, GithubLogin } from "@/interfaces/github.interface";
import { AiConnection, AiConnectionKind, AiProvider } from "@/interfaces/ai.interface";
import { BackupCopy, BackupEvery, BackupState } from "@/interfaces/backup.interface";
import { NotificationKey, Session, Settings as SettingsData, SettingsSection, TunnelRights } from "@/interfaces/settings.interface";
import {
	AutoHeightWidget, BadgeKind, BadgeWidget, ButtonWidget, CardWidget, CrossfadeWidget, InputFloatingWidget, InputSimpleWidget, LoaderSpinnerWidget, NoticeWidget, PopupWidget, RevealWidget, SecretFieldWidget, SegmentedControlWidget,
	SkeletonHeadingWidget, SkeletonLineWidget, SkeletonRevealWidget, SkeletonRowsWidget, SkeletonWidget, StyledTextWidget, SwapWidget, TagWidget, ToggleSwitchWidget
} from "@/widget";
import { errorMessage } from "@/utils/api-error.util";
import { formatBytes, formatDays, formatRelative } from "@/utils/format.util";
import { Language, setLanguage } from "@/utils/i18n.util";
import { localPort } from "@/utils/server/local-server.util";
import { serverHost } from "@/utils/server/server-host.util";

const NOTIFICATIONS: NotificationKey[] = ["disk", "sign-in", "task-failed", "project-stopped", "update"];

const Sections: React.FC<{ sections: SettingsSection[] }> = ({ sections }) => {
	const { t } = useTranslation();

	return (
		<CardWidget>
			<nav
				aria-label={t("settings.sections.label")}
				className={settingsStyles.sections}
			>
				{sections.map(section => (
					<NavLink
						key={section}
						to={`/settings/${section}`}
						className={({ isActive }) => clsx(
							settingsStyles.sections__item,
							{
								[settingsStyles["sections__item--active"]]: isActive
							}
						)}
					>
						{t(`settings.sections.${section}`)}
					</NavLink>
				))}
			</nav>
		</CardWidget>
	);
}

Sections.displayName = "Settings.Sections";

const Row: React.FC<{ title: string; badge?: BadgeKind; text?: React.ReactNode; icon?: React.ReactNode; children?: React.ReactNode }> = ({ title, badge, text, icon, children }) => (
	<div className={settingsStyles.row}>
		{icon}
		<span className={settingsStyles.row__body}>
			<span className={settingsStyles.row__title}>
				<StyledTextWidget
					size="s14"
					weight="w500"
				>
					{title}
				</StyledTextWidget>
				{badge && <BadgeWidget kind={badge} />}
			</span>
			{text && (
				<StyledTextWidget
					size="s12"
					weight="w400"
					className={settingsStyles.text}
				>
					{text}
				</StyledTextWidget>
			)}
		</span>
		{children && <span className={settingsStyles.row__side}>{children}</span>}
	</div>
);

Row.displayName = "Settings.Row";

const Security: React.FC<{ security: SettingsData["security"]; onCodes: () => void; isCreatingCodes: boolean }> = ({ security, onCodes, isCreatingCodes }) => {
	const { t, i18n } = useTranslation();
	const [form, setForm] = useState({ current: "", next: "", repeat: "", code: "" });
	const [error, setError] = useState<string | null>(null);
	const [isSaving, setIsSaving] = useState(false);
	const [changedAt, setChangedAt] = useState(security.passwordChangedAt);
	const [isChanged, setIsChanged] = useState(false);
	const isShort = form.next.length > 0 && form.next.length < 12;
	const isMismatch = form.repeat.length > 0 && form.repeat !== form.next;
	const isComplete = !!form.current && form.next.length >= 12 && form.repeat === form.next && /^\d{6}$/.test(form.code.trim());
	const field = (name: keyof typeof form, problem?: string) => {
		const props = {
			name,
			autoComplete: name === "current" ? "current-password" : name === "code" ? "one-time-code" : "new-password",
			placeholder: t(`settings.security.password.${name}`),
			value: form[name],
			isError: !!problem,
			errorMessage: problem,
			onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
				setError(null);
				setIsChanged(false);
				setForm({ ...form, [name]: event.target.value });
			}
		}
		return name === "code" ? <InputFloatingWidget {...props} type="text" /> : <SecretFieldWidget {...props} />;
	}

	const save = async () => {
		if (!isComplete || isSaving) return;
		setIsSaving(true);
		setError(null);
		try {
			await settingsApi.changePassword(form.current, form.next, form.code.trim());
			setForm({ current: "", next: "", repeat: "", code: "" });
			setChangedAt(Date.now());
			setIsChanged(true);
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsSaving(false);
		}
	}

	return (
		<>
			<CardWidget
				title={t("settings.security.password.title")}
				action={(
					<RevealWidget
						isOpen={isChanged}
						isHorizontal
					>
						<TagWidget
							tone="success"
							hasDot
						>
							{t("settings.security.password.changed")}
						</TagWidget>
					</RevealWidget>
				)}
			>
				<form
					className={settingsStyles.form}
					onSubmit={event => {
						event.preventDefault();
						void save();
					}}
				>
					<StyledTextWidget
						size="s12"
						weight="w400"
						className={settingsStyles.text}
					>
						{t("settings.security.password.last", { time: formatRelative(changedAt, i18n.language) })}
					</StyledTextWidget>
					{field("current")}
					{field("next", isShort ? t("settings.security.password.short") : undefined)}
					{field("repeat", isMismatch ? t("settings.security.password.mismatch") : undefined)}
					{field("code")}
					<RevealWidget isOpen={!!error}>
						<NoticeWidget>{error}</NoticeWidget>
					</RevealWidget>
					<div className={settingsStyles.form__actions}>
						<ButtonWidget
							variant="primary"
							borderRadius="12px"
							type="submit"
							text={t("settings.security.password.submit")}
							isLoading={isSaving}
							isDisabled={!isComplete}
						/>
					</div>
				</form>
			</CardWidget>
			<CardWidget title={t("settings.security.codes.title")}>
				<Row
					title={t("settings.security.codes.left", { count: security.recoveryCodesLeft })}
					text={t("settings.security.codes.text")}
				>
					<ButtonWidget
						variant="secondary"
						size="small"
						borderRadius="12px"
						text={t("settings.security.codes.create")}
						isLoading={isCreatingCodes}
						onClick={onCodes}
					/>
				</Row>
			</CardWidget>
		</>
	);
}

Security.displayName = "Settings.Security";

const Sessions: React.FC<{ sessions: Session[]; busy: string | null; onEnd: (session: Session) => void; onEndOthers: () => void }> = ({
	sessions, busy, onEnd, onEndOthers
}) => {
	const { t, i18n } = useTranslation();
	const language = i18n.language;
	const sessionEntries = useLeavingList(sessions, session => session.id);

	return (
		<CardWidget
			title={t("settings.sessions.title")}
			action={(
				<ButtonWidget
					variant="secondary"
					size="small"
					borderRadius="12px"
					text={t("settings.sessions.end-others")}
					isLoading={busy === "others"}
					isDisabled={sessions.length < 2 || (busy !== null && busy !== "others")}
					onClick={onEndOthers}
				/>
			)}
		>
			<div
				className={clsx(
					settingsStyles.rows,
					settingsStyles["rows--animated"]
				)}
			>
				{sessionEntries.map(({ item: session, key, isPresent, isNew }) => (
					<RevealWidget
						key={key}
						isOpen={isPresent}
						isAppearing={isNew}
					>
						<Row
							title={session.device}
							text={[
								session.address,
								t("settings.sessions.created", { time: formatRelative(session.createdAt, language) }),
								session.isCurrent ? null : t("settings.sessions.seen", { time: formatRelative(session.lastSeenAt, language) })
							].filter(Boolean).join(" · ")}
						>
							{session.isCurrent ? (
								<TagWidget
									tone="success"
									hasDot
								>
									{t("settings.sessions.current")}
								</TagWidget>
							) : (
								<ButtonWidget
									variant="secondary"
									size="small"
									borderRadius="12px"
									text={t("settings.sessions.end")}
									isLoading={busy === session.id}
									isDisabled={busy !== null && busy !== session.id}
									onClick={() => onEnd(session)}
								/>
							)}
						</Row>
					</RevealWidget>
				))}
			</div>
			<StyledTextWidget
				size="s12"
				weight="w400"
				className={settingsStyles.note}
			>
				{t("settings.sessions.note")}
			</StyledTextWidget>
		</CardWidget>
	);
}

Sessions.displayName = "Settings.Sessions";

const GUIDE_STEPS = ["page", "scratch", "tunnel", "account", "workers", "resources", "create", "domains"] as const;
const TUNNEL_RIGHTS = ["tunnel", "workers", "routes"] as const;

const Server: React.FC<{
	server: SettingsData["server"];
	tunnel: SettingsData["tunnel"];
	onRename: (name: string) => Promise<void>;
	onTunnel: (tunnel: SettingsData["tunnel"]) => void;
	onRestart: () => void;
}> = ({ server, tunnel, onRename, onTunnel, onRestart }) => {
	const { t, i18n } = useTranslation();
	const [name, setName] = useState(server.name);
	const [isRenaming, setIsRenaming] = useState(false);
	const app = useAppUpdates(server.version);
	const [isChecking, setIsChecking] = useState(false);
	const [isConfirmingUpdate, setIsConfirmingUpdate] = useState(false);
	const [checkError, setCheckError] = useState<string | null>(null);
	const appVersion = useAppVersion();
	const appInstall = useAppInstall();
	const { core, isLoaded: isCoreLoaded, isInstalling: isUpdatingCore } = useCoreUpdates(`${server.version}|${server.startedAt}`);
	const [token, setToken] = useState("");
	const [isConnecting, setIsConnecting] = useState(false);
	const [tunnelError, setTunnelError] = useState<string | null>(null);
	const [isGuideOpen, setIsGuideOpen] = useState(false);
	const [rights, setRights] = useState<TunnelRights | null>(null);
	const [isCheckingRights, setIsCheckingRights] = useState(false);
	const [rightsError, setRightsError] = useState<string | null>(null);

	const checkRights = async () => {
		setIsCheckingRights(true);
		setRightsError(null);
		try {
			setRights(await settingsApi.tunnelRights());
		} catch (caught) {
			setRightsError(errorMessage(caught));
		} finally {
			setIsCheckingRights(false);
		}
	}

	useEffect(() => {
		if (tunnel) void checkRights();
		else setRights(null);
	}, [tunnel?.account]);

	const rename = async () => {
		setIsRenaming(true);
		try {
			await onRename(name.trim());
		} finally {
			setIsRenaming(false);
		}
	}

	const [channelError, setChannelError] = useState<string | null>(null);
	const [isChangingChannel, setIsChangingChannel] = useState(false);

	const changeChannel = async (channel: UpdateChannel) => {
		setIsChangingChannel(true);
		setChannelError(null);
		try {
			coreUpdatesStore.put(await updatesApi.setChannel(channel));
		} catch (caught) {
			setChannelError(errorMessage(caught));
		} finally {
			setIsChangingChannel(false);
		}
	}

	const check = async () => {
		setIsChecking(true);
		setCheckError(null);
		try {
			const [checkedCore] = await Promise.all([updatesApi.checkCore(), appUpdatesStore.refresh()]);
			coreUpdatesStore.put(checkedCore);
			if (checkedCore.error) setCheckError(errorMessage({ code: checkedCore.error, status: 0 }));
		} catch (caught) {
			setCheckError(errorMessage(caught));
		} finally {
			setIsChecking(false);
		}
	}

	const coreKey = isUpdatingCore ? "updating" : checkError ? "error" : core?.available ? "available" : core?.checkedAt ? "latest" : "uptime";
	const coreText = (() => {
		if (isUpdatingCore) return t("settings.server.updating", { version: core?.available?.version ?? "" });
		if (checkError) return checkError;
		if (core?.available) return t(core.available.isCritical ? "settings.server.available-critical" : "settings.server.available", { version: core.available.version });
		if (core?.checkedAt) return t("settings.server.latest");
		return t("settings.server.uptime", { time: formatDays(Date.now() - server.startedAt, i18n.language) });
	})();

	const connect = async () => {
		setIsConnecting(true);
		setTunnelError(null);
		try {
			onTunnel(await settingsApi.connectTunnel(token));
			setToken("");
		} catch (caught) {
			setTunnelError(errorMessage(caught));
		} finally {
			setIsConnecting(false);
		}
	}

	return (
		<>
			<CardWidget title={t("settings.server.title")}>
				<div className={settingsStyles.rows}>
					<Row
						title={t("settings.server.name")}
						text={t("settings.server.name-text")}
					>
						<span className={settingsStyles.inline}>
							<InputSimpleWidget
								type="text"
								name="server-name"
								maxLength={40}
								value={name}
								onChange={event => setName(event.target.value)}
							/>
							<ButtonWidget
								variant="primary"
								borderRadius="12px"
								text={t("settings.save")}
								isLoading={isRenaming}
								isDisabled={!name.trim() || name.trim() === server.name}
								onClick={() => void rename().catch(() => undefined)}
							/>
						</span>
					</Row>
					<SkeletonRevealWidget
						ready={isCoreLoaded && appVersion !== null}
						className={clsx(
							settingsStyles.rows,
							settingsStyles.rows__group
						)}
						skeleton={<SkeletonRows rows={4} />}
					>
						<Row
							title={t("settings.server.address")}
							text={server.address}
						/>
						<Row
							title={t("settings.server.version", { version: server.version })}
							text={<SwapWidget swapKey={coreKey}>{coreText}</SwapWidget>}
						>
							<RevealWidget
								isOpen={!!core?.available && core.canInstall && !isUpdatingCore}
								isHorizontal
							>
								<ButtonWidget
									variant="primary"
									size="small"
									borderRadius="12px"
									text={t("updates.core.update")}
									onClick={() => setIsConfirmingUpdate(true)}
								/>
							</RevealWidget>
							<ButtonWidget
								variant="secondary"
								size="small"
								borderRadius="12px"
								text={t("settings.server.check")}
								isLoading={isChecking}
								isDisabled={isUpdatingCore}
								onClick={() => void check().catch(() => undefined)}
							/>
						</Row>
						{core?.channel && (
							<Row
								title={t("settings.server.channel")}
								text={<SwapWidget swapKey={channelError ? "error" : core.channel}>{channelError ?? t(`settings.server.channel-${core.channel}-text`)}</SwapWidget>}
							>
								<SegmentedControlWidget
									label={t("settings.server.channel")}
									options={(["stable", "alpha"] as const).map(channel => ({ value: channel, label: t(`settings.server.channel-${channel}`) }))}
									value={core.channel}
									size="small"
									onChange={value => !isChangingChannel && !isUpdatingCore && void changeChannel(value)}
								/>
							</Row>
						)}
						<Row
							title={t("settings.server.app", { version: appVersion ?? "" })}
							text={(
								<SwapWidget swapKey={appInstall.error ? "error" : app?.available ? "available" : app ? "latest" : "auto"}>
									{appInstall.error ?? (app?.available ? t("settings.server.available", { version: app.available.version }) : app ? t("settings.server.latest") : t("settings.server.app-auto"))}
								</SwapWidget>
							)}
						>
							<RevealWidget
								isOpen={!!app?.available}
								isHorizontal
							>
								<ButtonWidget
									variant="primary"
									size="small"
									borderRadius="12px"
									text={t("updates.app.update")}
									isLoading={appInstall.isInstalling}
									onClick={() => app?.available && void appInstall.install(app.available.version)}
								/>
							</RevealWidget>
						</Row>
					</SkeletonRevealWidget>
					<Row
						title={t("settings.server.restart")}
						text={t("settings.server.restart-text")}
					>
						<ButtonWidget
							variant="secondary"
							size="small"
							borderRadius="12px"
							text={t("settings.server.restart-button")}
							onClick={onRestart}
						/>
					</Row>
				</div>
			</CardWidget>
			<LocalServer />
			<Access current={server.address} />
			<CoreUpdatePopup
				status={core}
				isOpen={isConfirmingUpdate}
				onClose={() => setIsConfirmingUpdate(false)}
				onStarted={coreUpdatesStore.put}
			/>
			<CardWidget
				title={t("settings.tunnel.title")}
				action={(
					<TagWidget
						tone={tunnel ? "success" : "neutral"}
						hasDot
					>
						{t(tunnel ? "settings.tunnel.connected" : "settings.tunnel.off")}
					</TagWidget>
				)}
			>
				<CrossfadeWidget swapKey={tunnel ? "on" : "off"}>
					{tunnel ? (
						<div className={settingsStyles.stack}>
							<div className={settingsStyles.rows}>
								<Row
									title={tunnel.account}
									text={t("settings.tunnel.text")}
								>
									<ButtonWidget
										variant="secondary"
										size="small"
										borderRadius="12px"
										text={t("settings.tunnel.check")}
										isLoading={isCheckingRights}
										onClick={() => void checkRights()}
									/>
									<ButtonWidget
										variant="secondary"
										size="small"
										borderRadius="12px"
										text={t("settings.tunnel.disconnect")}
										onClick={() => {
											onTunnel(null);
											void settingsApi.disconnectTunnel().catch(() => undefined);
										}}
									/>
								</Row>
								{TUNNEL_RIGHTS.map(right => {
									const isGranted = right === "tunnel" ? true : rights?.[right] ?? null;
									return (
										<Row
											key={right}
											title={t(`settings.tunnel.rights.${right}.title`)}
											text={t(`settings.tunnel.rights.${right}.text`)}
										>
											<TagWidget
												tone={isGranted === null ? "neutral" : isGranted ? "success" : "warning"}
												hasDot
											>
												{t(isGranted === null ? "settings.tunnel.rights.unknown" : isGranted ? "settings.tunnel.rights.granted" : "settings.tunnel.rights.missing")}
											</TagWidget>
										</Row>
									);
								})}
							</div>
							<RevealWidget isOpen={!!rightsError}>
								<NoticeWidget>{rightsError}</NoticeWidget>
							</RevealWidget>
							<RevealWidget isOpen={!!rights && (!rights.workers || !rights.routes)}>
								<NoticeWidget
									tone="neutral"
									action={(
										<ButtonWidget
											variant="secondary"
											size="small"
											borderRadius="12px"
											text={t("settings.tunnel.guide.open-rights")}
											onClick={() => setIsGuideOpen(true)}
										/>
									)}
								>
									{t("settings.tunnel.rights.hint")}
								</NoticeWidget>
							</RevealWidget>
						</div>
					) : (
						<form
							className={settingsStyles.form}
							onSubmit={event => {
								event.preventDefault();
								void connect();
							}}
						>
							<StyledTextWidget
								size="s12"
								weight="w400"
								className={settingsStyles.text}
							>
								{t("settings.tunnel.hint")}
							</StyledTextWidget>
							<SecretFieldWidget
								name="tunnel-token"
								placeholder={t("settings.tunnel.token")}
								value={token}
								onChange={event => {
									setTunnelError(null);
									setToken(event.target.value);
								}}
							/>
							<RevealWidget isOpen={!!tunnelError}>
								<NoticeWidget>{tunnelError}</NoticeWidget>
							</RevealWidget>
							<div className={settingsStyles.form__actions}>
								<ButtonWidget
									variant="primary"
									borderRadius="12px"
									type="submit"
									text={t("settings.tunnel.connect")}
									isLoading={isConnecting}
									isDisabled={!token.trim()}
								/>
								<ButtonWidget
									variant="secondary"
									borderRadius="12px"
									text={t("settings.tunnel.guide.open")}
									onClick={() => setIsGuideOpen(true)}
								/>
							</div>
						</form>
					)}
				</CrossfadeWidget>
			</CardWidget>
			<PopupWidget
				isOpen={isGuideOpen}
				title={t("settings.tunnel.guide.title")}
				subtitle={t("settings.tunnel.guide.subtitle")}
				closeLabel={t("settings.close")}
				footer={(
					<>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							icon={ExternalIcon}
							text={t("settings.tunnel.guide.cloudflare")}
							onClick={() => void settingsApi.openHelp("cloudflare-tokens").catch(() => undefined)}
						/>
						<ButtonWidget
							variant="primary"
							borderRadius="12px"
							text={t("settings.tunnel.guide.done")}
							onClick={() => setIsGuideOpen(false)}
						/>
					</>
				)}
				onClose={() => setIsGuideOpen(false)}
			>
				<ol className={settingsStyles.guide}>
					{GUIDE_STEPS.map(step => (
						<li
							key={step}
							className={settingsStyles.guide__step}
						>
							<StyledTextWidget
								size="s14"
								weight="w600"
							>
								{t(`settings.tunnel.guide.steps.${step}.title`)}
							</StyledTextWidget>
							<StyledTextWidget
								size="s12"
								weight="w400"
								className={settingsStyles.text}
							>
								{t(`settings.tunnel.guide.steps.${step}.text`)}
							</StyledTextWidget>
						</li>
					))}
				</ol>
				<NoticeWidget>{t("settings.tunnel.guide.warning")}</NoticeWidget>
			</PopupWidget>
		</>
	);
}

Server.displayName = "Settings.Server";

const MEMORY_CHOICES = [2, 4, 8, 16];

const LocalServer: React.FC = () => {
	const { t } = useTranslation();
	const [isLocal, setIsLocal] = useCachedValue("settings-local", false);
	const [port, setPort] = useCachedValue<number | null>("settings-local-port", null);
	const [memory, setMemory] = useCachedState<LocalMemory>("settings-local-memory");
	const [pendingLimit, setPendingLimit] = useState<number | null | undefined>(undefined);
	const [isApplying, setIsApplying] = useState(false);
	const [busy, setBusy] = useState<"stop" | "remove" | null>(null);
	const [isConfirmingRemove, setIsConfirmingRemove] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		void Promise.all([serverApi.address(), installApi.localState()])
			.then(([address, state]) => {
				const found = localPort(address);
				setPort(found);
				setIsLocal(found !== null && state.isInstalled);
				if (found !== null && state.isInstalled) void installApi.localMemory().then(setMemory).catch(() => undefined);
			})
			.catch(() => setIsLocal(false));
	}, []);

	const applyMemory = async () => {
		if (pendingLimit === undefined || port === null) return;
		setIsApplying(true);
		setError(null);
		try {
			setMemory(await installApi.setLocalMemory(pendingLimit, port));
			setPendingLimit(undefined);
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsApplying(false);
		}
	}

	const memoryOptions = [
		{ value: "auto", label: t("settings.local.memory-auto") },
		...MEMORY_CHOICES.filter(gb => !memory?.totalGb || gb < memory.totalGb).map(gb => ({ value: String(gb), label: t("settings.local.memory-gb", { gb }) }))
	];

	const stop = async () => {
		setBusy("stop");
		setError(null);
		try {
			await installApi.stopLocal();
			window.location.reload();
		} catch (caught) {
			setError(errorMessage(caught));
			setBusy(null);
		}
	}

	const remove = async () => {
		setBusy("remove");
		setError(null);
		try {
			await installApi.removeLocal();
			const current = (await serverApi.list()).find(item => item.isCurrent);
			if (current) await serverApi.remove(current.key);
			window.location.reload();
		} catch (caught) {
			setError(errorMessage(caught));
			setBusy(null);
		}
	}

	if (!isLocal) return null;

	return (
		<>
			<CardWidget
				title={t("settings.local.title")}
				action={(
					<TagWidget
						tone="success"
						hasDot
					>
						{t("settings.local.running")}
					</TagWidget>
				)}
			>
				<div className={settingsStyles.rows}>
					{memory && (
						<Row
							title={t("settings.local.memory")}
							text={t(IS_MAC ? "settings.local.memory-text-mac" : memory.limitGb ? "settings.local.memory-text" : "settings.local.memory-auto-text", { gb: memory.limitGb ?? Math.floor(memory.totalGb / 2), total: memory.totalGb })}
						>
							<SegmentedControlWidget
								label={t("settings.local.memory")}
								options={memoryOptions}
								value={memory.limitGb ? String(memory.limitGb) : "auto"}
								size="small"
								onChange={value => busy === null && setPendingLimit(value === "auto" ? null : Number(value))}
							/>
						</Row>
					)}
					<Row
						title={t("settings.local.stop")}
						text={t("settings.local.stop-text")}
					>
						<ButtonWidget
							variant="secondary"
							size="small"
							borderRadius="12px"
							text={t("settings.local.stop-button")}
							isLoading={busy === "stop"}
							isDisabled={busy !== null}
							onClick={() => void stop()}
						/>
					</Row>
					<Row
						title={t("settings.local.remove")}
						text={t("settings.local.remove-text")}
					>
						<ButtonWidget
							variant="danger"
							size="small"
							borderRadius="12px"
							text={t("settings.local.remove-button")}
							isDisabled={busy !== null}
							onClick={() => setIsConfirmingRemove(true)}
						/>
					</Row>
					<RevealWidget isOpen={!!error && !isConfirmingRemove}>
						<NoticeWidget tone="warning">{error}</NoticeWidget>
					</RevealWidget>
				</div>
			</CardWidget>
			<PopupWidget
				isOpen={pendingLimit !== undefined}
				title={t("settings.local.memory-title")}
				closeLabel={t("settings.close")}
				footer={(
					<>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							text={t("settings.cancel")}
							isDisabled={isApplying}
							onClick={() => setPendingLimit(undefined)}
						/>
						<ButtonWidget
							variant="primary"
							borderRadius="12px"
							text={t("settings.local.memory-apply")}
							isLoading={isApplying}
							onClick={() => void applyMemory()}
						/>
					</>
				)}
				onClose={() => !isApplying && setPendingLimit(undefined)}
			>
				<StyledTextWidget
					size="s14"
					weight="w400"
					className={settingsStyles.text}
				>
					{t(IS_MAC ? "settings.local.memory-confirm-mac" : "settings.local.memory-confirm", { limit: pendingLimit ? t("settings.local.memory-gb", { gb: pendingLimit }) : t("settings.local.memory-auto") })}
				</StyledTextWidget>
				<RevealWidget isOpen={!!error}>
					<NoticeWidget tone="warning">{error}</NoticeWidget>
				</RevealWidget>
			</PopupWidget>
			<PopupWidget
				isOpen={isConfirmingRemove}
				title={t("settings.local.remove-title")}
				closeLabel={t("settings.close")}
				tone="danger"
				footer={(
					<>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							text={t("settings.cancel")}
							isDisabled={busy === "remove"}
							onClick={() => setIsConfirmingRemove(false)}
						/>
						<ButtonWidget
							variant="danger"
							borderRadius="12px"
							text={t("settings.local.remove-confirm-button")}
							isLoading={busy === "remove"}
							onClick={() => void remove()}
						/>
					</>
				)}
				onClose={() => busy !== "remove" && setIsConfirmingRemove(false)}
			>
				<StyledTextWidget
					size="s14"
					weight="w400"
					className={settingsStyles.text}
				>
					{t("settings.local.remove-confirm")}
				</StyledTextWidget>
				<RevealWidget isOpen={!!error}>
					<NoticeWidget tone="warning">{error}</NoticeWidget>
				</RevealWidget>
			</PopupWidget>
		</>
	);
}

const Access: React.FC<{ current: string }> = ({ current }) => {
	const { t } = useTranslation();
	const [access, setAccess] = useCachedState<AccessData>("settings-access");
	const [copied, setCopied] = useState<string | null>(null);

	useEffect(() => {
		void accessApi.get().then(setAccess).catch(() => undefined);
	}, []);

	useEffect(() => {
		if (!copied) return;
		const timer = setTimeout(() => setCopied(null), 2000);
		return () => clearTimeout(timer);
	}, [copied]);

	const isCurrent = (address: string): boolean => {
		try {
			return new URL(address).host === current;
		} catch {
			return false;
		}
	}

	return (
		<CardWidget title={t("settings.access.title")}>
			<StyledTextWidget
				size="s12"
				weight="w400"
				className={settingsStyles.text}
			>
				{t("settings.access.text")}
			</StyledTextWidget>
			<SkeletonRevealWidget
				ready={!!access}
				skeleton={(
					<SkeletonRows
						rows={5}
						side={118}
					/>
				)}
			>
				{access && (
					<div className={settingsStyles.rows}>
						{access.addresses.map(item => (
							<Row
								key={item.address}
								title={[t(`settings.access.kinds.${item.kind}`), item.network].filter(Boolean).join(" · ")}
								text={isCurrent(item.address) ? `${serverHost(item.address)} · ${t("settings.access.current")}` : serverHost(item.address)}
							>
								<ButtonWidget
									variant="secondary"
									size="small"
									borderRadius="12px"
									text={t(copied === item.address ? "settings.access.copied" : "settings.access.copy")}
									onClick={() => void navigator.clipboard.writeText(serverHost(item.address)).then(() => setCopied(item.address)).catch(() => undefined)}
								/>
							</Row>
						))}
						<Row
							title={t("settings.access.outside")}
							text={access.vpn ? t("settings.access.outside-ready", { vpn: access.vpn === "tailscale" ? "Tailscale" : "VPN" }) : t("settings.access.outside-none")}
						>
							{!access.vpn && (
								<ButtonWidget
									variant="secondary"
									size="small"
									borderRadius="12px"
									icon={ExternalIcon}
									text={t("settings.access.install")}
									onClick={() => void settingsApi.openHelp("tailscale").catch(() => undefined)}
								/>
							)}
						</Row>
					</div>
				)}
			</SkeletonRevealWidget>
			<StyledTextWidget
				size="s12"
				weight="w400"
				className={settingsStyles.text}
			>
				{t("settings.access.sites")}
			</StyledTextWidget>
		</CardWidget>
	);
}

Access.displayName = "Settings.Access";

const EMPTY_BACKUP = { archivePassword: "", archiveRepeat: "", password: "", code: "" }

const KEEP_OPTIONS = [3, 7, 14, 30];
const BIG_VOLUMES_BYTES = 20_000_000_000;

const formatMoment = (time: number, language: string): string => (
	new Intl.DateTimeFormat(language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(time)
);

const BackupSchedulePopup: React.FC<{ state: BackupState; isOpen: boolean; onClose: () => void; onSaved: () => void }> = ({ state, isOpen, onClose, onSaved }) => {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	const [form, setForm] = useState(EMPTY_BACKUP);
	const [remoteId, setRemoteId] = useState("");
	const [every, setEvery] = useState<BackupEvery>("day");
	const [keep, setKeep] = useState(7);
	const [volumes, setVolumes] = useState<string[]>([]);
	const [isSaving, setIsSaving] = useState(false);
	const [isRemoving, setIsRemoving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const isShort = form.archivePassword.length > 0 && form.archivePassword.length < 12;
	const isMismatch = form.archiveRepeat.length > 0 && form.archiveRepeat !== form.archivePassword;
	const isComplete = !!remoteId && form.archivePassword.length >= 12 && form.archiveRepeat === form.archivePassword && !!form.password && form.code.trim().length >= 6;
	const hasRemotes = state.remotes.length > 0;

	useEffect(() => {
		if (!isOpen) return;
		setForm(EMPTY_BACKUP);
		setError(null);
		setRemoteId(state.schedule?.remote?.id ?? state.remotes[0]?.id ?? "");
		setEvery(state.schedule?.every ?? "day");
		setKeep(state.schedule?.keep ?? 7);
		setVolumes(state.schedule?.volumes ?? []);
	}, [isOpen]);

	const field = (name: keyof typeof form, problem?: string) => {
		const props = {
			name: `schedule-${name}`,
			autoComplete: name === "password" ? "current-password" : name === "code" ? "one-time-code" : "new-password",
			placeholder: t(`settings.backup.${name === "archivePassword" ? "archive-password" : name === "archiveRepeat" ? "archive-repeat" : name}`),
			value: form[name],
			isError: !!problem,
			errorMessage: problem,
			onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
				setError(null);
				setForm({ ...form, [name]: event.target.value });
			}
		}
		return name === "code" ? <InputFloatingWidget {...props} type="text" /> : <SecretFieldWidget {...props} />;
	}

	const close = () => {
		if (isSaving || isRemoving) return;
		onClose();
	}

	const save = async () => {
		if (!isComplete || isSaving) return;
		setIsSaving(true);
		setError(null);
		try {
			await backupApi.schedule({
				remoteId,
				every,
				keep,
				volumes,
				archivePassword: form.archivePassword,
				password: form.password,
				code: form.code.trim()
			});
			onSaved();
			onClose();
		} catch (caught) {
			setError(errorMessage(caught));
			setForm(current => ({ ...current, code: "" }));
		} finally {
			setIsSaving(false);
		}
	}

	const remove = async () => {
		setIsRemoving(true);
		setError(null);
		try {
			await backupApi.unschedule();
			onSaved();
			onClose();
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsRemoving(false);
		}
	}

	return (
		<PopupWidget
			isOpen={isOpen}
			title={t("settings.backup.schedule-title")}
			subtitle={t("settings.backup.schedule-subtitle")}
			closeLabel={t("settings.close")}
			footer={hasRemotes ? (
				<>
					{state.schedule && (
						<ButtonWidget
							variant="danger"
							borderRadius="12px"
							text={t("settings.backup.schedule-off")}
							isLoading={isRemoving}
							isDisabled={isSaving}
							onClick={() => void remove()}
						/>
					)}
					<ButtonWidget
						variant="primary"
						borderRadius="12px"
						text={t("settings.backup.schedule-submit")}
						isLoading={isSaving}
						isDisabled={!isComplete || isRemoving}
						onClick={() => void save()}
					/>
				</>
			) : (
				<ButtonWidget
					variant="primary"
					borderRadius="12px"
					text={t("settings.backup.no-remotes-button")}
					onClick={() => navigate("/storage")}
				/>
			)}
			onClose={close}
		>
			{hasRemotes ? (
				<form
					className={settingsStyles.form}
					onSubmit={event => {
						event.preventDefault();
						void save();
					}}
				>
					<Row title={t("settings.backup.where")}>
						<SegmentedControlWidget
							label={t("settings.backup.where")}
							options={state.remotes.map(remote => ({ value: remote.id, label: remote.name }))}
							value={remoteId}
							onChange={setRemoteId}
						/>
					</Row>
					<Row title={t("settings.backup.every")}>
						<SegmentedControlWidget
							label={t("settings.backup.every")}
							options={[{ value: "day", label: t("settings.backup.every-day") }, { value: "week", label: t("settings.backup.every-week") }]}
							value={every}
							onChange={value => setEvery(value as BackupEvery)}
						/>
					</Row>
					<Row
						title={t("settings.backup.keep")}
						text={t("settings.backup.keep-text")}
					>
						<SegmentedControlWidget
							label={t("settings.backup.keep")}
							options={KEEP_OPTIONS.map(count => ({ value: String(count), label: String(count) }))}
							value={String(keep)}
							onChange={value => setKeep(Number(value))}
						/>
					</Row>
					{state.volumes.length > 0 && (
						<>
							<StyledTextWidget
								size="s14"
								weight="w600"
							>
								{t("settings.backup.volume-copy")}
							</StyledTextWidget>
							<StyledTextWidget
								size="s12"
								weight="w400"
								className={settingsStyles.text}
							>
								{t("settings.backup.schedule-volumes-text")}
							</StyledTextWidget>
							{state.volumes.map(volume => (
								<Row
									key={volume.name}
									title={volume.name.split("/")[1]}
									text={formatBytes(volume.usedBytes, i18n.language)}
								>
									<ToggleSwitchWidget
										isChecked={volumes.includes(volume.name)}
										isDisabled={isSaving}
										onChange={isChecked => setVolumes(current => (isChecked ? [...current, volume.name].sort() : current.filter(name => name !== volume.name)))}
									/>
								</Row>
							))}
						</>
					)}
					{field("archivePassword", isShort ? t("settings.backup.short") : undefined)}
					{field("archiveRepeat", isMismatch ? t("settings.backup.mismatch") : undefined)}
					<StyledTextWidget
						size="s12"
						weight="w400"
						className={settingsStyles.text}
					>
						{t("settings.backup.schedule-hint")}
					</StyledTextWidget>
					<StyledTextWidget
						size="s14"
						weight="w600"
					>
						{t("settings.backup.confirm")}
					</StyledTextWidget>
					{field("password")}
					{field("code")}
					<RevealWidget isOpen={!!error}>
						<NoticeWidget>{error}</NoticeWidget>
					</RevealWidget>
				</form>
			) : (
				<StyledTextWidget
					size="s14"
					weight="w400"
					className={settingsStyles.text}
				>
					{t("settings.backup.no-remotes")}
				</StyledTextWidget>
			)}
		</PopupWidget>
	);
}

BackupSchedulePopup.displayName = "Settings.BackupSchedulePopup";

const BackupCopiesPopup: React.FC<{ bucket: string; isOpen: boolean; onClose: () => void }> = ({ bucket, isOpen, onClose }) => {
	const { t, i18n } = useTranslation();
	const [copies, setCopies] = useState<BackupCopy[] | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState<string | null>(null);
	const [bytes, setBytes] = useState(0);
	const [saved, setSaved] = useState<string | null>(null);

	useEffect(() => {
		if (!isOpen) return;
		setCopies(null);
		setError(null);
		setSaved(null);
		void backupApi.copies().then(setCopies).catch(caught => {
			setCopies([]);
			setError(errorMessage(caught));
		});
	}, [isOpen]);

	useEffect(() => (loading ? backupApi.onProgress(setBytes) : undefined), [loading]);

	const download = async (copy: BackupCopy) => {
		setLoading(copy.name);
		setBytes(0);
		setError(null);
		setSaved(null);
		try {
			if (await backupApi.download(t("settings.backup.file-title"), copy.name)) setSaved(copy.name);
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setLoading(null);
		}
	}

	return (
		<PopupWidget
			isOpen={isOpen}
			title={t("settings.backup.copies-title")}
			subtitle={t("settings.backup.copies-subtitle", { bucket })}
			closeLabel={t("settings.close")}
			footerNote={loading && bytes > 0 ? t("settings.backup.downloaded", { size: formatBytes(bytes, i18n.language) }) : undefined}
			onClose={() => {
				if (!loading) onClose();
			}}
		>
			{copies === null ? <SkeletonRowsWidget rows={3} /> : (
				<div className={settingsStyles.rows}>
					{copies.length === 0 && !error && (
						<StyledTextWidget
							size="s14"
							weight="w400"
							className={settingsStyles.text}
						>
							{t("settings.backup.copies-empty")}
						</StyledTextWidget>
					)}
					{copies.map(copy => (
						<Row
							key={copy.name}
							title={formatMoment(copy.createdAt, i18n.language)}
							text={formatBytes(copy.size, i18n.language)}
						>
							{saved === copy.name ? (
								<TagWidget
									tone="success"
									hasDot
								>
									{t("settings.backup.saved")}
								</TagWidget>
							) : (
								<ButtonWidget
									variant="secondary"
									size="small"
									borderRadius="12px"
									text={t("settings.backup.download")}
									isLoading={loading === copy.name}
									isDisabled={!!loading && loading !== copy.name}
									onClick={() => void download(copy)}
								/>
							)}
						</Row>
					))}
					<RevealWidget isOpen={!!error}>
						<NoticeWidget>{error}</NoticeWidget>
					</RevealWidget>
				</div>
			)}
		</PopupWidget>
	);
}

BackupCopiesPopup.displayName = "Settings.BackupCopiesPopup";

const Backup: React.FC = () => {
	const { t, i18n } = useTranslation();
	const [isOpen, setIsOpen] = useState(false);
	const [form, setForm] = useState(EMPTY_BACKUP);
	const [includeVolumes, setIncludeVolumes] = useState(false);
	const [isSaving, setIsSaving] = useState(false);
	const [bytes, setBytes] = useState(0);
	const [error, setError] = useState<string | null>(null);
	const [isSaved, setIsSaved] = useState(false);
	const [state, setState] = useCachedState<BackupState>("settings-backup");
	const [isScheduling, setIsScheduling] = useState(false);
	const [isListing, setIsListing] = useState(false);
	const [isStarting, setIsStarting] = useState(false);
	const [runError, setRunError] = useState<string | null>(null);
	const isShort = form.archivePassword.length > 0 && form.archivePassword.length < 12;
	const isMismatch = form.archiveRepeat.length > 0 && form.archiveRepeat !== form.archivePassword;
	const isComplete = form.archivePassword.length >= 12 && form.archiveRepeat === form.archivePassword && !!form.password && form.code.trim().length >= 6;
	const schedule = state?.schedule ?? null;

	const load = () => backupApi.state().then(setState).catch(() => undefined);

	useEffect(() => {
		void load();
	}, []);

	useRealtimeEvent("backup:updated", () => void load());

	useEffect(() => (isSaving ? backupApi.onProgress(setBytes) : undefined), [isSaving]);

	const scheduleText = (): string => {
		if (!schedule) return t("settings.backup.schedule-text");
		const where = t(`settings.backup.summary-${schedule.every}`, { remote: schedule.remote?.name ?? t("settings.backup.remote-gone"), keep: schedule.keep });
		if (schedule.isRunning) return `${where} · ${t("settings.backup.running")}`;
		if (schedule.lastError) return `${where} · ${t("settings.backup.last-failed", { error: errorMessage({ code: schedule.lastError, status: 0 }) })}`;
		if (schedule.lastAt === null) return `${where} · ${t("settings.backup.never")}`;
		return `${where} · ${t("settings.backup.last", { time: formatRelative(schedule.lastAt, i18n.language), size: formatBytes(schedule.lastBytes ?? 0, i18n.language) })}`;
	}

	const volumeCopy = schedule && schedule.volumes.length > 0 ? schedule.volumeCopy : null;
	const storedTotals = Object.values(volumeCopy?.stored ?? {}).reduce((sum, item) => ({ files: sum.files + item.files, bytes: sum.bytes + item.bytes }), { files: 0, bytes: 0 });
	const volumeBytes = (state?.volumes ?? []).reduce((sum, volume) => sum + volume.usedBytes, 0);

	const volumeText = (): string => {
		if (!volumeCopy) return "";
		const progress = volumeCopy.progress;
		if (volumeCopy.isRunning && progress?.phase === "scanning") return t("settings.backup.volumes-scanning");
		if (volumeCopy.isRunning && progress) {
			return t(`settings.backup.volumes-${progress.phase}`, {
				done: formatBytes(progress.doneBytes, i18n.language),
				total: formatBytes(progress.totalBytes, i18n.language),
				files: progress.doneFiles,
				all: progress.totalFiles
			});
		}
		if (volumeCopy.isRunning) return t("settings.backup.running");
		const stored = t("settings.backup.volumes-stored", { files: storedTotals.files, size: formatBytes(storedTotals.bytes, i18n.language) });
		if (volumeCopy.missing.length > 0) return `${stored} · ${t("settings.backup.volumes-missing", { names: volumeCopy.missing.map(name => name.split("/")[1]).join(", ") })}`;
		if (volumeCopy.lastError) return `${stored} · ${t("settings.backup.last-failed", { error: errorMessage({ code: volumeCopy.lastError, status: 0 }) })}`;
		if (volumeCopy.isPartial) return `${stored} · ${t("settings.backup.volumes-partial")}`;
		if (volumeCopy.lastAt === null) return t("settings.backup.never");
		return `${stored} · ${t("settings.backup.volumes-last", { time: formatRelative(volumeCopy.lastAt, i18n.language) })}`;
	}

	const restoreVolumes = async () => {
		setRunError(null);
		try {
			await backupApi.restoreVolumes();
			void load();
		} catch (caught) {
			setRunError(errorMessage(caught));
		}
	}

	const runNow = async () => {
		setIsStarting(true);
		setRunError(null);
		try {
			await backupApi.runNow();
			if (state?.schedule) setState({ ...state, schedule: { ...state.schedule, isRunning: true } });
		} catch (caught) {
			setRunError(errorMessage(caught));
		} finally {
			setIsStarting(false);
		}
	}

	const field = (name: keyof typeof form, problem?: string) => {
		const props = {
			name: `backup-${name}`,
			autoComplete: name === "password" ? "current-password" : name === "code" ? "one-time-code" : "new-password",
			placeholder: t(`settings.backup.${name === "archivePassword" ? "archive-password" : name === "archiveRepeat" ? "archive-repeat" : name}`),
			value: form[name],
			isError: !!problem,
			errorMessage: problem,
			onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
				setError(null);
				setForm({ ...form, [name]: event.target.value });
			}
		}
		return name === "code" ? <InputFloatingWidget {...props} type="text" /> : <SecretFieldWidget {...props} />;
	}

	const close = () => {
		if (isSaving) return;
		setIsOpen(false);
		setForm(EMPTY_BACKUP);
		setError(null);
	}

	const save = async () => {
		if (!isComplete || isSaving) return;
		setIsSaving(true);
		setBytes(0);
		setError(null);
		try {
			const stamp = new Date().toISOString().slice(0, 10);
			const isDone = await backupApi.save(t("settings.backup.file-title"), `shelly-${stamp}.shelly`, {
				password: form.password,
				code: form.code.trim(),
				archivePassword: form.archivePassword,
				includeVolumes
			});
			if (!isDone) return;
			setIsSaved(true);
			setIsOpen(false);
			setForm(EMPTY_BACKUP);
		} catch (caught) {
			setError(errorMessage(caught));
			setForm(current => ({ ...current, code: "" }));
		} finally {
			setIsSaving(false);
		}
	}

	return (
		<>
			<CardWidget
				title={t("settings.backup.title")}
				action={(
					<RevealWidget
						isOpen={isSaved}
						isHorizontal
					>
						<TagWidget
							tone="success"
							hasDot
						>
							{t("settings.backup.saved")}
						</TagWidget>
					</RevealWidget>
				)}
			>
				<Row
					title={t("settings.backup.save")}
					text={t("settings.backup.save-text")}
				>
					<ButtonWidget
						variant="secondary"
						size="small"
						borderRadius="12px"
						text={t("settings.backup.save-button")}
						onClick={() => {
							setIsSaved(false);
							setIsOpen(true);
						}}
					/>
				</Row>
				<Row
					title={t("settings.backup.schedule")}
					text={(
						<SwapWidget swapKey={state ? scheduleText() : "loading"}>
							{state ? scheduleText() : "\u00a0"}
						</SwapWidget>
					)}
				>
					<RevealWidget
						isOpen={!!schedule}
						isHorizontal
					>
						<span className={settingsStyles.row__side}>
							<ButtonWidget
								variant="secondary"
								size="small"
								borderRadius="12px"
								text={t("settings.backup.copies")}
								isDisabled={!schedule?.remote}
								onClick={() => setIsListing(true)}
							/>
							<ButtonWidget
								variant="secondary"
								size="small"
								borderRadius="12px"
								text={t("settings.backup.run-now")}
								isLoading={isStarting || !!schedule?.isRunning}
								isDisabled={!schedule?.remote}
								onClick={() => void runNow()}
							/>
						</span>
					</RevealWidget>
					<ButtonWidget
						variant="secondary"
						size="small"
						borderRadius="12px"
						text={t(schedule ? "settings.backup.change" : "settings.backup.set-up")}
						isDisabled={!state}
						onClick={() => setIsScheduling(true)}
					/>
				</Row>
				<RevealWidget isOpen={!!volumeCopy}>
					<div className={settingsStyles.more}>
						<Row
							title={t("settings.backup.volume-copy")}
							text={volumeCopy ? volumeText() : undefined}
						>
							<RevealWidget
								isOpen={storedTotals.files > 0 && !volumeCopy?.isRunning}
								isHorizontal
							>
								<ButtonWidget
									variant="secondary"
									size="small"
									borderRadius="12px"
									text={t("settings.backup.volumes-restore")}
									isDisabled={!schedule?.remote}
									onClick={() => void restoreVolumes()}
								/>
							</RevealWidget>
						</Row>
					</div>
				</RevealWidget>
				<RevealWidget isOpen={!!runError}>
					<NoticeWidget>{runError}</NoticeWidget>
				</RevealWidget>
			</CardWidget>
			{state && (
				<BackupSchedulePopup
					state={state}
					isOpen={isScheduling}
					onClose={() => setIsScheduling(false)}
					onSaved={() => void load()}
				/>
			)}
			{schedule?.remote && (
				<BackupCopiesPopup
					bucket={schedule.remote.bucket}
					isOpen={isListing}
					onClose={() => setIsListing(false)}
				/>
			)}
			<PopupWidget
				isOpen={isOpen}
				title={t("settings.backup.popup-title")}
				subtitle={t("settings.backup.popup-subtitle")}
				closeLabel={t("settings.close")}
				footerNote={isSaving && bytes > 0 ? t("settings.backup.progress", { size: formatBytes(bytes, i18n.language) }) : undefined}
				footer={(
					<>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							text={t("settings.backup.cancel")}
							isDisabled={isSaving}
							onClick={close}
						/>
						<ButtonWidget
							variant="primary"
							borderRadius="12px"
							text={t("settings.backup.submit")}
							isLoading={isSaving}
							isDisabled={!isComplete}
							onClick={() => void save()}
						/>
					</>
				)}
				onClose={close}
			>
				<form
					className={settingsStyles.form}
					onSubmit={event => {
						event.preventDefault();
						void save();
					}}
				>
					{field("archivePassword", isShort ? t("settings.backup.short") : undefined)}
					{field("archiveRepeat", isMismatch ? t("settings.backup.mismatch") : undefined)}
					<StyledTextWidget
						size="s12"
						weight="w400"
						className={settingsStyles.text}
					>
						{t("settings.backup.archive-hint")}
					</StyledTextWidget>
					<Row
						title={t("settings.backup.volumes")}
						text={t("settings.backup.volumes-text", { size: formatBytes(volumeBytes, i18n.language) })}
					>
						<ToggleSwitchWidget
							isChecked={includeVolumes}
							isDisabled={isSaving}
							onChange={setIncludeVolumes}
						/>
					</Row>
					<RevealWidget isOpen={includeVolumes && volumeBytes > BIG_VOLUMES_BYTES}>
						<NoticeWidget tone="warning">{t("settings.backup.volumes-big", { size: formatBytes(volumeBytes, i18n.language) })}</NoticeWidget>
					</RevealWidget>
					<StyledTextWidget
						size="s14"
						weight="w600"
					>
						{t("settings.backup.confirm")}
					</StyledTextWidget>
					{field("password")}
					{field("code")}
					<RevealWidget isOpen={!!error}>
						<NoticeWidget>{error}</NoticeWidget>
					</RevealWidget>
				</form>
			</PopupWidget>
		</>
	);
}

Backup.displayName = "Settings.Backup";

const Ai: React.FC = () => {
	const { t } = useTranslation();
	const [connection, setConnection] = useCachedValue<AiConnection | null | undefined>("settings-ai", undefined);
	const [provider, setProvider] = useState<AiProvider>("claude");
	const [kind, setKind] = useState<AiConnectionKind>("subscription");
	const [key, setKey] = useState("");
	const [isConnecting, setIsConnecting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		void aiApi.connection().then(setConnection).catch(() => setConnection(null));
	}, []);

	const connect = async () => {
		setIsConnecting(true);
		setError(null);
		try {
			setConnection(await aiApi.connect(provider, kind, key));
			setKey("");
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsConnecting(false);
		}
	}

	return (
		<CardWidget
			title={t("settings.ai.title")}
			action={(
				<RevealWidget
					isOpen={connection !== undefined}
					isHorizontal
				>
					<TagWidget
						tone={connection ? "success" : "neutral"}
						hasDot
					>
						{t(connection ? "settings.ai.connected" : "settings.ai.off")}
					</TagWidget>
				</RevealWidget>
			)}
		>
			<CrossfadeWidget swapKey={connection === undefined ? "loading" : connection ? "on" : "off"}>
				{connection === undefined && (
					<LoaderSpinnerWidget
						size={20}
						borderWidth={2}
					/>
				)}
				{connection && (
					<Row
						title={t(`editor.ai.connected.${connection.kind}`, { provider: t(`editor.ai.providers.${connection.provider}`), label: connection.label })}
						text={t("editor.ai.scope")}
					>
						<ButtonWidget
							variant="secondary"
							size="small"
							borderRadius="12px"
							text={t("editor.ai.disconnect")}
							onClick={() => {
								setConnection(null);
								void aiApi.disconnect().catch(() => undefined);
							}}
						/>
					</Row>
				)}
				{connection === null && (
					<form
						className={settingsStyles.form}
						onSubmit={event => {
							event.preventDefault();
							void connect();
						}}
					>
						<StyledTextWidget
							size="s12"
							weight="w400"
							className={settingsStyles.text}
						>
							{t("editor.ai.scope")}
						</StyledTextWidget>
						<span className={settingsStyles.inline}>
							<SegmentedControlWidget
								label={t("editor.ai.connect.provider")}
								options={[{ value: "claude", label: t("editor.ai.providers.claude") }, { value: "codex", label: t("editor.ai.providers.codex") }]}
								value={provider}
								onChange={value => {
									setError(null);
									setProvider(value);
								}}
							/>
							<SegmentedControlWidget
								label={t("editor.ai.connect.kind")}
								options={[{ value: "subscription", label: t("editor.ai.connect.subscription") }, { value: "api-key", label: t("editor.ai.connect.api-key") }]}
								value={kind}
								onChange={value => {
									setError(null);
									setKind(value);
								}}
							/>
						</span>
						<RevealWidget isOpen={kind === "api-key"}>
							<SecretFieldWidget
								name="ai-key"
								placeholder={t(`editor.ai.connect.key.${provider}`)}
								value={key}
								onChange={event => {
									setError(null);
									setKey(event.target.value);
								}}
							/>
						</RevealWidget>
						<RevealWidget isOpen={kind !== "api-key"}>
							<StyledTextWidget
								size="s12"
								weight="w400"
								className={settingsStyles.text}
							>
								{t(`editor.ai.connect.subscription-hint.${provider}`)}
							</StyledTextWidget>
						</RevealWidget>
						<RevealWidget isOpen={!!error}>
							<NoticeWidget>{error}</NoticeWidget>
						</RevealWidget>
						<div className={settingsStyles.form__actions}>
							<ButtonWidget
								variant="primary"
								borderRadius="12px"
								type="submit"
								text={t(kind === "subscription" ? "editor.ai.connect.sign-in" : "editor.ai.connect.submit")}
								isLoading={isConnecting}
								isDisabled={kind === "api-key" && !key.trim()}
							/>
						</div>
					</form>
				)}
			</CrossfadeWidget>
		</CardWidget>
	);
}

Ai.displayName = "Settings.Ai";

const Github: React.FC = () => {
	const { t } = useTranslation();
	const [account, setAccount] = useCachedValue<GithubAccount | null | undefined>("settings-github", undefined);
	const [login, setLogin] = useState<GithubLogin | null>(null);
	const [isStarting, setIsStarting] = useState(false);
	const [isCopied, setIsCopied] = useState(false);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		void githubApi.account().then(setAccount).catch(() => setAccount(null));
	}, []);

	useEffect(() => {
		if (!login) return;
		let isActive = true;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const poll = () => {
			timer = setTimeout(() => {
				void githubApi.pollLogin(login.loginId).then(answer => {
					if (!isActive) return;
					if (answer.state === "pending") {
						poll();
						return;
					}
					setLogin(null);
					if (answer.state === "done") setAccount(answer.account);
					else setError(t(`settings.github.${answer.state}`));
				}).catch(caught => {
					if (!isActive) return;
					setLogin(null);
					setError(errorMessage(caught));
				});
			}, Math.max(login.interval, 1) * 1000);
		}
		poll();
		return () => {
			isActive = false;
			clearTimeout(timer);
		}
	}, [login, t]);

	const start = async () => {
		setIsStarting(true);
		setError(null);
		setIsCopied(false);
		try {
			const started = await githubApi.startLogin();
			setLogin(started);
			void navigator.clipboard.writeText(started.userCode).then(() => setIsCopied(true)).catch(() => undefined);
			void appApi.openGithub("/login/device").catch(() => undefined);
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsStarting(false);
		}
	}

	return (
		<CardWidget
			title={t("settings.github.title")}
			action={(
				<RevealWidget
					isOpen={account !== undefined}
					isHorizontal
				>
					<TagWidget
						tone={account ? "success" : "neutral"}
						hasDot
					>
						{t(account ? "settings.github.connected" : "settings.github.off")}
					</TagWidget>
				</RevealWidget>
			)}
		>
			<CrossfadeWidget swapKey={account === undefined ? "loading" : account ? "on" : login ? "code" : "off"}>
				{account === undefined && (
					<LoaderSpinnerWidget
						size={20}
						borderWidth={2}
					/>
				)}
				{account && (
					<Row
						title={account.name ? `${account.name} · ${account.login}` : account.login}
						text={t("settings.github.connected-text")}
						icon={(
							<span
								aria-hidden
								className={settingsStyles.github__avatar}
							>
								{account.avatarUrl.startsWith("data:image/") ? (
									<img
										alt=""
										src={account.avatarUrl}
									/>
								) : account.login.slice(0, 1).toUpperCase()}
							</span>
						)}
					>
						<ButtonWidget
							variant="secondary"
							size="small"
							borderRadius="12px"
							text={t("settings.github.disconnect")}
							onClick={() => {
								setAccount(null);
								void githubApi.disconnect().catch(() => undefined);
							}}
						/>
					</Row>
				)}
				{account === null && login && (
					<div className={settingsStyles.form}>
						<StyledTextWidget
							size="s12"
							weight="w400"
							className={settingsStyles.text}
						>
							{t("settings.github.code-text")}
						</StyledTextWidget>
						<div className={settingsStyles.github__code}>
							<StyledTextWidget
								size="s24"
								weight="w600"
								className={settingsStyles.github__digits}
							>
								{login.userCode}
							</StyledTextWidget>
							<StyledTextWidget
								size="s12"
								weight="w400"
								className={settingsStyles.text}
							>
								{t(isCopied ? "settings.github.copied" : "settings.github.waiting")}
							</StyledTextWidget>
						</div>
						<div className={settingsStyles.form__actions}>
							<ButtonWidget
								variant="secondary"
								borderRadius="12px"
								text={t("settings.github.cancel")}
								onClick={() => setLogin(null)}
							/>
							<ButtonWidget
								variant="primary"
								borderRadius="12px"
								text={t("settings.github.open")}
								onClick={() => void appApi.openGithub("/login/device").catch(() => undefined)}
							/>
						</div>
					</div>
				)}
				{account === null && !login && (
					<div className={settingsStyles.form}>
						<StyledTextWidget
							size="s12"
							weight="w400"
							className={settingsStyles.text}
						>
							{t("settings.github.text")}
						</StyledTextWidget>
						<RevealWidget isOpen={!!error}>
							<NoticeWidget>{error}</NoticeWidget>
						</RevealWidget>
						<div className={settingsStyles.form__actions}>
							<ButtonWidget
								variant="primary"
								borderRadius="12px"
								text={t("settings.github.connect")}
								isLoading={isStarting}
								onClick={() => void start()}
							/>
						</div>
					</div>
				)}
			</CrossfadeWidget>
		</CardWidget>
	);
}

Github.displayName = "Settings.Github";

const Notifications: React.FC<{ notifications: SettingsData["notifications"]; onChange: (key: NotificationKey, isEnabled: boolean) => void }> = ({ notifications, onChange }) => {
	const { t } = useTranslation();
	const [onDevice, setOnDevice] = useCachedState<DeviceNotifications>("settings-device-notifications");

	useEffect(() => {
		void appApi.deviceNotifications().then(value => setOnDevice(value ?? { isEnabled: true, isAllowed: true })).catch(() => setOnDevice({ isEnabled: true, isAllowed: true }));
	}, []);

	const changeOnDevice = (isEnabled: boolean) => {
		const previous = onDevice;
		setOnDevice(current => ({ isAllowed: current?.isAllowed ?? true, isEnabled }));
		void appApi.setDeviceNotifications(isEnabled)
			.then(value => setOnDevice(value ?? { isEnabled, isAllowed: true }))
			.catch(() => setOnDevice(previous));
	}

	return (
		<CardWidget title={t("settings.notifications.title")}>
			<div className={settingsStyles.rows}>
				<Row
					title={t("settings.notifications.device.title")}
					text={t("settings.notifications.device.text")}
				>
					<ToggleSwitchWidget
						label={t("settings.notifications.device.title")}
						isChecked={onDevice?.isEnabled ?? true}
						isDisabled={onDevice === null}
						onChange={changeOnDevice}
					/>
				</Row>
				<RevealWidget isOpen={onDevice?.isAllowed === false}>
					<NoticeWidget tone="warning">{t("settings.notifications.device.denied")}</NoticeWidget>
				</RevealWidget>
				{NOTIFICATIONS.map(key => (
					<Row
						key={key}
						title={t(`settings.notifications.items.${key}.title`)}
						text={t(`settings.notifications.items.${key}.text`)}
					>
						<ToggleSwitchWidget
							label={t(`settings.notifications.items.${key}.title`)}
							isChecked={notifications[key]}
							onChange={isEnabled => onChange(key, isEnabled)}
						/>
					</Row>
				))}
			</div>
			<StyledTextWidget
				size="s12"
				weight="w400"
				className={settingsStyles.note}
			>
				{t("settings.notifications.note")}
			</StyledTextWidget>
		</CardWidget>
	);
}

Notifications.displayName = "Settings.Notifications";

const App: React.FC = () => {
	const { t, i18n } = useTranslation();
	const { theme, setTheme } = useTheme();
	const [autostartError, setAutostartError] = useState<string | null>(null);
	const [island, setIsland] = useCachedState<IslandState>("settings-island");
	const islandKey = !island?.isTaskbar ? "settings.app.island" : navigator.userAgent.includes("Mac") ? "settings.app.island-menubar" : "settings.app.island-taskbar";
	const [isChangingIsland, setIsChangingIsland] = useState(false);
	const [agents, setAgents] = useCachedState<AgentsState>("settings-agents");
	const [changingAgent, setChangingAgent] = useState<AgentKind | "sounds" | null>(null);

	useEffect(() => {
		void agentsApi.state().then(setAgents).catch(() => undefined);
		return agentsApi.onState(setAgents);
	}, []);

	const changeAgent = (agent: AgentKind | "sounds", isEnabled: boolean) => {
		setChangingAgent(agent);
		setAutostartError(null);
		void (agent === "sounds" ? agentsApi.setSounds(isEnabled) : agentsApi.set(agent, isEnabled))
			.then(setAgents)
			.catch(caught => setAutostartError(errorMessage(caught)))
			.finally(() => setChangingAgent(null));
	}

	useEffect(() => {
		void islandApi.state().then(setIsland);
		return islandApi.onChanged(setIsland);
	}, []);

	const changeIsland = (isEnabled: boolean) => {
		setIsChangingIsland(true);
		setAutostartError(null);
		void islandApi.set(isEnabled)
			.then(setIsland)
			.catch(caught => setAutostartError(errorMessage(caught)))
			.finally(() => setIsChangingIsland(false));
	}
	const gpuHelper = useGpuHelper();
	const [autostart, setAutostart] = useCachedState<AutostartState>("settings-autostart");
	const [isChangingAutostart, setIsChangingAutostart] = useState(false);

	useEffect(() => {
		void autostartApi.state().then(setAutostart).catch(() => undefined);
		return autostartApi.onChanged(setAutostart);
	}, []);

	const changeAutostart = (isEnabled: boolean) => {
		setIsChangingAutostart(true);
		setAutostartError(null);
		void autostartApi.set(isEnabled)
			.then(value => value && setAutostart(value))
			.catch(caught => setAutostartError(errorMessage(caught)))
			.finally(() => setIsChangingAutostart(false));
	}

	return (
		<CardWidget title={t("settings.app.title")}>
			<div className={settingsStyles.rows}>
				<Row
					title={t("settings.app.theme")}
					text={t("settings.app.theme-text")}
				>
					<SegmentedControlWidget<Theme>
						label={t("settings.app.theme")}
						size="small"
						options={(["system", "light", "dark"] as const).map(value => ({ value, label: t(`header.menu.themes.${value}`) }))}
						value={theme}
						onChange={setTheme}
					/>
				</Row>
				<Row
					title={t("settings.app.language")}
					text={t("settings.app.language-text")}
				>
					<SegmentedControlWidget<Language>
						label={t("settings.app.language")}
						size="small"
						options={[{ value: "en", label: "English" }, { value: "ru", label: "Русский" }]}
						value={i18n.language === "ru" ? "ru" : "en"}
						onChange={setLanguage}
					/>
				</Row>
				{autostart && (
					<Row
						title={t("settings.app.autostart")}
						text={t("settings.app.autostart-text")}
					>
						<ToggleSwitchWidget
							label={t("settings.app.autostart")}
							isChecked={autostart.isEnabled}
							isDisabled={isChangingAutostart}
							onChange={changeAutostart}
						/>
					</Row>
				)}
				{gpuHelper.status?.isSupported && (
					<Row
						title={t("settings.app.gpu-helper")}
						text={t("settings.app.gpu-helper-text")}
					>
						<ToggleSwitchWidget
							label={t("settings.app.gpu-helper")}
							isChecked={gpuHelper.status.isAuto}
							onChange={isEnabled => gpuHelper.apply(gpuHelperApi.setAuto(isEnabled))}
						/>
					</Row>
				)}
				{island?.isSupported && (
					<Row
						title={t(islandKey)}
						badge={island.isTaskbar ? "beta" : undefined}
						text={t(`${islandKey}-text`)}
					>
						<ToggleSwitchWidget
							label={t(islandKey)}
							isChecked={island.isEnabled}
							isDisabled={isChangingIsland}
							onChange={changeIsland}
						/>
					</Row>
				)}
				{island?.isEnabled && agents && (["claude", "codex"] as const).map(agent => (
					<Row
						key={agent}
						title={t(`settings.app.agents-${agent}`)}
						badge="beta"
						text={agents[agent].isAvailable || agents[agent].isEnabled ? t(`settings.app.agents-${agent}-text`) : t("settings.app.agents-missing")}
					>
						<ToggleSwitchWidget
							label={t(`settings.app.agents-${agent}`)}
							isChecked={agents[agent].isEnabled}
							isDisabled={changingAgent !== null || !agents[agent].isAvailable && !agents[agent].isEnabled}
							onChange={isEnabled => changeAgent(agent, isEnabled)}
						/>
					</Row>
				))}
				{island?.isEnabled && agents && (agents.claude.isEnabled || agents.codex.isEnabled) && (
					<Row
						title={t("settings.app.agents-sounds")}
						text={t("settings.app.agents-sounds-text")}
					>
						<ToggleSwitchWidget
							label={t("settings.app.agents-sounds")}
							isChecked={agents.hasSounds}
							isDisabled={changingAgent !== null}
							onChange={isEnabled => changeAgent("sounds", isEnabled)}
						/>
					</Row>
				)}
				<RevealWidget isOpen={!!autostartError}>
					<NoticeWidget tone="warning">{autostartError}</NoticeWidget>
				</RevealWidget>
			</div>
		</CardWidget>
	);
}

App.displayName = "Settings.App";

interface SkeletonCard {
	heading: number;
	action?: number;
	head?: number;
	intro?: number;
	formIntro?: number;
	fields?: number;
	button?: number;
	rows?: number;
	rowHeight?: number;
	firstRowHeight?: number;
	side?: number;
	sideHeight?: number;
	after?: number;
	note?: number;
}

const SKELETON_ROW_GAP = 24;
const SKELETON_ROW_HEIGHT = 40;

const INTRO_WIDTHS = ["92%", "86%", "48%"];

export const SkeletonIntro: React.FC<{ lines?: number }> = ({ lines = 2 }) => (
	<span className={settingsStyles.skeleton__intro}>
		{Array.from({ length: lines }, (_, index) => (
			<SkeletonWidget
				key={index}
				width={index === lines - 1 ? "48%" : INTRO_WIDTHS[index]}
				height={10}
			/>
		))}
	</span>
);

SkeletonIntro.displayName = "Settings.SkeletonIntro";

export const SkeletonRows: React.FC<{ rows: number; side?: number; sideHeight?: number; rowHeight?: number }> = ({ rows, side = 130, sideHeight = 36, rowHeight = SKELETON_ROW_HEIGHT }) => (
	<SkeletonRowsWidget
		rows={rows}
		side={side}
		sideHeight={sideHeight}
		rowHeight={rowHeight}
		gap={SKELETON_ROW_GAP}
	/>
);

SkeletonRows.displayName = "Settings.SkeletonRows";

const SKELETON_CARDS: Record<SettingsSection, SkeletonCard[]> = {
	security: [
		{ heading: 70, head: 24, formIntro: 1, fields: 4, button: 184 },
		{ heading: 140, rows: 1, rowHeight: 67, side: 142 }
	],
	sessions: [{ heading: 180, action: 192, head: 36, rows: 2, side: 120, note: 1 }],
	server: [
		{ heading: 70, rows: 6, firstRowHeight: 48 },
		{ heading: 150, intro: 2, rows: 5, side: 118, after: 1 },
		{ heading: 160, action: 112, formIntro: 3, fields: 1, button: 360 },
		{ heading: 150, head: 24, rows: 3, rowHeight: 56 }
	],
	gpu: [{ heading: 120, intro: 2, rows: 3 }, { heading: 170, intro: 2, rows: 2 }],
	ai: [{ heading: 60, rows: 2 }],
	github: [{ heading: 70, action: 112, head: 24, formIntro: 3, button: 208 }],
	notifications: [{ heading: 160, rows: 6, firstRowHeight: 56, side: 40, sideHeight: 24, note: 2 }],
	app: [{ heading: 110, rows: 3, side: 220 }]
}

const Skeleton: React.FC<{ section: SettingsSection; sections: number }> = ({ section, sections }) => (
	<div className={settingsStyles.settings__grid}>
		<CardWidget>
			<div className={settingsStyles.sections}>
				{Array.from({ length: sections }, (_, index) => (
					<span
						key={index}
						className={settingsStyles.skeleton__section}
					>
						<SkeletonLineWidget
							width={[92, 64, 60, 96, 56, 104, 92, 80][index % 8]}
							height={12}
							box={17}
						/>
					</span>
				))}
			</div>
		</CardWidget>
		<div className={settingsStyles.settings__content}>
			{SKELETON_CARDS[section].map((card, index) => (
				<CardWidget key={index}>
					<SkeletonHeadingWidget
						width={card.heading}
						action={card.action}
						actionHeight={card.head ?? 22}
					/>
					{!!card.intro && <SkeletonIntro lines={card.intro} />}
					{(!!card.formIntro || !!card.fields || !!card.button) && (
						<div className={settingsStyles.form}>
							{!!card.formIntro && <SkeletonIntro lines={card.formIntro} />}
							{Array.from({ length: card.fields ?? 0 }, (_, field) => (
								<SkeletonWidget
									key={field}
									height={48}
									rounded="12px"
								/>
							))}
							{!!card.button && (
								<SkeletonWidget
									width={card.button}
									height={46}
									rounded="12px"
								/>
							)}
						</div>
					)}
					{!!card.rows && (
						<span className={settingsStyles.skeleton__rows}>
							{!!card.firstRowHeight && (
								<SkeletonRows
									rows={1}
									side={card.side}
									sideHeight={card.sideHeight}
									rowHeight={card.firstRowHeight}
								/>
							)}
							<SkeletonRows
								rows={card.firstRowHeight ? card.rows - 1 : card.rows}
								side={card.side}
								sideHeight={card.sideHeight}
								rowHeight={card.rowHeight}
							/>
						</span>
					)}
					{!!card.after && <SkeletonIntro lines={card.after} />}
					{!!card.note && (
						<span className={settingsStyles.skeleton__note}>
							<SkeletonIntro lines={card.note} />
						</span>
					)}
				</CardWidget>
			))}
		</div>
	</div>
);

Skeleton.displayName = "Settings.Skeleton";

export const Settings = { Sections, Row, Security, Sessions, Server, Access, Backup, Ai, Github, Notifications, App, Skeleton }