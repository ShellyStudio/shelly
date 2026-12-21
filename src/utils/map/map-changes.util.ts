import { MapChanges, MapEdge, MapNode, ProjectMap } from "@/interfaces/project-map.interface";
import { DATABASE_ID } from "@/utils/map/map-schema.util";

export type ChangeMark = "added" | "removed" | "changed";

export interface ChangeMarks {
	nodes: Map<string, ChangeMark>;
	lines: Map<string, ChangeMark>;
	tables: Map<string, ChangeMark>;
}

export interface ChangeRow {
	key: string;
	mark: ChangeMark;
	from: MapNode | null;
	to: MapNode | null;
	edge: MapEdge | null;
	labels: string[];
}

export const edgeKeyOf = (edge: Pick<MapEdge, "from" | "to" | "kind">): string => `${edge.from}>${edge.to}>${edge.kind}`;

const schemaIdOf = (id: string): string => (id.startsWith("table:") ? DATABASE_ID : id);
const schemaKeyOf = (edge: Pick<MapEdge, "from" | "to" | "kind">): string => `${schemaIdOf(edge.from)}>${schemaIdOf(edge.to)}>${edge.kind}`;

export const hasMapChanges = (changes: MapChanges | null | undefined): changes is MapChanges => !!changes && (
	changes.addedNodes.length + changes.removedNodes.length + changes.addedEdges.length + changes.removedEdges.length + changes.changedEdges.length > 0
);

export const changeCount = (changes: MapChanges): number => (
	changes.addedNodes.length + changes.removedNodes.length + changes.addedEdges.length + changes.removedEdges.length + changes.changedEdges.length
);

export const withRemoved = (map: ProjectMap, changes: MapChanges): ProjectMap => ({
	...map,
	nodes: [...map.nodes, ...changes.removedNodes.filter(node => !map.nodes.some(known => known.id === node.id))],
	edges: [...map.edges, ...changes.removedEdges]
});

export const marksOf = (map: ProjectMap, changes: MapChanges): ChangeMarks => {
	const nodes = new Map<string, ChangeMark>();
	const tables = new Map<string, ChangeMark>();
	for (const id of changes.addedNodes) nodes.set(id, "added");
	for (const node of changes.removedNodes) nodes.set(node.id, "removed");
	for (const node of [...map.nodes, ...changes.removedNodes]) {
		const mark = nodes.get(node.id);
		if (node.kind === "table" && mark) tables.set(node.label, mark);
	}
	const added = new Set(changes.addedEdges);
	const changed = new Set(changes.changedEdges.map(item => item.key));
	const removed = new Set(changes.removedEdges.map(edgeKeyOf));
	const groups = new Map<string, string[]>();
	for (const edge of [...map.edges, ...changes.removedEdges]) {
		const key = schemaKeyOf(edge);
		groups.set(key, [...(groups.get(key) ?? []), edgeKeyOf(edge)]);
	}
	const lines = new Map<string, ChangeMark>();
	for (const [key, raw] of groups) {
		if (raw.some(item => added.has(item))) lines.set(key, "added");
		else if (raw.every(item => removed.has(item))) lines.set(key, "removed");
		else if (raw.some(item => changed.has(item) || removed.has(item))) lines.set(key, "changed");
	}
	for (const edge of [...map.edges, ...changes.removedEdges]) {
		const key = edgeKeyOf(edge);
		if (lines.has(key)) continue;
		if (added.has(key)) lines.set(key, "added");
		else if (removed.has(key)) lines.set(key, "removed");
		else if (changed.has(key)) lines.set(key, "changed");
	}
	return { nodes, lines, tables }
}

export const rowsOf = (map: ProjectMap, changes: MapChanges): ChangeRow[] => {
	const known = new Map([...map.nodes, ...changes.removedNodes].map(node => [node.id, node]));
	const edges = new Map(map.edges.map(edge => [edgeKeyOf(edge), edge]));
	const rows: ChangeRow[] = [];
	for (const id of changes.addedNodes) rows.push({ key: `node+${id}`, mark: "added", from: known.get(id) ?? null, to: null, edge: null, labels: [] });
	for (const node of changes.removedNodes) rows.push({ key: `node-${node.id}`, mark: "removed", from: node, to: null, edge: null, labels: [] });
	for (const key of changes.addedEdges) {
		const edge = edges.get(key);
		if (edge) rows.push({ key: `edge+${key}`, mark: "added", from: known.get(edge.from) ?? null, to: known.get(edge.to) ?? null, edge, labels: edge.label ? edge.label.split(" · ") : [] });
	}
	for (const edge of changes.removedEdges) rows.push({ key: `edge-${edgeKeyOf(edge)}`, mark: "removed", from: known.get(edge.from) ?? null, to: known.get(edge.to) ?? null, edge, labels: edge.label ? edge.label.split(" · ") : [] });
	for (const item of changes.changedEdges) {
		const edge = edges.get(item.key);
		if (edge) rows.push({ key: `edge~${item.key}`, mark: "changed", from: known.get(edge.from) ?? null, to: known.get(edge.to) ?? null, edge, labels: [...item.added.map(label => `+ ${label}`), ...item.removed.map(label => `− ${label}`)] });
	}
	return rows;
}