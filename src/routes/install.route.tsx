import clsx from "clsx";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import routesStyles from "./routes.module.scss";
import { IS_MAC } from "@/constants/shortcut.constant";
import { CheckIcon, CloseIcon } from "@/assets/icons/custom";
import { ApiError, toApiError } from "@/api/http.api";
import { installApi, Installed, SshKey } from "@/api/install.api";
import { AuthLayout } from "@/layout/auth.layout";
import { ButtonWidget, InputFloatingWidget, LoaderSpinnerWidget, NoticeWidget, RevealWidget, SecretFieldWidget, SegmentedControlWidget, StyledTextWidget, ToggleSwitchWidget } from "@/widget";
import { errorMessage } from "@/utils/api-error.util";

const STEPS = ["download", "upload", "start", "system", "tailscale", "zfs", "docker", "gpu", "node", "settings", "core", "database", "service", "firewall"];
const PASSPHRASE_CODES = new Set(["key-passphrase", "key-passphrase-wrong"]);

type Where = "home" | "vps";
type SignIn = "key" | "password";
const LOCAL_STEPS = ["check", "distro", "download", "upload", "start", "system", "docker", "gpu", "node", "settings", "core", "database", "service"];

type Phase = "form" | "confirm" | "running" | "failed";

export const InstallRoute: React.FC<{ onInstalled: (installed: Installed) => void; onBack: () => void; isLocal?: boolean }> = ({ onInstalled, onBack, isLocal = false }) => {
	const { t } = useTranslation();
	const [host, setHost] = useState("");
	const [user, setUser] = useState("");
	const [password, setPassword] = useState("");
	const [where, setWhere] = useState<Where>("home");
	const [signIn, setSignIn] = useState<SignIn>("password");
	const [key, setKey] = useState<SshKey | null>(null);
	const [passphrase, setPassphrase] = useState("");
	const [isAskingPassphrase, setIsAskingPassphrase] = useState(false);
	const [isCreatingKey, setIsCreatingKey] = useState(false);
	const [tailscaleKey, setTailscaleKey] = useState("");
	const [isKeysOnly, setIsKeysOnly] = useState(true);
	const [withZfs, setWithZfs] = useState(true);
	const [phase, setPhase] = useState<Phase>("form");
	const [fingerprint, setFingerprint] = useState<string | null>(null);
	const [isChanged, setIsChanged] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [failure, setFailure] = useState<ApiError | null>(null);
	const [passed, setPassed] = useState<string[]>([]);
	const [line, setLine] = useState("");
	const [wsl, setWsl] = useState<"unknown" | "ready" | "missing" | "restart">("unknown");
	const [isEnabling, setIsEnabling] = useState(false);
	const hostRef = useRef<HTMLInputElement>(null);
	const isVps = where === "vps";
	const isKey = signIn === "key";
	const isReady = !!host.trim() && !!user.trim() && (isKey ? !!key && (!isAskingPassphrase || !!passphrase) : !!password) && (!isVps || !!tailscaleKey.trim());

	const chooseWhere = (value: Where) => {
		setError(null);
		setWhere(value);
		setSignIn(value === "vps" ? "key" : "password");
		if (value === "vps" && !user.trim()) setUser("root");
	}

	const useKey = (picked: SshKey | null) => {
		if (!picked) return;
		setError(null);
		setKey(picked);
		setPassphrase("");
		setIsAskingPassphrase(false);
	}

	const createKey = async () => {
		setIsCreatingKey(true);
		setError(null);
		try {
			useKey(await installApi.createKey());
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsCreatingKey(false);
		}
	}

	useEffect(() => {
		if (!isLocal) {
			hostRef.current?.focus();
			void installApi.findKey().then(found => setKey(current => current ?? found), () => undefined);
			return;
		}
		void installApi.localState().then(state => {
			setWsl(state.hasWsl ? "ready" : state.isPending ? "restart" : "missing");
			if (state.hasWsl && state.isPending) void start(null);
		}, () => setWsl("ready"));
	}, [isLocal]);

	const enableWsl = async () => {
		setIsEnabling(true);
		setError(null);
		try {
			setWsl(await installApi.enableWsl() === "ready" ? "ready" : "restart");
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsEnabling(false);
		}
	}

	useEffect(() => (phase === "running" ? installApi.onProgress(progress => {
		if (progress.step) {
			const step = progress.step;
			setPassed(current => (current.includes(step) ? current : [...current, step]));
			setLine("");
		}
		if (progress.line) setLine(progress.line);
	}) : undefined), [phase]);

	const start = async (confirmed: string | null) => {
		setError(null);
		setFailure(null);
		setPassed([]);
		setLine("");
		setPhase("running");
		try {
			onInstalled(await (isLocal ? installApi.runLocal() : installApi.run({
				host: host.trim(),
				user: user.trim(),
				password: isKey ? null : password,
				keyPath: isKey ? key?.path ?? null : null,
				passphrase: isKey && passphrase ? passphrase : null,
				fingerprint: confirmed,
				withZfs: !isVps && withZfs,
				tailscaleKey: isVps ? tailscaleKey.trim() : null,
				isKeysOnly: isVps && isKey && isKeysOnly
			})));
		} catch (caught) {
			const problem = toApiError(caught);
			const seen = typeof problem.details.fingerprint === "string" ? problem.details.fingerprint : null;
			if ((problem.code === "confirm-host" || problem.code === "host-changed") && seen) {
				setFingerprint(seen);
				setIsChanged(problem.code === "host-changed");
				setPhase("confirm");
				return;
			}
			if (problem.code === "wsl-missing") setWsl("missing");
			if (PASSPHRASE_CODES.has(problem.code)) setIsAskingPassphrase(true);
			if (problem.code === "install-failed") {
				setFailure(problem);
				setPhase("failed");
				return;
			}
			setError(errorMessage(problem));
			setPhase("form");
		}
	}

	const log = failure && Array.isArray(failure.details.log) ? failure.details.log.filter((item): item is string => typeof item === "string" && !item.startsWith("@@")) : [];
	const first = isLocal ? "check" : "connect";
	const last = passed[passed.length - 1] ?? first;
	const current = phase === "running" ? last : null;
	const broken = phase === "failed" ? last : null;

	return (
		<AuthLayout
			screen="install"
			title={t(isLocal ? "install.local.title" : "install.title")}
			subtitle={t(isLocal ? (IS_MAC ? "install.local.subtitle-mac" : "install.local.subtitle") : isVps ? "install.subtitle-vps" : "install.subtitle")}
		>
			<div className={routesStyles.form}>
				<RevealWidget isOpen={phase === "form" && isLocal}>
					<div className={routesStyles.form}>
						<ul className={routesStyles.facts}>
							{(["always-on", "resources", "backups"] as const).map(fact => (
								<li key={fact}>
									<StyledTextWidget
										size="s14"
										weight="w500"
									>
										{t(`install.local.${fact}`)}
									</StyledTextWidget>
									<StyledTextWidget
										size="s12"
										weight="w400"
										className={routesStyles.muted}
									>
										{t(`install.local.${fact}-text${IS_MAC && fact !== "always-on" ? "-mac" : ""}`)}
									</StyledTextWidget>
								</li>
							))}
						</ul>
						<RevealWidget isOpen={wsl === "missing" || wsl === "restart"}>
							<NoticeWidget tone="warning">{t(wsl === "restart" ? "install.local.wsl-restart" : IS_MAC ? "install.local.mac-old" : "install.local.wsl-missing")}</NoticeWidget>
						</RevealWidget>
						<RevealWidget isOpen={!!error}>
							<NoticeWidget>{error}</NoticeWidget>
						</RevealWidget>
						<div className={clsx(
							routesStyles.submit,
							routesStyles["submit--stack"]
						)}>
							<ButtonWidget
								variant="primary"
								borderRadius="12px"
								text={t(wsl === "missing" && !IS_MAC ? "install.local.wsl-enable" : wsl === "restart" ? "install.local.wsl-restart-button" : "install.local.submit")}
								isLoading={isEnabling}
								isDisabled={wsl === "unknown" || (IS_MAC && wsl === "missing")}
								onClick={() => (wsl === "missing" ? void enableWsl() : wsl === "restart" ? void installApi.restartComputer() : void start(null))}
							/>
							<ButtonWidget
								variant="secondary"
								borderRadius="12px"
								text={t("install.back")}
								onClick={onBack}
							/>
						</div>
					</div>
				</RevealWidget>
				<RevealWidget isOpen={phase === "form" && !isLocal}>
					<form
						className={routesStyles.form}
						onSubmit={event => {
							event.preventDefault();
							if (isReady) void start(fingerprint);
						}}
					>
						<SegmentedControlWidget
							label={t("install.where.label")}
							options={[{ value: "home", label: t("install.where.home") }, { value: "vps", label: t("install.where.vps") }]}
							value={where}
							onChange={chooseWhere}
						/>
						<div className={routesStyles.field}>
							<InputFloatingWidget
								ref={hostRef}
								type="text"
								name="install-host"
								placeholder={t(isVps ? "install.host-vps" : "install.host")}
								maxLength={253}
								value={host}
								onChange={event => {
									setError(null);
									setFingerprint(null);
									setHost(event.target.value);
								}}
							/>
							<StyledTextWidget
								size="s12"
								weight="w400"
								className={routesStyles.hint}
							>
								{t(isVps ? "install.host-hint-vps" : "install.host-hint")}
							</StyledTextWidget>
						</div>
						<InputFloatingWidget
							type="text"
							name="install-user"
							placeholder={t("install.user")}
							autoComplete="off"
							maxLength={64}
							value={user}
							onChange={event => {
								setError(null);
								setUser(event.target.value);
							}}
						/>
						<SegmentedControlWidget
							label={t("install.sign-in.label")}
							size="small"
							options={[{ value: "key", label: t("install.sign-in.key") }, { value: "password", label: t("install.sign-in.password") }]}
							value={signIn}
							onChange={value => {
								setError(null);
								setSignIn(value);
							}}
						/>
						<RevealWidget isOpen={isKey}>
							<div className={routesStyles.form}>
								<div className={routesStyles.field}>
									<div className={routesStyles.server}>
										<span className={routesStyles.found__body}>
											<StyledTextWidget
												size="s14"
												weight="w500"
											>
												{t("install.key.title")}
											</StyledTextWidget>
											<StyledTextWidget
												size="s12"
												weight="w400"
												className={clsx(
													routesStyles.muted,
													routesStyles.path
												)}
											>
												{key?.path ?? t("install.key.none")}
											</StyledTextWidget>
										</span>
										<ButtonWidget
											variant="secondary"
											borderRadius="12px"
											text={t("install.key.pick")}
											onClick={() => void installApi.pickKey(t("install.key.pick-title")).then(useKey, caught => setError(errorMessage(caught)))}
										/>
									</div>
									<StyledTextWidget
										size="s12"
										weight="w400"
										className={routesStyles.hint}
									>
										{t("install.key.hint")}
									</StyledTextWidget>
								</div>
								<RevealWidget isOpen={!key}>
									<ButtonWidget
										variant="secondary"
										borderRadius="12px"
										text={t("install.key.create")}
										isLoading={isCreatingKey}
										onClick={() => void createKey()}
									/>
								</RevealWidget>
								<RevealWidget isOpen={!!key?.publicKey && isVps}>
									<div className={routesStyles.field}>
										<div
											data-selectable
											className={routesStyles.fingerprint}
										>
											{key?.publicKey}
										</div>
										<StyledTextWidget
											size="s12"
											weight="w400"
											className={routesStyles.hint}
										>
											{t("install.key.public-hint")}
										</StyledTextWidget>
									</div>
								</RevealWidget>
								<RevealWidget isOpen={isAskingPassphrase}>
									<SecretFieldWidget
										name="install-passphrase"
										placeholder={t("install.key.passphrase")}
										autoComplete="off"
										value={passphrase}
										onChange={event => {
											setError(null);
											setPassphrase(event.target.value);
										}}
									/>
								</RevealWidget>
							</div>
						</RevealWidget>
						<RevealWidget isOpen={!isKey}>
							<div className={routesStyles.field}>
								<SecretFieldWidget
									name="install-password"
									placeholder={t("install.password")}
									autoComplete="off"
									value={password}
									onChange={event => {
										setError(null);
										setPassword(event.target.value);
									}}
								/>
								<StyledTextWidget
									size="s12"
									weight="w400"
									className={routesStyles.hint}
								>
									{t("install.password-hint")}
								</StyledTextWidget>
							</div>
						</RevealWidget>
						<RevealWidget isOpen={isVps}>
							<div className={routesStyles.form}>
								<div className={routesStyles.field}>
									<SecretFieldWidget
										name="install-tailscale"
										placeholder={t("install.tailscale.key")}
										autoComplete="off"
										value={tailscaleKey}
										onChange={event => {
											setError(null);
											setTailscaleKey(event.target.value);
										}}
									/>
									<StyledTextWidget
										size="s12"
										weight="w400"
										className={routesStyles.hint}
									>
										{t("install.tailscale.hint")}
									</StyledTextWidget>
								</div>
								<RevealWidget isOpen={isKey}>
									<div className={routesStyles.server}>
										<span className={routesStyles.found__body}>
											<StyledTextWidget
												size="s14"
												weight="w500"
											>
												{t("install.keys-only")}
											</StyledTextWidget>
											<StyledTextWidget
												size="s12"
												weight="w400"
												className={routesStyles.muted}
											>
												{t("install.keys-only-hint")}
											</StyledTextWidget>
										</span>
										<ToggleSwitchWidget
											isChecked={isKeysOnly}
											onChange={setIsKeysOnly}
										/>
									</div>
								</RevealWidget>
							</div>
						</RevealWidget>
						<RevealWidget isOpen={!isVps}>
							<div className={routesStyles.server}>
								<span className={routesStyles.found__body}>
									<StyledTextWidget
										size="s14"
										weight="w500"
									>
										{t("install.zfs")}
									</StyledTextWidget>
									<StyledTextWidget
										size="s12"
										weight="w400"
										className={routesStyles.muted}
									>
										{t("install.zfs-hint")}
									</StyledTextWidget>
								</span>
								<ToggleSwitchWidget
									isChecked={withZfs}
									onChange={setWithZfs}
								/>
							</div>
						</RevealWidget>
						<RevealWidget isOpen={!!error}>
							<NoticeWidget>{error}</NoticeWidget>
						</RevealWidget>
						<div className={clsx(
							routesStyles.submit,
							routesStyles["submit--stack"]
						)}>
							<ButtonWidget
								variant="primary"
								borderRadius="12px"
								type="submit"
								text={t("install.submit")}
								isDisabled={!isReady}
							/>
							<ButtonWidget
								variant="secondary"
								borderRadius="12px"
								text={t("install.back")}
								onClick={onBack}
							/>
						</div>
					</form>
				</RevealWidget>
				<RevealWidget isOpen={phase === "confirm" && !!fingerprint}>
					<div className={routesStyles.form}>
						<NoticeWidget tone="warning">{t(isChanged ? "install.changed" : "install.confirm", { host: host.trim() })}</NoticeWidget>
						<div
							data-selectable
							className={routesStyles.fingerprint}
						>
							{fingerprint}
						</div>
						<StyledTextWidget
							size="s12"
							weight="w400"
							className={routesStyles.muted}
						>
							{t("install.confirm-hint")}
						</StyledTextWidget>
						<div className={clsx(
							routesStyles.submit,
							routesStyles["submit--stack"]
						)}>
							<ButtonWidget
								variant={isChanged ? "danger" : "primary"}
								borderRadius="12px"
								text={t("install.trust")}
								onClick={() => void start(fingerprint)}
							/>
							<ButtonWidget
								variant="secondary"
								borderRadius="12px"
								text={t("install.cancel")}
								onClick={() => {
									setFingerprint(null);
									setPhase("form");
								}}
							/>
						</div>
					</div>
				</RevealWidget>
				<RevealWidget isOpen={phase === "running" || phase === "failed"}>
					<div className={routesStyles.form}>
						<div
							role="list"
							className={routesStyles.progress}
						>
							{(isLocal ? LOCAL_STEPS : ["connect", ...STEPS]).map(step => {
								const isCurrent = step === current;
								const isBroken = step === broken;
								return (
									<RevealWidget
										key={step}
										isOpen={step === first || passed.includes(step)}
									>
										<div
											role="listitem"
											className={clsx(
												routesStyles.progress__step,
												{
													[routesStyles["progress__step--current"]]: isCurrent,
													[routesStyles["progress__step--failed"]]: isBroken
												}
											)}
										>
											<span className={routesStyles.progress__mark}>
												<span
													className={clsx(
														routesStyles.progress__icon,
														{
															[routesStyles["progress__icon--shown"]]: isCurrent
														}
													)}
												>
													<LoaderSpinnerWidget
														size={16}
														borderWidth={2}
													/>
												</span>
												<span
													className={clsx(
														routesStyles.progress__icon,
														{
															[routesStyles["progress__icon--shown"]]: !isCurrent && !isBroken
														}
													)}
												>
													<CheckIcon size={16} />
												</span>
												<span
													className={clsx(
														routesStyles.progress__icon,
														{
															[routesStyles["progress__icon--shown"]]: isBroken
														}
													)}
												>
													<CloseIcon size={16} />
												</span>
											</span>
											<span className={routesStyles.progress__body}>
												<StyledTextWidget
													size="s14"
													weight="w500"
												>
													{t(`install.steps.${step}`)}
												</StyledTextWidget>
												<RevealWidget isOpen={isCurrent && !!line}>
													<StyledTextWidget
														size="s12"
														weight="w400"
														className={clsx(
															routesStyles.muted,
															routesStyles.progress__line
														)}
													>
														{line}
													</StyledTextWidget>
												</RevealWidget>
											</span>
										</div>
									</RevealWidget>
								);
							})}
						</div>
						<RevealWidget isOpen={phase === "running"}>
							<StyledTextWidget
								size="s12"
								weight="w400"
								className={routesStyles.muted}
							>
								{t(isLocal ? "install.local.running-hint" : isVps ? "install.running-hint-vps" : "install.running-hint")}
							</StyledTextWidget>
						</RevealWidget>
						<RevealWidget isOpen={phase === "failed" && !!failure}>
							<div className={routesStyles.form}>
								<NoticeWidget>{typeof failure?.details.message === "string" ? t("install.failed-with", { message: failure.details.message }) : t("install.failed")}</NoticeWidget>
								<RevealWidget isOpen={log.length > 0}>
									<pre
										data-selectable
										className={routesStyles.log}
									>
										{log.slice(-25).join("\n")}
									</pre>
								</RevealWidget>
								<div className={clsx(
									routesStyles.submit,
									routesStyles["submit--stack"]
								)}>
									<ButtonWidget
										variant="primary"
										borderRadius="12px"
										text={t("install.retry")}
										onClick={() => void start(fingerprint)}
									/>
									<ButtonWidget
										variant="secondary"
										borderRadius="12px"
										text={t(isLocal ? "install.back" : "install.edit")}
										onClick={() => (isLocal ? onBack() : setPhase("form"))}
									/>
								</div>
							</div>
						</RevealWidget>
					</div>
				</RevealWidget>
			</div>
		</AuthLayout>
	);
}