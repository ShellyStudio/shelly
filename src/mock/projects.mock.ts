import {
	DnsRecord, LogLevel, PermissionKind, Project, ProjectDeploy, ProjectDomain, ProjectEdge,
	ProjectEndpoint, ProjectFile, ProjectFileChange, ProjectLog, ProjectPermission, Projects, ProjectSeo, SeoPreview, SettingField
} from "@/interfaces/projects.interface";

type MockProject = Omit<Project, "language" | "configFile" | "iconPath" | "isFailing">;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const MINUTE = 60 * 1000;
export const SITE_LOGO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#2F6BFF"/><path fill="#FFFFFF" d="M7 11a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2z"/></svg>')}`;

const days = (count: number) => ({ en: `${count} ${count === 1 ? "day" : "days"}`, ru: `${count} ${count === 1 ? "день" : count < 5 ? "дня" : "дней"}` });

const record = (name: string): DnsRecord => ({ type: "CNAME", name, value: "6f1c2d3e-8a4b-4c5d-9e0f-1a2b3c4d5e6f.cfargotunnel.com" });

const endpoint = (method: string | null, path: string, isPublic: boolean, requestsToday: number): ProjectEndpoint => ({
	id: `${method ?? "WS"} ${path}`, kind: method ? "http" : "ws", method, path, isPublic, requestsToday
});

const permission = (kind: PermissionKind, target: string | null = null, isGranted = true): ProjectPermission => ({
	key: target ? `${kind}:${target}` : kind, kind, target, isGranted
});

const logs = (now: number, lines: [number, LogLevel, string][]): ProjectLog[] => lines.map(([minutesAgo, level, text], index) => ({
	id: lines.length - index, time: now - minutesAgo * MINUTE, level, text
}));

export const domainCheckMock = (name: string): ProjectDomain["state"] => (name.includes("pending") ? "pending" : "active");

export const projectMock = (id: string): Project => {
	const found = projectsMock().projects.find(project => project.id === id);
	if (!found) throw { status: 404, code: "not-found", details: {} }
	return found;
}

export const edgeMock = (isOn: boolean): ProjectEdge | null => (isOn ? { state: "live", version: "3f9a1c2d4e5f6a7b", files: 128, bytes: 4_404_019, deployedAt: Date.now(), problem: null } : null);

export const seoMock = (id: string): ProjectSeo => (id === "files" ? {
	isIndexed: true,
	pages: [
		{ path: "/movies/:id", kind: "preview", cache: 600, requests: 1284, errors: 3, averageMs: 38 },
		{ path: "/blog/:slug", kind: "page", cache: 3600, requests: 96, errors: 0, averageMs: 12 }
	],
	hasSitemap: true,
	sitemapCount: 2340
} : { isIndexed: false, pages: [], hasSitemap: false, sitemapCount: null });

export const seoPreviewMock = (path: string): SeoPreview => {
	if (!path.startsWith("/")) throw { status: 400, code: "invalid-input", details: { fields: ["path"] } }
	const movie = /^\/movies\/([^/?]+)/.exec(path);
	if (!movie) return { url: `https://files.example.com${path}`, status: 200, ms: 4, title: "Кинотеатр", description: null, image: null, isProjectPage: false, isNoindex: false, warnings: ["no-page", "no-description", "no-image"] }
	return {
		url: `https://files.example.com${path}`,
		status: 200,
		ms: 38,
		title: "Дюна: Часть вторая",
		description: "Пол Атрейдес объединяется с Чани и фрименами, чтобы отомстить заговорщикам, уничтожившим его семью.",
		image: null,
		isProjectPage: true,
		isNoindex: false,
		warnings: ["no-image"]
	}
}

export const domainMock = (name: string, now = Date.now()): ProjectDomain => {
	if (name.includes("taken")) throw { status: 409, code: "domain-taken", details: {} }
	return { name, record: record(name), state: "pending", addedAt: now }
}

const files = (id: string, permissions: string, settings: string, main: string, ui: string | null): ProjectFile[] => [
	{
		path: "shelly.config.ts",
		content: `import { ${["defineProject", ...(permissions ? ["allow"] : []), ...(/\bsetting\./.test(settings) ? ["setting"] : [])].join(", ")} } from "@shelly/sdk";\n\nexport default defineProject({\n\tid: "${id}",\n\tpermissions: [${permissions}],\n\t${settings.replace(/\n {4}/g, "\n\t\t\t").replace(/\n {2}/g, "\n\t\t").replace(/\n}$/, "\n\t}")}\n});`
	},
	{ path: "src/main.ts", content: main },
	...(ui ? [{ path: "ui/index.html", content: ui }] : []),
	{ path: "package.json", content: `{\n\t"name": "${id}",\n\t"private": true,\n\t"type": "module",\n\t"dependencies": {\n\t\t"@shelly/sdk": "^1.0.0"\n\t}\n}` }
];

