import clsx from "clsx";
import QRCode from "qrcode";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import routesStyles from "./routes.module.scss";
import { backupApi } from "@/api/backup.api";
import { ownerApi } from "@/api/owner.api";
import { AuthLayout } from "@/layout/auth.layout";
import { ButtonWidget, InputFloatingWidget, NoticeWidget, RevealWidget, SecretFieldWidget, StyledTextWidget, VerificationCodeGroupWidget } from "@/widget";
import { errorMessage } from "@/utils/api-error.util";
import { formatBytes } from "@/utils/format.util";
import { downloadRecoveryCodes } from "@/utils/server/recovery-codes.util";
import { serverHost } from "@/utils/server/server-host.util";
import { session } from "@/utils/server/session.util";

type Step = "password" | "code" | "codes";

const STEPS: Step[] = ["password", "code", "codes"];

const Steps: React.FC<{ step: Step }> = ({ step }) => (
	<div
		aria-hidden
		className={routesStyles.steps}
	>
		{STEPS.map((item, index) => (
			<span
				key={item}
				className={clsx(
					routesStyles.steps__step,
					{
						[routesStyles["steps__step--done"]]: index <= STEPS.indexOf(step)
					}
				)}
			/>
		))}
	</div>
);

export const SetupRoute: React.FC<{ server: string; initialKey?: string | null; onChangeServer: () => void; onRestored: () => void }> = ({ server, initialKey, onChangeServer, onRestored }) => {
	const { t, i18n } = useTranslation();
	const [isRestoring, setIsRestoring] = useState(false);
	const [archivePassword, setArchivePassword] = useState("");
	const [sentBytes, setSentBytes] = useState(0);
	const [restored, setRestored] = useState<number | null>(null);
	const [step, setStep] = useState<Step>("password");
	const [setupKey, setSetupKey] = useState(initialKey ?? "");
	const [password, setPassword] = useState("");
	const [repeat, setRepeat] = useState("");
	const [setup, setSetup] = useState<{ setupToken: string; otpauthUrl: string } | null>(null);
	const [qr, setQr] = useState<string | null>(null);
	const [code, setCode] = useState("");
	const [result, setResult] = useState<{ recoveryCodes: string[] } | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [isLoading, setIsLoading] = useState(false);
	const [isDownloaded, setIsDownloaded] = useState(false);
	const keyRef = useRef<HTMLInputElement>(null);
	const secret = setup ? new URL(setup.otpauthUrl).searchParams.get("secret") ?? "" : "";

	useEffect(() => {
		if (step === "password") keyRef.current?.focus();
	}, [step]);

	useEffect(() => (isRestoring && isLoading ? backupApi.onProgress(setSentBytes) : undefined), [isRestoring, isLoading]);

	useEffect(() => {
		if (!setup) return;
		void QRCode.toDataURL(setup.otpauthUrl, { margin: 1, width: 272, color: { dark: "#111111", light: "#FFFFFF" } }).then(setQr);
	}, [setup]);

	const run = async (work: () => Promise<void>) => {
		setIsLoading(true);
		setError(null);
		try {
			await work();
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsLoading(false);
		}
	}

	const start = (event: React.FormEvent) => {
		event.preventDefault();
		if (password !== repeat) {
			setError(t("setup.password.mismatch"));
			return;
		}
		void run(async () => {
			setSetup(await ownerApi.startSetup(setupKey.trim().toUpperCase(), password));
			setStep("code");
		});
	}

	const finish = (event: React.FormEvent) => {
		event.preventDefault();
		if (!setup) return;
		void run(async () => {
			setResult(await ownerApi.finishSetup(setup.setupToken, code));
			setStep("codes");
		}).finally(() => setCode(""));
	}

	const restore = (event: React.FormEvent) => {
		event.preventDefault();
		setSentBytes(0);
		void run(async () => {
			const result = await backupApi.restore(t("setup.restore.file-title"), setupKey.trim().toUpperCase(), archivePassword);
			if (result) setRestored(result.projects);
		});
	}

	const toggleRestore = (isOn: boolean) => {
		setError(null);
		setIsRestoring(isOn);
	}

	const back = () => {
		setError(null);
		setCode("");
		setStep("password");
	}

	const downloadCodes = () => {
		if (!result) return;
		void downloadRecoveryCodes(result.recoveryCodes, server)
			.then(isSaved => isSaved && setIsDownloaded(true))
			.catch(caught => setError(errorMessage(caught)));
	}

	if (restored !== null) {
		return (
			<AuthLayout
				screen="setup-restored"
				title={t("setup.restore.done-title")}
				subtitle={t("setup.restore.done-subtitle", { count: restored })}
			>
				<div className={routesStyles.submit}>
					<ButtonWidget
						variant="primary"
						borderRadius="12px"
						text={t("setup.restore.sign-in")}
						onClick={onRestored}
					/>
				</div>
			</AuthLayout>
		);
	}

	if (isRestoring) {
		return (
			<AuthLayout
				screen="setup-restore"
				title={t("setup.restore.title")}
				subtitle={t("setup.restore.subtitle")}
			>
				<form
					className={routesStyles.form}
					onSubmit={restore}
				>
					<InputFloatingWidget
						type="text"
						name="setup-key"
						placeholder={t("setup.restore.key")}
						maxLength={14}
						value={setupKey}
						onChange={event => {
							setError(null);
							setSetupKey(event.target.value);
						}}
					/>
					<SecretFieldWidget
						name="backup-password"
						placeholder={t("setup.restore.password")}
						autoComplete="off"
						value={archivePassword}
						onChange={event => {
							setError(null);
							setArchivePassword(event.target.value);
						}}
					/>
					<RevealWidget isOpen={!!error}>
						<NoticeWidget>{error}</NoticeWidget>
					</RevealWidget>
					<RevealWidget isOpen={isLoading && sentBytes > 0}>
						<StyledTextWidget
							size="s12"
							weight="w400"
							className={routesStyles.hint}
						>
							{t("setup.restore.progress", { size: formatBytes(sentBytes, i18n.language) })}
						</StyledTextWidget>
					</RevealWidget>
					<div className={routesStyles.submit}>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							text={t("common.back")}
							isDisabled={isLoading}
							onClick={() => toggleRestore(false)}
						/>
						<ButtonWidget
							variant="primary"
							borderRadius="12px"
							type="submit"
							text={t("setup.restore.submit")}
							isLoading={isLoading}
							isDisabled={setupKey.trim().length !== 14 || !archivePassword}
						/>
					</div>
				</form>
			</AuthLayout>
		);
	}

	if (step === "codes" && result) {
		return (
			<AuthLayout
				screen="setup-codes"
				title={t("setup.codes.title")}
				subtitle={t("setup.codes.subtitle")}
			>
				<Steps step={step} />
				<ul className={routesStyles.codes}>
					{result.recoveryCodes.map(item => <li key={item}>{item}</li>)}
				</ul>
				<div className={routesStyles.actions}>
					<ButtonWidget
						variant="secondary"
						borderRadius="12px"
						text={t(isDownloaded ? "setup.codes.downloaded" : "setup.codes.download")}
						onClick={downloadCodes}
					/>
					<ButtonWidget
						variant="primary"
						borderRadius="12px"
						text={t("setup.codes.done")}
						onClick={() => session.set(true)}
					/>
				</div>
			</AuthLayout>
		);
	}

	if (step === "code" && setup) {
		return (
			<AuthLayout
				screen="setup-code"
				title={t("setup.code.title")}
				subtitle={t("setup.code.subtitle")}
			>
				<Steps step={step} />
				<form
					className={routesStyles.form}
					onSubmit={finish}
				>
					<div className={routesStyles.qr}>
						{qr && (
							<img
								src={qr}
								alt={t("setup.code.qr")}
								className={routesStyles.qr__image}
							/>
						)}
						<span className={routesStyles.qr__text}>
							{t("setup.code.manual")}
							<span className={routesStyles.secret}>{secret}</span>
						</span>
					</div>
					<VerificationCodeGroupWidget
						name="code"
						value={code}
						cellLabel={(position, length) => t("setup.code.cell", { position, length })}
						onChange={event => {
							setError(null);
							setCode(event.target.value.replace(/\D/g, ""));
						}}
					/>
					<RevealWidget isOpen={!!error}>
						<NoticeWidget>{error}</NoticeWidget>
					</RevealWidget>
					<div className={routesStyles.submit}>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							text={t("common.back")}
							isDisabled={isLoading}
							onClick={back}
						/>
						<ButtonWidget
							variant="primary"
							borderRadius="12px"
							type="submit"
							text={t("setup.code.submit")}
							isLoading={isLoading}
							isDisabled={code.length !== 6}
						/>
					</div>
				</form>
			</AuthLayout>
		);
	}

	return (
		<AuthLayout
			screen="setup-password"
			title={t("setup.password.title")}
			subtitle={t("setup.password.subtitle")}
		>
			<Steps step={step} />
			<form
				className={routesStyles.form}
				onSubmit={start}
			>
				<InputFloatingWidget
					ref={keyRef}
					type="text"
					name="setup-key"
					placeholder={t("setup.password.key")}
					maxLength={14}
					value={setupKey}
					onChange={event => {
						setError(null);
						setSetupKey(event.target.value);
					}}
				/>
				<div className={routesStyles.field}>
					<SecretFieldWidget
						name="new-password"
						placeholder={t("setup.password.password")}
						autoComplete="new-password"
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
						{t("setup.password.password-hint")}
					</StyledTextWidget>
				</div>
				<SecretFieldWidget
					name="repeat-password"
					placeholder={t("setup.password.repeat")}
					autoComplete="new-password"
					value={repeat}
					onChange={event => {
						setError(null);
						setRepeat(event.target.value);
					}}
				/>
				<RevealWidget isOpen={!!error}>
					<NoticeWidget>{error}</NoticeWidget>
				</RevealWidget>
				<div className={routesStyles.submit}>
					<ButtonWidget
						variant="primary"
						borderRadius="12px"
						type="submit"
						text={t("setup.password.submit")}
						isLoading={isLoading}
						isDisabled={setupKey.trim().length !== 14 || password.length < 12 || !repeat}
					/>
				</div>
				<ButtonWidget
					variant="tertiary"
					size="small"
					borderRadius="12px"
					text={t("setup.restore.open")}
					onClick={() => toggleRestore(true)}
				/>
				<div className={routesStyles.server}>
					<StyledTextWidget
						size="s12"
						weight="w400"
						className={routesStyles.hint}
					>
						{t("server.current", { server: server.replace(/^https?:\/\//, "") })}
					</StyledTextWidget>
					<ButtonWidget
						variant="tertiary"
						size="small"
						borderRadius="12px"
						text={t("server.change")}
						onClick={onChangeServer}
					/>
				</div>
			</form>
		</AuthLayout>
	);
}