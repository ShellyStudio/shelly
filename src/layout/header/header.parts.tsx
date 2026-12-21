import clsx from "clsx";
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { CategoryIcon, DangerIcon, LoginIcon, LogoutIcon, NotificationIcon, SearchIcon, SwapIcon, UploadIcon } from "@/assets/icons/iconly/bold";
import { BoxIcon, PlusIcon, RestoreIcon } from "@/assets/icons/custom";
import headerStyles from "./header.module.scss";
import { useDropdown } from "@/hooks/base-widget/dropdown.use";
import { useLeavingList } from "@/hooks/leaving-list.use";
import { useSavedServers } from "@/hooks/saved-servers.use";
import { useRealtimeEvent } from "@/hooks/realtime/realtime-event.use";
import { useRealtimeNode } from "@/hooks/realtime/realtime-node.use";
import { notificationsApi } from "@/api/notifications.api";
import { overviewApi } from "@/api/overview.api";
import { NAVIGATION } from "@/constants/navigation.constant";
import { SEARCH_SHORTCUT } from "@/constants/shortcut.constant";
import { IconComponent } from "@/interfaces/base-widgets.interface";
import { NotificationKind, ShellyNotification } from "@/interfaces/notification.interface";
import { Overview } from "@/interfaces/overview.interface";
import { ButtonIconWidget, ButtonWidget, CrossfadeWidget, DropdownMenuWidget, InputSearchWidget, PopupWidget, StyledTextWidget, TagWidget, TooltipWidget } from "@/widget";
import { CreateProjectPopup } from "@/routes/projects/create-project.popup";
import { formatRelative, pickLocalized } from "@/utils/format.util";
import { serverHost } from "@/utils/server/server-host.util";
import { serverName } from "@/utils/server/server-name.util";
import { fileLink } from "@/utils/files/file-link.util";

const NOTIFICATION_ICONS: Record<NotificationKind, IconComponent> = { snapshot: RestoreIcon, disk: DangerIcon, project: BoxIcon, "sign-in": LoginIcon, update: UploadIcon }

