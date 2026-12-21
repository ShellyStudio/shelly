import { isTauri } from "@tauri-apps/api/core";
import { currentMonitor, getCurrentWindow } from "@tauri-apps/api/window";
import { command } from "@/api/tauri.api";

const RESTORE_ATTEMPTS = 20;
const RESTORE_STEP_MS = 50;

const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

export const windowApi = {
	isAvailable: (): boolean => isTauri(),
	showSystemMenu: (): Promise<void> => command<void>("show_window_menu", {}, () => Promise.resolve()),
	minimize: async (): Promise<void> => {
		if (isTauri()) await getCurrentWindow().minimize();
	},
	toggleMaximize: async (): Promise<void> => {
		if (isTauri()) await getCurrentWindow().toggleMaximize();
	},
	enterFullscreen: async (): Promise<boolean> => {
		if (!isTauri()) return false;
		const appWindow = getCurrentWindow();
		const wasMaximized = await appWindow.isMaximized();
		if (wasMaximized) {
			await appWindow.unmaximize();
			for (let attempt = 0; attempt < RESTORE_ATTEMPTS && await appWindow.isMaximized(); attempt++) await pause(RESTORE_STEP_MS);
		}
		await appWindow.setFullscreen(true);
		const monitor = await currentMonitor();
		if (monitor) {
			await appWindow.setPosition(monitor.position);
			await appWindow.setSize(monitor.size);
		}
		return wasMaximized;
	},
	leaveFullscreen: async (wasMaximized: boolean): Promise<void> => {
		if (!isTauri()) return;
		const appWindow = getCurrentWindow();
		await appWindow.setFullscreen(false);
		if (wasMaximized) await appWindow.maximize();
	},
	close: async (): Promise<void> => {
		if (isTauri()) await getCurrentWindow().close();
	},
	onVisibilityChange: (callback: (isVisible: boolean) => void): (() => void) => {
		let previous: boolean | undefined;
		let isStopped = false;
		const stops: (() => void)[] = [];
		const appWindow = isTauri() ? getCurrentWindow() : null;
		const check = () => {
			const isPageShown = document.visibilityState !== "hidden";
			const windowState = appWindow ? Promise.all([appWindow.isMinimized(), appWindow.isVisible()]).then(([isMinimized, isShown]) => !isMinimized && isShown).catch(() => true) : Promise.resolve(true);
			void windowState.then(isShown => {
				const isVisible = isPageShown && isShown;
				if (isStopped || isVisible === previous) return;
				previous = isVisible;
				callback(isVisible);
			});
		}
		const keep = (unlisten: () => void) => {
			if (isStopped) unlisten();
			else stops.push(unlisten);
		}
		check();
		document.addEventListener("visibilitychange", check);
		if (appWindow) {
			void appWindow.onResized(check).then(keep);
			void appWindow.onFocusChanged(check).then(keep);
		}
		return () => {
			isStopped = true;
			document.removeEventListener("visibilitychange", check);
			stops.forEach(stop => stop());
		}
	},
	onMaximizeChange: (callback: (isMaximized: boolean) => void): (() => void) => {
		if (!isTauri()) return () => undefined;
		const appWindow = getCurrentWindow();
		let previous: boolean | undefined;
		let stop: (() => void) | null = null;
		let isStopped = false;
		const check = () => void appWindow.isMaximized().then(isMaximized => {
			if (isMaximized === previous) return;
			previous = isMaximized;
			callback(isMaximized);
		});
		check();
		void appWindow.onResized(check).then(unlisten => {
			if (isStopped) unlisten();
			else stop = unlisten;
		});
		return () => {
			isStopped = true;
			stop?.();
		}
	}
}