const PIXEL = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

const manyFiles = (): ProjectFile[] => [
	...["inbox", "sorter", "thumbnails", "duplicates", "albums", "metadata-reader-for-heic-and-raw-files"].map(name => ({ path: `src/jobs/${name}.ts`, content: `export const ${name.replace(/-/g, "_")} = async () => {};` })),
	...["exif", "geo", "dates", "paths", "hash"].map(name => ({ path: `src/lib/${name}.ts`, content: `export const ${name} = () => null;` })),
	...["google-photos", "icloud"].map(name => ({ path: `src/lib/importers/${name}/index.ts`, content: "export {};" })),
	{ path: "src/lib/importers/icloud/very-long-session-token-refresh-handler.ts", content: "export {};" },
	...["upload", "list", "delete", "share", "search"].map(name => ({ path: `src/routes/${name}.ts`, content: "export {};" })),
	...["App", "Gallery", "PhotoCard", "Toolbar", "UploadButton", "EmptyState"].map(name => ({ path: `ui/src/components/${name}.tsx`, content: `export const ${name} = () => null;` })),
	{ path: "ui/src/main.tsx", content: "import \"./style.css\";" },
	{ path: "ui/src/style.css", content: "body { margin: 0; }" },
	...["logo", "empty", "placeholder"].map(name => ({ path: `ui/public/images/${name}.png`, content: PIXEL, encoding: "base64" as const })),
	{ path: "ui/public/favicon.ico", content: PIXEL, encoding: "base64" as const },
	{ path: "README.md", content: "# Photos" },
	{ path: "tsconfig.json", content: "{}" },
	{ path: ".env.example", content: "TOKEN=" }
];

const page = (title: string, rows: string[]): string => `<!doctype html>
<html>
<head>
	<meta charset="utf-8">
	<title>${title}</title>
	<style>
		:root { color-scheme: light dark; font: 14px/1.5 system-ui, sans-serif; }
		body { margin: 0; padding: 24px; background: Canvas; color: CanvasText; }
		h1 { margin: 0 0 16px; font-size: 20px; }
		ul { margin: 0; padding: 0; }
		li { padding: 10px 12px; border-radius: 10px; list-style: none; }
		li:nth-child(odd) { background: color-mix(in srgb, CanvasText 6%, transparent); }
	</style>
</head>
<body>
	<h1>${title}</h1>
	<ul>
${rows.map(row => `\t\t<li>${row}</li>`).join("\n")}
	</ul>
</body>
</html>`;

export const deployMock = (version: string, changes: ProjectFileChange[], now = Date.now()): ProjectDeploy => {
	const broken = changes.find(change => change.content?.includes("FAIL"));
	if (broken) throw { status: 422, code: "build-failed", details: { file: broken.path } }
	const [major, minor, patch] = version.split(".").map(Number);
	return { version: `${major}.${minor}.${patch + 1}`, startedAt: now }
}

const ALLOW_CALLS: Record<PermissionKind, string> = {
	volume: "volume", remote: "remote", device: "device", public: "public", domain: "domain", jobs: "jobs", notify: "notifications", network: "network", gpu: "gpu", project: "project", torrent: "torrent", computer: "computer"
}

const permissionsSourceOf = (permissions: ProjectPermission[]): string => (
	permissions.length === 0 ? "permissions: []" : `permissions: [\n${permissions.map(item => `  allow.${ALLOW_CALLS[item.kind]}(${item.target ? JSON.stringify(item.target) : ""})`).join(",\n")}\n]`
);

const TOML_LISTS: [PermissionKind, string][] = [["network", "network"], ["volume", "volumes"], ["remote", "remotes"], ["device", "devices"], ["project", "projects"], ["computer", "computer"]];
const TOML_FLAGS: [PermissionKind, string][] = [["public", "public"], ["domain", "domain"], ["jobs", "jobs"], ["notify", "notifications"], ["gpu", "gpu"], ["torrent", "torrents"]];
const LEGACY_MOCKS = ["music"];
const PYTHON_MOCKS = ["notes"];
const FAILING_MOCKS = ["notes"];

