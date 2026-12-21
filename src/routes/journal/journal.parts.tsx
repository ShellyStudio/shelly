import clsx from "clsx";
import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import journalStyles from "./journal.module.scss";
import { editorApi } from "@/api/editor.api";
import { IS_AI_READY } from "@/constants/features.constant";
import { journalApi } from "@/api/journal.api";
import { JournalEntry, JournalFacet, JournalFilter } from "@/interfaces/journal.interface";
import { JournalIcon } from "@/routes/journal/journal-icon.part";
import { ButtonWidget, NoticeWidget, RevealWidget, SkeletonRowsWidget, SkeletonWidget, StyledTextWidget, TagWidget } from "@/widget";
import { errorMessage } from "@/utils/api-error.util";
import { formatBytes, formatRelative, pickLocalized } from "@/utils/format.util";
import { fileLink } from "@/utils/files/file-link.util";

const DAY_MS = 24 * 60 * 60 * 1000;

const capitalized = (text: string): string => text.charAt(0).toLocaleUpperCase() + text.slice(1);
const VARIABLE_PATTERN = /\b([A-Z][A-Z0-9_]{2,})\b[^\n]*\b(?:not set|missing|undefined|required)\b/;

const dayKey = (time: number): string => {
	const date = new Date(time);
	return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

const copyText = (text: string): Promise<void> => navigator.clipboard.writeText(text);

interface Fact {
	label: string;
	value: string;
	facet?: JournalFacet;
	isCode?: boolean;
	isDanger?: boolean;
}

interface Hint {
	text: string;
	action?: { label: string; to: string };
}

type Row = { type: "entry"; entry: JournalEntry } | { type: "group"; key: string; entries: JournalEntry[] }

type Translate = ReturnType<typeof useTranslation>["t"];

const hintOf = (entry: JournalEntry, t: Translate): Hint | null => {
	const context = entry.context ?? {}
	const variable = context.message ? VARIABLE_PATTERN.exec(context.message)?.[1] : undefined;
	if (variable && context.project) {
		return { text: t("journal.hints.variable", { name: variable }), action: { label: t("journal.hints.project-settings"), to: `/projects/${encodeURIComponent(context.project)}` } }
	}
	if (entry.event === "project-failed") return { text: t(IS_AI_READY ? "journal.hints.project-failed" : "journal.hints.project-failed-log") }
	if (entry.event === "project-crashed") return context.error === "out-of-memory"
		? { text: t("journal.hints.out-of-memory"), action: context.project ? { label: t("journal.details.open-project"), to: `/projects/${encodeURIComponent(context.project)}` } : undefined }
		: { text: t("journal.hints.project-failed-log") }
	if (context.alerts?.includes("many-failures")) return { text: t("journal.hints.failures"), action: { label: t("journal.hints.password"), to: "/settings/security" } }
	if (context.alerts && context.alerts.length > 0) return { text: t("journal.hints.new-sign-in"), action: { label: t("journal.hints.sessions"), to: "/settings/sessions" } }
	if (entry.event === "update-failed" || entry.event === "update-rolled-back") return { text: t("journal.hints.update"), action: { label: t("journal.hints.server"), to: "/settings/server" } }
	if (entry.isFailed && (context.remote || entry.event?.startsWith("backup") || entry.event?.startsWith("volumes"))) {
		return { text: t("journal.hints.remote"), action: { label: t("journal.hints.storage"), to: "/storage" } }
	}
	return null;
}

const askPrompt = (entry: JournalEntry, language: string): string => {
	const context = entry.context ?? {}
	return [
		language === "ru" ? `Проект ${context.project} не запустился. Почему и как это исправить?` : `The project ${context.project} did not start. Why, and how do I fix it?`,
		...(context.message ? ["", context.message] : []),
		...(context.log ? ["", ...context.log.slice(-20)] : [])
	].join("\n");
}

const rowsOf = (entries: JournalEntry[]): Row[] => {
	const rows: Row[] = [];
	for (const entry of entries) {
		const last = rows[rows.length - 1];
		const head = last ? (last.type === "entry" ? last.entry : last.entries[0]) : null;
		const isRepeat = !!head && head.event === entry.event && head.details === entry.details && dayKey(head.at) === dayKey(entry.at);
		if (!isRepeat || !last) {
			rows.push({ type: "entry", entry });
			continue;
		}
		rows[rows.length - 1] = last.type === "entry"
			? { type: "group", key: `group-${last.entry.id}`, entries: [last.entry, entry] }
			: { ...last, entries: [...last.entries, entry] }
	}
	return rows;
}

const Share: React.FC<{ entry: JournalEntry; onChanged: () => void }> = ({ entry, onChanged }) => {
	const { t, i18n } = useTranslation();
	const language = i18n.language;
	const [isCopied, setIsCopied] = useState(false);
	const [isClosing, setIsClosing] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const share = entry.share;
	if (!share) return null;
	const until = new Intl.DateTimeFormat(language, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(share.until);
	const daysLeft = Math.max(1, Math.floor((share.until - Date.now()) / DAY_MS));

	const close = async () => {
		if (entry.context?.share === undefined) return;
		setIsClosing(true);
		setError(null);
		try {
			await journalApi.closeShare(entry.context.share);
			onChanged();
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsClosing(false);
		}
	}

	return (
		<div className={journalStyles.share}>
			<div className={journalStyles.share__head}>
				<span
					className={clsx(
						journalStyles.share__status,
						journalStyles[`share__status--${share.status}`]
					)}
				>
					{t(`journal.share.${share.status}`)}
				</span>
				<StyledTextWidget
					size="s12"
					weight="w400"
					className={journalStyles.details__label}
				>
					{share.status === "active"
						? t("journal.share.until-left", { until, count: daysLeft })
						: share.status === "expired" ? t("journal.share.expired-at", { until }) : t("journal.share.closed-note", { until })}
				</StyledTextWidget>
			</div>
			{share.status === "active" && share.url && <code className={journalStyles.share__url}>{share.url}</code>}
			{share.status === "active" && (
				<StyledTextWidget
					size="s12"
					weight="w400"
					className={journalStyles.details__label}
				>
					{share.opens > 0 && share.lastOpenedAt
						? t("journal.share.opens", { count: share.opens, when: formatRelative(share.lastOpenedAt, language) })
						: t("journal.share.never")}
				</StyledTextWidget>
			)}
			{error && <NoticeWidget tone="danger">{error}</NoticeWidget>}
			{share.status === "active" && (
				<div className={journalStyles.details__actions}>
					{share.url && (
						<ButtonWidget
							variant="secondary"
							size="small"
							borderRadius="12px"
							text={isCopied ? t("journal.details.copied") : t("journal.share.copy")}
							onClick={() => void copyText(share.url ?? "").then(() => {
								setIsCopied(true);
								setTimeout(() => setIsCopied(false), 1600);
							}).catch(() => undefined)}
						/>
					)}
					<ButtonWidget
						variant="secondary"
						size="small"
						borderRadius="12px"
						text={t("journal.share.close")}
						isLoading={isClosing}
						onClick={() => void close()}
					/>
				</div>
			)}
		</div>
	);
}

Share.displayName = "Journal.Share";

const Related: React.FC<{ entry: JournalEntry; onReveal: (id: number) => void; onFilter: (filter: JournalFilter) => void }> = ({ entry, onReveal, onFilter }) => {
	const { t, i18n } = useTranslation();
	const language = i18n.language;
	const [related, setRelated] = useState<JournalEntry[] | null>(null);
	const context = entry.context ?? {}
	const facet: JournalFacet | null = context.project ? "project" : context.device ? "device" : context.ip ? "ip" : context.volume ? "volume" : null;
	const time = new Intl.DateTimeFormat(language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

	useEffect(() => {
		let isActive = true;
		void journalApi.related(entry.id).then(items => isActive && setRelated(items)).catch(() => isActive && setRelated([]));
		return () => {
			isActive = false;
		}
	}, [entry.id]);

	if (!facet && (!related || related.length === 0)) return null;

	return (
		<div className={journalStyles.related}>
			<StyledTextWidget
				size="s12"
				weight="w500"
				className={journalStyles.details__label}
			>
				{t("journal.related.title")}
			</StyledTextWidget>
			{related === null && (
				<SkeletonRowsWidget
					rows={2}
					icon={20}
					side={60}
					gap={8}
				/>
			)}
			{related && related.length === 0 && (
				<StyledTextWidget
					size="s12"
					weight="w400"
					className={journalStyles.details__note}
				>
					{t("journal.related.empty")}
				</StyledTextWidget>
			)}
			{related && related.length > 0 && (
				<div className={journalStyles.related__list}>
					{related.map(item => (
						<button
							key={item.id}
							type="button"
							className={journalStyles.related__item}
							onClick={() => onReveal(item.id)}
						>
							<span className={journalStyles.entry__time}>{time.format(item.at)}</span>
							<span
								className={clsx(
									journalStyles.related__dot,
									{
										[journalStyles["related__dot--failed"]]: item.isFailed
									}
								)}
							/>
							<span className={journalStyles.related__text}>{pickLocalized(item.text, language)}</span>
							{item.details && <span className={journalStyles.entry__details}>{item.details}</span>}
						</button>
					))}
				</div>
			)}
			{facet && context[facet] && (
				<div>
					<ButtonWidget
						variant="secondary"
						size="small"
						borderRadius="12px"
						text={t(`journal.related.all-${facet}`)}
						onClick={() => onFilter({ facet, value: String(context[facet]) })}
					/>
				</div>
			)}
		</div>
	);
}

Related.displayName = "Journal.Related";

const Details: React.FC<{ entry: JournalEntry; onFilter: (filter: JournalFilter) => void; onReveal: (id: number) => void; onChanged: () => void }> = ({ entry, onFilter, onReveal, onChanged }) => {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	const language = i18n.language;
	const [isCopied, setIsCopied] = useState(false);
	const [isEnding, setIsEnding] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const context = entry.context ?? {}
	const exact = new Intl.DateTimeFormat(language, { dateStyle: "long", timeStyle: "medium" }).format(entry.at);
	const number = new Intl.NumberFormat(language);
	const hint = hintOf(entry, t);

	const facts: Fact[] = [
		{ label: t("journal.details.when"), value: exact },
		...(entry.event ? [{ label: t("journal.details.event"), value: entry.event, isCode: true }] : []),
		...(context.device ? [{ label: t("journal.details.device"), value: context.device, facet: "device" as const }] : []),
		...(context.ip ? [{ label: t("journal.details.ip"), value: context.ip, facet: "ip" as const, isCode: true }] : []),
		...(context.project ? [{ label: t("journal.details.project"), value: context.project, facet: "project" as const, isCode: true }] : []),
		...(context.volume ? [{ label: t("journal.details.place"), value: [context.volume, context.path].filter(Boolean).join("/"), isCode: true }] : []),
		...(context.remote ? [{ label: t("journal.details.remote"), value: [context.remote, context.volume ? null : context.path].filter(Boolean).join(" · ") }] : []),
		...(context.pool ? [{ label: t("journal.details.pool"), value: context.pool, isCode: true }] : []),
		...(context.disk ? [{ label: t("journal.details.disk"), value: context.disk, isCode: true }] : []),
		...(context.domain ? [{ label: t("journal.details.domain"), value: context.domain, isCode: true }] : []),
		...(context.from || context.to ? [{ label: t("journal.details.change"), value: `${context.from ?? "—"} → ${context.to ?? "—"}`, isCode: true }] : []),
		...(context.files !== undefined ? [{ label: t("journal.details.files"), value: number.format(context.files) }] : []),
		...(context.bytes !== undefined ? [{ label: t("journal.details.size"), value: formatBytes(context.bytes, language) }] : []),
		...(context.count !== undefined && !entry.event?.startsWith("sign-in-wrong") ? [{ label: t("journal.details.count"), value: number.format(context.count) }] : []),
		...(context.count !== undefined && entry.event?.startsWith("sign-in-wrong") ? [{ label: t("journal.details.attempts"), value: t("journal.details.attempts-value", { count: context.count }) }] : []),
		...(context.error ? [{ label: t("journal.details.error"), value: context.error, isCode: true, isDanger: entry.isFailed }] : []),
		...(context.message ? [{ label: t("journal.details.message"), value: context.message, isCode: true, isDanger: entry.isFailed }] : [])
	];
	const isBare = facts.length <= 2 && !context.log && !entry.share;

	const copy = () => {
		const lines = [
			pickLocalized(entry.text, language),
			...(entry.details ? [entry.details] : []),
			...facts.map(fact => `${fact.label}: ${fact.value}`),
			...(context.log ? ["", ...context.log] : [])
		];
		void copyText(lines.join("\n")).then(() => {
			setIsCopied(true);
			setTimeout(() => setIsCopied(false), 1600);
		}).catch(() => undefined);
	}

	const endSession = async () => {
		if (!context.session) return;
		setIsEnding(true);
		setError(null);
		try {
			await journalApi.endSession(context.session);
			onChanged();
		} catch (caught) {
			setError(errorMessage(caught));
		} finally {
			setIsEnding(false);
		}
	}

	return (
		<div className={journalStyles.details}>
			{context.alerts && context.alerts.length > 0 && (
				<div className={journalStyles.details__alerts}>
					{context.alerts.map(alert => (
						<TagWidget
							key={alert}
							tone="warning"
							hasDot
						>
							{t(`journal.alerts.${alert}`, { count: context.count ?? 0 })}
						</TagWidget>
					))}
				</div>
			)}
			{hint && (
				<div className={journalStyles.hint}>
					<StyledTextWidget
						size="s14"
						weight="w500"
					>
						{hint.text}
					</StyledTextWidget>
					{hint.action && (
						<ButtonWidget
							variant="secondary"
							size="small"
							borderRadius="12px"
							text={hint.action.label}
							onClick={() => navigate(hint.action?.to ?? "/")}
						/>
					)}
				</div>
			)}
			<dl className={journalStyles.details__facts}>
				{facts.map(fact => (
					<React.Fragment key={fact.label}>
						<dt className={journalStyles.details__label}>{fact.label}</dt>
						<dd
							className={clsx(
								journalStyles.details__value,
								{
									[journalStyles["details__value--code"]]: fact.isCode,
									[journalStyles["details__value--danger"]]: fact.isDanger
								}
							)}
						>
							{fact.facet ? (
								<button
									type="button"
									title={t("journal.filter-by", { value: fact.value })}
									className={journalStyles.details__facet}
									onClick={() => fact.facet && onFilter({ facet: fact.facet, value: fact.value })}
								>
									{fact.value}
								</button>
							) : fact.value}
						</dd>
					</React.Fragment>
				))}
			</dl>
			{isBare && (
				<StyledTextWidget
					size="s12"
					weight="w400"
					className={journalStyles.details__note}
				>
					{t("journal.details.empty")}
				</StyledTextWidget>
			)}
			<Share
				entry={entry}
				onChanged={onChanged}
			/>
			{context.log && (
				<div className={journalStyles.details__log}>
					<StyledTextWidget
						size="s12"
						weight="w500"
						className={journalStyles.details__label}
					>
						{t("journal.details.log")}
					</StyledTextWidget>
					<pre className={journalStyles.details__terminal}>
						{context.log.map((line, index) => (
							<span
								key={index}
								className={clsx(
									journalStyles.details__line,
									{
										[journalStyles["details__line--danger"]]: line === context.message
									}
								)}
							>
								{line}
							</span>
						))}
					</pre>
				</div>
			)}
			{error && <NoticeWidget tone="danger">{error}</NoticeWidget>}
			<div className={journalStyles.details__actions}>
				{IS_AI_READY && context.project && entry.isFailed && (
					<ButtonWidget
						variant="primary"
						size="small"
						borderRadius="12px"
						text={t("journal.details.ask-ai")}
						onClick={() => void editorApi.ask(context.project ?? "", askPrompt(entry, language)).catch(() => undefined)}
					/>
				)}
				{context.project && entry.event !== "project-deleted" && (
					<ButtonWidget
						variant="secondary"
						size="small"
						borderRadius="12px"
						text={t("journal.details.open-project")}
						onClick={() => navigate(`/projects/${encodeURIComponent(context.project ?? "")}`)}
					/>
				)}
				{context.volume && context.path && (
					<ButtonWidget
						variant="secondary"
						size="small"
						borderRadius="12px"
						text={t("journal.details.show-file")}
						onClick={() => navigate(fileLink(context.volume ?? "", context.path ?? ""))}
					/>
				)}
				{entry.isSessionActive && (
					<ButtonWidget
						variant="secondary"
						size="small"
						borderRadius="12px"
						text={t("journal.details.end-session")}
						isLoading={isEnding}
						onClick={() => void endSession()}
					/>
				)}
				<ButtonWidget
					variant="secondary"
					size="small"
					borderRadius="12px"
					text={isCopied ? t("journal.details.copied") : t("journal.details.copy")}
					onClick={copy}
				/>
			</div>
			<Related
				entry={entry}
				onReveal={onReveal}
				onFilter={onFilter}
			/>
		</div>
	);
}

Details.displayName = "Journal.Details";

const Entry: React.FC<{
	entry: JournalEntry;
	isOpen: boolean;
	isNew: boolean;
	isNested?: boolean;
	onToggle: () => void;
	onFilter: (filter: JournalFilter) => void;
	onReveal: (id: number) => void;
	onChanged: () => void;
}> = ({ entry, isOpen, isNew, isNested = false, onToggle, onFilter, onReveal, onChanged }) => {
	const { t, i18n } = useTranslation();
	const language = i18n.language;
	const time = new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit" });

	return (
		<div
			id={`journal-entry-${entry.id}`}
			className={clsx(
				journalStyles.item,
				{
					[journalStyles["item--open"]]: isOpen,
					[journalStyles["item--nested"]]: isNested,
					[journalStyles["entry--new"]]: isNew
				}
			)}
		>
			<button
				type="button"
				aria-expanded={isOpen}
				title={t("journal.details.expand")}
				className={journalStyles.entry}
				onClick={onToggle}
			>
				<span className={journalStyles.entry__time}>{time.format(entry.at)}</span>
				<JournalIcon entry={entry} />
				<span className={journalStyles.entry__body}>
					<StyledTextWidget
						size="s14"
						weight="w500"
					>
						{pickLocalized(entry.text, language)}
					</StyledTextWidget>
					{entry.details && <span className={journalStyles.entry__details}>{entry.details}</span>}
				</span>
				<span className={journalStyles.entry__tags}>
					{entry.context?.alerts && entry.context.alerts.length > 0 && (
						<TagWidget
							tone="warning"
							hasDot
						>
							{t(`journal.alerts.${entry.context.alerts[0]}`, { count: entry.context.count ?? 0 })}
						</TagWidget>
					)}
					{entry.share?.status === "active" && (
						<TagWidget
							tone="success"
							hasDot
						>
							{t("journal.share.active")}
						</TagWidget>
					)}
					<TagWidget tone="neutral">{pickLocalized(entry.source, language)}</TagWidget>
				</span>
				<span
					aria-hidden
					className={journalStyles.entry__chevron}
				/>
			</button>
			<RevealWidget isOpen={isOpen}>
				{isOpen && (
					<Details
						entry={entry}
						onFilter={onFilter}
						onReveal={onReveal}
						onChanged={onChanged}
					/>
				)}
			</RevealWidget>
		</div>
	);
}

Entry.displayName = "Journal.Entry";

const Group: React.FC<{
	entries: JournalEntry[];
	isOpen: boolean;
	openId: number | null;
	fresh: Set<number>;
	onToggle: () => void;
	onToggleEntry: (id: number) => void;
	onFilter: (filter: JournalFilter) => void;
	onReveal: (id: number) => void;
	onChanged: () => void;
}> = ({ entries, isOpen, openId, fresh, onToggle, onToggleEntry, onFilter, onReveal, onChanged }) => {
	const { t, i18n } = useTranslation();
	const language = i18n.language;
	const time = new Intl.DateTimeFormat(language, { hour: "2-digit", minute: "2-digit" });
	const [first] = entries;
	const last = entries[entries.length - 1];

	return (
		<div
			className={clsx(
				journalStyles.item,
				journalStyles["item--group"],
				{
					[journalStyles["item--open"]]: isOpen,
					[journalStyles["entry--new"]]: entries.some(entry => fresh.has(entry.id))
				}
			)}
		>
			<button
				type="button"
				aria-expanded={isOpen}
				className={journalStyles.entry}
				onClick={onToggle}
			>
				<span className={journalStyles.entry__time}>{time.format(first.at)}</span>
				<JournalIcon entry={first} />
				<span className={journalStyles.entry__body}>
					<StyledTextWidget
						size="s14"
						weight="w500"
					>
						{pickLocalized(first.text, language)}
						<span className={journalStyles.entry__repeat}>× {entries.length}</span>
					</StyledTextWidget>
					<span className={journalStyles.entry__details}>
						{[first.details, t("journal.group.range", { from: time.format(last.at), to: time.format(first.at) })].filter(Boolean).join(" · ")}
					</span>
				</span>
				<span className={journalStyles.entry__tags}>
					<TagWidget tone="neutral">{pickLocalized(first.source, language)}</TagWidget>
				</span>
				<span
					aria-hidden
					className={journalStyles.entry__chevron}
				/>
			</button>
			<RevealWidget isOpen={isOpen}>
				<div className={journalStyles.group}>
					{entries.map(entry => (
						<Entry
							key={entry.id}
							entry={entry}
							isOpen={openId === entry.id}
							isNew={fresh.has(entry.id)}
							isNested
							onToggle={() => onToggleEntry(entry.id)}
							onFilter={onFilter}
							onReveal={onReveal}
							onChanged={onChanged}
						/>
					))}
				</div>
			</RevealWidget>
		</div>
	);
}

Group.displayName = "Journal.Group";

const List: React.FC<{
	entries: JournalEntry[];
	fresh: Set<number>;
	openId: number | null;
	onOpen: (id: number | null) => void;
	onFilter: (filter: JournalFilter) => void;
	onChanged: () => void;
}> = ({ entries, fresh, openId, onOpen, onFilter, onChanged }) => {
	const { t, i18n } = useTranslation();
	const language = i18n.language;
	const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set());
	const day = new Intl.DateTimeFormat(language, { day: "numeric", month: "long", weekday: "long" });
	const today = dayKey(Date.now());
	const yesterday = dayKey(Date.now() - DAY_MS);
	const rows = rowsOf(entries);

	const toggleEntry = (id: number) => onOpen(openId === id ? null : id);
	const toggleGroup = (key: string) => setOpenGroups(current => {
		const next = new Set(current);
		if (next.has(key)) next.delete(key);
		else next.add(key);
		return next;
	});

	const reveal = (id: number) => {
		const group = rows.find(row => row.type === "group" && row.entries.some(entry => entry.id === id));
		if (group?.type === "group") setOpenGroups(current => new Set(current).add(group.key));
		onOpen(id);
	}

	useEffect(() => {
		if (openId === null) return;
		const group = rows.find(row => row.type === "group" && row.entries.some(entry => entry.id === openId));
		if (group?.type === "group" && !openGroups.has(group.key)) setOpenGroups(current => new Set(current).add(group.key));
	}, [openId, entries]);

	return (
		<div className={journalStyles.entries}>
			{rows.map((row, index) => {
				const head = row.type === "entry" ? row.entry : row.entries[0];
				const previous = rows[index - 1];
				const key = dayKey(head.at);
				const previousKey = previous ? dayKey((previous.type === "entry" ? previous.entry : previous.entries[0]).at) : null;
				return (
					<React.Fragment key={row.type === "entry" ? row.entry.id : row.key}>
						{previousKey !== key && (
							<StyledTextWidget
								size="s12"
								weight="w500"
								className={journalStyles.day}
							>
								{key === today ? t("journal.today") : key === yesterday ? t("journal.yesterday") : capitalized(day.format(head.at))}
							</StyledTextWidget>
						)}
						{row.type === "entry" ? (
							<Entry
								entry={row.entry}
								isOpen={openId === row.entry.id}
								isNew={fresh.has(row.entry.id)}
								onToggle={() => toggleEntry(row.entry.id)}
								onFilter={onFilter}
								onReveal={reveal}
								onChanged={onChanged}
							/>
						) : (
							<Group
								entries={row.entries}
								isOpen={openGroups.has(row.key)}
								openId={openId}
								fresh={fresh}
								onToggle={() => toggleGroup(row.key)}
								onToggleEntry={toggleEntry}
								onFilter={onFilter}
								onReveal={reveal}
								onChanged={onChanged}
							/>
						)}
					</React.Fragment>
				);
			})}
		</div>
	);
}

List.displayName = "Journal.List";

const SKELETON_TITLES = ["46%", "62%", "38%", "54%", "70%", "42%", "58%", "50%"];
const SKELETON_DETAILS = ["28%", "36%", "22%", "30%", "18%", "34%", "26%", "24%"];

const Skeleton: React.FC = () => (
	<div className={journalStyles.entries}>
		<span className={journalStyles.day}>
			<SkeletonWidget
				width={56}
				height={10}
				className={journalStyles["skeleton__day"]}
			/>
		</span>
		{SKELETON_TITLES.map((title, index) => (
			<div
				key={index}
				className={journalStyles.skeleton}
			>
				<SkeletonWidget
					width={36}
					height={10}
				/>
				<SkeletonWidget
					width={28}
					height={28}
					rounded="12px"
				/>
				<span className={journalStyles.entry__body}>
					<span className={journalStyles.skeleton__line}>
						<SkeletonWidget
							width={title}
							height={12}
						/>
					</span>
					<span className={journalStyles["skeleton__line--small"]}>
						<SkeletonWidget
							width={SKELETON_DETAILS[index]}
							height={10}
						/>
					</span>
				</span>
				<SkeletonWidget
					width={index % 3 === 0 ? 72 : 56}
					height={22}
					rounded="pill"
				/>
				<span />
			</div>
		))}
	</div>
);

Skeleton.displayName = "Journal.Skeleton";

export const Journal = { List, Skeleton }