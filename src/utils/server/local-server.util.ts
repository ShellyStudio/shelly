const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

export const localPort = (address: string | null | undefined): number | null => {
	if (!address) return null;
	try {
		const url = new URL(address.includes("://") ? address : `http://${address}`);
		if (!LOCAL_HOSTS.includes(url.hostname)) return null;
		return Number(url.port) || 80;
	} catch {
		return null;
	}
}