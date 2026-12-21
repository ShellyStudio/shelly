import { MapEdge, MapNode, MapNodeKind, ProjectMap } from "@/interfaces/project-map.interface";
import { orderColumns } from "@/utils/map/map-order.util";

export const DATABASE_ID = "database";

export interface SchemaGroup {
	key: string;
	title: string | null;
	nodes: MapNode[];
}

export type GridCellKind = "module" | "data" | "outside";

export interface GridCell {
	key: string;
	kind: GridCellKind;
	title: string | null;
	nodes: MapNode[];
	data: MapNode[];
	column: number;
	row: number;
}

export interface SchemaGrid {
	columns: number;
	rows: number;
	cells: GridCell[];
	cellOf: (id: string) => GridCell | null;
}

export interface Schema {
	grid: SchemaGrid | null;
	interface: MapNode[];
	groups: SchemaGroup[];
	data: MapNode[];
	outside: MapNode[];
	edges: MapEdge[];
	rows: Record<string, string[]>;
	columnOf: (id: string) => number;
}

const DATA_KINDS = new Set<MapNodeKind>(["table", "store", "volume", "remote"]);
const OUTSIDE_KINDS = new Set<MapNodeKind>(["network", "notify", "device", "computer", "gpu", "project", "torrent"]);
const LOGIC_KINDS = new Set<MapNodeKind>(["endpoint", "job", "trigger"]);
const LOGIC_ORDER: MapNodeKind[] = ["endpoint", "job", "trigger"];

const logicOrder = (left: MapNode, right: MapNode): number => {
	if (left.isMissing !== right.isMissing) return left.isMissing ? 1 : -1;
	if (left.kind !== right.kind) return LOGIC_ORDER.indexOf(left.kind) - LOGIC_ORDER.indexOf(right.kind);
	const byFile = (left.file ?? "").localeCompare(right.file ?? "");
	return byFile !== 0 ? byFile : (left.line ?? 0) - (right.line ?? 0);
}

const mergedLabel = (labels: string[]): string | null => {
	const verbs = new Map<string, string[]>();
	const plain: string[] = [];
	for (const label of labels.flatMap(item => item.split(" · "))) {
		const match = /^([A-Z]+) (\w+)$/.exec(label);
		if (!match) {
			if (!plain.includes(label)) plain.push(label);
			continue;
		}
		const tables = verbs.get(match[1]) ?? [];
		if (!tables.includes(match[2])) tables.push(match[2]);
		verbs.set(match[1], tables);
	}
	const parts = [...[...verbs].map(([verb, tables]) => `${verb} ${tables.join(", ")}`), ...plain];
	return parts.length > 0 ? parts.join(" · ") : null;
}

const GRID_FROM = 4;
const GRID_ASPECT = 1.6;
const NODE_WIDTH = 260;
const DATA_WIDTH = 180;
const INNER_GAP = 150;
const NODE_HEIGHT = 70;
const CELL_PADDING = 60;
const CELL_GAP = 110;

const isPage = (node: MapNode): boolean => node.kind === "page" || node.kind === "widget" || node.kind === "edge" || node.kind === "site";

const pageRank = (node: MapNode): number => (node.kind === "site" ? 2 : node.kind === "edge" ? 1 : 0);

const mergedEdges = (edges: MapEdge[], idOf: (id: string) => string): MapEdge[] => {
	const merged = new Map<string, { edge: MapEdge; labels: string[] }>();
	for (const edge of edges) {
		const from = idOf(edge.from);
		const to = idOf(edge.to);
		const key = `${from}>${to}>${edge.kind}`;
		const known = merged.get(key) ?? { edge: { from, to, kind: edge.kind, label: null }, labels: [] }
		if (edge.label) known.labels.push(edge.label);
		merged.set(key, known);
	}
	return [...merged.values()].map(({ edge, labels }) => ({ ...edge, label: mergedLabel(labels) }));
}

export const gridColumnsOf = (sizes: { width: number; height: number }[]): number => {
	const count = sizes.length;
	let best = 1;
	let bestScore = Infinity;
	for (let columns = 1; columns <= count; columns++) {
		const rows = Math.ceil(count / columns);
		const widths = Array.from({ length: columns }, (_, column) => Math.max(0, ...sizes.filter((_, index) => index % columns === column).map(size => size.width)));
		const heights = Array.from({ length: rows }, (_, row) => Math.max(0, ...sizes.slice(row * columns, row * columns + columns).map(size => size.height)));
		const width = widths.reduce((sum, value) => sum + value, 0) + (columns - 1) * CELL_GAP;
		const height = heights.reduce((sum, value) => sum + value, 0) + (rows - 1) * CELL_GAP;
		const empty = columns * rows - count;
		const score = Math.abs(Math.log(width / height / GRID_ASPECT)) + empty * 0.08;
		if (score < bestScore) {
			bestScore = score;
			best = columns;
		}
	}
	return best;
}

