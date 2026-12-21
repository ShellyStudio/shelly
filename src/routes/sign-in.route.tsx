import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import routesStyles from "./routes.module.scss";
import { ownerApi } from "@/api/owner.api";
import { AuthLayout } from "@/layout/auth.layout";
import { ButtonWidget, InputFloatingWidget, NoticeWidget, RevealWidget, SecretFieldWidget, StyledTextWidget } from "@/widget";
import { errorMessage } from "@/utils/api-error.util";
import { serverHost } from "@/utils/server/server-host.util";
import { session } from "@/utils/server/session.util";

export const SignInRoute: React.FC<{ server: string; onChangeServer: () => void }> = ({ server, onChangeServer }) => {
	const { t } = useTranslation();
	const [password, setPassword] = useState("");
	const [code, setCode] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [isLoading, setIsLoading] = useState(false);
	const passwordRef = useRef<HTMLInputElement>(null);
	const isCodeValid = /^(\d{6}|[a-z2-7]{4}-[a-z2-7]{4})$/i.test(code.trim());

	useEffect(() => {
		passwordRef.current?.focus();
	}, []);

	const submit = async (event: React.FormEvent) => {
		event.preventDefault();
		if (!password || !isCodeValid || isLoading) return;
		setIsLoading(true);
		setError(null);
		try {
			await ownerApi.signIn(password, code.trim());
			session.set(true);
		} catch (caught) {
			setError(errorMessage(caught));
			setCode("");
		} finally {
			setIsLoading(false);
		}
	}

	return (
		<AuthLayout
			screen="sign-in"
			title={t("sign-in.title")}
			subtitle={t("sign-in.subtitle")}
		>
			<form
				className={routesStyles.form}
				onSubmit={submit}
			>
				<SecretFieldWidget
					ref={passwordRef}
					name="password"
					placeholder={t("sign-in.password")}
					autoComplete="current-password"
					value={password}
					onChange={event => {
						setError(null);
						setPassword(event.target.value);
					}}
				/>
				<div className={routesStyles.field}>
					<InputFloatingWidget
						type="text"
						name="code"
						placeholder={t("sign-in.code")}
						autoComplete="one-time-code"
						maxLength={9}
						value={code}
						onChange={event => {
							setError(null);
							setCode(event.target.value);
						}}
					/>
					<StyledTextWidget
						size="s12"
						weight="w400"
						className={routesStyles.hint}
					>
						{t("sign-in.code-hint")}
					</StyledTextWidget>
				</div>
				<RevealWidget isOpen={!!error}>
					<NoticeWidget>{error}</NoticeWidget>
				</RevealWidget>
				<div className={routesStyles.submit}>
					<ButtonWidget
						variant="primary"
						borderRadius="12px"
						type="submit"
						text={t("sign-in.submit")}
						isLoading={isLoading}
						isDisabled={!password || !isCodeValid}
					/>
				</div>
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