import { MapChanges, MapEdge, MapNode, ModuleRow, ProjectMapView, ProjectModule, ProjectModules } from "@/interfaces/project-map.interface";
import { ProjectFileChange } from "@/interfaces/projects.interface";

const node = (id: string, kind: MapNode["kind"], label: string, file: string | null, line: number | null, extra: Partial<MapNode> = {}): MapNode => ({
	id, kind, label, detail: null, file, line, isPublic: false, isClosed: false, isMissing: false, requestsToday: kind === "endpoint" ? 0 : null, errorsToday: kind === "endpoint" ? 0 : null, averageMs: null, lastRun: null, ...extra
});

const CHANGES: MapChanges = {
	since: "1.4.1",
	addedNodes: ["job:thumbnails", "network:api.openai.com"],
	removedNodes: [node("endpoint:POST /photos/import", "endpoint", "POST /photos/import", "src/main.ts", 61)],
	addedEdges: ["job:thumbnails>network:api.openai.com>sends", "job:thumbnails>table:photos>writes", "endpoint:DELETE /photos/:id>volume:tank/photos>writes"],
	removedEdges: [{ from: "endpoint:POST /photos/import", to: "table:photos", kind: "writes", label: "INSERT photos" }],
	changedEdges: [{ key: "endpoint:GET /albums/:id>table:photos>reads", added: ["SELECT photos"], removed: [] }]
}

export const projectMapPreviewMock = (id: string, changes: ProjectFileChange[]): ProjectMapView => ({
	...projectMapMock(id),
	changes: changes.length === 0 ? null : { ...CHANGES, since: "1.4.2", removedNodes: [], removedEdges: [] }
});

