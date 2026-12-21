import clsx from "clsx";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import viewerStyles from "./viewer.module.scss";
import { fetchText, frameOf, useCoverFile, useIslandMedia, useMediaState, ViewerHint, ViewerMessage, ViewerProps } from "./viewer.shared";
import { BackIcon, ForwardIcon, FullscreenIcon, MuteIcon, PauseIcon, PictureInPictureIcon, PlayIcon, VolumeIcon } from "./viewer-icons";
import { filesApi } from "@/api/files.api";
import { FileEntry } from "@/interfaces/files.interface";
import { extensionOf } from "@/utils/files/file-preview.util";
import { ButtonWidget } from "@/widget";

const SPEEDS = [1, 1.25, 1.5, 2, 0.5, 0.75];
const SUBTITLE_BYTES = 2 * 1024 * 1024;
const RETRIES = 1;
const FRAME_AT = 3;

export const clockOf = (seconds: number): string => {
	if (!Number.isFinite(seconds)) return "0:00";
	const whole = Math.max(0, Math.floor(seconds));
	const hours = Math.floor(whole / 3600);
	const minutes = Math.floor((whole % 3600) / 60);
	const rest = String(whole % 60).padStart(2, "0");
	return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

const stemOf = (name: string): string => name.replace(/\.[^.]+$/, "").toLowerCase();

const isSubtitleOf = (video: string, subtitle: string): boolean => {
	if (!["srt", "vtt"].includes(extensionOf(subtitle))) return false;
	const own = stemOf(video);
	const other = stemOf(subtitle);
	const short = own.split(".").slice(0, 2).join(".");
	return other === own || other.startsWith(`${own}.`) || (own.split(".").length > 2 && other.startsWith(`${short}.`));
}

const toVtt = (text: string): string => {
	if (text.trimStart().startsWith("WEBVTT")) return text;
	const body = text.replace(/\r/g, "").replace(/^\d+\n(?=\d{2}:\d{2})/gm, "").replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
	return `WEBVTT\n\n${body}`;
}

const subtitleLabel = (video: string, subtitle: string): string => {
	const rest = stemOf(subtitle).slice(stemOf(video).length).replace(/^[._ -]+/, "");
	return rest || extensionOf(subtitle).toUpperCase();
}

const positionKey = (volume: string, path: string): string => `shelly.viewer.position:${volume}:${path}`;

const readPosition = (key: string): number => {
	try {
		return Number(localStorage.getItem(key)) || 0;
	} catch {
		return 0;
	}
}

const writePosition = (key: string, seconds: number | null) => {
	try {
		if (seconds === null) localStorage.removeItem(key);
		else localStorage.setItem(key, String(Math.floor(seconds)));
	} catch {
		return;
	}
}

export const VideoViewer: React.FC<ViewerProps> = ({ url, entry, volume, siblings, onReopen }) => {
	const { t, i18n } = useTranslation();
	const videoRef = useRef<HTMLVideoElement>(null);
	const stageRef = useRef<HTMLDivElement>(null);
	const key = positionKey(volume, entry.path);
	const [resumeAt] = useState(() => readPosition(key));
	const [isMuted, setIsMuted] = useState(false);
	const [speed, setSpeed] = useState(1);
	const [failure, setFailure] = useState<"unsupported" | "interrupted" | null>(null);
	const hasStartedRef = useRef(false);
	const retriesRef = useRef(0);
	const timeRef = useRef(0);
	const continueAtRef = useRef<number | null>(null);
	const staleUrlRef = useRef<string | null>(null);
	const reopen = () => {
		staleUrlRef.current = url;
		continueAtRef.current = timeRef.current;
		onReopen();
	}
	const mediaState = useMediaState(videoRef, url, {
		onReady: element => {
			const continueAt = continueAtRef.current;
			continueAtRef.current = null;
			if (!hasStartedRef.current && resumeAt > 10 && resumeAt < element.duration - 10) element.currentTime = resumeAt;
			else if (continueAt !== null && continueAt > 0 && continueAt < element.duration) element.currentTime = continueAt;
			hasStartedRef.current = true;
		},
		onEnded: () => writePosition(key, null),
		onError: () => {
			const source = videoRef.current?.currentSrc;
			if (url === staleUrlRef.current || (source && source !== new URL(url, window.location.href).href)) return;
			if (!hasStartedRef.current) {
				setFailure("unsupported");
				return;
			}
			if (retriesRef.current < RETRIES) {
				retriesRef.current += 1;
				reopen();
				return;
			}
			setFailure("interrupted");
		}
	});
	const { time, duration, buffered, isPlaying } = mediaState;
	const [thumbnail, setThumbnail] = useState<string | null>(null);
	const coverFile = useCoverFile(volume, entry, siblings);
	useIslandMedia(videoRef, { title: entry.name.replace(/\.[^.]+$/, ""), subtitle: null, cover: coverFile.isFound ? coverFile.thumbnail : thumbnail, state: mediaState });

	useEffect(() => {
		setThumbnail(null);
		if (coverFile.isFound) return;
		const probe = document.createElement("video");
		const capture = () => setThumbnail(frameOf(probe, probe.videoWidth, probe.videoHeight));
		const seek = () => {
			probe.currentTime = Number.isFinite(probe.duration) ? Math.min(FRAME_AT, probe.duration / 2) : FRAME_AT;
		}
		probe.crossOrigin = "anonymous";
		probe.muted = true;
		probe.preload = "metadata";
		probe.addEventListener("loadedmetadata", seek, { once: true });
		probe.addEventListener("seeked", capture, { once: true });
		probe.src = url;
		return () => {
			probe.removeEventListener("loadedmetadata", seek);
			probe.removeEventListener("seeked", capture);
			probe.removeAttribute("src");
			probe.load();
		}
	}, [entry.path, coverFile.isFound]);
	if (time > 0) timeRef.current = time;
	const savedAt = Math.floor(time / 5);

	useEffect(() => {
		if (savedAt > 0 && duration > 0) writePosition(key, time > duration - 15 ? null : time);
	}, [savedAt]);
	const subtitles = siblings.filter(item => isSubtitleOf(entry.name, item.name));
	const [subtitle, setSubtitle] = useState<FileEntry | null>(() => subtitles.find(item => subtitleLabel(entry.name, item.name).split(".").includes(i18n.language.slice(0, 2))) ?? subtitles[0] ?? null);
	const [track, setTrack] = useState<string | null>(null);

	useEffect(() => {
		if (!subtitle) {
			setTrack(null);
			return;
		}
		let isActive = true;
		let opened: string | null = null;
		let made: string | null = null;
		void (async () => {
			opened = await filesApi.previewOpen(volume, subtitle.path).catch(() => null);
			if (!opened || !isActive) return;
			const text = await fetchText(opened, SUBTITLE_BYTES).catch(() => null);
			if (text === null || !isActive) return;
			made = URL.createObjectURL(new Blob([toVtt(text)], { type: "text/vtt" }));
			setTrack(made);
		})();
		return () => {
			isActive = false;
			if (opened) filesApi.previewClose(opened);
			if (made) URL.revokeObjectURL(made);
		}
	}, [subtitle, volume]);

	useEffect(() => {
		const video = videoRef.current;
		if (!video) return;
		for (const item of Array.from(video.textTracks)) item.mode = track ? "showing" : "disabled";
	}, [track]);

	const video = () => videoRef.current;

	const toggle = () => {
		const element = video();
		if (!element) return;
		if (element.paused) void element.play().catch(() => undefined);
		else element.pause();
	}

	const seek = (seconds: number) => {
		const element = video();
		if (element) element.currentTime = Math.min(Math.max(0, seconds), element.duration || seconds);
	}

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.target instanceof HTMLElement && ["INPUT", "TEXTAREA", "BUTTON"].includes(event.target.tagName)) return;
			if (event.key === " " || event.key === "k") {
				event.preventDefault();
				toggle();
			}
			if (event.key === "m") setIsMuted(current => !current);
			if (event.key === "f") void stageRef.current?.requestFullscreen().catch(() => undefined);
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, []);

	if (failure === "unsupported") return <ViewerMessage text={t("files.viewer.video.unsupported")} />;
	if (failure === "interrupted") {
		return (
			<ViewerMessage text={t("files.viewer.video.interrupted")}>
				<ButtonWidget
					variant="secondary"
					borderRadius="12px"
					text={t("files.viewer.video.retry")}
					onClick={() => {
						retriesRef.current = 0;
						setFailure(null);
						reopen();
					}}
				/>
			</ViewerMessage>
		);
	}

	return (
		<>
			{subtitles.length > 0 && (
				<ViewerHint>{t("files.viewer.video.subtitles-found", { names: subtitles.map(item => item.name).join(", ") })}</ViewerHint>
			)}
			<div
				ref={stageRef}
				className={clsx(
					viewerStyles.video,
					{
						[viewerStyles["video--paused"]]: !isPlaying
					}
				)}
			>
				<video
					ref={videoRef}
					src={url}
					autoPlay
					muted={isMuted}
					className={viewerStyles.video__element}
					onClick={toggle}
					onDoubleClick={() => void stageRef.current?.requestFullscreen().catch(() => undefined)}
				>
					{track && (
						<track
							kind="subtitles"
							src={track}
							default
						/>
					)}
				</video>
				<div className={viewerStyles.video__controls}>
					<input
						type="range"
						min={0}
						max={duration || 0}
						step={0.1}
						value={time}
						aria-label={t("files.viewer.video.position")}
						className={viewerStyles.video__progress}
						style={{ "--played": `${duration ? time / duration * 100 : 0}%`, "--buffered": `${duration ? buffered / duration * 100 : 0}%` } as React.CSSProperties}
						onChange={event => seek(Number(event.target.value))}
					/>
					<div className={viewerStyles.video__row}>
						<button
							type="button"
							aria-label={t(isPlaying ? "files.viewer.pause" : "files.viewer.play")}
							className={viewerStyles.video__button}
							onClick={toggle}
						>
							{isPlaying ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
						</button>
						<button
							type="button"
							aria-label={t("files.viewer.video.back")}
							className={viewerStyles.video__button}
							onClick={() => seek(time - 10)}
						>
							<BackIcon size={20} />
						</button>
						<button
							type="button"
							aria-label={t("files.viewer.video.forward")}
							className={viewerStyles.video__button}
							onClick={() => seek(time + 10)}
						>
							<ForwardIcon size={20} />
						</button>
						<button
							type="button"
							aria-label={t(isMuted ? "files.viewer.unmute" : "files.viewer.mute")}
							className={viewerStyles.video__button}
							onClick={() => setIsMuted(current => !current)}
						>
							{isMuted ? <MuteIcon size={20} /> : <VolumeIcon size={20} />}
						</button>
						<span className={viewerStyles.video__time}>{clockOf(time)} / {clockOf(duration)}</span>
						<span className={viewerStyles.video__grow} />
						{subtitles.length > 0 && (
							<select
								aria-label={t("files.viewer.video.subtitles")}
								value={subtitle?.path ?? ""}
								className={viewerStyles.video__select}
								onChange={event => setSubtitle(subtitles.find(item => item.path === event.target.value) ?? null)}
							>
								<option value="">{t("files.viewer.video.no-subtitles")}</option>
								{subtitles.map(item => (
									<option
										key={item.path}
										value={item.path}
									>
										CC · {subtitleLabel(entry.name, item.name)}
									</option>
								))}
							</select>
						)}
						<button
							type="button"
							aria-label={t("files.viewer.video.speed")}
							className={viewerStyles.video__text}
							onClick={() => {
								const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
								setSpeed(next);
								const element = video();
								if (element) element.playbackRate = next;
							}}
						>
							{speed}×
						</button>
						{document.pictureInPictureEnabled && (
							<button
								type="button"
								aria-label={t("files.viewer.video.pip")}
								className={viewerStyles.video__button}
								onClick={() => void video()?.requestPictureInPicture().catch(() => undefined)}
							>
								<PictureInPictureIcon size={20} />
							</button>
						)}
						<button
							type="button"
							aria-label={t("files.viewer.video.fullscreen")}
							className={viewerStyles.video__button}
							onClick={() => {
								if (document.fullscreenElement) void document.exitFullscreen();
								else void stageRef.current?.requestFullscreen().catch(() => undefined);
							}}
						>
							<FullscreenIcon size={20} />
						</button>
					</div>
				</div>
			</div>
		</>
	);
}

VideoViewer.displayName = "Viewer.Video";