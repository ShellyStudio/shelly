import clsx from "clsx";
import { motion } from "framer-motion";
import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import layoutStyles from "./layout.module.scss";
import { useSlidingIndicator } from "@/hooks/base-widget/sliding-indicator.use";
import { useStuck } from "@/hooks/stuck.use";
import { useWholePixelWidth } from "@/hooks/whole-pixel-width.use";
import { useRealtime } from "@/context/realtime.context";
import { sessionApi } from "@/api/session.api";
import { settingsApi } from "@/api/settings.api";
import { NAVIGATION } from "@/constants/navigation.constant";
import { Header } from "@/layout/header/header.parts";
import { GpuHelperBar } from "@/layout/gpu-helper/gpu-helper.layout";
import { LogoLayout } from "@/layout/logo.layout";
import { UpdatesBar } from "@/layout/updates/updates.layout";
import { ScaleRouteWidget } from "@/widget";
import { connectionLost } from "@/utils/server/connection-lost.util";
import { serverName } from "@/utils/server/server-name.util";
import { session } from "@/utils/server/session.util";

const STUCK_AFTER_PX = 0;

export const AppLayout: React.FC<{ server: string; onChangeServer: () => void; onSwitchServer: (key: string) => void }> = ({ server, onChangeServer, onSwitchServer }) => {
	const { t } = useTranslation();
	const { isConnected } = useRealtime();
	const location = useLocation();
	const navigationWidth = useWholePixelWidth<HTMLElement>(NAVIGATION.map(item => t(`navigation.${item.key}`)).join("|"));
	const activeIndex = NAVIGATION.findIndex(item => item.to !== null && (item.to === "/" ? location.pathname === "/" : location.pathname.startsWith(item.to)));
	const { containerRef, itemsRef, indicator, transition } = useSlidingIndicator<HTMLElement, HTMLAnchorElement>(activeIndex, NAVIGATION.length);
	const header = useStuck<HTMLElement>(STUCK_AFTER_PX);
	const [serverVersion, setServerVersion] = useState<string | null>(null);

	useEffect(() => {
		if (isConnected) {
			connectionLost.set(false);
			return;
		}
		const timer = setTimeout(() => connectionLost.set(true), 2000);
		return () => clearTimeout(timer);
	}, [isConnected]);

	useEffect(() => () => connectionLost.set(false), []);
	useMemo(() => serverName.open(server), [server]);

	useEffect(() => {
		void settingsApi.get().then(settings => {
			serverName.set(settings.server.name);
			setServerVersion(settings.server.version);
		}).catch(() => undefined);
	}, [server]);

	const signOut = () => {
		void sessionApi.signOut().catch(() => undefined).finally(() => session.set(false));
	}

	return (
		<div className={layoutStyles.app}>
			<header
				ref={header.ref}
				className={clsx(
					layoutStyles.header,
					{
						[layoutStyles["header--stuck"]]: header.isStuck
					}
				)}
			>
				<div className={layoutStyles.header__side}>
					<LogoLayout />
					<Header.Server
						server={server}
						onChangeServer={onChangeServer}
						onSwitchServer={onSwitchServer}
					/>
				</div>
				<nav
					ref={element => {
						navigationWidth.ref.current = element;
						containerRef.current = element;
					}}
					aria-label={t("navigation.label")}
					className={layoutStyles.navigation}
				>
					{indicator && (
						<motion.span
							aria-hidden
							className={layoutStyles.navigation__indicator}
							initial={false}
							animate={indicator}
							transition={transition}
						/>
					)}
					{NAVIGATION.map((item, index) => (item.to ? (
						<NavLink
							key={item.key}
							ref={element => {
								itemsRef.current[index] = element;
							}}
							to={item.to}
							end={item.to === "/"}
							className={({ isActive }) => clsx(
								layoutStyles["navigation__link"],
								{
									[layoutStyles["navigation__link--active"]]: isActive
								}
							)}
						>
							{t(`navigation.${item.key}`)}
						</NavLink>
					) : (
						<span
							key={item.key}
							title={t("navigation.soon")}
							className={clsx(
								layoutStyles["navigation__link"],
								layoutStyles["navigation__link--soon"]
							)}
						>
							{t(`navigation.${item.key}`)}
						</span>
					)))}
				</nav>
				<div className={clsx(
					layoutStyles.header__side,
					layoutStyles["header__side--end"]
				)}>
					<Header.Create />
					<Header.Search />
					<Header.Notifications />
					<Header.SignOut onSignOut={signOut} />
				</div>
			</header>
			<UpdatesBar serverVersion={serverVersion} />
			<GpuHelperBar />
			<ScaleRouteWidget key={location.pathname.split("/")[1]}>
				<Outlet />
			</ScaleRouteWidget>
		</div>
	);
}