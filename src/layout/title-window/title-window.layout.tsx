import clsx from "clsx";
import React, { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { WindowCloseIcon, WindowMaximizeIcon, WindowMinimizeIcon, WindowRestoreIcon } from "@/assets/icons/custom";
import titleWindowStyles from "./title-window.module.scss";
import { windowApi } from "@/api/window.api";
import { useIsMaximized } from "@/hooks/maximized.use";
import { NAUTILUS } from "@/layout/logo.layout";
import { ButtonIconWidget, RevealWidget, StyledTextWidget, TagWidget, TooltipWidget } from "@/widget";
import { connectionLost } from "@/utils/server/connection-lost.util";

const IS_MAC = navigator.userAgent.includes("Mac");

export const TitleWindowLayout: React.FC = () => {
	const { t } = useTranslation();
	const isMaximized = useIsMaximized();
	const isLost = useSyncExternalStore(connectionLost.subscribe, connectionLost.get);


	return (
		<div
			data-title-window
			data-tauri-drag-region="deep"
			className={clsx(
				titleWindowStyles["title-window-layout"],
				{
					[titleWindowStyles["title-window-layout--mac"]]: IS_MAC
				}
			)}
			onContextMenu={event => {
				if (IS_MAC || (event.target as HTMLElement).closest("button")) return;
				void windowApi.showSystemMenu();
			}}
			onDoubleClick={event => {
				if (!(event.target as HTMLElement).closest("button")) void windowApi.toggleMaximize();
			}}
		>
			<span className={titleWindowStyles["title-window-layout__brand"]}>
				<span
					aria-hidden
					className={titleWindowStyles["title-window-layout__logo"]}
				>
					<svg
						width="14"
						height="14"
						viewBox="0 0 64 64"
						fill="none"
						stroke="currentColor"
						strokeWidth="6"
						strokeLinecap="round"
						strokeLinejoin="round"
					>
						{NAUTILUS.map(path => <path key={path} d={path} />)}
					</svg>
				</span>
				<StyledTextWidget
					size="s14"
					weight="w600"
				>
					Shelly
				</StyledTextWidget>
				<RevealWidget
					isOpen={isLost}
					isHorizontal
				>
					<span className={titleWindowStyles["title-window-layout__status"]}>
						<TooltipWidget text={t("connection.lost-hint")}>
							<TagWidget
								tone="warning"
								hasDot
							>
								{t("connection.lost")}
							</TagWidget>
						</TooltipWidget>
					</span>
				</RevealWidget>
			</span>
			{!IS_MAC && (
				<div className={titleWindowStyles["title-window-layout__controls"]}>
					<ButtonIconWidget
						icon={WindowMinimizeIcon}
						label={t("window.minimize")}
						size={18}
						tabIndex={-1}
						hasPressAnimation={false}
						className={titleWindowStyles["title-window-layout__control"]}
						onClick={() => void windowApi.minimize()}
					/>
					<ButtonIconWidget
						icon={isMaximized ? WindowRestoreIcon : WindowMaximizeIcon}
						label={t(isMaximized ? "window.restore" : "window.maximize")}
						size={18}
						tabIndex={-1}
						hasPressAnimation={false}
						className={titleWindowStyles["title-window-layout__control"]}
						onClick={() => void windowApi.toggleMaximize()}
					/>
					<ButtonIconWidget
						icon={WindowCloseIcon}
						label={t("window.close")}
						size={18}
						tabIndex={-1}
						hasPressAnimation={false}
						className={clsx(
							titleWindowStyles["title-window-layout__control"],
							titleWindowStyles["title-window-layout__control--close"]
						)}
						onClick={() => void windowApi.close()}
					/>
				</div>
			)}
		</div>
	);
}