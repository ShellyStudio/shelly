import clsx from "clsx";
import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import viewerStyles from "./viewer.module.scss";
import { CodeText, Segmented, useText } from "./text.viewer";
import { copyText, ViewerHint, ViewerLoading, ViewerMessage, ViewerProps, ViewerSeparator, ViewerTool, ViewerTools } from "./viewer.shared";
import { CopyIcon } from "./viewer-icons";
import { extensionOf } from "@/utils/files/file-preview.util";

const CHILD_LIMIT = 500;

type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

const stripComments = (text: string): string => {
	let result = "";
	let index = 0;
	while (index < text.length) {
		const char = text[index];
		if (char === "\"" || char === "'") {
			let end = index + 1;
			while (end < text.length && text[end] !== char) end += text[end] === "\\" ? 2 : 1;
			result += text.slice(index, end + 1);
			index = end + 1;
		} else if (char === "/" && text[index + 1] === "/") {
			while (index < text.length && text[index] !== "\n") index++;
		} else if (char === "/" && text[index + 1] === "*") {
			const end = text.indexOf("*/", index + 2);
			index = end < 0 ? text.length : end + 2;
		} else {
			result += char;
			index++;
		}
	}
	return result.replace(/,(\s*[}\]])/g, "$1");
}

const parse = (text: string, name: string): Json => {
	const extension = extensionOf(name);
	if (extension === "ndjson" || extension === "jsonl") return text.split("\n").filter(line => line.trim()).map(line => JSON.parse(line) as Json);
	try {
		return JSON.parse(text) as Json;
	} catch (caught) {
		if (extension === "json" || extension === "geojson" || extension === "webmanifest") throw caught;
		return JSON.parse(stripComments(text)) as Json;
	}
}

const isBranch = (value: Json): value is Json[] | { [key: string]: Json } => typeof value === "object" && value !== null;

const childPath = (parent: string, key: string, isArray: boolean): string => (isArray ? `${parent}[${key}]` : /^[A-Za-z_$][\w$]*$/.test(key) ? `${parent}.${key}` : `${parent}[${JSON.stringify(key)}]`);

const matchesOf = (root: Json, query: string): Set<string> => {
	const found = new Set<string>();
	if (!query) return found;
	const needle = query.toLowerCase();
	const walk = (value: Json, path: string, key: string): boolean => {
		let isHit = key.toLowerCase().includes(needle) || (!isBranch(value) && String(value).toLowerCase().includes(needle));
		if (isBranch(value)) {
			const isArray = Array.isArray(value);
			for (const [childKey, child] of Object.entries(value)) {
				if (walk(child, childPath(path, childKey, isArray), childKey)) isHit = true;
			}
		}
		if (isHit) found.add(path);
		return isHit;
	}
	walk(root, "$", "");
	return found;
}