const Server: React.FC<{ server: string; onChangeServer: () => void; onSwitchServer: (key: string) => void }> = ({ server, onChangeServer, onSwitchServer }) => {
	const { t } = useTranslation();
	const host = server.replace(/^https?:\/\//, "");
	const name = useSyncExternalStore(serverName.subscribe, serverName.get);
	const [servers] = useSavedServers();
	const others = servers.filter(item => !item.isCurrent);

	return (
		<DropdownMenuWidget
			variant="plain"
			label={t("header.server.label", { server: host })}
			trigger={(
				<span className={headerStyles.server}>
					<CategoryIcon size={18} />
					<StyledTextWidget
						size="s14"
						weight="w500"
						className={headerStyles.server__name}
					>
						{name ?? host}
					</StyledTextWidget>
				</span>
			)}
			items={[
				{
					content: (
						<StyledTextWidget
							size="s12"
							weight="w400"
							className={headerStyles.menu__note}
						>
							{t("header.server.connected", { server: server.replace(/^https?:\/\//, "") })}
						</StyledTextWidget>
					)
				},
				{ divider: true },
				...others.map(item => ({
					label: item.isSignedIn ? item.name ?? serverHost(item.address) : t("header.server.sign-in", { server: item.name ?? serverHost(item.address) }),
					icon: CategoryIcon,
					onClick: () => onSwitchServer(item.key)
				})),
				...(others.length > 0 ? [{ divider: true as const }] : []),
				{ label: t("header.server.change"), icon: SwapIcon, onClick: onChangeServer }
			]}
		/>
	);
}

Server.displayName = "Header.Server";

const Create: React.FC = () => {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const [isCreating, setIsCreating] = useState(false);

	return (
		<>
			<DropdownMenuWidget
				variant="plain"
				label={t("header.create.label")}
				trigger={(
					<span className={headerStyles.create}>
						<PlusIcon size={18} />
						<StyledTextWidget
							size="s14"
							weight="w600"
							className={headerStyles.create__text}
						>
							{t("header.create.label")}
						</StyledTextWidget>
					</span>
				)}
				items={[
					{ label: t("header.create.project"), icon: BoxIcon, onClick: () => setIsCreating(true) },
					{ label: t("header.create.upload"), icon: UploadIcon, onClick: () => navigate("/files") },
					{ label: t("header.create.snapshot"), icon: RestoreIcon, onClick: () => navigate("/storage") }
				]}
			/>
			<CreateProjectPopup
				isOpen={isCreating}
				onClose={() => setIsCreating(false)}
			/>
		</>
	);
}

Create.displayName = "Header.Create";

const Search: React.FC = () => {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	const [isOpen, setIsOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [overview, setOverview] = useState<Overview | null>(null);
	const bodyRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
				event.preventDefault();
				setIsOpen(true);
			}
		}
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, []);

	useEffect(() => {
		if (!isOpen) return;
		setQuery("");
		void overviewApi.get().then(setOverview).catch(() => undefined);
		const timer = setTimeout(() => bodyRef.current?.querySelector("input")?.focus(), 50);
		return () => clearTimeout(timer);
	}, [isOpen]);

	const groups = useMemo(() => {
		const needle = query.trim().toLowerCase();
		const matches = (text: string) => !needle || text.toLowerCase().includes(needle);
		const language = i18n.language;
		return [
			{
				key: "sections",
				items: NAVIGATION.map(item => ({ key: item.key, title: t(`navigation.${item.key}`), text: "", to: item.to, icon: CategoryIcon, image: null as string | null }))
			},
			{
				key: "projects",
				items: (overview?.projects ?? []).map(project => ({
					key: project.id, title: pickLocalized(project.name, language), text: pickLocalized(project.description, language), to: `/projects/${project.id}`, icon: BoxIcon, image: project.logo
				}))
			},
			{
				key: "files",
				items: (overview?.recentFiles ?? []).map(file => ({
					key: file.id, title: file.name, text: formatRelative(file.modifiedAt, language), to: fileLink(file.volume, file.path), icon: UploadIcon, image: null
				}))
			}
		].map(group => ({ ...group, items: group.items.filter(item => matches(item.title) || matches(item.text)) })).filter(group => group.items.length > 0);
	}, [query, overview, t, i18n.language]);

	const open = (to: string) => {
		setIsOpen(false);
		navigate(to);
	}

	return (
		<>
			<TooltipWidget
				text={t("header.search.open")}
				shortcut={SEARCH_SHORTCUT}
			>
				<ButtonIconWidget
					variant="square"
					icon={SearchIcon}
					label={t("header.search.open")}
					size={20}
					onClick={() => setIsOpen(true)}
				/>
			</TooltipWidget>
			<PopupWidget
				isOpen={isOpen}
				title={t("header.search.title")}
				position="top"
				closeLabel={t("header.search.close")}
				onClose={() => setIsOpen(false)}
			>
				<div
					ref={bodyRef}
					className={headerStyles.search}
				>
					<InputSearchWidget
						borderRadius="12px"
						value={query}
						placeholder={t("header.search.placeholder")}
						clearLabel={t("header.search.clear")}
						className={headerStyles.search__input}
						onChange={setQuery}
					/>
					<div className={headerStyles.search__results}>
						{groups.length === 0 && (
							<StyledTextWidget
								size="s14"
								weight="w400"
								className={headerStyles.search__empty}
							>
								{t("header.search.empty")}
							</StyledTextWidget>
						)}
						{groups.map(group => (
							<section
								key={group.key}
								className={headerStyles.search__group}
							>
								<StyledTextWidget
									size="s12"
									weight="w500"
									className={headerStyles.search__heading}
								>
									{t(`header.search.${group.key}`)}
								</StyledTextWidget>
								{group.items.map(({ key, title, text, to, icon: Icon, image }) => (
									<button
										key={key}
										type="button"
										disabled={!to}
										className={headerStyles.search__item}
										onClick={() => to && open(to)}
									>
										<span
											aria-hidden
											className={headerStyles.search__icon}
										>
											{image ? (
												<img
													alt=""
													src={image}
													className={headerStyles.search__image}
												/>
											) : <Icon size={16} />}
										</span>
										<span className={headerStyles.search__body}>
											<StyledTextWidget
												size="s14"
												weight="w500"
												className={headerStyles.search__title}
											>
												{title}
											</StyledTextWidget>
											{text && (
												<StyledTextWidget
													size="s12"
													weight="w400"
													className={headerStyles.search__text}
												>
													{text}
												</StyledTextWidget>
											)}
										</span>
										{!to && (
											<TagWidget
												tone="neutral"
												isPlain
											>
												{t("header.search.soon")}
											</TagWidget>
										)}
									</button>
								))}
							</section>
						))}
					</div>
				</div>
			</PopupWidget>
		</>
	);
}

Search.displayName = "Header.Search";

const Notifications: React.FC = () => {
	const { t, i18n } = useTranslation();
	const navigate = useNavigate();
	const { open, openUpward, menuStyle, ref, menuRef, toggleOpen } = useDropdown({ align: "end", matchWidth: false });
	const [notifications, setNotifications] = useState<ShellyNotification[]>([]);
	const unread = notifications.filter(notification => !notification.isRead).length;
	const freshNotifications = new Set(useLeavingList(notifications, notification => notification.id).filter(row => row.isNew).map(row => row.key));
	const label = unread > 0 ? t("header.notifications.unread", { count: unread }) : t("header.notifications.open");

	const load = useCallback(async () => {
		setNotifications(await notificationsApi.list());
	}, []);

	const { status } = useRealtimeNode("notifications", load);
	const isConnected = status === "ready";
	useRealtimeEvent("notifications:updated", () => void load().catch(() => undefined));

	const readAll = () => {
		const unreadIds = new Set(notifications.filter(notification => !notification.isRead).map(notification => notification.id));
		setNotifications(current => current.map(notification => ({ ...notification, isRead: true })));
		void notificationsApi.readAll().catch(() => {
			setNotifications(current => current.map(notification => (unreadIds.has(notification.id) ? { ...notification, isRead: false } : notification)));
		});
	}

	return (
		<div
			ref={ref}
			className={headerStyles.notifications}
		>
			<TooltipWidget text={label}>
				<button
					type="button"
					aria-label={label}
					aria-haspopup="dialog"
					aria-expanded={open}
					className={clsx(
						headerStyles.square,
						{
							[headerStyles["square--open"]]: open
						}
					)}
					onClick={toggleOpen}
				>
					<NotificationIcon size={20} />
					<span
						aria-hidden
						className={clsx(
							headerStyles.notifications__dot,
							{
								[headerStyles["notifications__dot--shown"]]: unread > 0
							}
						)}
					/>
				</button>
			</TooltipWidget>
			{createPortal(
				<div
					ref={menuRef}
					role="dialog"
					aria-label={t("header.notifications.title")}
					className={clsx(
						headerStyles.panel,
						{
							[headerStyles["panel--up"]]: openUpward,
							[headerStyles["panel--open"]]: open
						}
					)}
					style={menuStyle}
				>
					<div className={headerStyles.panel__header}>
						<StyledTextWidget
							size="s16"
							weight="w600"
						>
							{t("header.notifications.title")}
						</StyledTextWidget>
						<button
							type="button"
							disabled={unread === 0 || !isConnected}
							className={headerStyles.panel__action}
							onClick={readAll}
						>
							{t("header.notifications.read-all")}
						</button>
					</div>
					<CrossfadeWidget swapKey={notifications.length === 0 ? "empty" : "list"}>
						{notifications.length === 0 ? (
							<StyledTextWidget
								size="s14"
								weight="w400"
								className={headerStyles.search__empty}
							>
								{t("header.notifications.empty")}
							</StyledTextWidget>
						) : (
							<ul className={headerStyles.panel__list}>
								{notifications.map(notification => {
									const Icon = NOTIFICATION_ICONS[notification.kind];
									return (
										<li
											key={notification.id}
											className={clsx(
												headerStyles.notification,
												{
													[headerStyles["notification--unread"]]: !notification.isRead,
													[headerStyles["notification--new"]]: freshNotifications.has(notification.id),
													[headerStyles["notification--link"]]: !!notification.journalId
												}
											)}
											{...(notification.journalId ? {
												role: "link",
												tabIndex: 0,
												title: t("header.notifications.journal"),
												onClick: () => {
													toggleOpen();
													navigate(`/journal?entry=${notification.journalId}`);
												},
												onKeyDown: (event: React.KeyboardEvent) => {
													if (event.key !== "Enter") return;
													toggleOpen();
													navigate(`/journal?entry=${notification.journalId}`);
												}
											} : {})}
										>
											<span
												aria-hidden
												className={clsx(
													headerStyles.search__icon,
													{
														[headerStyles["search__icon--warning"]]: notification.kind === "disk"
													}
												)}
											>
												<Icon size={16} />
											</span>
											<span className={headerStyles.search__body}>
												<StyledTextWidget
													size="s14"
													weight="w500"
													className={headerStyles.search__title}
												>
													{pickLocalized(notification.title, i18n.language)}
												</StyledTextWidget>
												<StyledTextWidget
													size="s12"
													weight="w400"
													className={headerStyles.search__text}
												>
													{pickLocalized(notification.text, i18n.language)}
												</StyledTextWidget>
											</span>
											<StyledTextWidget
												size="s12"
												weight="w400"
												className={headerStyles.notification__time}
											>
												{formatRelative(notification.at, i18n.language)}
											</StyledTextWidget>
										</li>
									);
								})}
							</ul>
						)}
					</CrossfadeWidget>
				</div>,
				document.body
			)}
		</div>
	);
}

Notifications.displayName = "Header.Notifications";

const SignOut: React.FC<{ onSignOut: () => void }> = ({ onSignOut }) => {
	const { t } = useTranslation();
	const [isConfirming, setIsConfirming] = useState(false);

	return (
		<>
			<TooltipWidget text={t("header.sign-out.label")}>
				<button
					type="button"
					aria-label={t("header.sign-out.label")}
					className={headerStyles.square}
					onClick={() => setIsConfirming(true)}
				>
					<LogoutIcon size={20} />
				</button>
			</TooltipWidget>
			<PopupWidget
				isOpen={isConfirming}
				title={t("header.sign-out.title")}
				closeLabel={t("header.sign-out.cancel")}
				footer={(
					<>
						<ButtonWidget
							variant="secondary"
							borderRadius="12px"
							text={t("header.sign-out.cancel")}
							onClick={() => setIsConfirming(false)}
						/>
						<ButtonWidget
							variant="primary"
							borderRadius="12px"
							text={t("header.sign-out.label")}
							onClick={onSignOut}
						/>
					</>
				)}
				onClose={() => setIsConfirming(false)}
			>
				<StyledTextWidget
					size="s14"
					weight="w400"
					className={headerStyles.dialog__text}
				>
					{t("header.sign-out.text")}
				</StyledTextWidget>
			</PopupWidget>
		</>
	);
}

SignOut.displayName = "Header.SignOut";

export const Header = { Server, Create, Search, Notifications, SignOut }