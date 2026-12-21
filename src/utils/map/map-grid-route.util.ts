import { Box, PORT_GAP, RouteEdge } from "@/utils/map/map-route.util";

const RADIUS = 8;
const LANE_GAP = 7;
const ARROW_ROOM = 6;
const BALANCE = 20;

export type ArrowSide = "left" | "right" | "up" | "down";
type Side = "left" | "right" | "bottom";

export interface GridPlace {
	column: number;
	row: number;
	box: Box;
}

export interface GridRoute {
	key: string;
	from: string;
	to: string;
	kind: string;
	label: string | null;
	d: string;
	labelX: number;
	labelY: number;
	isLabelEnd: boolean;
	endX: number;
	endY: number;
	arrow: ArrowSide;
}

interface Band {
	start: number;
	end: number;
}

export const roundedPath = (points: [number, number][]): string => {
	const clean = points.filter((point, index) => index === 0 || point[0] !== points[index - 1][0] || point[1] !== points[index - 1][1]);
	if (clean.length < 2) return "";
	const parts = [`M ${clean[0][0]} ${clean[0][1]}`];
	for (let index = 1; index < clean.length - 1; index++) {
		const [px, py] = clean[index - 1];
		const [x, y] = clean[index];
		const [nx, ny] = clean[index + 1];
		const before = Math.hypot(x - px, y - py);
		const after = Math.hypot(nx - x, ny - y);
		const radius = Math.min(RADIUS, before / 2, after / 2);
		if (radius < 1) {
			parts.push(`L ${x} ${y}`);
			continue;
		}
		const inX = x - Math.sign(x - px) * radius;
		const inY = y - Math.sign(y - py) * radius;
		const outX = x + Math.sign(nx - x) * radius;
		const outY = y + Math.sign(ny - y) * radius;
		parts.push(`L ${inX} ${inY}`, `Q ${x} ${y} ${outX} ${outY}`);
	}
	const last = clean[clean.length - 1];
	parts.push(`L ${last[0]} ${last[1]}`);
	return parts.join(" ");
}

const bandsOf = (places: GridPlace[], axis: "column" | "row"): Band[] => {
	const count = Math.max(-1, ...places.map(place => place[axis])) + 1;
	return Array.from({ length: count }, (_, index) => {
		const items = places.filter(place => place[axis] === index);
		return axis === "column"
			? { start: Math.min(...items.map(item => item.box.left)), end: Math.max(...items.map(item => item.box.right)) }
			: { start: Math.min(...items.map(item => item.box.top)), end: Math.max(...items.map(item => item.box.bottom)) }
	});
}

const spread = (index: number): number => (index % 2 === 0 ? 1 : -1) * Math.ceil(index / 2);

