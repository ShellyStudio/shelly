import { dialogApi } from "@/api/dialog.api";
import i18n from "@/utils/i18n.util";
import { serverHost } from "@/utils/server/server-host.util";

const FILE_NAME = "shelly-recovery-codes.txt";

export const downloadRecoveryCodes = (codes: string[], server: string): Promise<boolean> => {
	const content = [
		i18n.t("recovery-file.title"),
		i18n.t("server.current", { server: serverHost(server) }),
		new Date().toLocaleString(i18n.language),
		"",
		...codes,
		"",
		i18n.t("recovery-file.note"),
		""
	].join("\n");
	return dialogApi.saveText(i18n.t("recovery-file.dialog"), FILE_NAME, content);
}