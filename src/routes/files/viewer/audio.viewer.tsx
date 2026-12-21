import clsx from "clsx";
import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import viewerStyles from "./viewer.module.scss";
import { AudioTags, flacEnd, id3Size, readFlac, readId3, TAG_LIMIT } from "./audio-tags.util";
import { fetchRange, thumbnailOf, useCoverFile, useIslandMedia, useMediaState, ViewerHint, ViewerMessage, ViewerProps } from "./viewer.shared";
import { clockOf } from "./video.viewer";
import { MusicIcon, NextIcon, PauseIcon, PlayIcon, PreviousIcon } from "./viewer-icons";
import { extensionOf, previewKind } from "@/utils/files/file-preview.util";

const HEAD_BYTES = 256 * 1024;
const WAVE_LIMIT = 48 * 1024 * 1024;
const BARS = 120;

const tagsOf = async (url: string, name: string): Promise<AudioTags | null> => {
	const extension = extensionOf(name);
	if (extension !== "mp3" && extension !== "flac") return null;
	let bytes = await fetchRange(url, 0, HEAD_BYTES - 1);
	const needed = extension === "mp3" ? id3Size(bytes) : flacEnd(bytes) ?? 0;
	if (needed > bytes.length) bytes = await fetchRange(url, 0, Math.min(needed, TAG_LIMIT) - 1);
	return extension === "mp3" ? readId3(bytes) : readFlac(bytes);
}

const peaksOf = async (url: string): Promise<number[]> => {
	const response = await fetch(url);
	const context = new AudioContext();
	try {
		const audio = await context.decodeAudioData(await response.arrayBuffer());
		const channel = audio.getChannelData(0);
		const size = Math.floor(channel.length / BARS);
		const peaks: number[] = [];
		for (let bar = 0; bar < BARS; bar++) {
			let sum = 0;
			for (let index = bar * size; index < (bar + 1) * size; index += 16) sum += Math.abs(channel[index]);
			peaks.push(sum / (size / 16));
		}
		const highest = Math.max(...peaks, 0.0001);
		return peaks.map(peak => peak / highest);
	} finally {
		void context.close();
	}
}

