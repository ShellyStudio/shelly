import clsx from "clsx";
import React from "react";
import { useTranslation } from "react-i18next";
import projectsStyles from "../projects.module.scss";
import { MapChanges, MapNode, ProjectMap } from "@/interfaces/project-map.interface";
import { rowsOf } from "@/utils/map/map-changes.util";

const SIGNS = { added: "+", removed: "−", changed: "~" }

export const MapChangesList: React.FC<{ map: ProjectMap; changes: MapChanges; onOpen?: (file: string, line: number) => void }> = ({ map, changes, onOpen }) => {
	const { t } = useTranslation();
	const nameOf = (node: MapNode | null): string => {
		if (!node) return "…";
		if (node.kind === "site" || node.kind === "edge" || node.kind === "notify" || node.kind === "computer" || node.kind === "gpu" || node.kind === "torrent") return t(`projects.map.kinds.${node.kind}`);
		return node.label;
	}

	return (
		<ul className={projectsStyles.map__changes}>
			{rowsOf(map, changes).map(row => {
				const target = row.mark !== "removed" && row.from?.file ? row.from : null;
				const text = row.edge
					? (
						<>
							<code>{nameOf(row.from)}</code>
							{` ${t(`projects.map.changes.verbs.${row.edge.kind}`)} `}
							<code>{nameOf(row.to)}</code>
						</>
					)
					: (
						<>
							{`${t(`projects.map.kinds.${row.from?.kind ?? "endpoint"}`)} `}
							<code>{nameOf(row.from)}</code>
						</>
					);
				const content = (
					<>
						<span className={clsx(
							projectsStyles.map__changes_sign,
							projectsStyles[`map__changes_sign--${row.mark}`]
						)}>
							{SIGNS[row.mark]}
						</span>
						<span className={projectsStyles.map__changes_text}>{text}</span>
						{row.labels.length > 0 && <span className={projectsStyles.map__changes_labels}>{row.labels.join(" · ")}</span>}
					</>
				);
				return (
					<li key={row.key}>
						{target && onOpen ? (
							<button
								type="button"
								className={projectsStyles.map__changes_row}
								onClick={() => onOpen(target.file as string, target.line ?? 1)}
							>
								{content}
							</button>
						) : (
							<span className={projectsStyles.map__changes_row}>{content}</span>
						)}
					</li>
				);
			})}
		</ul>
	);
}