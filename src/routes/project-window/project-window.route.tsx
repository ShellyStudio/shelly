import clsx from "clsx";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import projectWindowStyles from "./project-window.module.scss";
import { islandApi } from "@/api/island.api";
import { projectWindowApi } from "@/api/project-window.api";
import { projectsApi } from "@/api/projects.api";
import { windowApi } from "@/api/window.api";
import { ApiError } from "@/api/http.api";
import { useAppliedTheme } from "@/hooks/applied-theme.use";
import { useProjectPage } from "@/hooks/project-page.use";
import { useIsMaximized } from "@/hooks/maximized.use";
import { Project } from "@/interfaces/projects.interface";
import { pickLocalized } from "@/utils/format.util";
import { projectIconPng } from "@/utils/project-icon.util";
import { ButtonWidget, SkeletonWidget, StyledTextWidget } from "@/widget";
import { LogicalSize, getCurrentWindow } from "@tauri-apps/api/window";

const IS_MAC = navigator.userAgent.includes("Mac");
const MAC_INSET = 80;
const MIN_SIZE_KEY = "shelly.window.min-size";

type Failure = "offline" | "missing" | "signed-out" | "stopped" | "no-page";

const failureOf = (error: unknown): Failure => {
	if (error instanceof ApiError && error.status === 404) return "missing";
	if (error instanceof ApiError && (error.status === 401 || error.code === "unauthorized" || error.code === "not-signed-in")) return "signed-out";
	return "offline";
}

