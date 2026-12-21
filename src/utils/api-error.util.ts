import { ApiError, toApiError } from "@/api/http.api";
import i18n from "@/utils/i18n.util";

const KNOWN = new Set([
	"network", "server-unavailable", "server-error", "forbidden", "too-large", "invalid-input", "too-many-attempts", "already-set-up", "not-set-up",
	"wrong-setup-key", "setup-expired", "wrong-code", "invalid-credentials", "invalid-address", "not-shelly", "no-server", "storage",
	"remote-denied", "domain-taken", "build-failed", "ai-key-rejected", "file-exists", "file-name", "file-busy", "not-found", "tunnel-rejected", "tunnel-unavailable", "tunnel-off", "jobs-not-allowed",
	"edge-rights", "edge-zone", "edge-no-site", "edge-no-domain", "edge-no-page", "edge-file-too-big", "edge-too-many-files", "edge-failed",
	"project-config", "project-not-running", "project-unavailable", "project-timeout", "already-exists",
	"storage-plain", "pool-name-taken", "storage-busy", "storage-failed", "pool-in-use", "pool-mirrored", "zfs-missing",
	"not-a-backup", "wrong-backup-password", "backup-damaged", "backup-newer", "backup-busy", "backup-interrupted", "server-not-empty", "backup-not-scheduled",
	"remote-no-bucket", "remote-wrong-region", "remote-unreachable", "git-failed", "git-nothing-to-commit", "git-dirty", "git-conflict", "git-no-remote", "git-rejected", "github-not-connected", "github-unavailable", "repository-private", "repository-missing", "not-a-project", "terminal-busy", "no-pool", "quota-below-used",
	"device-offline", "device-refused", "device-not-found", "gpu-not-found", "gpu-model-failed", "gpu-model-too-big", "gpu-no-space", "gpu-no-model", "gpu-llm-failed", "gpu-bad-request",
	"ssh-unreachable", "ssh-denied", "ssh-key-denied", "key-passphrase", "key-passphrase-wrong", "key-missing", "key-unreadable", "key-create-failed", "tailscale-key-invalid", "tailscale-unreachable", "ssh-lost", "sudo-denied", "no-sudo", "install-failed", "core-download", "no-core-release", "installing", "wsl-missing", "local-unsupported", "local-missing", "local-start-failed", "local-remove-failed", "wsl-denied", "wsl-enable-failed", "local-memory-invalid", "agent-config",
	"update-unsupported", "update-unavailable", "update-busy", "update-signature", "update-failed"
]);

export const errorMessage = (caught: unknown): string => {
	const error: ApiError = toApiError(caught);
	if (error.code === "too-many-attempts" && typeof error.details.retryAfter === "number") {
		return i18n.t("errors.too-many-attempts-wait", { minutes: Math.ceil(error.details.retryAfter / 60) });
	}
	return i18n.t(`errors.${KNOWN.has(error.code) ? error.code : "unknown"}`, error.details);
}