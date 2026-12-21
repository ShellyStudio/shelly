export interface OrderEdge {
	from: string;
	to: string;
}

export interface OrderList {
	index: number;
	ids: string[];
}

const ROUNDS = 4;

const flatten = (column: OrderList[]): string[] => column.flatMap(list => list.ids);

const averageOr = (values: number[], fallback: number): number => (values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : fallback);

export const median = (values: number[]): number => {
	const sorted = [...values].sort((left, right) => left - right);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

export const neighboursOf = (edges: OrderEdge[]): Map<string, string[]> => {
	const near = new Map<string, string[]>();
	for (const edge of edges) {
		if (edge.from === edge.to) continue;
		near.set(edge.from, [...(near.get(edge.from) ?? []), edge.to]);
		near.set(edge.to, [...(near.get(edge.to) ?? []), edge.from]);
	}
	return near;
}

export const orderColumns = (columns: string[][][], edges: OrderEdge[], sortable: boolean[] = []): OrderList[][] => {
	const result = columns.map(lists => lists.map((ids, index) => ({ index, ids: [...ids] })));
	const columnOf = new Map(result.flatMap((column, index) => flatten(column).map(id => [id, index] as const)));
	const near = neighboursOf(edges);
	const places = () => new Map(result.flatMap(column => {
		const ids = flatten(column);
		return ids.map((id, rank) => [id, ids.length > 1 ? rank / (ids.length - 1) : 0.5] as const);
	}));
	const sortColumn = (index: number, isLeft: boolean) => {
		const place = places();
		const sideOf = (id: string, toLeft: boolean) => (near.get(id) ?? []).filter(other => {
			const column = columnOf.get(other);
			return column !== undefined && (toLeft ? column < index : column > index);
		}).map(other => place.get(other) ?? 0);
		const keys = new Map(flatten(result[index]).map(id => {
			const first = sideOf(id, isLeft);
			return [id, averageOr(first.length > 0 ? first : sideOf(id, !isLeft), place.get(id) ?? 0)];
		}));
		const keyOf = (id: string) => keys.get(id) ?? 0;
		for (const list of result[index]) list.ids.sort((left, right) => keyOf(left) - keyOf(right));
		if (sortable[index]) result[index].sort((left, right) => averageOr(left.ids.map(keyOf), 0) - averageOr(right.ids.map(keyOf), 0));
	}
	for (let round = 0; round < ROUNDS; round++) {
		for (let index = 1; index < result.length; index++) sortColumn(index, true);
		for (let index = result.length - 2; index >= 0; index--) sortColumn(index, false);
	}
	return result;
}