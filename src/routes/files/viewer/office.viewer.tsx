import clsx from "clsx";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { WorkBook } from "xlsx";
import viewerStyles from "./viewer.module.scss";
import { fetchBytes, ViewerHint, ViewerLoading, ViewerMessage, ViewerProps, ViewerTool, ViewerTools, ViewerTooBigError } from "./viewer.shared";
import { ZoomInIcon, ZoomOutIcon } from "./viewer-icons";
import { DOCUMENT_PREVIEW_BYTES } from "@/utils/files/file-preview.util";

const ROW_LIMIT = 1000;
const COLUMN_LIMIT = 60;

type Failure = "failed" | "too-big" | null

const failureOf = (caught: unknown): Failure => (caught instanceof ViewerTooBigError ? "too-big" : "failed");

export const openLink = (event: React.MouseEvent) => {
	const link = (event.target as HTMLElement).closest("a");
	if (!link) return;
	event.preventDefault();
	const href = link.getAttribute("href") ?? "";
	if (/^https?:\/\//i.test(href)) window.open(href, "_blank", "noopener");
}

export const DocxViewer: React.FC<ViewerProps> = ({ url, entry }) => {
	const { t } = useTranslation();
	const bodyRef = useRef<HTMLDivElement>(null);
	const styleRef = useRef<HTMLDivElement>(null);
	const [status, setStatus] = useState<"loading" | "ready">("loading");
	const [error, setError] = useState<Failure>(null);
	const [zoom, setZoom] = useState(1);
	const [pages, setPages] = useState(0);

	useEffect(() => {
		let isActive = true;
		void (async () => {
			try {
				const bytes = await fetchBytes(url, entry.sizeBytes, DOCUMENT_PREVIEW_BYTES);
				const { renderAsync } = await import("docx-preview");
				const body = bodyRef.current;
				const styles = styleRef.current;
				if (!isActive || !body || !styles) return;
				await renderAsync(new Blob([bytes]), body, styles, { className: "docx", inWrapper: true, breakPages: true, renderHeaders: true, renderFooters: true, useBase64URL: true, experimental: false });
				if (!isActive) return;
				setPages(body.querySelectorAll("section.docx").length);
				setStatus("ready");
			} catch (caught) {
				if (isActive) setError(failureOf(caught));
			}
		})();
		return () => {
			isActive = false;
		}
	}, [url, entry.sizeBytes]);

	if (error) return <ViewerMessage text={t(error === "too-big" ? "files.viewer.too-big" : "files.viewer.office.failed")} />;

	return (
		<>
			<ViewerTools>
				<ViewerTool
					icon={ZoomOutIcon}
					label={t("files.viewer.zoom-out")}
					onClick={() => setZoom(current => Math.max(0.5, Math.round((current - 0.1) * 10) / 10))}
				/>
				<button
					type="button"
					className={viewerStyles.zoom}
					onClick={() => setZoom(1)}
				>
					{Math.round(zoom * 100)}%
				</button>
				<ViewerTool
					icon={ZoomInIcon}
					label={t("files.viewer.zoom-in")}
					onClick={() => setZoom(current => Math.min(2.5, Math.round((current + 0.1) * 10) / 10))}
				/>
			</ViewerTools>
			{pages > 0 && <ViewerHint>{t("files.viewer.office.pages", { count: pages })}</ViewerHint>}
			{status === "loading" && <ViewerLoading />}
			<div
				className={clsx(
					viewerStyles.scroll,
					viewerStyles.paper
				)}
				hidden={status === "loading"}
				onClick={openLink}
			>
				<div ref={styleRef} />
				<div
					ref={bodyRef}
					className={viewerStyles.docx}
					style={{ zoom }}
				/>
			</div>
		</>
	);
}

DocxViewer.displayName = "Viewer.Docx";

export const SheetViewer: React.FC<ViewerProps> = ({ url, entry }) => {
	const { t } = useTranslation();
	const [book, setBook] = useState<{ workbook: WorkBook; utils: typeof import("xlsx").utils } | null>(null);
	const [error, setError] = useState<Failure>(null);
	const [sheetName, setSheetName] = useState("");
	const [picked, setPicked] = useState({ row: 0, column: 0 });

	useEffect(() => {
		let isActive = true;
		void (async () => {
			try {
				const bytes = await fetchBytes(url, entry.sizeBytes, DOCUMENT_PREVIEW_BYTES);
				const XLSX = await import("xlsx");
				const workbook = XLSX.read(bytes, { type: "array", cellFormula: true, cellDates: true, sheetRows: ROW_LIMIT + 1 });
				if (!isActive) return;
				setBook({ workbook, utils: XLSX.utils });
				setSheetName(workbook.SheetNames[0] ?? "");
			} catch (caught) {
				if (isActive) setError(failureOf(caught));
			}
		})();
		return () => {
			isActive = false;
		}
	}, [url, entry.sizeBytes]);

	const grid = useMemo(() => {
		const sheet = book?.workbook.Sheets[sheetName];
		if (!book || !sheet?.["!ref"]) return null;
		const range = book.utils.decode_range(sheet["!ref"]);
		const rows = Math.min(range.e.r + 1, ROW_LIMIT);
		const columns = Math.min(range.e.c + 1, COLUMN_LIMIT);
		return { sheet, rows, columns, isCut: range.e.r + 1 > ROW_LIMIT || range.e.c + 1 > COLUMN_LIMIT }
	}, [book, sheetName]);

	if (error) return <ViewerMessage text={t(error === "too-big" ? "files.viewer.too-big" : "files.viewer.office.failed")} />;
	if (!book) return <ViewerLoading />;
	const address = book.utils.encode_cell({ r: picked.row, c: picked.column });
	const pickedCell = grid?.sheet[address];
	const formula = pickedCell?.f ? `=${pickedCell.f}` : pickedCell ? String(pickedCell.w ?? pickedCell.v ?? "") : "";

	return (
		<>
			<ViewerHint>{t(grid?.isCut ? "files.viewer.office.sheet-cut" : "files.viewer.office.sheets", { count: book.workbook.SheetNames.length, rows: ROW_LIMIT, columns: COLUMN_LIMIT })}</ViewerHint>
			<div className={viewerStyles.sheet}>
				<div className={viewerStyles.sheet__formula}>
					<span className={viewerStyles.sheet__address}>{address}</span>
					<span className={viewerStyles.sheet__fx}>fx</span>
					<span className={viewerStyles.mono}>{formula}</span>
				</div>
				<div className={viewerStyles.scroll}>
					{grid ? (
						<table className={viewerStyles.sheet__grid}>
							<thead>
								<tr>
									<th />
									{Array.from({ length: grid.columns }, (_, column) => <th key={column}>{book.utils.encode_col(column)}</th>)}
								</tr>
							</thead>
							<tbody>
								{Array.from({ length: grid.rows }, (_, row) => (
									<tr key={row}>
										<th>{row + 1}</th>
										{Array.from({ length: grid.columns }, (_, column) => {
											const cell = grid.sheet[book.utils.encode_cell({ r: row, c: column })];
											return (
												<td
													key={column}
													className={clsx(
														{
															[viewerStyles["sheet--number"]]: cell?.t === "n",
															[viewerStyles["sheet--picked"]]: picked.row === row && picked.column === column
														}
													)}
													onClick={() => setPicked({ row, column })}
												>
													{cell ? String(cell.w ?? cell.v ?? "") : ""}
												</td>
											);
										})}
									</tr>
								))}
							</tbody>
						</table>
					) : (
						<ViewerMessage text={t("files.viewer.office.empty-sheet")} />
					)}
				</div>
				{book.workbook.SheetNames.length > 1 && (
					<div className={viewerStyles.sheet__tabs}>
						{book.workbook.SheetNames.map(name => (
							<button
								key={name}
								type="button"
								aria-pressed={name === sheetName}
								onClick={() => {
									setSheetName(name);
									setPicked({ row: 0, column: 0 });
								}}
							>
								{name}
							</button>
						))}
					</div>
				)}
			</div>
		</>
	);
}

SheetViewer.displayName = "Viewer.Sheet";