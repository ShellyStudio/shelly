import clsx from "clsx";
import React, { forwardRef } from "react";
import { createPortal } from "react-dom";
import { CheckIcon } from "@/assets/icons/custom";
import { ArrowDown2Icon } from "@/assets/icons/iconly/bold";
import dropdownMenuStyles from "./dropdown-menu.module.scss";
import { useDropdownMenu } from "@/hooks/base-widget/dropdown-menu.use";
import { DropdownMenuHandle, DropdownMenuWidgetProps } from "@/interfaces/base-widgets.interface";
import { TooltipWidget } from "@/widget/base-widget/tooltip/tooltip.widget";
import { StyledTextWidget } from "@/widget/primitive/styled-text.widget";

export const DropdownMenuWidget = React.memo(forwardRef<DropdownMenuHandle, DropdownMenuWidgetProps>(({
	trigger, items, label, variant = "control", borderRadius = "12px", isFullWidth = false
}, handleRef) => {
	const {
		open, openUpward, menuStyle, ref, menuRef, menuId, activeIndex, isAtPoint,
		setActiveIndex, toggleOpen, runItem, handleKeyDown
	} = useDropdownMenu(items, isFullWidth, handleRef);

	return (
		<div
			ref={ref}
			className={clsx(
				dropdownMenuStyles["dropdown-menu-widget"],
				{
					[dropdownMenuStyles["dropdown-menu-widget--full-width"]]: isFullWidth
				}
			)}
		>
			{trigger !== undefined && (
				<button
					type="button"
					aria-label={label}
					aria-haspopup="menu"
					aria-expanded={open}
					aria-controls={menuId}
					aria-activedescendant={open && activeIndex >= 0 ? `${menuId}-${activeIndex}` : undefined}
					className={clsx(
						dropdownMenuStyles["dropdown-menu-widget__control"],
						{
							[dropdownMenuStyles["dropdown-menu-widget__control--icon"]]: variant === "icon",
							[dropdownMenuStyles["dropdown-menu-widget__control--plain"]]: variant === "plain",
							[dropdownMenuStyles["dropdown-menu-widget__control--radius-pill"]]: borderRadius === "40px",
							[dropdownMenuStyles["dropdown-menu-widget__control--open"]]: open
						}
					)}
					onClick={toggleOpen}
					onKeyDown={handleKeyDown}
				>
					{trigger}
					{variant === "control" && (
						<ArrowDown2Icon
							size={18}
							className={clsx(
								dropdownMenuStyles["dropdown-menu-widget__arrow"],
								{
									[dropdownMenuStyles["dropdown-menu-widget__arrow--open"]]: open
								}
							)}
						/>
					)}
				</button>
			)}
			{createPortal(
				<div
					ref={menuRef}
					tabIndex={isAtPoint ? -1 : undefined}
					aria-activedescendant={isAtPoint && activeIndex >= 0 ? `${menuId}-${activeIndex}` : undefined}
					className={clsx(
						dropdownMenuStyles["dropdown-menu-widget__menu"],
						{
							[dropdownMenuStyles["dropdown-menu-widget__menu--up"]]: openUpward,
							[dropdownMenuStyles["dropdown-menu-widget__menu--down"]]: !openUpward,
							[dropdownMenuStyles["dropdown-menu-widget__menu--open"]]: open
						}
					)}
					style={menuStyle}
					onKeyDown={isAtPoint ? handleKeyDown : undefined}
				>
					<ul
						id={menuId}
						role="menu"
						className={dropdownMenuStyles["dropdown-menu-widget__list"]}
						onMouseLeave={() => setActiveIndex(-1)}
					>
						{items.map((entry, index) => {
							if ("divider" in entry) {
								return (
									<li
										key={index}
										role="separator"
										className={dropdownMenuStyles["dropdown-menu-widget__divider"]}
									/>
								);
							}

							if ("content" in entry) {
								return (
									<li
										key={index}
										role="none"
										className={dropdownMenuStyles["dropdown-menu-widget__content"]}
									>
										{entry.content}
									</li>
								);
							}

							const { label: itemLabel, icon: Icon, isDanger, disabledHint, isChecked } = entry;
							const itemBody = (
								<>
									{Icon && (
										<Icon
											size={18}
											className={dropdownMenuStyles["dropdown-menu-widget__item-icon"]}
										/>
									)}
									{!Icon && isChecked !== undefined && (
										<span className={dropdownMenuStyles["dropdown-menu-widget__item-icon-space"]} />
									)}
									<StyledTextWidget
										size="s16"
										weight="w400"
										className={dropdownMenuStyles["dropdown-menu-widget__item-label"]}
									>
										{itemLabel}
									</StyledTextWidget>
									{isChecked && (
										<CheckIcon
											size={16}
											className={dropdownMenuStyles["dropdown-menu-widget__item-check"]}
										/>
									)}
								</>
							);

							return (
								<li
									key={index}
									id={`${menuId}-${index}`}
									role={isChecked === undefined ? "menuitem" : "menuitemcheckbox"}
									aria-checked={isChecked}
									aria-disabled={!!disabledHint}
									className={clsx(
										dropdownMenuStyles["dropdown-menu-widget__item"],
										{
											[dropdownMenuStyles["dropdown-menu-widget__item--active"]]: index === activeIndex,
											[dropdownMenuStyles["dropdown-menu-widget__item--danger"]]: isDanger,
											[dropdownMenuStyles["dropdown-menu-widget__item--disabled"]]: !!disabledHint
										}
									)}
									onMouseEnter={() => setActiveIndex(disabledHint ? -1 : index)}
									onClick={() => {
										if (!disabledHint) runItem(entry);
									}}
								>
									{disabledHint && (
										<TooltipWidget
											text={disabledHint}
											className={dropdownMenuStyles["dropdown-menu-widget__item-hint"]}
										>
											{itemBody}
										</TooltipWidget>
									)}
									{!disabledHint && itemBody}
								</li>
							);
						})}
					</ul>
				</div>,
				document.body
			)}
		</div>
	);
}));

DropdownMenuWidget.displayName = "DropdownMenuWidget";