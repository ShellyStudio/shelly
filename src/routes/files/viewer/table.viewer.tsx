import clsx from "clsx";
import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import viewerStyles from "./viewer.module.scss";
import { CodeText, Segmented, useText } from "./text.viewer";
import { ViewerHint, ViewerLoading, ViewerMessage, ViewerProps, ViewerTools } from "./viewer.shared";
import { extensionOf } from "@/utils/files/file-preview.util";

const ROW_LIMIT = 2000;
const DELIMITERS = [",", ";", "\t", "|"];

const delimiterOf = (text: string, name: string): string => {
	if (extensionOf(name) === "tsv") return "\t";
	const sample = text.split("\n").slice(0, 5).join("\n");
	return DELIMITERS.map(delimiter => ({ delimiter, count: sample.split(delimiter).length })).sort((first, second) => second.count - first.count)[0].delimiter;
}

export const parseTable = (text: string, delimiter: string, limit: number): { rows: string[][]; isCut: boolean } => {
	const rows: string[][] = [];
	let row: string[] = [];
	let cell = "";
	let isQuoted = false;
	for (let index = 0; index < text.length; index++) {
		const char = text[index];
		if (isQuoted) {
			if (char === "\"" && text[index + 1] === "\"") {
				cell += "\"";
				index++;
			} else if (char === "\"") isQuoted = false;
			else cell += char;
			continue;
		}
		if (char === "\"" && cell === "") isQuoted = true;
		else if (char === delimiter) {
			row.push(cell);
			cell = "";
		} else if (char === "\n" || char === "\r") {
			if (char === "\r" && text[index + 1] === "\n") index++;
			row.push(cell);
			rows.push(row);
			row = [];
			cell = "";
			if (rows.length > limit) return { rows, isCut: true }
		} else cell += char;
	}
	if (cell !== "" || row.length > 0) {
		row.push(cell);
		rows.push(row);
	}
	return { rows, isCut: false }
}

const numberOf = (cell: string): number | null => {
	const cleaned = cell.replace(/[\s ]/g, "").replace(",", ".");
	return cleaned !== "" && /^-?\d*\.?\d+(e-?\d+)?$/i.test(cleaned) ? Number(cleaned) : null;
}

const DELIMITER_NAMES: Record<string, string> = { ",": ",", ";": ";", "\t": "Tab", "|": "|" }

export const TableViewer: React.FC<ViewerProps> = ({ url, entry }) => {
	const { t, i18n } = useTranslation();
	const loaded = useText(url);
	const [mode, setMode] = useState<"table" | "text">("table");
	const [sort, setSort] = useState<{ column: number; isDescending: boolean } | null>(null);
	const table = useMemo(() => {
		if (loaded.status !== "ready") return null;
		const delimiter = delimiterOf(loaded.text, entry.name);
		const { rows, isCut } = parseTable(loaded.text, delimiter, ROW_LIMIT);
		const [head = [], ...body] = rows;
		const width = Math.max(head.length, ...body.slice(0, 200).map(row => row.length));
		const numeric = Array.from({ length: width }, (_, column) => {
			const values = body.slice(0, 200).map(row => row[column] ?? "").filter(Boolean);
			return values.length > 0 && values.filter(value => numberOf(value) !== null).length / values.length >= 0.8;
		});
		return { delimiter, head, body, width, numeric, isCut }
	}, [loaded, entry.name]);
	const sorted = useMemo(() => {
		if (!table || !sort) return table?.body ?? [];
		const collator = new Intl.Collator(i18n.language, { numeric: true });
		const direction = sort.isDescending ? -1 : 1;
		return [...table.body].sort((first, second) => {
			const left = first[sort.column] ?? "";
			const right = second[sort.column] ?? "";
			const leftNumber = numberOf(left);
			const rightNumber = numberOf(right);
			if (table.numeric[sort.column] && leftNumber !== null && rightNumber !== null) return (leftNumber - rightNumber) * direction;
			return collator.compare(left, right) * direction;
		});
	}, [table, sort, i18n.language]);

	if (loaded.status === "loading") return <ViewerLoading />;
	if (loaded.status === "failed" || !table) return <ViewerMessage text={t("files.viewer.failed")} />;

	return (
		<>
			<ViewerTools>
				<Segmented
					label={t("files.viewer.mode")}
					value={mode}
					options={[{ value: "table", label: t("files.viewer.table.table") }, { value: "text", label: t("files.viewer.text.source") }]}
					onChange={setMode}
				/>
			</ViewerTools>
			{mode === "table" ? (
				<>
					<ViewerHint>
						{[
							t(table.isCut ? "files.viewer.table.rows-cut" : "files.viewer.table.rows", { count: table.body.length }),
							t("files.viewer.table.columns", { count: table.width }),
							t("files.viewer.table.delimiter", { delimiter: DELIMITER_NAMES[table.delimiter] })
						].join(" · ")}
					</ViewerHint>
					<div className={viewerStyles.scroll}>
						<table className={viewerStyles.table}>
							<thead>
								<tr>
									<th aria-hidden />
									{Array.from({ length: table.width }, (_, column) => (
										<th
											key={column}
											aria-sort={sort?.column === column ? (sort.isDescending ? "descending" : "ascending") : undefined}
											className={clsx(
												{
													[viewerStyles["table--number"]]: table.numeric[column]
												}
											)}
										>
											<button
												type="button"
												onClick={() => setSort(current => (current?.column === column ? (current.isDescending ? null : { column, isDescending: true }) : { column, isDescending: false }))}
											>
												{table.head[column] ?? ""}
												{sort?.column === column && (sort.isDescending ? " ↓" : " ↑")}
											</button>
										</th>
									))}
								</tr>
							</thead>
							<tbody>
								{sorted.map((row, index) => (
									<tr key={index}>
										<td className={viewerStyles.table__index}>{index + 1}</td>
										{Array.from({ length: table.width }, (_, column) => (
											<td
												key={column}
												className={clsx(
													{
														[viewerStyles["table--number"]]: table.numeric[column]
													}
												)}
											>
												{row[column] ?? ""}
											</td>
										))}
									</tr>
								))}
							</tbody>
						</table>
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

TableViewer.displayName = "Viewer.Table";