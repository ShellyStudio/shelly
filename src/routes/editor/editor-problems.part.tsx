import clsx from "clsx";
import React, { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import editorStyles from "./editor.module.scss";
import { ArrowDown2Icon } from "@/assets/icons/iconly/bold";
import { DropdownMenuHandle } from "@/interfaces/base-widgets.interface";
import { TypeProblem } from "@/interfaces/typescript.interface";
import { fileIconOf } from "@/utils/files/file-icon.util";
import { DropdownMenuWidget } from "@/widget";

const PROBLEM_LIMIT = 1000;

type ProblemTarget = { kind: "problem"; problem: TypeProblem } | { kind: "file"; path: string }

const lineOf = (problem: TypeProblem): string => `${problem.path}:${problem.line}:${problem.column} - ${problem.severity} TS${problem.code}: ${problem.message}`;

const copy = (text: string) => void navigator.clipboard.writeText(text).catch(() => undefined);

const Message: React.FC<{ text: string }> = ({ text }) => (
	<>
		{text.split(/'([^'\n]+)'/).map((part, index) => (index % 2 === 1 ? <code key={index}>{part}</code> : part))}
	</>
);

Message.displayName = "Editor.ProblemMessage";

const Group: React.FC<{
	path: string;
	problems: TypeProblem[];
	onOpen: (path: string, line: number) => void;
	onMenu: (event: React.MouseEvent, target: ProblemTarget) => void;
}> = ({ path, problems, onOpen, onMenu }) => {
	const { t } = useTranslation();
	const [isOpen, setIsOpen] = useState(true);
	const Icon = fileIconOf(path, "file");
	const slash = path.lastIndexOf("/");

	return (
		<li className={editorStyles.problems__group}>
			<button
				type="button"
				aria-expanded={isOpen}
				className={editorStyles.problems__file}
				onClick={() => setIsOpen(current => !current)}
				onContextMenu={event => onMenu(event, { kind: "file", path })}
			>
				<ArrowDown2Icon
					size={14}
					className={clsx(
						editorStyles.problems__chevron,
						{
							[editorStyles["problems__chevron--closed"]]: !isOpen
						}
					)}
				/>
				<Icon
					size={16}
					className={editorStyles.file__icon}
				/>
				<span className={editorStyles.problems__name}>{path.slice(slash + 1)}</span>
				{slash > 0 && <span className={editorStyles.problems__folder}>{path.slice(0, slash)}</span>}
				<span className={editorStyles.problems__count}>{t("editor.type-problems.file", { count: problems.length })}</span>
			</button>
			{isOpen && (
				<ul className={editorStyles.problems__rows}>
					{problems.map(problem => (
						<li key={`${problem.line}:${problem.column}:${problem.code}:${problem.message}`}>
							<button
								type="button"
								aria-label={`${t(`editor.type-problems.${problem.severity}`)}: ${problem.message}`}
								className={clsx(
									editorStyles.problem,
									editorStyles[`problem--${problem.severity}`]
								)}
								onClick={() => onOpen(problem.path, problem.line)}
								onContextMenu={event => onMenu(event, { kind: "problem", problem })}
							>
								<span
									aria-hidden
									className={editorStyles.problem__mark}
								>
									{problem.severity === "info" ? "i" : "!"}
								</span>
								<span className={editorStyles.problem__text}>
									<Message text={problem.message.split("\n")[0]} />
								</span>
								<span className={editorStyles.problem__code}>TS{problem.code}</span>
								<span className={editorStyles.problem__place}>{problem.line}:{problem.column}</span>
							</button>
						</li>
					))}
				</ul>
			)}
		</li>
	);
}

Group.displayName = "Editor.ProblemGroup";

export const EditorProblems: React.FC<{ problems: TypeProblem[]; onOpen: (path: string, line: number) => void }> = ({ problems, onOpen }) => {
	const { t } = useTranslation();
	const menuRef = useRef<DropdownMenuHandle>(null);
	const [target, setTarget] = useState<ProblemTarget | null>(null);
	const groups = [...problems.reduce((found, problem) => found.set(problem.path, [...(found.get(problem.path) ?? []), problem]), new Map<string, TypeProblem[]>())];

	if (problems.length === 0) {
		return (
			<div className={editorStyles.problems__empty}>
				<span
					aria-hidden
					className={editorStyles.problems__ok}
				/>
				{t("editor.type-problems.empty")}
			</div>
		);
	}

	const openMenu = (event: React.MouseEvent, opened: ProblemTarget) => {
		event.preventDefault();
		event.stopPropagation();
		flushSync(() => setTarget(opened));
		menuRef.current?.openAt(event.clientX, event.clientY);
	}

	const copyAll = { label: t("editor.type-problems.copy-all"), onClick: () => copy(problems.map(lineOf).join("\n")) }

	return (
		<div
			className={editorStyles.problems}
			onContextMenu={event => openMenu(event, { kind: "file", path: "" })}
		>
			<ul className={editorStyles.problems__groups}>
				{groups.map(([path, own]) => (
					<Group
						key={path}
						path={path}
						problems={own}
						onOpen={onOpen}
						onMenu={openMenu}
					/>
				))}
			</ul>
			{problems.length >= PROBLEM_LIMIT && <span className={editorStyles.problems__limit}>{t("editor.type-problems.limit", { count: PROBLEM_LIMIT })}</span>}
			<DropdownMenuWidget
				ref={menuRef}
				label={t("editor.type-problems.menu")}
				items={target?.kind === "problem" ? [
					{ label: t("editor.type-problems.copy"), onClick: () => copy(lineOf(target.problem)) },
					{ label: t("editor.type-problems.copy-message"), onClick: () => copy(target.problem.message) },
					{ divider: true },
					copyAll
				] : target?.kind === "file" && target.path ? [
					{ label: t("editor.type-problems.copy-file"), onClick: () => copy(problems.filter(problem => problem.path === target.path).map(lineOf).join("\n")) },
					{ divider: true },
					copyAll
				] : [copyAll]}
			/>
		</div>
	);
}

EditorProblems.displayName = "Editor.Problems";