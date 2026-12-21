const DEFAULT_PORT = ":3100";

export const serverHost = (address: string): string => {
	const host = address.replace(/^https?:\/\//, "");
	return host.endsWith(DEFAULT_PORT) ? host.slice(0, -DEFAULT_PORT.length) : host;
}

export const isTailscaleAddress = (address: string): boolean => {
	const host = serverHost(address).split(":")[0].toLowerCase();
	if (host.endsWith(".ts.net")) return true;
	const parts = host.split(".").map(Number);
	return parts.length === 4 && parts.every(part => Number.isInteger(part) && part >= 0 && part <= 255) && parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127;
}