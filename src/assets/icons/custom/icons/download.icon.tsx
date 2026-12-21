import React from "react";

export const DownloadIcon = React.memo<{
	size?: number;
	className?: string;
}>(({ size = 24, className }) => (
	<svg
		width={size}
		height={size}
		viewBox="0 0 24 24"
		fill="none"
		aria-hidden
		className={className}
		xmlns="http://www.w3.org/2000/svg"
	>
		<path
			stroke="currentColor"
			strokeWidth="2.4"
			strokeLinecap="round"
			strokeLinejoin="round"
			d="M12 3.5V14.5M12 14.5L7.5 10M12 14.5L16.5 10M4 16.5V17.5C4 19.16 5.34 20.5 7 20.5H17C18.66 20.5 20 19.16 20 17.5V16.5"
		/>
	</svg>
));

DownloadIcon.displayName = "DownloadIcon";