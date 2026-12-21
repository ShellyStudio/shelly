import clsx from "clsx";
import React from "react";
import paginationStyles from "./pagination.module.scss";
import { ArrowLeft2Icon, ArrowRight2Icon } from "@/assets/icons/iconly/bold";
import { useWholePixelWidth } from "@/hooks/whole-pixel-width.use";
import { PaginationWidgetProps } from "@/interfaces/base-widgets.interface";
import { ButtonIconWidget } from "@/widget/base-widget/button/button.widget";
import { StyledTextWidget } from "@/widget/primitive/styled-text.widget";

const SLOTS = 7;

const pageItems = (page: number, pageCount: number): (number | "gap-start" | "gap-end")[] => {
	if (pageCount <= SLOTS) return Array.from({ length: pageCount }, (_, index) => index + 1);
	if (page <= 4) return [1, 2, 3, 4, 5, "gap-end", pageCount];
	if (page >= pageCount - 3) return [1, "gap-start", pageCount - 4, pageCount - 3, pageCount - 2, pageCount - 1, pageCount];
	return [1, "gap-start", page - 1, page, page + 1, "gap-end", pageCount];
}

const PageText: React.FC<{ text: string }> = ({ text }) => {
	const textWidth = useWholePixelWidth<HTMLSpanElement>(text);

	return (
		<StyledTextWidget
			ref={textWidth.ref}
			size="s16"
			weight="w600"
			className={paginationStyles["pagination-widget__text"]}
		>
			{text}
		</StyledTextWidget>
	);
}

export const PaginationWidget = React.memo<PaginationWidgetProps>(({
	page, pageCount, hasNext, text, pageLabel, label, previousLabel, nextLabel, isDisabled = false, onChange
}) => (
	<nav
		aria-label={label}
		className={paginationStyles["pagination-widget"]}
		style={pageCount === undefined ? undefined : { "--page-width": `${Math.max(32, String(pageCount).length * 10 + 18)}px` } as React.CSSProperties}
	>
		<ButtonIconWidget
			icon={ArrowLeft2Icon}
			label={previousLabel}
			size={20}
			isDisabled={isDisabled || page <= 1}
			className={paginationStyles["pagination-widget__arrow"]}
			onClick={() => onChange(page - 1)}
		/>
		{pageCount === undefined
			? <PageText text={text ?? String(page)} />
			: (
				<span className={paginationStyles["pagination-widget__pages"]}>
					{pageItems(page, pageCount).map(item => (typeof item === "number"
						? (
							<button
								key={item}
								type="button"
								aria-label={pageLabel?.(item)}
								aria-current={item === page ? "page" : undefined}
								aria-disabled={isDisabled}
								className={clsx(
									paginationStyles["pagination-widget__page"],
									{
										[paginationStyles["pagination-widget__page--current"]]: item === page
									}
								)}
								onClick={() => {
									if (!isDisabled && item !== page) onChange(item);
								}}
							>
								<StyledTextWidget
									size="s14"
									weight="w600"
								>
									{item}
								</StyledTextWidget>
							</button>
						)
						: (
							<span
								key={item}
								aria-hidden
								className={paginationStyles["pagination-widget__gap"]}
							>
								…
							</span>
						)))}
				</span>
			)}
		<ButtonIconWidget
			icon={ArrowRight2Icon}
			label={nextLabel}
			size={20}
			isDisabled={isDisabled || !hasNext}
			className={paginationStyles["pagination-widget__arrow"]}
			onClick={() => onChange(page + 1)}
		/>
	</nav>
));

PaginationWidget.displayName = "PaginationWidget";