export const projectMapMock = (id: string): ProjectMapView => {
	if (id === "bot") {
		return {
			nodes: [
				node("endpoint:POST /webhook", "endpoint", "POST /webhook", "src/main.ts", 14, { isPublic: true, requestsToday: 37 }),
				node("site", "site", "site", null, null),
				node("store", "store", "store", "src/main.ts", 18),
				node("network:api.telegram.org", "network", "api.telegram.org", "src/main.ts", 22)
			],
			edges: [
				{ from: "site", to: "endpoint:POST /webhook", kind: "calls", label: null },
				{ from: "endpoint:POST /webhook", to: "store", kind: "writes", label: null },
				{ from: "endpoint:POST /webhook", to: "network:api.telegram.org", kind: "sends", label: null }
			],
			unknown: [],
			changes: null
		}
	}
	const nodes: MapNode[] = [
		node("page:ui/App.tsx", "page", "src/App.tsx", "ui/src/App.tsx", 1),
		node("page:ui/Album.tsx", "page", "src/Album.tsx", "ui/src/Album.tsx", 1),
		node("widget:latest", "widget", "Latest album", "shelly.toml", 12, { detail: "widgets/latest.html" }),
		node("edge", "edge", "Cloudflare edge", null, null, { detail: "128 files · 3f9a1c2" }),
		node("site", "site", "site", null, null),
		node("endpoint:GET /albums", "endpoint", "GET /albums", "src/main.ts", 24, { isPublic: true, requestsToday: 128, averageMs: 42 }),
		node("endpoint:GET /albums/:id", "endpoint", "GET /albums/:id", "src/main.ts", 31, { isPublic: true, requestsToday: 54, errorsToday: 3, averageMs: 310 }),
		node("endpoint:POST /albums", "endpoint", "POST /albums", "src/main.ts", 40, { requestsToday: 3 }),
		node("endpoint:PAGE /albums/:id", "endpoint", "PAGE /albums/:id", "src/seo.ts", 5, { isPublic: true, detail: "indexed", requestsToday: 1284, averageMs: 38 }),
		node("endpoint:PAGE /sitemap.xml", "endpoint", "PAGE /sitemap.xml", "src/seo.ts", 14, { isPublic: true, detail: "indexed", requestsToday: 3, averageMs: 120 }),
		node("endpoint:DELETE /photos/:id", "endpoint", "DELETE /photos/:id", "src/main.ts", 52),
		node("endpoint:GET /stats", "endpoint", "GET /stats", "ui/src/App.tsx", 12, { isMissing: true, requestsToday: null }),
		node("job:thumbnails", "job", "thumbnails", "src/jobs.ts", 6, { detail: "15m", lastRun: { at: Date.now() - 4 * 60 * 1000, durationMs: 8400, isFailed: false } }),
		node("job:backup", "job", "backup", "src/jobs.ts", 21, { detail: "0 3 * * *", lastRun: { at: Date.now() - 7 * 60 * 60 * 1000, durationMs: 95000, isFailed: true } }),
		node("table:albums", "table", "albums", "migrations/001-albums.sql", 1),
		node("table:photos", "table", "photos", "migrations/001-albums.sql", 9),
		node("volume:tank/photos", "volume", "tank/photos", "src/main.ts", 4, { detail: "settings.volume" }),
		node("remote:archive", "remote", "archive", "src/jobs.ts", 3),
		node("notify", "notify", "notifications", "src/jobs.ts", 30),
		node("network:api.openai.com", "network", "api.openai.com", "src/jobs.ts", 12, { isClosed: true }),
		node("endpoint:WS /albums/:id/live", "endpoint", "WS /albums/:id/live", "src/live.ts", 8),
		node("trigger:watch:volume:tank/photos:/inbox", "trigger", "watch /inbox", "src/live.ts", 20, { detail: "tank/photos" }),
		node("trigger:on:disk", "trigger", "on disk", "src/live.ts", 31),
		node("device:tv", "device", "tv", "src/live.ts", 4),
		node("device:kitchen", "device", "kitchen", "src/live.ts", 5, { isClosed: true }),
		node("computer", "computer", "this computer", "ui/widgets/latest.html", 9, { detail: "cpu, memory" }),
		node("gpu", "gpu", "gpu", "src/jobs.ts", 9, { isClosed: true }),
		node("project:downloads", "project", "downloads", "src/jobs.ts", 16),
		node("torrent", "torrent", "torrents", "src/jobs.ts", 24, { isClosed: true })
	];
	const edges: MapEdge[] = [
		{ from: "page:ui/App.tsx", to: "endpoint:GET /albums", kind: "calls", label: null },
		{ from: "computer", to: "widget:latest", kind: "sends", label: "app.computer" },
		{ from: "page:ui/App.tsx", to: "endpoint:POST /albums", kind: "calls", label: null },
		{ from: "page:ui/App.tsx", to: "endpoint:GET /stats", kind: "calls", label: null },
		{ from: "page:ui/Album.tsx", to: "endpoint:GET /albums/:id", kind: "calls", label: null },
		{ from: "page:ui/Album.tsx", to: "endpoint:DELETE /photos/:id", kind: "calls", label: null },
		{ from: "edge", to: "site", kind: "sends", label: "static files" },
		{ from: "site", to: "endpoint:GET /albums", kind: "calls", label: null },
		{ from: "site", to: "endpoint:GET /albums/:id", kind: "calls", label: null },
		{ from: "site", to: "endpoint:PAGE /albums/:id", kind: "calls", label: "HTTPS" },
		{ from: "site", to: "endpoint:PAGE /sitemap.xml", kind: "calls", label: "HTTPS" },
		{ from: "endpoint:PAGE /albums/:id", to: "table:albums", kind: "reads", label: "SELECT albums" },
		{ from: "endpoint:PAGE /sitemap.xml", to: "table:albums", kind: "reads", label: "SELECT albums" },
		{ from: "endpoint:GET /albums", to: "table:albums", kind: "reads", label: null },
		{ from: "endpoint:GET /albums/:id", to: "table:albums", kind: "reads", label: null },
		{ from: "endpoint:GET /albums/:id", to: "table:photos", kind: "reads", label: null },
		{ from: "endpoint:POST /albums", to: "table:albums", kind: "writes", label: null },
		{ from: "endpoint:DELETE /photos/:id", to: "table:photos", kind: "writes", label: null },
		{ from: "endpoint:DELETE /photos/:id", to: "volume:tank/photos", kind: "writes", label: null },
		{ from: "job:thumbnails", to: "volume:tank/photos", kind: "reads", label: null },
		{ from: "job:thumbnails", to: "table:photos", kind: "writes", label: null },
		{ from: "job:thumbnails", to: "network:api.openai.com", kind: "sends", label: null },
		{ from: "job:thumbnails", to: "gpu", kind: "sends", label: "upscale" },
		{ from: "job:thumbnails", to: "project:downloads", kind: "calls", label: "GET /torrents" },
		{ from: "job:backup", to: "torrent", kind: "reads", label: "list" },
		{ from: "job:backup", to: "volume:tank/photos", kind: "reads", label: null },
		{ from: "job:backup", to: "remote:archive", kind: "writes", label: null },
		{ from: "job:backup", to: "notify", kind: "sends", label: null },
		{ from: "page:ui/Album.tsx", to: "endpoint:WS /albums/:id/live", kind: "calls", label: "socket" },
		{ from: "endpoint:WS /albums/:id/live", to: "table:photos", kind: "reads", label: "SELECT photos" },
		{ from: "trigger:watch:volume:tank/photos:/inbox", to: "volume:tank/photos", kind: "reads", label: "watch" },
		{ from: "trigger:watch:volume:tank/photos:/inbox", to: "table:photos", kind: "writes", label: "INSERT photos" },
		{ from: "trigger:watch:volume:tank/photos:/inbox", to: "page:ui/App.tsx", kind: "sends", label: "live photos" },
		{ from: "trigger:on:disk", to: "notify", kind: "sends", label: "send" },
		{ from: "endpoint:POST /albums", to: "device:tv", kind: "sends", label: "play" },
		{ from: "trigger:on:disk", to: "device:kitchen", kind: "sends", label: "pause" }
	];
	const labelOf = (edge: MapEdge): string => {
		if (edge.label) return edge.label;
		const target = edge.to.split(":")[1] ?? edge.to;
		if (edge.to.startsWith("table:")) return `${edge.kind === "reads" ? "SELECT" : edge.from.startsWith("endpoint:DELETE") ? "DELETE" : "INSERT"} ${target}`;
		if (edge.kind === "calls") return edge.from === "site" ? "HTTPS" : `api.${edge.to.split(":")[1].split(" ")[0].toLowerCase()}`;
		if (edge.to.startsWith("network:")) return "fetch";
		if (edge.to === "notify") return "send";
		return edge.kind === "reads" ? "read" : "write";
	}
	return {
		nodes,
		edges: edges.map(edge => ({ ...edge, label: labelOf(edge) })),
		unknown: [
			{ file: "src/main.ts", line: 63, text: "database.all(`SELECT * FROM ${table} WHERE album = ?`, id)", reason: "dynamic-sql" },
			{ file: "src/main.ts", line: 70, text: "http.post(route, handlers.upload)", reason: "dynamic-name" },
			{ file: "src/old/export.ts", line: 12, text: "archive.write(`export/${name}.zip`, data)", reason: "unreached" }
		],
		changes: CHANGES
	}
}

