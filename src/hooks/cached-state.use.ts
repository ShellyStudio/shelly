import { SetStateAction, useCallback, useState } from "react";
import { session } from "@/utils/server/session.util";

const cache = new Map<string, unknown>();

session.subscribe(() => {
	if (!session.isSignedIn()) cache.clear();
});

const read = <T>(key: string): T | null => (cache.get(key) as T | undefined) ?? null;

export const primeCache = <T>(key: string, value: T) => {
	cache.set(key, value);
}

export const useCachedState = <T>(key: string): [T | null, (next: SetStateAction<T | null>) => void] => {
	const [state, setState] = useState(() => ({ key, value: read<T>(key) }));
	if (state.key !== key) setState({ key, value: read<T>(key) });
	const set = useCallback((next: SetStateAction<T | null>) => {
		setState(previous => {
			const current = previous.key === key ? previous.value : read<T>(key);
			const value = typeof next === "function" ? (next as (current: T | null) => T | null)(current) : next;
			if (value === null) cache.delete(key);
			else cache.set(key, value);
			return { key, value }
		});
	}, [key]);
	return [state.key === key ? state.value ?? read<T>(key) : read<T>(key), set];
}

export const useCachedValue = <T>(key: string, fallback: T): [T, (next: SetStateAction<T>) => void] => {
	const [value, setValue] = useState<T>(() => (cache.has(key) ? cache.get(key) as T : fallback));
	const set = useCallback((next: SetStateAction<T>) => {
		setValue(previous => {
			const changed = typeof next === "function" ? (next as (current: T) => T)(previous) : next;
			cache.set(key, changed);
			return changed;
		});
	}, [key]);
	return [value, set];
}