export const AudioViewer: React.FC<ViewerProps> = ({ url, entry, volume: drive, siblings, onOpen }) => {
	const { t } = useTranslation();
	const audioRef = useRef<HTMLAudioElement>(null);
	const [tags, setTags] = useState<AudioTags | null>(null);
	const [cover, setCover] = useState<string | null>(null);
	const [thumbnail, setThumbnail] = useState<string | null>(null);
	const coverFile = useCoverFile(drive, entry, siblings);
	const [peaks, setPeaks] = useState<number[] | null>(null);
	const [volume, setVolume] = useState(0.8);
	const [isFailed, setIsFailed] = useState(false);
	const tracks = siblings.filter(item => previewKind(item.name) === "audio");
	const index = tracks.findIndex(item => item.path === entry.path);
	const next = tracks[index + 1] ?? null;
	const previous = index > 0 ? tracks[index - 1] : null;
	const mediaState = useMediaState(audioRef, url, {
		onEnded: () => next && onOpen(next),
		onError: () => setIsFailed(true)
	});
	const { time, duration, isPlaying } = mediaState;
	useIslandMedia(audioRef, {
		title: tags?.title ?? entry.name.replace(/\.[^.]+$/, ""),
		subtitle: [tags?.artist, tags?.album].filter(Boolean).join(" — ") || null,
		cover: thumbnail ?? coverFile.thumbnail,
		state: mediaState,
		onNext: next ? () => onOpen(next) : null,
		onPrevious: previous ? () => onOpen(previous) : null
	});

	useEffect(() => {
		let isActive = true;
		let made: string | null = null;
		setThumbnail(null);
		void tagsOf(url, entry.name).catch(() => null).then(found => {
			if (!isActive || !found) return;
			setTags(found);
			if (found.cover) {
				made = URL.createObjectURL(found.cover);
				setCover(made);
				void thumbnailOf(found.cover).catch(() => null).then(small => isActive && setThumbnail(small));
			}
		});
		if (entry.sizeBytes <= WAVE_LIMIT) void peaksOf(url).then(found => isActive && setPeaks(found)).catch(() => undefined);
		return () => {
			isActive = false;
			if (made) URL.revokeObjectURL(made);
		}
	}, [url, entry.name, entry.sizeBytes]);

	useEffect(() => {
		if (audioRef.current) audioRef.current.volume = volume;
	}, [volume]);

	const toggle = () => {
		const audio = audioRef.current;
		if (!audio) return;
		if (audio.paused) void audio.play().catch(() => undefined);
		else audio.pause();
	}

	const seekAt = (ratio: number) => {
		const audio = audioRef.current;
		if (audio && duration) audio.currentTime = ratio * duration;
	}

	if (isFailed) return <ViewerMessage text={t("files.viewer.audio.unsupported")} />;

	const title = tags?.title ?? entry.name.replace(/\.[^.]+$/, "");
	const subtitle = [tags?.artist, tags?.album].filter(Boolean).join(" — ");
	const meta = [tags?.track ? t("files.viewer.audio.track", { track: tags.track }) : null, tags?.year, tags?.quality ? t("files.viewer.audio.quality", tags.quality) : null].filter(Boolean).join(" · ");
	const played = duration ? time / duration : 0;

	return (
		<div className={viewerStyles.audio}>
			{tags?.cover && <ViewerHint>{t("files.viewer.audio.from-file")}</ViewerHint>}
			<audio
				ref={audioRef}
				src={url}
				autoPlay
			/>
			<div className={viewerStyles.audio__head}>
				{cover ? (
					<img
						src={cover}
						alt={t("files.viewer.audio.cover")}
						className={viewerStyles.audio__cover}
					/>
				) : (
					<span className={clsx(
						viewerStyles.audio__cover,
						viewerStyles["audio__cover--empty"]
					)}>
						<MusicIcon size={56} />
					</span>
				)}
				<div className={viewerStyles.audio__meta}>
					{meta && <span className={viewerStyles.muted}>{meta}</span>}
					<strong className={viewerStyles.audio__title}>{title}</strong>
					{subtitle && <span className={viewerStyles.audio__artist}>{subtitle}</span>}
					<div className={viewerStyles.audio__controls}>
						<button
							type="button"
							aria-label={t("files.viewer.audio.previous")}
							disabled={!previous}
							className={viewerStyles.audio__skip}
							onClick={() => previous && onOpen(previous)}
						>
							<PreviousIcon size={22} />
						</button>
						<button
							type="button"
							aria-label={t(isPlaying ? "files.viewer.pause" : "files.viewer.play")}
							className={viewerStyles.audio__play}
							onClick={toggle}
						>
							{isPlaying ? <PauseIcon size={22} /> : <PlayIcon size={22} />}
						</button>
						<button
							type="button"
							aria-label={t("files.viewer.audio.next")}
							disabled={!next}
							className={viewerStyles.audio__skip}
							onClick={() => next && onOpen(next)}
						>
							<NextIcon size={22} />
						</button>
						<label className={viewerStyles.audio__volume}>
							<span className={viewerStyles.muted}>{t("files.viewer.audio.volume")}</span>
							<input
								type="range"
								min={0}
								max={1}
								step={0.01}
								value={volume}
								onChange={event => setVolume(Number(event.target.value))}
							/>
						</label>
					</div>
				</div>
			</div>
			<div className={viewerStyles.audio__timeline}>
				{peaks ? (
					<button
						type="button"
						aria-label={t("files.viewer.video.position")}
						className={viewerStyles.audio__wave}
						onClick={event => {
							const box = event.currentTarget.getBoundingClientRect();
							seekAt((event.clientX - box.left) / box.width);
						}}
					>
						{peaks.map((peak, bar) => (
							<span
								key={bar}
								className={clsx(
									viewerStyles.audio__bar,
									{
										[viewerStyles["audio__bar--played"]]: bar / BARS < played
									}
								)}
								style={{ height: `${Math.max(6, peak * 100)}%` }}
							/>
						))}
					</button>
				) : (
					<input
						type="range"
						min={0}
						max={duration || 0}
						step={0.1}
						value={time}
						aria-label={t("files.viewer.video.position")}
						className={viewerStyles.video__progress}
						style={{ "--played": `${played * 100}%`, "--buffered": "0%" } as React.CSSProperties}
						onChange={event => seekAt(Number(event.target.value) / (duration || 1))}
					/>
				)}
				<div className={viewerStyles.audio__times}>
					<span>{clockOf(time)}</span>
					<span>{clockOf(duration)}</span>
				</div>
			</div>
			{tracks.length > 1 && (
				<div className={viewerStyles.audio__list}>
					<span className={viewerStyles.audio__caption}>{t("files.viewer.audio.folder")}</span>
					<div className={viewerStyles.scroll}>
						{tracks.map(track => (
							<button
								key={track.path}
								type="button"
								aria-current={track.path === entry.path}
								className={viewerStyles.audio__item}
								onClick={() => track.path !== entry.path && onOpen(track)}
							>
								{track.name}
							</button>
						))}
					</div>
				</div>
			)}
		</div>
	);
}

AudioViewer.displayName = "Viewer.Audio";