export const ProjectWindowRoute: React.FC = () => {
	const { t, i18n } = useTranslation();
	const theme = useAppliedTheme();
	const language = i18n.language.startsWith("ru") ? "ru" : "en";
	const id = new URLSearchParams(window.location.search).get("id") ?? "";
	const [project, setProject] = useState<Project | null>(null);
	const [failure, setFailure] = useState<Failure | null>(null);
	const [attempt, setAttempt] = useState(0);
	const [isLoaded, setIsLoaded] = useState(false);
	const [isBusy, setIsBusy] = useState(false);
	const frameRef = useRef<HTMLIFrameElement>(null);
	const name = project ? pickLocalized(project.name, i18n.language) : "";
	const isRunning = project?.isRunning ?? false;
	const hasTitlebar = project?.window?.titlebar !== false;
	const hasTitlebarRef = useRef(hasTitlebar);
	hasTitlebarRef.current = hasTitlebar;
	const { opened, toast } = useProjectPage(id || null, frameRef, { isEnabled: isRunning, mediaSlot: `window:${id}`, openKey: attempt });
	const url = opened?.url ?? null;

	useEffect(() => {
		let isActive = true;
		setFailure(null);
		void projectsApi.get(id)
			.then(found => {
				if (!isActive) return;
				setProject(found);
				setFailure(found.isRunning ? null : "stopped");
			})
			.catch(error => isActive && setFailure(failureOf(error)));
		return () => {
			isActive = false;
		}
	}, [id, attempt]);

	useEffect(() => {
		if (!project) return;
		void getCurrentWindow().setTitle(name).catch(() => undefined);
		void projectIconPng(project).catch(() => null).then(png => png && projectWindowApi.setIcon(project.id, name, png));
	}, [project?.id, name, project?.customLogo, project?.siteLogo, project?.icon]);

	useEffect(() => {
		if (opened && !opened.url) setFailure("no-page");
	}, [opened]);

	useEffect(() => {
		if (failure) {
			const current = getCurrentWindow();
			void (IS_MAC ? current.setTitleBarStyle("visible") : current.setDecorations(true)).catch(() => undefined);
			return;
		}
		if (project) void projectWindowApi.setTitlebar(id, hasTitlebar);
	}, [id, failure, project === null, hasTitlebar]);

	const minWidth = project?.window?.minWidth;
	const minHeight = project?.window?.minHeight;

	useEffect(() => {
		if (!minWidth || !minHeight) return;
		const value = `${minWidth}x${minHeight}`;
		if (sessionStorage.getItem(MIN_SIZE_KEY) === value) return;
		const current = getCurrentWindow();
		let isActive = true;
		let stop: (() => void) | null = null;
		const apply = async (): Promise<boolean> => {
			if (await current.isMaximized() || await current.isFullscreen()) return false;
			await current.setMinSize(new LogicalSize(minWidth, minHeight));
			sessionStorage.setItem(MIN_SIZE_KEY, value);
			return true;
		}
		void apply().then(isDone => {
			if (isDone || !isActive) return;
			return current.onResized(() => void apply().then(isApplied => {
				if (isApplied) stop?.();
			}).catch(() => undefined)).then(unlisten => {
				if (isActive) stop = unlisten;
				else unlisten();
			});
		}).catch(() => undefined);
		return () => {
			isActive = false;
			stop?.();
		}
	}, [minWidth, minHeight]);

	const isMaximized = useIsMaximized();

	useEffect(() => {
		frameRef.current?.contentWindow?.postMessage({ type: "shelly:window", isMaximized }, "*");
	}, [isMaximized, isLoaded]);

	useEffect(() => {
		const onMessage = (event: MessageEvent) => {
			if (!frameRef.current || event.source !== frameRef.current.contentWindow) return;
			const data = event.data as { type?: unknown; action?: unknown } | null;
			if (data?.type !== "shelly:window" || hasTitlebarRef.current) return;
			if (data.action === "drag") void getCurrentWindow().startDragging().catch(() => undefined);
			if (data.action === "minimize") void windowApi.minimize();
			if (data.action === "toggle-maximize") void windowApi.toggleMaximize();
			if (data.action === "close") void windowApi.close();
		}
		window.addEventListener("message", onMessage);
		return () => window.removeEventListener("message", onMessage);
	}, []);

	const retry = () => {
		setIsLoaded(false);
		setAttempt(current => current + 1);
	}

	const start = () => {
		setIsBusy(true);
		void projectsApi.setRunning(id, true)
			.then(retry)
			.catch(() => setFailure("offline"))
			.finally(() => setIsBusy(false));
	}

	const removeShortcut = () => {
		setIsBusy(true);
		void projectWindowApi.removeShortcut(id).catch(() => undefined).finally(() => void getCurrentWindow().close());
	}

	const frame: Record<string, string> = hasTitlebar ? {} : { titlebar: "0", inset: String(IS_MAC ? MAC_INSET : 0) }
	const source = url && project ? `${url}?${new URLSearchParams({ theme, language, ...frame })}` : null;

	if (failure) return (
		<div className={projectWindowStyles["project-window"]}>
			<div className={projectWindowStyles["project-window__state"]}>
				<StyledTextWidget
					size="s16"
					weight="w600"
				>
					{t(`projects.window.${failure}.title`, { name: name || id })}
				</StyledTextWidget>
				<StyledTextWidget
					size="s14"
					weight="w400"
					className={projectWindowStyles["project-window__text"]}
				>
					{t(`projects.window.${failure}.text`)}
				</StyledTextWidget>
				<div className={projectWindowStyles["project-window__actions"]}>
					{failure === "offline" && (
						<ButtonWidget
							variant="primary"
							size="small"
							borderRadius="12px"
							text={t("projects.window.retry")}
							onClick={retry}
						/>
					)}
					{failure === "stopped" && (
						<ButtonWidget
							variant="primary"
							size="small"
							borderRadius="12px"
							text={t("projects.window.start")}
							isDisabled={isBusy}
							onClick={start}
						/>
					)}
					{failure === "missing" && (
						<ButtonWidget
							variant="primary"
							size="small"
							borderRadius="12px"
							text={t("projects.window.remove-shortcut")}
							isDisabled={isBusy}
							onClick={removeShortcut}
						/>
					)}
					{failure !== "offline" && failure !== "stopped" && (
						<ButtonWidget
							variant="secondary"
							size="small"
							borderRadius="12px"
							text={t("projects.window.open-shelly")}
							onClick={() => void islandApi.open(failure === "missing" ? "/projects" : `/projects/${id}`)}
						/>
					)}
				</div>
			</div>
		</div>
	);

	return (
		<div className={projectWindowStyles["project-window"]}>
			{!isLoaded && <SkeletonWidget className={projectWindowStyles["project-window__skeleton"]} />}
			{source && (
				<iframe
					key={attempt}
					ref={frameRef}
					title={name}
					sandbox="allow-scripts allow-forms"
					allow="fullscreen; autoplay"
					src={source}
					className={projectWindowStyles["project-window__frame"]}
					onLoad={() => setIsLoaded(true)}
				/>
			)}
			{toast && (
				<div
					key={toast.key}
					role="status"
					className={clsx(
						projectWindowStyles["project-window__toast"],
						{
							[projectWindowStyles[`project-window__toast--${toast.tone}`]]: toast.tone !== "neutral"
						}
					)}
				>
					{toast.text}
				</div>
			)}
		</div>
	);
}