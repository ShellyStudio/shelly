import clsx from "clsx";
import { AnimatePresence, motion } from "framer-motion";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { LoupeIcon } from "@/assets/icons/custom";
import editorStyles from "./editor.module.scss";
import { FIND_FILE_SHORTCUT, FIND_TEXT_SHORTCUT } from "@/constants/shortcut.constant";
import { useEscapeToClose } from "@/hooks/base-widget/escape-layer.use";
import { ProjectFile } from "@/interfaces/projects.interface";
import { fileIconOf } from "@/utils/files/file-icon.util";

export type FinderMode = "files" | "text";

interface FileHit {
	path: string;
	marks: number[];
	score: number;
}

interface TextHit {
	path: string;
	line: number;
	text: string;
	from: number;
	to: number;
}

const FILE_LIMIT = 60;
const TEXT_LIMIT = 300;
const SNIPPET_BEFORE = 40;
const SNIPPET_LENGTH = 160;

const fuzzy = (path: string, query: string): FileHit | null => {
	const lower = path.toLowerCase();
	const needle = query.toLowerCase().replace(/\s+/g, "");
	const nameStart = path.lastIndexOf("/") + 1;
	const inName = lower.indexOf(needle, nameStart);
	const anywhere = inName === -1 ? lower.lastIndexOf(needle) : inName;
	if (needle && anywhere !== -1) {
		const marks = Array.from({ length: needle.length }, (_, index) => anywhere + index);
		return { path, marks, score: (inName === -1 ? 50 : 100) + (anywhere === nameStart ? 20 : 0) - path.length * 0.01 }
	}
	const marks: number[] = [];
	let score = 0;
	let from = 0;
	for (const char of needle) {
		const found = lower.indexOf(char, from);
		if (found === -1) return null;
		score += found === from ? 3 : 1;
		if (found >= nameStart) score += 2;
		if (found === nameStart || "/._-".includes(path[found - 1] ?? "")) score += 2;
		marks.push(found);
		from = found + 1;
	}
	return { path, marks, score: score - path.length * 0.01 }
}

const textHits = (files: ProjectFile[], query: string): TextHit[] => {
	const needle = query.toLowerCase();
	const hits: TextHit[] = [];
	for (const file of files) {
		const lines = file.content.split("\n");
		for (let index = 0; index < lines.length && hits.length < TEXT_LIMIT; index++) {
			const at = lines[index].toLowerCase().indexOf(needle);
			if (at === -1) continue;
			const start = Math.max(0, at - SNIPPET_BEFORE);
			const text = lines[index].slice(start, start + SNIPPET_LENGTH);
			const shift = text.length - text.trimStart().length;
			hits.push({ path: file.path, line: index + 1, text: text.trim(), from: at - start - shift, to: at - start - shift + needle.length });
		}
	}
	return hits;
}

const Marked: React.FC<{ text: string; marks: number[]; offset: number }> = ({ text, marks, offset }) => (
	<>
		{[...text].map((char, index) => (marks.includes(index + offset) ? <mark key={index}>{char}</mark> : char))}
	</>
);

Marked.displayName = "Editor.FinderMarked";

const Icon: React.FC<{ path: string }> = ({ path }) => {
	const FileIcon = fileIconOf(path, "file");

	return (
		<FileIcon
			size={16}
			className={editorStyles.file__icon}
		/>
	);
}

Icon.displayName = "Editor.FinderIcon";

