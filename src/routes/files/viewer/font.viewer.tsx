import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import viewerStyles from "./viewer.module.scss";
import { fetchBytes, ViewerHint, ViewerLoading, ViewerMessage, ViewerProps, ViewerTools, ViewerTooBigError } from "./viewer.shared";
import { DOCUMENT_PREVIEW_BYTES } from "@/utils/files/file-preview.util";

const GLYPHS = "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюяABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789&@#%?!«»—–…€$₴№()[]{}";
const SIZES = [56, 36, 24, 16];

const fontName = (bytes: ArrayBuffer): string | null => {
	const view = new DataView(bytes);
	const tag = view.getUint32(0);
	if (tag !== 0x00010000 && tag !== 0x4f54544f && tag !== 0x74727565) return null;
	const tables = view.getUint16(4);
	for (let index = 0; index < tables; index++) {
		const at = 12 + index * 16;
		if (view.getUint32(at) !== 0x6e616d65) continue;
		const start = view.getUint32(at + 8);
		const count = view.getUint16(start + 2);
		const strings = start + view.getUint16(start + 4);
		let fallback: string | null = null;
		for (let record = 0; record < count; record++) {
			const base = start + 6 + record * 12;
			const platform = view.getUint16(base);
			const nameId = view.getUint16(base + 6);
			if (nameId !== 4) continue;
			const length = view.getUint16(base + 8);
			const offset = strings + view.getUint16(base + 10);
			const raw = new Uint8Array(bytes, offset, length);
			const text = platform === 3 || platform === 0 ? new TextDecoder("utf-16be").decode(raw) : new TextDecoder("latin1").decode(raw);
			if (platform === 3) return text;
			fallback = text;
		}
		return fallback;
	}
	return null;
}

export const FontViewer: React.FC<ViewerProps> = ({ url, entry }) => {
	const { t } = useTranslation();
	const [family, setFamily] = useState<{ css: string; name: string | null } | null>(null);
	const [error, setError] = useState<"failed" | "too-big" | null>(null);
	const [sample, setSample] = useState(() => t("files.viewer.font.sample"));
	const [weight, setWeight] = useState(400);

	useEffect(() => {
		let isActive = true;
		let added: FontFace | null = null;
		void (async () => {
			try {
				const bytes = await fetchBytes(url, entry.sizeBytes, DOCUMENT_PREVIEW_BYTES);
				const css = `shelly-preview-${Math.random().toString(36).slice(2)}`;
				const face = new FontFace(css, bytes, { weight: "100 900" });
				await face.load();
				if (!isActive) return;
				document.fonts.add(face);
				added = face;
				setFamily({ css, name: fontName(bytes) });
			} catch (caught) {
				if (isActive) setError(caught instanceof ViewerTooBigError ? "too-big" : "failed");
			}
		})();
		return () => {
			isActive = false;
			if (added) document.fonts.delete(added);
		}
	}, [url, entry.sizeBytes]);

	if (error) return <ViewerMessage text={t(error === "too-big" ? "files.viewer.too-big" : "files.viewer.failed")} />;
	if (!family) return <ViewerLoading />;
	const style = { fontFamily: `"${family.css}", sans-serif`, fontWeight: weight }

	return (
		<>
			<ViewerTools>
				<label className={viewerStyles.font__weight}>
					<span className={viewerStyles.muted}>{t("files.viewer.font.weight")}</span>
					<input
						type="range"
						min={100}
						max={900}
						step={50}
						value={weight}
						onChange={event => setWeight(Number(event.target.value))}
					/>
					<span className={viewerStyles.label}>{weight}</span>
				</label>
			</ViewerTools>
			{family.name && <ViewerHint>{family.name}</ViewerHint>}
			<div className={viewerStyles.scroll}>
				<div className={viewerStyles.font}>
					<input
						value={sample}
						aria-label={t("files.viewer.font.sample-label")}
						className={viewerStyles.font__input}
						onChange={event => setSample(event.target.value)}
					/>
					{SIZES.map(size => (
						<div
							key={size}
							className={viewerStyles.font__line}
						>
							<span className={viewerStyles.font__size}>{size}</span>
							<span style={{ ...style, fontSize: size }}>{sample || t("files.viewer.font.sample")}</span>
						</div>
					))}
					<div className={viewerStyles.font__glyphs}>
						{Array.from(GLYPHS).map(glyph => (
							<span
								key={glyph}
								style={style}
							>
								{glyph}
							</span>
						))}
					</div>
				</div>
			</div>
		</>
	);
}

FontViewer.displayName = "Viewer.Font";