const permissionsToml = (permissions: ProjectPermission[]): string => [
	"[permissions]",
	...TOML_LISTS.flatMap(([kind, key]) => {
		const targets = permissions.filter(item => item.kind === kind).map(item => JSON.stringify(item.target ?? ""));
		return targets.length > 0 ? [`${key} = [${targets.join(", ")}]`] : [];
	}),
	...TOML_FLAGS.flatMap(([kind, key]) => (permissions.some(item => item.kind === kind) ? [`${key} = true`] : []))
].join("\n");

const settingToml = (field: SettingField, value: unknown): string => {
	switch (field.kind) {
		case "number": return `{ type = "number", min = ${field.min}, max = ${field.max}, default = ${typeof value === "number" ? value : field.min} }`;
		case "choice": return `{ type = "choice", options = [${field.options.map(option => JSON.stringify(option.value)).join(", ")}] }`;
		default: return `{ type = "${field.kind}" }`;
	}
}

const settingsToml = (project: MockProject): string => ["[settings]", ...project.schema.map(field => `${field.key} = ${settingToml(field, project.values[field.key])}`)].join("\n");

const withSources = (data: { volumes: string[]; projects: MockProject[] }): Projects => ({ ...data, projects: data.projects.map((project): Project => {
	if (LEGACY_MOCKS.includes(project.id)) return { ...project, language: "typescript", configFile: "shelly.config.ts", iconPath: null, isFailing: false, permissionsSource: permissionsSourceOf(project.permissions) }
	const language = PYTHON_MOCKS.includes(project.id) ? "python" : "typescript";
	const permissions = permissionsToml(project.permissions);
	const settings = settingsToml(project);
	const config = [
		`id = "${project.id}"`,
		`language = "${language}"`,
		`name = { en = ${JSON.stringify(project.name.en)}, ru = ${JSON.stringify(project.name.ru)} }`,
		"",
		permissions,
		...(project.schema.length > 0 ? ["", settings] : [])
	].join("\n");
	return {
		...project,
		language,
		isRunning: project.isRunning && !FAILING_MOCKS.includes(project.id),
		isFailing: FAILING_MOCKS.includes(project.id),
		configFile: "shelly.toml",
		iconPath: project.customLogo ? "icon.png" : null,
		permissionsSource: permissions,
		schemaSource: project.schema.length > 0 ? settings : "[settings]",
		files: project.files.map(file => (file.path === "shelly.config.ts" ? { path: "shelly.toml", content: config } : file))
	}
}) });

