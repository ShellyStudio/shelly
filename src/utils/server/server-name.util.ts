type Listener = () => void;

const STORAGE_PREFIX = "shelly.server-name:";
const listeners = new Set<Listener>();
let server = "";
let name: string | null = null;

const read = (key: string): string | null => {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

export const serverName = {
	get: (): string | null => name,
	open: (address: string): void => {
		server = address;
		name = read(`${STORAGE_PREFIX}${address}`);
	},
	set: (value: string): void => {
		if (name === value) return;
		name = value;
		try {
			localStorage.setItem(`${STORAGE_PREFIX}${server}`, value);
		} catch {
			return;
		} finally {
			listeners.forEach(listener => listener());
		}
	},
	subscribe: (listener: Listener): (() => void) => {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		}
	}
}