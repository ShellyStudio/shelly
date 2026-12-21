import clsx from "clsx";
import React from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { CheckIcon } from "@/assets/icons/custom";
import { ArrowDown2Icon } from "@/assets/icons/iconly/bold";
import selectOptionStyles from "./select-option.module.scss";
import { useSelectOption } from "@/hooks/base-widget/select-option.use";
import { SelectOptionWidgetProps } from "@/interfaces/base-widgets.interface";
import { StyledTextWidget } from "@/widget/primitive/styled-text.widget";

export const SelectOptionWidget = React.memo<SelectOptionWidgetProps>(({
	options, value, placeholder, onChange, borderRadius = "12px", label, isIconOnlyTrigger = false, isDisabled = false
}) => {
	const { t } = useTranslation();
	const {
		open, openUpward, menuStyle, ref, menuRef, listId, activeIndex, selectedOption,
		setActiveIndex, toggleOpen, selectOption, handleKeyDown
	} = useSelectOption({ options, value, onChange, isIconOnlyTrigger, isDisabled });

	return (
		<div
			ref={ref}
			className={clsx(
				selectOptionStyles["select-option-widget"],
				{
					[selectOptionStyles["select-option-widget--icon-only"]]: isIconOnlyTrigger
				}
			)}
		>
			<button
				type="button"
				aria-haspopup="listbox"
				aria-expanded={open}
				aria-controls={listId}
				aria-activedescendant={open && activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined}
				aria-disabled={isDisabled}
				aria-label={isIconOnlyTrigger ? [label, selectedOption?.label].filter(Boolean).join(": ") : label}
				className={clsx(
					selectOptionStyles["select-option-widget__control"],
					{
						[selectOptionStyles["select-option-widget__control--radius-pill"]]: borderRadius === "40px",
						[selectOptionStyles["select-option-widget__control--interactive"]]: !isDisabled,
						[selectOptionStyles["select-option-widget__control--open"]]: open,
						[selectOptionStyles["select-option-widget__control--disabled"]]: isDisabled
					}
				)}
				onClick={() => {
					if (!isDisabled) toggleOpen();
				}}
				onKeyDown={handleKeyDown}
			>
				{selectedOption?.icon && (
					<span className={selectOptionStyles["select-option-widget__icon"]}>{selectedOption.icon}</span>
				)}
				{!isIconOnlyTrigger && (
					<StyledTextWidget
						size="s16"
						weight="w400"
						className={selectOptionStyles["select-option-widget__label"]}
					>
						{selectedOption?.label ?? placeholder ?? t("common.select-placeholder")}
					</StyledTextWidget>
				)}
				<ArrowDown2Icon
					size={18}
					className={clsx(
						selectOptionStyles["select-option-widget__arrow"],
						{
							[selectOptionStyles["select-option-widget__arrow--open"]]: open
						}
					)}
				/>
			</button>
			{createPortal(
				<div
					ref={menuRef}
					className={clsx(
						selectOptionStyles["select-option-widget__menu"],
						{
							[selectOptionStyles["select-option-widget__menu--auto-width"]]: isIconOnlyTrigger,
							[selectOptionStyles["select-option-widget__menu--up"]]: openUpward,
							[selectOptionStyles["select-option-widget__menu--down"]]: !openUpward,
							[selectOptionStyles["select-option-widget__menu--open"]]: open
						}
					)}
					style={menuStyle}
				>
					<ul
						id={listId}
						role="listbox"
						className={selectOptionStyles["select-option-widget__list"]}
						onMouseLeave={() => setActiveIndex(-1)}
					>
						{options.map((option, index) => (
							<li
								key={option.value}
								id={`${listId}-${index}`}
								role="option"
								data-index={index}
								aria-selected={option.value === value}
								className={clsx(
									selectOptionStyles["select-option-widget__item"],
									{
										[selectOptionStyles["select-option-widget__item--active"]]: index === activeIndex,
										[selectOptionStyles["select-option-widget__item--selected"]]: option.value === value
									}
								)}
								onMouseEnter={() => setActiveIndex(index)}
								onClick={() => selectOption(option.value)}
							>
								{option.icon && (
									<span className={selectOptionStyles["select-option-widget__icon"]}>{option.icon}</span>
								)}
								<StyledTextWidget
									size="s16"
									weight={option.value === value ? "w600" : "w400"}
									className={selectOptionStyles["select-option-widget__item-label"]}
								>
									{option.label}
								</StyledTextWidget>
								{option.value === value && (
									<CheckIcon
										size={16}
										className={selectOptionStyles["select-option-widget__check"]}
									/>
								)}
							</li>
						))}
					</ul>
				</div>,
				document.body
			)}
		</div>
	);
});

SelectOptionWidget.displayName = "SelectOptionWidget";