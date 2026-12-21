import { request } from "@/api/http.api";
import { command } from "@/api/tauri.api";
import { mocked, previewOr } from "@/api/mock.api";
import { NotificationKey, Settings, TunnelRights } from "@/interfaces/settings.interface";
import { tunnelConnectMock, tunnelRightsMock } from "@/mock/settings.mock";

export const settingsApi = {
	get: (): Promise<Settings> => request<Settings>("GET", "/settings"),
	changePassword: (current: string, next: string, code: string): Promise<void> => request<void>("POST", "/settings/password", { current, next, code }),
	recoveryCodes: (): Promise<string[]> => request<{ recoveryCodes: string[] }>("POST", "/settings/recovery-codes").then(result => result.recoveryCodes),
	endSession: (id: string): Promise<void> => request<void>("DELETE", `/sessions/${id}`),
	endOtherSessions: (): Promise<void> => request<void>("POST", "/sessions/end-others"),
	renameServer: (name: string): Promise<string> => request<{ name: string }>("POST", "/settings/server/name", { name }).then(result => result.name),
	restartServer: (): Promise<number> => mocked(() => Date.now(), 2000),
	connectTunnel: (token: string): Promise<{ account: string }> => previewOr(() => request<{ account: string }>("POST", "/settings/tunnel", { token }), () => tunnelConnectMock(token), 1200),
	openHelp: (page: "cloudflare-tokens" | "tailscale"): Promise<void> => command<void>("help_open", { page }, async () => {
		window.open(page === "tailscale" ? "https://tailscale.com/download" : "https://dash.cloudflare.com/profile/api-tokens", "_blank");
	}),
	tunnelRights: (): Promise<TunnelRights> => previewOr(() => request<TunnelRights>("GET", "/settings/tunnel/rights"), () => tunnelRightsMock(), 900),
	disconnectTunnel: (): Promise<void> => previewOr(() => request<void>("DELETE", "/settings/tunnel"), () => undefined, 700),
	setNotification: (key: NotificationKey, isEnabled: boolean): Promise<boolean> => (
		request<{ isEnabled: boolean }>("POST", "/settings/notifications", { key, isEnabled }).then(result => result.isEnabled)
	)
}