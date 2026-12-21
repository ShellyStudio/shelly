import { useEffect, useState } from "react";
import { windowApi } from "@/api/window.api";

export const useIsMaximized = (): boolean => {
	const [isMaximized, setIsMaximized] = useState(false);

	useEffect(() => windowApi.onMaximizeChange(setIsMaximized), []);
	return isMaximized;
}