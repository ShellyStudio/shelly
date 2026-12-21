export type SettingsSection = "security" | "sessions" | "server" | "gpu" | "ai" | "github" | "notifications" | "app";

export type NotificationKey = "disk" | "sign-in" | "task-failed" | "project-stopped" | "update";

export interface Session {
	id: string;
	device: string;
	address: string;
	createdAt: number;
	lastSeenAt: number;
	isCurrent: boolean;
}

export interface Settings {
	server: {
		name: string;
		address: string;
		version: string;
		startedAt: number;
	}
	security: {
		passwordChangedAt: number;
		recoveryCodesLeft: number;
	}
	sessions: Session[];
	notifications: Record<NotificationKey, boolean>;
	tunnel: { account: string } | null;
}

export interface TunnelRights {
	workers: boolean;
	routes: boolean;
}