export const placeCells = (count: number, columns: number, weights: number[][]): { column: number; row: number }[] => {
	const rows = Math.ceil(count / columns);
	const totals = weights.map(row => row.reduce((sum, value) => sum + value, 0));
	const places: ({ column: number; row: number } | null)[] = Array.from({ length: count }, () => null);
	const taken = new Set<string>();
	const centerColumn = (columns - 1) / 2;
	const centerRow = (rows - 1) / 2;
	const order: number[] = [];
	const left = new Set(Array.from({ length: count }, (_, index) => index));
	while (left.size > 0) {
		let pick = -1;
		let pickScore = -1;
		for (const index of left) {
			const linked = order.reduce((sum, placed) => sum + weights[index][placed], 0);
			const score = linked * 1000 + totals[index];
			if (score > pickScore) {
				pick = index;
				pickScore = score;
			}
		}
		left.delete(pick);
		order.push(pick);
		let best: { column: number; row: number } | null = null;
		let bestCost = Infinity;
		for (let row = 0; row < rows; row++) {
			for (let column = 0; column < columns; column++) {
				if (taken.has(`${column}:${row}`)) continue;
				let cost = (Math.abs(column - centerColumn) + Math.abs(row - centerRow)) * 0.01;
				for (const placed of order) {
					const at = places[placed];
					if (at) cost += weights[pick][placed] * (Math.abs(at.column - column) + Math.abs(at.row - row));
				}
				if (cost < bestCost) {
					bestCost = cost;
					best = { column, row }
				}
			}
		}
		const place = best ?? { column: 0, row: 0 }
		places[pick] = place;
		taken.add(`${place.column}:${place.row}`);
	}
	const usedColumns = [...new Set(places.map(place => place?.column ?? 0))].sort((a, b) => a - b);
	const usedRows = [...new Set(places.map(place => place?.row ?? 0))].sort((a, b) => a - b);
	return places.map(place => ({ column: usedColumns.indexOf(place?.column ?? 0), row: usedRows.indexOf(place?.row ?? 0) }));
}

const gridSchemaOf = (map: ProjectMap, groups: SchemaGroup[]): Schema => {
	const edges = mergedEdges(map.edges, id => id);
	const groupOf = new Map<string, string>();
	for (const group of groups) for (const node of group.nodes) groupOf.set(node.id, group.key);
	const users = new Map<string, Set<string>>();
	for (const edge of edges) {
		for (const [own, other] of [[edge.from, edge.to], [edge.to, edge.from]]) {
			const group = groupOf.get(other);
			if (!group || groupOf.has(own)) continue;
			users.set(own, new Set([...(users.get(own) ?? []), group]));
		}
	}
	const sideNodes = map.nodes.filter(node => DATA_KINDS.has(node.kind) || OUTSIDE_KINDS.has(node.kind));
	const owned = new Map<string, MapNode[]>();
	const sharedData: MapNode[] = [];
	const sharedOutside: MapNode[] = [];
	for (const node of sideNodes) {
		const by = users.get(node.id);
		if (by && by.size === 1) {
			const group = [...by][0];
			owned.set(group, [...(owned.get(group) ?? []), node]);
			groupOf.set(node.id, group);
		} else if (DATA_KINDS.has(node.kind)) sharedData.push(node);
		else sharedOutside.push(node);
	}
	const sideOrder = (left: MapNode, right: MapNode) => Number(left.kind !== "table") - Number(right.kind !== "table") || left.label.localeCompare(right.label);
	const cells: Omit<GridCell, "column" | "row">[] = [
		...groups.map(group => ({ key: group.key, kind: "module" as const, title: group.title, nodes: group.nodes, data: [...(owned.get(group.key) ?? [])].sort(sideOrder) })),
		...(sharedData.length > 0 ? [{ key: "data", kind: "data" as const, title: null, nodes: [], data: [...sharedData].sort(sideOrder) }] : []),
		...(sharedOutside.length > 0 ? [{ key: "outside", kind: "outside" as const, title: null, nodes: [], data: [...sharedOutside].sort(sideOrder) }] : [])
	];
	const cellIndex = new Map<string, number>();
	cells.forEach((cell, index) => {
		for (const node of [...cell.nodes, ...cell.data]) cellIndex.set(node.id, index);
	});
	const weights = cells.map(() => cells.map(() => 0));
	for (const edge of edges) {
		const from = cellIndex.get(edge.from);
		const to = cellIndex.get(edge.to);
		if (from === undefined || to === undefined || from === to) continue;
		weights[from][to] += 1;
		weights[to][from] += 1;
	}
	const sizes = cells.map(cell => ({
		width: (cell.nodes.length > 0 ? NODE_WIDTH : 0) + (cell.data.length > 0 ? DATA_WIDTH : 0) + (cell.nodes.length > 0 && cell.data.length > 0 ? INNER_GAP : 0) + 24,
		height: Math.max(cell.nodes.length, cell.data.length) * NODE_HEIGHT + CELL_PADDING
	}));
	const columns = gridColumnsOf(sizes);
	const places = placeCells(cells.length, columns, weights);
	const placed: GridCell[] = cells.map((cell, index) => ({ ...cell, ...places[index] }));
	const pages = map.nodes.filter(isPage);
	const pageColumn = (page: MapNode) => {
		const targets = edges.flatMap(edge => {
			const other = edge.from === page.id ? edge.to : edge.to === page.id ? edge.from : null;
			const index = other === null ? undefined : cellIndex.get(other);
			return index === undefined ? [] : [placed[index].column];
		});
		return targets.length === 0 ? Infinity : targets.reduce((sum, value) => sum + value, 0) / targets.length;
	}
	const pageOrder = pages.map((page, index) => ({ page, index, column: pageColumn(page) })).sort((left, right) => pageRank(left.page) - pageRank(right.page) || left.column - right.column || left.index - right.index).map(item => item.page);
	const byNode = new Map<string, GridCell>();
	for (const cell of placed) for (const node of [...cell.nodes, ...cell.data]) byNode.set(node.id, cell);
	return {
		grid: {
			columns: Math.max(...places.map(place => place.column), 0) + 1,
			rows: Math.max(...places.map(place => place.row), 0) + 1,
			cells: placed,
			cellOf: id => byNode.get(id) ?? null
		},
		interface: pageOrder,
		groups: [],
		data: [],
		outside: [],
		edges,
		rows: {},
		columnOf: id => (pages.some(page => page.id === id) ? 0 : 1)
	}
}

