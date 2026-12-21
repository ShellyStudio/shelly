import clsx from "clsx";
import { closeSearchPanel, findNext, findPrevious, getSearchQuery, replaceAll, replaceNext, SearchQuery, setSearchQuery } from "@codemirror/search";
import { StateEffect } from "@codemirror/state";
import { EditorView, Panel, ViewUpdate } from "@codemirror/view";
import { AnimatePresence, motion } from "framer-motion";
import React, { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { useTranslation } from "react-i18next";
import codeEditorStyles from "./code-editor.module.scss";
import { CloseIcon } from "@/assets/icons/custom";
import { ArrowDown2Icon } from "@/assets/icons/iconly/bold";
import { TooltipWidget } from "@/widget/base-widget/tooltip/tooltip.widget";

export const SHOW_REPLACE = StateEffect.define<null>();

const COUNT_LIMIT = 9999;
const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

type QueryFields = { search: string; replace: string; caseSensitive: boolean; wholeWord: boolean; regexp: boolean }

interface Matches {
	total: number;
	current: number;
	isCapped: boolean;
}

const fieldsOf = (query: SearchQuery): QueryFields => ({
	search: query.search,
	replace: query.replace,
	caseSensitive: query.caseSensitive,
	wholeWord: query.wholeWord,
	regexp: query.regexp
});

const countMatches = (view: EditorView, query: SearchQuery): Matches => {
	if (!query.valid) return { total: 0, current: 0, isCapped: false }
	const { from, to } = view.state.selection.main;
	const cursor = query.getCursor(view.state);
	let total = 0;
	let current = 0;
	for (let next = cursor.next(); !next.done; next = cursor.next()) {
		total++;
		if (next.value.from === from && next.value.to === to) current = total;
		if (total >= COUNT_LIMIT) return { total, current, isCapped: true }
	}
	return { total, current, isCapped: false }
}

const selectFrom = (view: EditorView, query: SearchQuery, position: number) => {
	if (!query.valid) return;
	let found = query.getCursor(view.state, position).next();
	if (found.done) found = query.getCursor(view.state).next();
	if (found.done) return;
	view.dispatch({
		selection: { anchor: found.value.from, head: found.value.to },
		effects: EditorView.scrollIntoView(found.value.from, { y: "center" }),
		userEvent: "select.search"
	});
}

const Toggle: React.FC<{ label: string; glyph: string; isActive: boolean; onToggle: () => void }> = ({ label, glyph, isActive, onToggle }) => (
	<TooltipWidget text={label}>
		<button
			type="button"
			aria-label={label}
			aria-pressed={isActive}
			className={clsx(
				codeEditorStyles["code-editor-search__toggle"],
				{
					[codeEditorStyles["code-editor-search__toggle--active"]]: isActive
				}
			)}
			onMouseDown={event => event.preventDefault()}
			onClick={onToggle}
		>
			{glyph}
		</button>
	</TooltipWidget>
);

Toggle.displayName = "CodeEditor.SearchToggle";

const Action: React.FC<{ label: string; shortcut?: string; isDisabled?: boolean; className?: string; children: React.ReactNode; onClick: () => void }> = ({ label, shortcut, isDisabled = false, className, children, onClick }) => (
	<TooltipWidget
		text={label}
		shortcut={shortcut}
	>
		<button
			type="button"
			aria-label={label}
			disabled={isDisabled}
			className={clsx(
				codeEditorStyles["code-editor-search__action"],
				className
			)}
			onMouseDown={event => event.preventDefault()}
			onClick={onClick}
		>
			{children}
		</button>
	</TooltipWidget>
);

Action.displayName = "CodeEditor.SearchAction";

const SearchPanel: React.FC<{ view: EditorView; replaceRequest: number }> = ({ view, replaceRequest }) => {
	const { t } = useTranslation();
	const query = getSearchQuery(view.state);
	const fields = fieldsOf(query);
	const [isReplaceOpen, setIsReplaceOpen] = useState(replaceRequest > 0);
	const [search, setSearch] = useState(query.search);
	const [replace, setReplace] = useState(query.replace);
	const startRef = useRef(view.state.selection.main.from);
	const replaceRef = useRef<HTMLInputElement>(null);
	const matches = fields.search ? countMatches(view, query) : null;
	const hasMatches = !!matches && matches.total > 0;
	const isInvalid = !!fields.search && !query.valid;

	useEffect(() => setSearch(query.search), [query.search]);

	useEffect(() => setReplace(query.replace), [query.replace]);

	useEffect(() => {
		if (replaceRequest === 0) return;
		setIsReplaceOpen(true);
		requestAnimationFrame(() => replaceRef.current?.focus());
	}, [replaceRequest]);

	const commit = (changes: Partial<QueryFields>, isReselect: boolean) => {
		const next = new SearchQuery({ ...fields, ...changes });
		view.dispatch({ effects: setSearchQuery.of(next) });
		if (isReselect) selectFrom(view, next, startRef.current);
	}

	const close = () => {
		closeSearchPanel(view);
		view.focus();
	}

	const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>, isReplace: boolean) => {
		const hasMod = IS_MAC ? event.metaKey : event.ctrlKey;
		if (event.key === "Escape") {
			event.preventDefault();
			close();
			return;
		}
		if (hasMod && event.key.toLowerCase() === "f") {
			event.preventDefault();
			event.currentTarget.select();
			return;
		}
		if (hasMod && event.key.toLowerCase() === "h") {
			event.preventDefault();
			setIsReplaceOpen(true);
			requestAnimationFrame(() => replaceRef.current?.focus());
			return;
		}
		if (event.key !== "Enter") return;
		event.preventDefault();
		if (!isReplace) {
			if (event.shiftKey) findPrevious(view);
			else findNext(view);
			startRef.current = view.state.selection.main.from;
			return;
		}
		if (hasMod && event.altKey) replaceAll(view);
		else replaceNext(view);
	}

	const counterKind = !matches ? "idle" : matches.total === 0 ? "none" : "found";
	const counter = !matches ? null : matches.total === 0 ? t("editor.find.none") : matches.current > 0 ? `${matches.current} / ${matches.total}${matches.isCapped ? "+" : ""}` : t("editor.find.count", { count: matches.total });

	return (
		<div
			role="search"
			className={codeEditorStyles["code-editor-search"]}
		>
			<Action
				label={t("editor.find.toggle-replace")}
				className={clsx(
					codeEditorStyles["code-editor-search__expand"],
					{
						[codeEditorStyles["code-editor-search__expand--open"]]: isReplaceOpen
					}
				)}
				onClick={() => setIsReplaceOpen(current => !current)}
			>
				<ArrowDown2Icon size={14} />
			</Action>
			<div className={codeEditorStyles["code-editor-search__rows"]}>
				<div className={codeEditorStyles["code-editor-search__row"]}>
					<label
						className={clsx(
							codeEditorStyles["code-editor-search__field"],
							{
								[codeEditorStyles["code-editor-search__field--invalid"]]: isInvalid,
								[codeEditorStyles["code-editor-search__field--empty"]]: !!matches && matches.total === 0
							}
						)}
					>
						<input
							type="text"
							main-field="true"
							spellCheck={false}
							autoComplete="off"
							aria-label={t("editor.find.placeholder")}
							placeholder={t("editor.find.placeholder")}
							value={search}
							onChange={event => {
								setSearch(event.target.value);
								commit({ search: event.target.value }, true);
							}}
							onKeyDown={event => onKeyDown(event, false)}
						/>
						<Toggle
							label={t("editor.find.case")}
							glyph="Aa"
							isActive={fields.caseSensitive}
							onToggle={() => commit({ caseSensitive: !fields.caseSensitive }, true)}
						/>
						<Toggle
							label={t("editor.find.word")}
							glyph="ab"
							isActive={fields.wholeWord}
							onToggle={() => commit({ wholeWord: !fields.wholeWord }, true)}
						/>
						<Toggle
							label={t("editor.find.regexp")}
							glyph=".*"
							isActive={fields.regexp}
							onToggle={() => commit({ regexp: !fields.regexp }, true)}
						/>
					</label>
					<span
						aria-live="polite"
						className={clsx(
							codeEditorStyles["code-editor-search__count"],
							{
								[codeEditorStyles["code-editor-search__count--idle"]]: counterKind === "idle"
							}
						)}
					>
						<AnimatePresence
							mode="popLayout"
							initial={false}
						>
							{counter && (
								<motion.span
									key={counterKind}
									initial={{ opacity: 0, y: 4 }}
									animate={{ opacity: 1, y: 0 }}
									exit={{ opacity: 0, y: -4 }}
									transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
								>
									{counter}
								</motion.span>
							)}
						</AnimatePresence>
					</span>
					<Action
						label={t("editor.find.previous")}
						shortcut="Shift Enter"
						isDisabled={!hasMatches}
						className={codeEditorStyles["code-editor-search__previous"]}
						onClick={() => findPrevious(view)}
					>
						<ArrowDown2Icon size={14} />
					</Action>
					<Action
						label={t("editor.find.next")}
						shortcut="Enter"
						isDisabled={!hasMatches}
						onClick={() => findNext(view)}
					>
						<ArrowDown2Icon size={14} />
					</Action>
					<Action
						label={t("editor.find.close")}
						shortcut="Esc"
						onClick={close}
					>
						<CloseIcon size={12} />
					</Action>
				</div>
				{isReplaceOpen && (
					<div className={codeEditorStyles["code-editor-search__row"]}>
						<label className={codeEditorStyles["code-editor-search__field"]}>
							<input
								ref={replaceRef}
								type="text"
								spellCheck={false}
								autoComplete="off"
								aria-label={t("editor.find.replace-placeholder")}
								placeholder={t("editor.find.replace-placeholder")}
								value={replace}
								onChange={event => {
									setReplace(event.target.value);
									commit({ replace: event.target.value }, false);
								}}
								onKeyDown={event => onKeyDown(event, true)}
							/>
						</label>
						<button
							type="button"
							disabled={!hasMatches}
							className={codeEditorStyles["code-editor-search__text-action"]}
							onMouseDown={event => event.preventDefault()}
							onClick={() => replaceNext(view)}
						>
							{t("editor.find.replace")}
						</button>
						<button
							type="button"
							disabled={!hasMatches}
							className={codeEditorStyles["code-editor-search__text-action"]}
							onMouseDown={event => event.preventDefault()}
							onClick={() => replaceAll(view)}
						>
							{t("editor.find.replace-all")}
						</button>
					</div>
				)}
			</div>
		</div>
	);
}

SearchPanel.displayName = "CodeEditor.SearchPanel";

export const createSearchPanel = (view: EditorView): Panel => {
	const dom = document.createElement("div");
	const root = createRoot(dom);
	let replaceRequest = 0;
	const render = () => root.render(
		<SearchPanel
			view={view}
			replaceRequest={replaceRequest}
		/>
	);
	flushSync(render);
	return {
		dom,
		top: true,
		mount: () => dom.querySelector<HTMLInputElement>("[main-field]")?.select(),
		update: (update: ViewUpdate) => {
			if (update.transactions.some(transaction => transaction.effects.some(effect => effect.is(SHOW_REPLACE)))) replaceRequest++;
			render();
		},
		destroy: () => queueMicrotask(() => root.unmount())
	}
}