import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import projectsStyles from "../projects.module.scss";
import { ProjectLimits, SettingField, SettingValue } from "@/interfaces/projects.interface";
import { ActionsWidget, ButtonWidget, CardWidget, InputSimpleWidget, SecretFieldWidget, SelectOptionWidget, StyledTextWidget, ToggleSwitchWidget, TooltipWidget } from "@/widget";
import { pickLocalized } from "@/utils/format.util";
import { hasErrors, numberError } from "@/utils/project-settings.util";
import { errorMessage } from "@/utils/api-error.util";
import { Empty, SETTINGS_EXAMPLE, Schema } from "@/routes/projects/parts/common.parts";

export const Field: React.FC<{ field: SettingField; value: SettingValue | undefined; volumes: string[]; isSecretSaved?: boolean; onChange: (value: SettingValue) => void }> = ({
	field, value, volumes, isSecretSaved = false, onChange
}) => {
	const { t, i18n } = useTranslation();
	const language = i18n.language;
	const label = pickLocalized(field.label, language);

	const control = (() => {
		switch (field.kind) {
			case "volume":
				return (
					<SelectOptionWidget
						label={label}
						options={volumes.map(volume => ({ value: volume, label: volume }))}
						value={String(value ?? "")}
						onChange={onChange}
					/>
				);
			case "number":
				return (
					<InputSimpleWidget
						type="number"
						name={field.key}
						inputMode="numeric"
						value={typeof value === "number" && !Number.isNaN(value) ? String(value) : ""}
						iconRight={(
							<StyledTextWidget
								size="s14"
								weight="w400"
								className={projectsStyles.field__unit}
							>
								{pickLocalized(field.unit, language)}
							</StyledTextWidget>
						)}
						isError={numberError(field, value)}
						errorMessage={numberError(field, value) ? t("projects.settings.range", { min: field.min, max: field.max }) : undefined}
						onChange={event => onChange(event.target.value === "" ? Number.NaN : Number(event.target.value))}
					/>
				);
			case "toggle":
				return (
					<span className={projectsStyles.field__toggle}>
						<ToggleSwitchWidget
							label={label}
							isChecked={value === true}
							onChange={onChange}
						/>
					</span>
				);
			case "choice":
				return (
					<SelectOptionWidget
						label={label}
						options={field.options.map(option => ({ value: option.value, label: pickLocalized(option.label, language) }))}
						value={String(value ?? "")}
						onChange={onChange}
					/>
				);
			case "folders":
				return (
					<span className={projectsStyles.field__folders}>
						<StyledTextWidget
							size="s14"
							weight="w400"
							className={projectsStyles.field__list}
						>
							{Array.isArray(value) && value.length > 0 ? value.join(", ") : t("projects.settings.no-folders")}
						</StyledTextWidget>
						<TooltipWidget text={t("projects.settings.folders-soon")}>
							<ButtonWidget
								variant="secondary"
								size="small"
								borderRadius="12px"
								text={t("projects.settings.change")}
								isDisabled
							/>
						</TooltipWidget>
					</span>
				);
			case "secret":
				return (
					<SecretFieldWidget
						isFloating={false}
						name={field.key}
						autoComplete="off"
						placeholder={t(isSecretSaved ? "projects.settings.secret-saved" : "projects.settings.secret")}
						value={String(value ?? "")}
						onChange={event => onChange(event.target.value)}
					/>
				);
		}
	})();

	return (
		<div className={projectsStyles.field}>
			<span className={projectsStyles.field__text}>
				<StyledTextWidget
					size="s14"
					weight="w500"
				>
					{label}
				</StyledTextWidget>
				<StyledTextWidget
					size="s12"
					weight="w400"
					className={projectsStyles.field__hint}
				>
					{pickLocalized(field.hint, language)}
				</StyledTextWidget>
			</span>
			<div className={projectsStyles.field__control}>{control}</div>
		</div>
	);
}

Field.displayName = "Projects.Field";

const LIMIT_MIN = 10;
const LIMIT_MAX = 10_000;

export const Limits: React.FC<{ limits: ProjectLimits; isRunning: boolean; onSave: (limits: ProjectLimits) => Promise<void> }> = ({ limits, isRunning, onSave }) => {
	const { t } = useTranslation();
	const [draft, setDraft] = useState<Record<string, SettingValue>>({ ...limits });
	const [isSaving, setIsSaving] = useState(false);
	const [isSaved, setIsSaved] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const fields: SettingField[] = (["livePages", "sockets"] as const).map(key => ({
		key,
		kind: "number",
		min: LIMIT_MIN,
		max: LIMIT_MAX,
		label: { en: t(`projects.limits.${key}.label`, { lng: "en" }), ru: t(`projects.limits.${key}.label`, { lng: "ru" }) },
		hint: { en: t(`projects.limits.${key}.hint`, { lng: "en" }), ru: t(`projects.limits.${key}.hint`, { lng: "ru" }) },
		unit: { en: t(`projects.limits.${key}.unit`, { lng: "en" }), ru: t(`projects.limits.${key}.unit`, { lng: "ru" }) }
	}));
	const isChanged = draft.livePages !== limits.livePages || draft.sockets !== limits.sockets;
	const isInvalid = hasErrors(fields, draft);

	useEffect(() => {
		setDraft({ ...limits });
	}, [limits.livePages, limits.sockets]);

	const save = async () => {
		setIsSaving(true);
		setError(null);
		try {
			await onSave({ livePages: Number(draft.livePages), sockets: Number(draft.sockets) });
			setIsSaved(true);
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsSaving(false);
		}
	}

	return (
		<CardWidget title={t("projects.limits.title")}>
			<StyledTextWidget
				size="s12"
				weight="w400"
				className={projectsStyles.field__hint}
			>
				{t("projects.limits.note")}
			</StyledTextWidget>
			<div className={projectsStyles.form}>
				{fields.map(field => (
					<Field
						key={field.key}
						field={field}
						value={draft[field.key]}
						volumes={[]}
						onChange={value => {
							setIsSaved(false);
							setDraft({ ...draft, [field.key]: value });
						}}
					/>
				))}
			</div>
			<ActionsWidget
				status={error ?? (isSaved ? t("projects.limits.saved") : isChanged && isRunning ? t("projects.limits.restart") : null)}
				className={projectsStyles.form__actions}
			>
				<ButtonWidget
					variant="secondary"
					borderRadius="12px"
					text={t("projects.settings.reset")}
					isDisabled={!isChanged || isSaving}
					onClick={() => setDraft({ ...limits })}
				/>
				<ButtonWidget
					variant="primary"
					borderRadius="12px"
					text={t("projects.settings.save")}
					isLoading={isSaving}
					isDisabled={!isChanged || isInvalid}
					onClick={() => void save()}
				/>
			</ActionsWidget>
		</CardWidget>
	);
}

Limits.displayName = "Projects.Limits";

export const SettingsEmpty: React.FC = () => {
	const { t } = useTranslation();

	return (
		<>
			<Empty>{t("projects.settings.empty")}</Empty>
			<Schema
				source={SETTINGS_EXAMPLE}
				title={t("projects.schema.how-title")}
				note={t("projects.schema.how-settings")}
			/>
		</>
	);
}

SettingsEmpty.displayName = "Projects.SettingsEmpty";