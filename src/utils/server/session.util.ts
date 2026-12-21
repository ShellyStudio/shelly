type Listener = () => void;

const listeners = new Set<Listener>();
let isSignedIn = false;

export const session = {
	isSignedIn: (): boolean => isSignedIn,
	set: (value: boolean): void => {
		if (isSignedIn === value) return;
		isSignedIn = value;
		listeners.forEach(listener => listener());
	},
	subscribe: (listener: Listener): (() => void) => {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		}
	}
}