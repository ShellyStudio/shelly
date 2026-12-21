type Listener = () => void;

const listeners = new Set<Listener>();
let isLost = false;

export const connectionLost = {
	get: (): boolean => isLost,
	set: (value: boolean): void => {
		if (isLost === value) return;
		isLost = value;
		listeners.forEach(listener => listener());
	},
	subscribe: (listener: Listener): (() => void) => {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		}
	}
}