export const EditorFinder: React.FC<{
	isOpen: boolean;
	mode: FinderMode;
	files: ProjectFile[];
	recent: string[];
	onModeChange: (mode: FinderMode) => void;
	onClose: () => void;
	onOpen: (path: string, line: number | null) => void;
}> = ({ isOpen, mode, files, recent, onModeChange, onClose, onOpen }) => {
	const { t } = useTranslation();
	const [query, setQuery] = useState("");
	const [selected, setSelected] = useState(0);
	const inputRef = useRef<HTMLInputElement>(null);
	const listRef = useRef<HTMLDivElement>(null);

	useEscapeToClose(isOpen, onClose, "overlay");

	useEffect(() => {
		if (!isOpen) return;
		setQuery("");
		setSelected(0);
		const frame = requestAnimationFrame(() => inputRef.current?.focus());
		return () => cancelAnimationFrame(frame);
	}, [isOpen, mode]);

	const fileResults = useMemo((): FileHit[] => {
		if (mode !== "files") return [];
		if (!query.trim()) {
			const ordered = [...recent.filter(path => files.some(file => file.path === path)).reverse(), ...files.map(file => file.path).filter(path => !recent.includes(path))];
			return ordered.slice(0, FILE_LIMIT).map(path => ({ path, marks: [], score: 0 }));
		}
		return files.map(file => fuzzy(file.path, query)).filter((hit): hit is FileHit => !!hit).sort((left, right) => right.score - left.score).slice(0, FILE_LIMIT);
	}, [mode, query, files, recent]);

	const textResults = useMemo((): TextHit[] => (mode === "text" && query.trim().length >= 2 ? textHits(files.filter(file => !file.encoding), query) : []), [mode, query, files]);
	const count = mode === "files" ? fileResults.length : textResults.length;

	useEffect(() => {
		listRef.current?.querySelector<HTMLElement>("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
	}, [selected]);

	const choose = (index: number) => {
		if (mode === "files") {
			const hit = fileResults[index];
			if (hit) onOpen(hit.path, null);
			return;
		}
		const hit = textResults[index];
		if (hit) onOpen(hit.path, hit.line);
	}

	const grouped = textResults.reduce<{ path: string; hits: { hit: TextHit; index: number }[] }[]>((groups, hit, index) => {
		const last = groups[groups.length - 1];
		if (last?.path === hit.path) last.hits.push({ hit, index });
		else groups.push({ path: hit.path, hits: [{ hit, index }] });
		return groups;
	}, []);

	const hint = mode === "text" && query.trim().length < 2 ? t("editor.finder.type-more") : count === 0 ? t("editor.finder.nothing") : null;

	return createPortal(
		<AnimatePresence>
			{isOpen && (
				<motion.div
					className={editorStyles.finder}
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					exit={{ opacity: 0 }}
					transition={{ duration: 0.15, ease: "easeOut" }}
					onMouseDown={event => {
						if (event.target === event.currentTarget) onClose();
					}}
				>
					<motion.div
						role="dialog"
						aria-modal
						aria-label={t(`editor.finder.${mode}`)}
						className={editorStyles.finder__card}
						initial={{ opacity: 0, y: -8, scale: 0.98 }}
						animate={{ opacity: 1, y: 0, scale: 1 }}
						exit={{ opacity: 0, y: -8, scale: 0.98 }}
						transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
					>
						<div className={editorStyles.finder__modes}>
							{(["files", "text"] as const).map(item => (
								<button
									key={item}
									type="button"
									aria-pressed={mode === item}
									className={clsx(
										editorStyles.finder__mode,
										{
											[editorStyles["finder__mode--active"]]: mode === item
										}
									)}
									onClick={() => onModeChange(item)}
								>
									{t(`editor.finder.${item}`)}
									<kbd>{item === "files" ? FIND_FILE_SHORTCUT : FIND_TEXT_SHORTCUT}</kbd>
								</button>
							))}
						</div>
						<label className={editorStyles.finder__field}>
							<LoupeIcon size={16} />
							<input
								ref={inputRef}
								type="text"
								spellCheck={false}
								autoComplete="off"
								aria-label={t(`editor.finder.${mode}-placeholder`)}
								placeholder={t(`editor.finder.${mode}-placeholder`)}
								value={query}
								onChange={event => {
									setQuery(event.target.value);
									setSelected(0);
								}}
								onKeyDown={event => {
									if (event.key === "ArrowDown" || event.key === "ArrowUp") {
										event.preventDefault();
										if (count > 0) setSelected(current => (current + (event.key === "ArrowDown" ? 1 : count - 1)) % count);
									}
									if (event.key === "Enter") {
										event.preventDefault();
										choose(selected);
									}
								}}
							/>
							{mode === "text" && textResults.length > 0 && (
								<span className={editorStyles.finder__count}>
									{t("editor.finder.found", { count: textResults.length, files: grouped.length })}
								</span>
							)}
						</label>
						<div
							ref={listRef}
							role="listbox"
							className={editorStyles.finder__list}
						>
							{hint && <p className={editorStyles.finder__hint}>{hint}</p>}
							{mode === "files" && fileResults.map((hit, index) => {
								const nameStart = hit.path.lastIndexOf("/") + 1;
								return (
									<button
										key={hit.path}
										type="button"
										role="option"
										aria-selected={index === selected}
										tabIndex={-1}
										className={editorStyles.finder__item}
										onMouseMove={() => setSelected(index)}
										onClick={() => choose(index)}
									>
										<Icon path={hit.path} />
										<span className={editorStyles.finder__name}>
											<Marked
												text={hit.path.slice(nameStart)}
												marks={hit.marks}
												offset={nameStart}
											/>
										</span>
										{nameStart > 0 && (
											<span className={editorStyles.finder__folder}>
												<Marked
													text={hit.path.slice(0, nameStart - 1)}
													marks={hit.marks}
													offset={0}
												/>
											</span>
										)}
									</button>
								);
							})}
							{mode === "text" && grouped.map(group => (
								<div
									key={group.path}
									className={editorStyles.finder__group}
								>
									<div className={editorStyles.finder__file}>
										<Icon path={group.path} />
										<span>{group.path}</span>
										<span className={editorStyles.finder__matches}>{group.hits.length}</span>
									</div>
									{group.hits.map(({ hit, index }) => (
										<button
											key={`${hit.path}:${hit.line}`}
											type="button"
											role="option"
											aria-selected={index === selected}
											tabIndex={-1}
											className={clsx(
												editorStyles.finder__item,
												editorStyles["finder__item--line"]
											)}
											onMouseMove={() => setSelected(index)}
											onClick={() => choose(index)}
										>
											<span className={editorStyles.finder__line}>{hit.line}</span>
											<span className={editorStyles.finder__snippet}>
												{hit.text.slice(0, Math.max(0, hit.from))}
												<mark>{hit.text.slice(Math.max(0, hit.from), hit.to)}</mark>
												{hit.text.slice(hit.to)}
											</span>
										</button>
									))}
								</div>
							))}
						</div>
					</motion.div>
				</motion.div>
			)}
		</AnimatePresence>,
		document.body
	);
}