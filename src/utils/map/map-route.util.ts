export const PORT_GAP = 20;
const LANE_GAP = 9;
const RADIUS = 8;
const LABEL_ROOM = 130;
const ARROW_ROOM = 6;

export interface Box {
	left: number;
	right: number;
	top: number;
	bottom: number;
}

export interface RouteEdge {
	from: string;
	to: string;
	kind: string;
	label: string | null;
}

export interface Route {
	key: string;
	from: string;
	to: string;
	kind: string;
	label: string | null;
	d: string;
	labelX: number;
	labelY: number;
	endX: number;
	endY: number;
}

export const portsNeeded = (edges: RouteEdge[]): Map<string, number> => {
	const outgoing = new Map<string, number>();
	const incoming = new Map<string, number>();
	for (const edge of edges) {
		outgoing.set(edge.from, (outgoing.get(edge.from) ?? 0) + 1);
		incoming.set(edge.to, (incoming.get(edge.to) ?? 0) + 1);
	}
	const ids = new Set([...outgoing.keys(), ...incoming.keys()]);
	return new Map([...ids].map(id => [id, Math.max(outgoing.get(id) ?? 0, incoming.get(id) ?? 0)]));
}

const elbow = (x1: number, y1: number, lane: number, y2: number, x2: number): string => {
	if (Math.abs(y2 - y1) < 1) return `M ${x1} ${y1} H ${x2}`;
	const down = y2 > y1 ? 1 : -1;
	const radius = Math.min(RADIUS, Math.abs(y2 - y1) / 2);
	return [
		`M ${x1} ${y1}`,
		`H ${lane - radius}`,
		`Q ${lane} ${y1} ${lane} ${y1 + down * radius}`,
		`V ${y2 - down * radius}`,
		`Q ${lane} ${y2} ${lane + radius} ${y2}`,
		`H ${x2}`
	].join(" ");
}

export const routeEdges = (edges: RouteEdge[], boxOf: (id: string) => Box | null, gapOf: (edge: RouteEdge) => { key: string; left: number; right: number } | null): Route[] => {
	const middle = (box: Box) => (box.top + box.bottom) / 2;
	const placed = edges.flatMap(edge => {
		const from = boxOf(edge.from);
		const to = boxOf(edge.to);
		const gap = gapOf(edge);
		return from && to && gap ? [{ edge, from, to, gap }] : [];
	});
	const ports = (side: "from" | "to") => {
		const result = new Map<RouteEdge, number>();
		const byNode = new Map<string, typeof placed>();
		for (const item of placed) byNode.set(item.edge[side], [...(byNode.get(item.edge[side]) ?? []), item]);
		for (const list of byNode.values()) {
			const box = list[0][side];
			const sorted = [...list].sort((a, b) => middle(side === "from" ? a.to : a.from) - middle(side === "from" ? b.to : b.from));
			sorted.forEach((item, index) => result.set(item.edge, middle(box) + (index - (sorted.length - 1) / 2) * PORT_GAP));
		}
		return result;
	}
	const exits = ports("from");
	const entries = ports("to");
	const lanes = new Map<RouteEdge, number>();
	const gaps = new Map<string, typeof placed>();
	for (const item of placed) gaps.set(item.gap.key, [...(gaps.get(item.gap.key) ?? []), item]);
	for (const list of gaps.values()) {
		const left = Math.max(...list.map(item => item.from.right));
		const right = Math.min(...list.map(item => item.to.left));
		const sorted = [...list].sort((a, b) => {
			const climbA = (entries.get(a.edge) ?? 0) - (exits.get(a.edge) ?? 0);
			const climbB = (entries.get(b.edge) ?? 0) - (exits.get(b.edge) ?? 0);
			return climbA - climbB || (entries.get(a.edge) ?? 0) - (entries.get(b.edge) ?? 0);
		});
		const start = left + Math.min(LABEL_ROOM, (right - left) * 0.55);
		const step = Math.min(LANE_GAP, (right - 18 - start) / Math.max(1, sorted.length - 1));
		sorted.forEach((item, index) => lanes.set(item.edge, start + index * step));
	}
	return placed.map(({ edge, from, to }) => {
		const y1 = exits.get(edge) ?? middle(from);
		const y2 = entries.get(edge) ?? middle(to);
		return {
			key: `${edge.from}>${edge.to}>${edge.kind}`,
			from: edge.from,
			to: edge.to,
			kind: edge.kind,
			label: edge.label,
			d: elbow(from.right, y1, lanes.get(edge) ?? (from.right + to.left) / 2, y2, to.left - ARROW_ROOM),
			labelX: from.right + 8,
			labelY: y1,
			endX: to.left,
			endY: y2
		}
	});
}