export const schemaOf = (map: ProjectMap): Schema => {
	const logicNodes = map.nodes.filter(node => LOGIC_KINDS.has(node.kind)).sort(logicOrder);
	const logicGroups: SchemaGroup[] = [];
	for (const node of logicNodes) {
		const key = node.isMissing ? "missing" : node.file ?? "other";
		const group = logicGroups.find(item => item.key === key);
		if (group) group.nodes.push(node);
		else logicGroups.push({ key, title: node.isMissing ? null : (node.file ?? "").replace(/^src\//, ""), nodes: [node] });
	}
	if (logicGroups.length >= GRID_FROM) return gridSchemaOf(map, logicGroups);
	const tables = map.nodes.filter(node => node.kind === "table");
	const database: MapNode | null = tables.length > 0 ? {
		id: DATABASE_ID,
		kind: "table",
		label: DATABASE_ID,
		detail: null,
		file: tables.find(table => table.file)?.file ?? null,
		line: tables.find(table => table.file)?.line ?? null,
		isPublic: false,
		isClosed: false,
		isMissing: false,
		requestsToday: null,
		errorsToday: null,
		averageMs: null,
		lastRun: null
	} : null;
	const groups = logicGroups;
	const data = [...(database ? [database] : []), ...map.nodes.filter(node => DATA_KINDS.has(node.kind) && node.kind !== "table")];
	const columns = new Map<string, number>();
	for (const node of map.nodes) columns.set(node.id, isPage(node) ? 0 : LOGIC_KINDS.has(node.kind) ? 1 : 2);
	columns.set(DATABASE_ID, 2);
	const pages = map.nodes.filter(isPage).sort((left, right) => pageRank(left) - pageRank(right));
	const outside = map.nodes.filter(node => OUTSIDE_KINDS.has(node.kind));
	const edges = mergedEdges(map.edges, id => (id.startsWith("table:") ? DATABASE_ID : id));
	const byId = new Map([...map.nodes, ...(database ? [database] : [])].map(node => [node.id, node]));
	const nodesOf = (ids: string[]) => ids.flatMap(id => byId.get(id) ?? []);
	const idsOf = (nodes: MapNode[]) => nodes.map(node => node.id);
	const [pageOrder, fileOrder, sideOrder] = orderColumns([[idsOf(pages)], groups.map(group => idsOf(group.nodes)), [idsOf(data), idsOf(outside)]], edges, [false, true, false]);
	return {
		grid: null,
		interface: nodesOf(pageOrder[0].ids),
		groups: fileOrder.map(list => ({ ...groups[list.index], nodes: nodesOf(list.ids) })).sort((left, right) => Number(left.key === "missing") - Number(right.key === "missing")),
		data: nodesOf(sideOrder[0].ids),
		outside: nodesOf(sideOrder[1].ids),
		edges,
		rows: database ? { [DATABASE_ID]: tables.map(table => table.label) } : {},
		columnOf: id => columns.get(id) ?? 1
	}
}