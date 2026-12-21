export const tunnelConnectMock = (token: string): { account: string } => {
	if (token.trim().length < 20) throw { status: 400, code: "tunnel-rejected", details: {} }
	return { account: "owner@example.com" }
}

export const tunnelRightsMock = (): { workers: boolean; routes: boolean } => {
	const isMissing = !!(window as { __previewNoWorkers?: boolean }).__previewNoWorkers;
	return { workers: !isMissing, routes: !isMissing }
}