export const routeGrid = (
	edges: RouteEdge[],
	boxOf: (id: string) => Box | null,
	placeOf: (id: string) => GridPlace | null,
	isPage: (id: string) => boolean,
	pagesBottom: number
): GridRoute[] => {
	const cellPlaces = new Map<string, GridPlace>();
	const nodes = new Set(edges.flatMap(edge => [edge.from, edge.to]));
	for (const id of nodes) {
		const place = placeOf(id);
		if (place) cellPlaces.set(`${place.column}:${place.row}`, place);
	}
	const places = [...cellPlaces.values()];
	if (places.length === 0) return [];
	const columns = bandsOf(places, "column");
	const rows = bandsOf(places, "row");
	const gap = (columns.length > 1 ? columns[1].start - columns[0].end : 110);
	const gutterX = (index: number): Band => ({
		start: index === 0 ? columns[0].start - gap : columns[index - 1].end,
		end: index === columns.length ? columns[columns.length - 1].end + gap : columns[index].start
	});
	const channelY = (index: number): Band => ({
		start: index === 0 ? pagesBottom : rows[index - 1].end,
		end: index === rows.length ? rows[rows.length - 1].end + gap : rows[index].start
	});
	const used = new Map<string, number>();
	const lane = (key: string, band: Band): number => {
		const index = used.get(key) ?? 0;
		used.set(key, index + 1);
		const middle = (band.start + band.end) / 2;
		const room = Math.max(0, (band.end - band.start) / 2 - 10);
		return middle + Math.max(-room, Math.min(room, spread(index) * LANE_GAP));
	}
	const sideOf = (id: string, toward: number): Side => {
		if (isPage(id)) return "bottom";
		const box = boxOf(id);
		const place = placeOf(id);
		if (!box || !place) return "right";
		const leftRoom = box.left - place.box.left;
		const rightRoom = place.box.right - box.right;
		if (Math.abs(leftRoom - rightRoom) < BALANCE) return toward < place.column ? "left" : "right";
		return leftRoom < rightRoom ? "left" : "right";
	}
	const planned = edges.flatMap(edge => {
		const from = boxOf(edge.from);
		const to = boxOf(edge.to);
		const fromPlace = placeOf(edge.from);
		const toPlace = placeOf(edge.to);
		if (!from || !to) return [];
		const sameCell = !!fromPlace && !!toPlace && fromPlace.column === toPlace.column && fromPlace.row === toPlace.row;
		const fromSide: Side = sameCell ? (to.left >= from.right ? "right" : "left") : sideOf(edge.from, toPlace?.column ?? 0);
		const toSide: Side = sameCell ? (to.left >= from.right ? "left" : "right") : sideOf(edge.to, fromPlace?.column ?? 0);
		return [{ edge, from, to, fromPlace, toPlace, fromSide, toSide, sameCell }];
	});
	const ports = new Map<string, number>();
	const portGroups = new Map<string, { key: string; box: Box; side: Side; order: number }[]>();
	for (const item of planned) {
		const key = `${item.edge.from}>${item.edge.to}>${item.edge.kind}`;
		const fromKey = `${item.edge.from}|${item.fromSide}`;
		const toKey = `${item.edge.to}|${item.toSide}`;
		const toward = item.to;
		const back = item.from;
		portGroups.set(fromKey, [...(portGroups.get(fromKey) ?? []), { key: `${key}|from`, box: item.from, side: item.fromSide, order: item.fromSide === "bottom" ? (toward.left + toward.right) / 2 : (toward.top + toward.bottom) / 2 }]);
		portGroups.set(toKey, [...(portGroups.get(toKey) ?? []), { key: `${key}|to`, box: item.to, side: item.toSide, order: item.toSide === "bottom" ? (back.left + back.right) / 2 : (back.top + back.bottom) / 2 }]);
	}
	for (const list of portGroups.values()) {
		const sorted = [...list].sort((left, right) => left.order - right.order);
		const { box, side } = sorted[0];
		if (side === "bottom") {
			const step = Math.min(PORT_GAP, (box.right - box.left - 24) / Math.max(1, sorted.length - 1));
			sorted.forEach((item, index) => ports.set(item.key, (box.left + box.right) / 2 + (index - (sorted.length - 1) / 2) * step));
		} else {
			sorted.forEach((item, index) => ports.set(item.key, (box.top + box.bottom) / 2 + (index - (sorted.length - 1) / 2) * PORT_GAP));
		}
	}
	return planned.map(({ edge, from, to, fromPlace, toPlace, fromSide, toSide, sameCell }) => {
		const key = `${edge.from}>${edge.to}>${edge.kind}`;
		const fromPort = ports.get(`${key}|from`) ?? 0;
		const toPort = ports.get(`${key}|to`) ?? 0;
		const start: [number, number] = fromSide === "bottom" ? [fromPort, from.bottom] : [fromSide === "right" ? from.right : from.left, fromPort];
		const endX = toSide === "bottom" ? toPort : toSide === "right" ? to.right : to.left;
		const endY = toSide === "bottom" ? to.bottom : toPort;
		const tip: [number, number] = toSide === "bottom" ? [endX, endY + ARROW_ROOM] : [toSide === "right" ? endX + ARROW_ROOM : endX - ARROW_ROOM, endY];
		const arrow: ArrowSide = toSide === "bottom" ? "up" : toSide === "right" ? "left" : "right";
		const points: [number, number][] = [start];
		if (sameCell) {
			const x = lane(`inner:${fromPlace?.column}:${fromPlace?.row}`, { start: Math.min(from.right, to.right), end: Math.max(from.left, to.left) });
			points.push([x, start[1]], [x, tip[1]], tip);
		} else {
			const gutterOf = (place: GridPlace | null, side: Side): number | null => (place && side !== "bottom" ? (side === "left" ? place.column : place.column + 1) : null);
			const fromGutter = gutterOf(fromPlace, fromSide);
			const toGutter = gutterOf(toPlace, toSide);
			const fromX = fromGutter === null ? null : lane(`gutter:${fromGutter}`, gutterX(fromGutter));
			const toX = toGutter === null ? null : fromGutter === toGutter ? fromX : lane(`gutter:${toGutter}`, gutterX(toGutter));
			const channelOf = (): number => {
				if (fromSide === "bottom" || toSide === "bottom") return 0;
				const fromRow = fromPlace?.row ?? 0;
				const toRow = toPlace?.row ?? 0;
				return toRow > fromRow ? toRow : toRow < fromRow ? toRow + 1 : fromRow + 1;
			}
			if (fromX !== null) points.push([fromX, start[1]]);
			if (fromX === null || toX === null || fromX !== toX) {
				const y = lane(`channel:${channelOf()}`, channelY(channelOf()));
				points.push([fromX ?? start[0], y], [toX ?? tip[0], y]);
			}
			if (toX !== null) points.push([toX, tip[1]]);
			points.push(tip);
		}
		const labelAtEnd = fromSide === "bottom";
		const isLabelEnd = labelAtEnd ? toSide === "left" : fromSide === "left";
		return {
			key,
			from: edge.from,
			to: edge.to,
			kind: edge.kind,
			label: edge.label,
			d: roundedPath(points),
			labelX: labelAtEnd ? (toSide === "left" ? to.left - 10 : toSide === "right" ? to.right + 10 : endX + 6) : fromSide === "left" ? from.left - 8 : from.right + 8,
			labelY: labelAtEnd ? (toSide === "bottom" ? endY + 14 : endY) : start[1],
			isLabelEnd,
			endX,
			endY,
			arrow
		}
	});
}