const row = (name: string, side: string | null, line: number | null, key: string | null = null, isUnused = false): ModuleRow => ({ name, side, line, key, isUnused });
const exported = (file: string, name: string, side: string, line: number, isUnused = false): ModuleRow => row(name, side, line, `${file}#${name.replace(/\(.*$/, "")}`, isUnused);
const module = (id: string, kind: ProjectModule["kind"], lines: number | null, rows: ModuleRow[], extra: Partial<ProjectModule> = {}): ProjectModule => ({
	id, path: id.replace(/^src\//, "").replace(/^ui\/(js\/)?/, "").replace(/^package:/, ""), kind, lines, rows, isOrphan: false, users: null, ...extra
});

export const projectModulesMock = (): ProjectModules => ({
	modules: [
		module("src/main.ts", "entry", 10, []),
		module("ui/js/app.js", "page", 26, []),
		module("ui/js/pages/books.js", "page", 66, [exported("ui/js/pages/books.js", "renderBooks(page, onChange)", "function", 6)]),
		module("ui/js/pages/loans.js", "page", 51, [exported("ui/js/pages/loans.js", "renderLoans(page, onChange)", "function", 4)]),
		module("ui/js/pages/readers.js", "page", 39, [exported("ui/js/pages/readers.js", "renderReaders(page)", "function", 4)]),
		module("src/routes/books.ts", "route", 38, [row("GET /books", ":8", 8), row("GET /books/:id", ":10", 10), row("POST /books", ":16", 16), row("DELETE /books/:id", ":27", 27), row("GET /covers/:isbn", ":35", 35)]),
		module("src/routes/loans.ts", "route", 19, [row("GET /loans", ":5", 5), row("POST /loans", ":7", 7), row("POST /loans/:id/return", ":16", 16)]),
		module("src/routes/readers.ts", "route", 12, [row("GET /readers", ":4", 4), row("POST /readers", ":6", 6)]),
		module("src/routes/shelf.ts", "route", 13, [row("GET /shelf", ":4", 4), row("GET /shelf/stats", ":9", 9)]),
		module("src/jobs/reminders.ts", "job", 9, [row("reminders", "0 9 * * *", 4)]),
		module("src/jobs/backup.ts", "job", 12, [row("backup", "0 4 * * 0", 5)]),
		module("src/services/catalog.ts", "service", 47, [exported("src/services/catalog.ts", "Found", "type", 3, true), exported("src/services/catalog.ts", "lookupIsbn(isbn)", "Found | null", 25)]),
		module("src/services/covers.ts", "service", 17, [exported("src/services/covers.ts", "shelf", "const", 3), exported("src/services/covers.ts", "coverPath(isbn)", "string", 5), exported("src/services/covers.ts", "saveCover(isbn)", "boolean", 7), exported("src/services/covers.ts", "dropCover(isbn)", "void", 14)]),
		module("src/services/isbn.ts", "service", 9, [exported("src/services/isbn.ts", "normalizeIsbn(text)", "string", 1, true)], { isOrphan: true }),
		module("src/db/books.ts", "db", 40, [exported("src/db/books.ts", "Book", "type", 3), exported("src/db/books.ts", "NewBook", "type", 13, true), exported("src/db/books.ts", "listBooks(search)", "Book[]", 21), exported("src/db/books.ts", "findBook(id)", "Book | null", 27), exported("src/db/books.ts", "addBook(book)", "Book | null", 32), exported("src/db/books.ts", "removeBook(id)", "void", 37), exported("src/db/books.ts", "countBooks()", "number", 39)]),
		module("src/db/loans.ts", "db", 27, [exported("src/db/loans.ts", "openLoans()", "Loan[]", 12), exported("src/db/loans.ts", "lend(bookId, readerId, days)", "void", 16), exported("src/db/loans.ts", "giveBack(loanId)", "void", 23), exported("src/db/loans.ts", "overdueLoans()", "Loan[]", 25)]),
		module("src/db/readers.ts", "db", 17, [exported("src/db/readers.ts", "listReaders()", "Reader[]", 10), exported("src/db/readers.ts", "addReader(name, contact)", "void", 14), exported("src/db/readers.ts", "findReader(id)", "Reader", 16, true)]),
		module("package:@shelly/sdk", "package", null, [row("database", "5", null), row("http", "4", null), row("api", "4", null), row("settings", "3", null), row("jobs", "2", null), row("storage", "2", null), row("log", "2", null), row("notifications", "1", null)], { users: 16 })
	],
	links: [
		{ from: "src/main.ts", to: "src/routes/books.ts", kind: "imports", names: ["import"] },
		{ from: "src/main.ts", to: "src/routes/loans.ts", kind: "imports", names: ["import"] },
		{ from: "src/main.ts", to: "src/routes/readers.ts", kind: "imports", names: ["import"] },
		{ from: "src/main.ts", to: "src/routes/shelf.ts", kind: "imports", names: ["import"] },
		{ from: "src/main.ts", to: "src/jobs/reminders.ts", kind: "imports", names: ["import"] },
		{ from: "src/main.ts", to: "src/jobs/backup.ts", kind: "imports", names: ["import"] },
		{ from: "ui/js/app.js", to: "ui/js/pages/books.js", kind: "imports", names: ["renderBooks"] },
		{ from: "ui/js/app.js", to: "ui/js/pages/loans.js", kind: "imports", names: ["renderLoans"] },
		{ from: "ui/js/app.js", to: "ui/js/pages/readers.js", kind: "imports", names: ["renderReaders"] },
		{ from: "ui/js/pages/books.js", to: "src/routes/books.ts", kind: "calls", names: ["GET /books", "POST /books", "DELETE /books/:id"] },
		{ from: "ui/js/pages/loans.js", to: "src/routes/loans.ts", kind: "calls", names: ["GET /loans", "POST /loans"] },
		{ from: "ui/js/pages/readers.js", to: "src/routes/readers.ts", kind: "calls", names: ["GET /readers", "POST /readers"] },
		{ from: "src/routes/books.ts", to: "src/db/books.ts", kind: "imports", names: ["addBook", "findBook", "listBooks", "removeBook"] },
		{ from: "src/routes/books.ts", to: "src/services/catalog.ts", kind: "imports", names: ["lookupIsbn"] },
		{ from: "src/routes/books.ts", to: "src/services/covers.ts", kind: "imports", names: ["coverPath", "dropCover", "saveCover", "shelf"] },
		{ from: "src/routes/loans.ts", to: "src/db/books.ts", kind: "imports", names: ["findBook"] },
		{ from: "src/routes/loans.ts", to: "src/db/loans.ts", kind: "imports", names: ["giveBack", "lend", "openLoans"] },
		{ from: "src/routes/readers.ts", to: "src/db/readers.ts", kind: "imports", names: ["addReader", "listReaders"] },
		{ from: "src/routes/shelf.ts", to: "src/db/books.ts", kind: "imports", names: ["countBooks", "listBooks"] },
		{ from: "src/jobs/reminders.ts", to: "src/db/loans.ts", kind: "imports", names: ["overdueLoans"] },
		{ from: "src/db/books.ts", to: "src/services/covers.ts", kind: "cycle", names: ["coverPath"] },
		{ from: "src/services/covers.ts", to: "src/db/books.ts", kind: "cycle", names: ["Book"] }
	]
})