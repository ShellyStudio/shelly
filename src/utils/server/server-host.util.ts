const DEFAULT_PORT = ":3100";

export const serverHost = (address: string): string => {
	const host = address.replace(/^https?:\/\//, "");
	return host.endsWith(DEFAULT_PORT) ? host.slice(0, -DEFAULT_PORT.length) : host;
}