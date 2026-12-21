export const fileLink = (volume: string, path: string): string => {
	const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
	const params = new URLSearchParams({ volume, ...(folder ? { path: folder } : {}), open: path });
	return `/files?${params.toString()}`;
}