export const projectsMock = (now = Date.now()): Projects => withSources({
	volumes: ["tank/files", "tank/photos", "tank/music", "tank/apps"],
	projects: [
		{
			id: "files",
			icon: "folder",
			name: { en: "Home storage", ru: "Домашнее хранение" },
			description: { en: "Your files on your disks", ru: "Свои файлы на своих дисках" },
			isRunning: true,
			version: "0.3.0",
			startedAt: now - 18 * DAY,
			schema: [
				{ key: "volume", kind: "volume", label: { en: "Volume for files", ru: "Том для файлов" }, hint: { en: "Where the project keeps its files.", ru: "Где лежат файлы проекта." } },
				{ key: "trashDays", kind: "number", min: 1, max: 365, unit: { en: "days", ru: "дней" }, label: { en: "Trash", ru: "Корзина" }, hint: { en: "Deleted files are kept this many days, then removed for good.", ru: "Удалённые файлы хранятся столько дней, потом удаляются насовсем." } },
				{ key: "videoPreviews", kind: "toggle", label: { en: "Video previews", ru: "Превью для видео" }, hint: { en: "Make a cover frame for every video. Runs at night.", ru: "Делать кадр-обложку для каждого видео. Работает ночью." } },
				{ key: "shareLinkTtl", kind: "choice", options: [{ value: "1d", label: days(1) }, { value: "7d", label: days(7) }, { value: "30d", label: days(30) }], label: { en: "Share links", ru: "Ссылки «поделиться»" }, hint: { en: "How long a link lives by default.", ru: "Сколько живёт ссылка по умолчанию." } },
				{ key: "cloudCopy", kind: "folders", label: { en: "Cloud copy", ru: "Копия в облако" }, hint: { en: "Folders copied encrypted outside the server.", ru: "Папки, которые копируются зашифрованно вне сервера." } }
			],
			values: { volume: "tank/files", trashDays: 30, videoPreviews: true, shareLinkTtl: "7d", cloudCopy: ["Documents", "Photos/2026"] },
			schemaSource: "settings: {\n  volume: setting.volume(),\n  trashDays: setting.number({\n    min: 1, max: 365,\n    default: 30\n  }),\n  videoPreviews: setting.toggle(),\n  shareLinkTtl: setting.choice(\n    [\"1d\", \"7d\", \"30d\"]\n  ),\n  cloudCopy: setting.folders()\n}",
			permissionsSource: "",
			files: files("files", 'allow.volume("tank/files"), allow.remote("archive"), allow.jobs()', "settings: {\n  volume: setting.volume(),\n  trashDays: setting.number({\n    min: 1, max: 365,\n    default: 30\n  }),\n  videoPreviews: setting.toggle(),\n  shareLinkTtl: setting.choice(\n    [\"1d\", \"7d\", \"30d\"]\n  ),\n  cloudCopy: setting.folders()\n}", "import { http, jobs, settings, storage } from \"@shelly/sdk\";\n\nconst files = storage.volume(settings.volume);\n\nhttp.get(\"/list\", async request => files.list(request.query.path ?? \"/\"));\n\nhttp.post(\"/upload\", async request => files.write(request.query.path, request.body));\n\njobs.every(\"clean-trash\", \"1d\", async () => {\n\tawait files.trash.clean({ olderThanDays: settings.trashDays });\n});", page("Home storage", ["Documents · 214 files", "Photos · 5 120 files", "Videos · 86 files", "Music · 1 842 files"])),
			siteLogo: SITE_LOGO,
			customLogo: null,
			endpoints: [
				endpoint("GET", "/apps/files/list", false, 412),
				endpoint("POST", "/apps/files/upload", false, 38),
				endpoint("GET", "/apps/files/share/:token", true, 96),
				endpoint(null, "/apps/files/events", false, 3)
			],
			domains: [{ name: "files.example.com", record: record("files.example.com"), state: "active", addedAt: now - 12 * DAY }],
			edge: { state: "live", version: "3f9a1c2d4e5f6a7b", files: 128, bytes: 4_404_019, deployedAt: now - 5 * 60_000, problem: null },
			logs: logs(now, [
				[2, "info", "GET /apps/files/list 200 · 14 ms"],
				[9, "info", "upload finished: Documents/contract.pdf · 2.4 MB"],
				[31, "warning", "share link 7f2a… expired, request rejected"],
				[64, "info", "cloud copy: 128 files → r2 archive · 3 min 12 s"],
				[190, "error", "preview failed: Videos/trip.mkv · unsupported codec"],
				[412, "info", "trash cleaned: 17 files · 1.1 GB"]
			]),
			permissions: [permission("volume", "tank/files"), permission("remote", "archive"), permission("public"), permission("domain"), permission("jobs"), permission("notify")],
			site: { isPublic: false, areFilesOpen: false, addresses: [] },
			limits: { livePages: 500, sockets: 1000 }
		},
		{
			id: "photos",
			icon: "camera",
			name: { en: "Phone photos", ru: "Фото с телефона" },
			description: { en: "Picks up new photos every hour", ru: "Забирает новые фото каждый час" },
			isRunning: true,
			version: "0.2.1",
			startedAt: now - 18 * DAY,
			schema: [
				{ key: "volume", kind: "volume", label: { en: "Volume for photos", ru: "Том для фото" }, hint: { en: "Where new photos land.", ru: "Куда складываются новые фото." } },
				{ key: "interval", kind: "choice", options: [{ value: "15m", label: { en: "15 minutes", ru: "15 минут" } }, { value: "1h", label: { en: "1 hour", ru: "1 час" } }, { value: "6h", label: { en: "6 hours", ru: "6 часов" } }], label: { en: "How often", ru: "Как часто забирать" }, hint: { en: "The phone is checked this often while it is at home.", ru: "Так часто проверяется телефон, пока он дома." } },
				{ key: "deleteFromPhone", kind: "toggle", label: { en: "Free up the phone", ru: "Освобождать телефон" }, hint: { en: "Delete photos from the phone a week after they are copied.", ru: "Удалять фото с телефона через неделю после копирования." } }
			],
			values: { volume: "tank/photos", interval: "1h", deleteFromPhone: false },
			schemaSource: "settings: {\n  volume: setting.volume(),\n  interval: setting.choice(\n    [\"15m\", \"1h\", \"6h\"]\n  ),\n  deleteFromPhone: setting.toggle()\n}",
			permissionsSource: "",
			files: [...files("photos", 'allow.volume("tank/photos"), allow.jobs(), allow.notifications()', "settings: {\n  volume: setting.volume(),\n  interval: setting.choice(\n    [\"15m\", \"1h\", \"6h\"]\n  ),\n  deleteFromPhone: setting.toggle()\n}", "import { http, jobs, notifications, settings, storage } from \"@shelly/sdk\";\n\nconst photos = storage.volume(settings.volume);\n\nhttp.post(\"/upload\", async request => photos.write(`inbox/${request.query.name}`, request.body));\n\njobs.every(\"pickup\", settings.interval, async () => {\n\tconst count = (await photos.list(\"inbox\")).length;\n\tif (count > 0) await notifications.send(`${count} new photos`);\n});", page("Phone photos", ["Today · 6 photos", "Yesterday · 23 photos", "This week · 141 photos"])), ...manyFiles()],
			siteLogo: null,
			customLogo: null,
			endpoints: [
				endpoint("POST", "/apps/photos/upload", false, 54),
				endpoint("GET", "/apps/photos/albums", false, 20)
			],
			domains: [],
			edge: null,
			logs: logs(now, [
				[18, "info", "phone check: 6 new photos copied"],
				[78, "info", "phone check: nothing new"],
				[138, "warning", "phone is not at home, check skipped"],
				[198, "info", "phone check: 23 new photos copied"]
			]),
			permissions: [permission("volume", "tank/photos"), permission("jobs"), permission("notify"), permission("gpu", null, false), permission("public", null, false)],
			site: { isPublic: false, areFilesOpen: false, addresses: [] },
			limits: { livePages: 500, sockets: 1000 }
		},
		{
			id: "bot",
			icon: "bot",
			name: { en: "Telegram bot", ru: "Telegram-бот" },
			description: { en: "Sends server notifications", ru: "Присылает уведомления сервера" },
			isRunning: true,
			version: "0.1.4",
			startedAt: now - 2 * DAY,
			schema: [
				{ key: "token", kind: "secret", label: { en: "Bot token", ru: "Токен бота" }, hint: { en: "From @BotFather. Kept encrypted on the server.", ru: "Из @BotFather. Хранится на сервере зашифрованным." } },
				{ key: "diskAlerts", kind: "toggle", label: { en: "Disk alerts", ru: "Тревоги по дискам" }, hint: { en: "Temperature, SMART and pool errors.", ru: "Температура, SMART и ошибки пула." } },
				{ key: "signInAlerts", kind: "toggle", label: { en: "Sign-ins", ru: "Входы" }, hint: { en: "Tell about every new sign-in.", ru: "Сообщать о каждом новом входе." } }
			],
			values: { token: "", diskAlerts: true, signInAlerts: true },
			savedSecrets: ["token"],
			schemaSource: "settings: {\n  token: setting.secret(),\n  diskAlerts: setting.toggle(),\n  signInAlerts: setting.toggle()\n}",
			permissionsSource: "",
			files: files("bot", 'allow.notifications(), allow.public(), allow.network("api.telegram.org")', "settings: {\n  token: setting.secret(),\n  diskAlerts: setting.toggle(),\n  signInAlerts: setting.toggle()\n}", "import { http, server, settings } from \"@shelly/sdk\";\n\nconst send = (text: string) => fetch(`https://api.telegram.org/bot${settings.token}/sendMessage`, {\n\tmethod: \"POST\",\n\tbody: JSON.stringify({ text })\n});\n\nserver.on(\"disk:alert\", alert => settings.diskAlerts && send(alert.text));\n\nhttp.post(\"/webhook\", async () => ({ ok: true }));", null),
			siteLogo: null,
			customLogo: null,
			endpoints: [endpoint("POST", "/apps/bot/webhook", true, 141)],
			domains: [{ name: "bot.example.com", record: record("bot.example.com"), state: "pending", addedAt: now - 2 * HOUR }],
			edge: null,
			logs: logs(now, [
				[5, "info", "message sent: disk temperature is back to normal"],
				[47, "error", "telegram: 401 Unauthorized — bot token is not set"],
				[47, "warning", "notification kept in the queue (1)"],
				[2880, "info", "started · version 0.1.4"]
			]),
			permissions: [permission("public"), permission("domain"), permission("notify"), permission("network", "api.telegram.org")],
			site: { isPublic: false, areFilesOpen: false, addresses: [] },
			limits: { livePages: 500, sockets: 1000 }
		},
		{
			id: "music",
			icon: "music",
			name: { en: "Music", ru: "Музыка" },
			description: { en: "Stopped by hand", ru: "Остановлен вручную" },
			isRunning: false,
			version: "0.1.0",
			startedAt: null,
			schema: [
				{ key: "volume", kind: "volume", label: { en: "Volume for music", ru: "Том для музыки" }, hint: { en: "Where the library lives.", ru: "Где лежит библиотека." } },
				{ key: "rescanHours", kind: "number", min: 1, max: 168, unit: { en: "hours", ru: "часов" }, label: { en: "Rescan", ru: "Пересканировать" }, hint: { en: "How often new tracks are looked for.", ru: "Как часто искать новые треки." } }
			],
			values: { volume: "tank/music", rescanHours: 24 },
			schemaSource: "settings: {\n  volume: setting.volume(),\n  rescanHours: setting.number({\n    min: 1, max: 168,\n    default: 24\n  })\n}",
			permissionsSource: "",
			files: files("music", 'allow.volume("tank/music"), allow.device("speaker"), allow.jobs()', "settings: {\n  volume: setting.volume(),\n  rescanHours: setting.number({\n    min: 1, max: 168,\n    default: 24\n  })\n}", "import { devices, http, jobs, settings, storage } from \"@shelly/sdk\";\n\nconst library = storage.volume(settings.volume);\n\nhttp.get(\"/tracks\", async () => library.list(\"/\"));\n\nhttp.get(\"/stream/:id\", async request => library.read(request.params.id));\n\njobs.every(\"rescan\", `${settings.rescanHours}h`, async () => library.scan());\n\nexport const speaker = devices.get(\"speaker\");", page("Music", ["Now playing · nothing", "Albums · 148", "Tracks · 1 842", "Speaker · not connected"])),
			siteLogo: null,
			customLogo: null,
			endpoints: [
				endpoint("GET", "/apps/music/tracks", false, 0),
				endpoint("GET", "/apps/music/stream/:id", false, 0),
				endpoint(null, "/apps/music/player", false, 0)
			],
			domains: [],
			edge: null,
			logs: logs(now, [
				[4320, "info", "stopped by the owner"],
				[4350, "info", "rescan finished: 1 842 tracks"]
			]),
			permissions: [permission("volume", "tank/music"), permission("device", "speaker"), permission("jobs"), permission("domain", null, false)],
			site: { isPublic: false, areFilesOpen: false, addresses: [] },
			limits: { livePages: 500, sockets: 1000 }
		},
		{
			id: "notes",
			icon: "folder",
			name: { en: "Notes", ru: "Заметки" },
			description: { en: "Family notes in Python", ru: "Семейные заметки на Python" },
			isRunning: true,
			version: "0.1.2",
			startedAt: now - 2 * HOUR,
			schema: [],
			values: {},
			schemaSource: "",
			permissionsSource: "",
			files: [
				{ path: "shelly.config.ts", content: "" },
				{ path: "src/main.py", content: "from shelly import database, http, log\n\ndatabase.migrate(\"migrations\")\n\n\n@http.get(\"/notes\")\ndef notes(request):\n    return database.all(\"SELECT * FROM notes ORDER BY id DESC\")\n\n\n@http.post(\"/notes\")\ndef add_note(request):\n    if not request.body or not request.body.get(\"text\"):\n        raise http.error(400, \"the note needs text\")\n    return database.run(\"INSERT INTO notes (text) VALUES (?)\", request.body[\"text\"])\n\n\nlog.info(\"started\")" },
				{ path: "migrations/001-notes.sql", content: "CREATE TABLE notes (id INTEGER PRIMARY KEY, text TEXT NOT NULL);" },
				{ path: "requirements.txt", content: "" }
			],
			siteLogo: null,
			customLogo: null,
			endpoints: [
				endpoint("GET", "/apps/notes/notes", false, 3),
				endpoint("POST", "/apps/notes/notes", false, 1)
			],
			domains: [],
			edge: null,
			logs: logs(now, [[120, "info", "started"]]),
			permissions: [],
			site: { isPublic: false, areFilesOpen: false, addresses: [] },
			limits: { livePages: 500, sockets: 1000 }
		}
	]
});