const Node: React.FC<{
	name: string | null;
	isIndex?: boolean;
	value: Json;
	path: string;
	depth: number;
	matches: Set<string>;
	query: string;
	selected: string;
	onSelect: (path: string) => void;
}> = ({ name, isIndex = false, value, path, depth, matches, query, selected, onSelect }) => {
	const { t } = useTranslation();
	const [isOpen, setIsOpen] = useState<boolean | null>(null);
	const [shown, setShown] = useState(CHILD_LIMIT);
	const hasChildren = isBranch(value);
	const isArray = Array.isArray(value);
	const entries = hasChildren ? Object.entries(value) : [];
	const isExpanded = isOpen ?? (query ? matches.has(path) : depth < 2);
	const color = typeof value === "string" ? viewerStyles["json--string"] : typeof value === "number" ? viewerStyles["json--number"] : viewerStyles["json--keyword"];
	const isHit = !!query && matches.has(path) && (name ?? "").toLowerCase().includes(query.toLowerCase());

	return (
		<>
			<button
				type="button"
				aria-expanded={hasChildren ? isExpanded : undefined}
				className={clsx(
					viewerStyles.json__row,
					{
						[viewerStyles["json__row--selected"]]: selected === path
					}
				)}
				style={{ paddingLeft: depth * 18 + 6 }}
				onClick={() => {
					onSelect(path);
					if (hasChildren) setIsOpen(!isExpanded);
				}}
			>
				<span className={viewerStyles.json__arrow}>{hasChildren ? (isExpanded ? "▾" : "▸") : ""}</span>
				{name !== null && (
					<span className={clsx(
						viewerStyles["json--key"],
						{
							[viewerStyles["json--hit"]]: isHit
						}
					)}>
						{isIndex ? name : JSON.stringify(name)}:
					</span>
				)}
				{hasChildren ? (
					<span className={viewerStyles["json--muted"]}>
						{isArray ? "[" : "{"}{isExpanded ? "" : "…"}{isExpanded ? "" : (isArray ? "]" : "}")} {t(isArray ? "files.viewer.json.items" : "files.viewer.json.keys", { count: entries.length })}
					</span>
				) : (
					<span className={clsx(
						color,
						{
							[viewerStyles["json--hit"]]: !!query && String(value).toLowerCase().includes(query.toLowerCase())
						}
					)}>
						{typeof value === "string" ? JSON.stringify(value) : String(value)}
					</span>
				)}
			</button>
			{hasChildren && isExpanded && entries.slice(0, shown).map(([key, child]) => (
				<Node
					key={key}
					name={key}
					isIndex={isArray}
					value={child}
					path={childPath(path, key, isArray)}
					depth={depth + 1}
					matches={matches}
					query={query}
					selected={selected}
					onSelect={onSelect}
				/>
			))}
			{hasChildren && isExpanded && entries.length > shown && (
				<button
					type="button"
					className={viewerStyles.json__more}
					style={{ paddingLeft: (depth + 1) * 18 + 24 }}
					onClick={() => setShown(current => current + CHILD_LIMIT)}
				>
					{t("files.viewer.json.more", { count: entries.length - shown })}
				</button>
			)}
		</>
	);
}

Node.displayName = "Viewer.JsonNode";

export const JsonViewer: React.FC<ViewerProps> = ({ url, entry }) => {
	const { t } = useTranslation();
	const loaded = useText(url);
	const [mode, setMode] = useState<"tree" | "text">("tree");
	const [query, setQuery] = useState("");
	const [selected, setSelected] = useState("$");
	const parsed = useMemo(() => {
		if (loaded.status !== "ready") return null;
		try {
			return { value: parse(loaded.text, entry.name), error: null }
		} catch (caught) {
			return { value: null, error: caught instanceof Error ? caught.message : String(caught) }
		}
	}, [loaded, entry.name]);
	const matches = useMemo(() => (parsed && !parsed.error ? matchesOf(parsed.value, query.trim()) : new Set<string>()), [parsed, query]);

	if (loaded.status === "loading") return <ViewerLoading />;
	if (loaded.status === "failed" || !parsed) return <ViewerMessage text={t("files.viewer.failed")} />;
	const isTree = mode === "tree" && !parsed.error;

	return (
		<>
			<ViewerTools>
				{isTree && (
					<input
						type="search"
						value={query}
						placeholder={t("files.viewer.json.search")}
						aria-label={t("files.viewer.json.search")}
						className={viewerStyles.search}
						onChange={event => setQuery(event.target.value)}
					/>
				)}
				{!parsed.error && (
					<Segmented
						label={t("files.viewer.mode")}
						value={mode}
						options={[{ value: "tree", label: t("files.viewer.json.tree") }, { value: "text", label: t("files.viewer.text.source") }]}
						onChange={setMode}
					/>
				)}
			</ViewerTools>
			{parsed.error && <ViewerHint>{t("files.viewer.json.invalid", { error: parsed.error })}</ViewerHint>}
			{isTree ? (
				<>
					<ViewerHint>
						<span className={viewerStyles.mono}>{selected}</span>
						<ViewerSeparator />
						<ViewerTool
							icon={CopyIcon}
							label={t("files.viewer.json.copy-path")}
							onClick={() => copyText(selected)}
						/>
					</ViewerHint>
					<div className={clsx(
						viewerStyles.scroll,
						viewerStyles.json
					)}>
						<Node
							name={null}
							value={parsed.value}
							path="$"
							depth={0}
							matches={matches}
							query={query.trim()}
							selected={selected}
							onSelect={setSelected}
						/>
					</div>
				</>
			) : (
				<CodeText
					name={entry.name}
					path={entry.path}
					text={loaded.text}
					sizeBytes={entry.sizeBytes}
					hasTools={false}
				/>
			)}
		</>
	);
}

JsonViewer.displayName = "Viewer.Json";