import { PermissionKind } from "@/interfaces/projects.interface";
import { Localized } from "@/interfaces/localized.interface";
import { SdkDoc, SdkParameter } from "@/interfaces/sdk.interface";
import { PYTHON_DOCS } from "@/mock/sdk-python.mock";

type Doc = Omit<SdkDoc, "module" | "isPlanned" | "variants"> & Partial<Pick<SdkDoc, "module">>;

const HTTP_PATH: SdkParameter = { name: "path", text: { en: "The path inside /apps/<project>, like /list or /share/:token.", ru: "Путь внутри /apps/<проект>, например /list или /share/:token." } }
const HTTP_HANDLER: SdkParameter = { name: "handler", text: { en: "Gets the request; what it returns is sent back as JSON.", ru: "Получает запрос; то, что вернёт, уходит в ответ как JSON." } }
const SQL_VALUES: SdkParameter = { name: "values", text: { en: "Values for the ? placeholders.", ru: "Значения для подстановок ?." } }
const LOG_TEXT: SdkParameter = { name: "text", text: { en: "The line.", ru: "Строка." } }

const http = (method: "get" | "post" | "put" | "delete"): Doc => ({
	name: `http.${method}`,
	signature: `http.${method}(path: string, handler: (request: Request) => unknown): void`,
	summary: {
		en: `Answers ${method.toUpperCase()} requests on a path of the project. The path is private until you make it public in the app.`,
		ru: `Отвечает на запросы ${method.toUpperCase()} по пути проекта. Путь приватный, пока вы не сделаете его публичным в приложении.`
	},
	parameters: [HTTP_PATH, HTTP_HANDLER],
	permission: null,
	example: `http.${method}("/tracks", async request => {\n\treturn library.list(request.query.path ?? "/");\n});`
});

const log = (level: "info" | "warn" | "error", summary: Localized): Doc => ({
	name: `log.${level}`,
	signature: `log.${level}(text: string): void`,
	summary,
	parameters: [LOG_TEXT],
	permission: null,
	example: `log.${level}("rescan finished");`
});

const project = (key: string, signature: string, summary: Localized, parameters: SdkParameter[], example: string): Doc => ({
	module: "shelly.toml",
	name: `project.${key}`,
	signature,
	summary,
	parameters,
	permission: null,
	example
});

const permission = (key: string, kind: PermissionKind, signature: string, summary: Localized, example: string): Doc => ({
	module: "shelly.toml",
	name: `permissions.${key}`,
	signature,
	summary,
	parameters: [],
	permission: kind,
	example: `[permissions]\n${example}`
});

const MEDIA_VOLUME: SdkParameter = { name: "volume", text: { en: "The volume the file is on. Usually taken from settings; the project needs that volume in volumes of [permissions].", ru: "Том, на котором лежит файл. Обычно берётся из настроек; этот том должен быть в volumes в [permissions]." } }
const MEDIA_PATH: SdkParameter = { name: "path", text: { en: "The file path inside the volume, like covers/album.jpg.", ru: "Путь к файлу внутри тома, например covers/album.jpg." } }

const media = (kind: "image" | "video" | "audio", summary: Localized, example: string): Doc => ({
	module: "@shelly/sdk/ui",
	name: `media.${kind}`,
	signature: `media.${kind}(volume: string, path: string): Promise<MediaFile>`,
	summary,
	parameters: [MEDIA_VOLUME, MEDIA_PATH],
	permission: "volume",
	example
});

const VOLUME_PATH: SdkParameter = { name: "path", text: { en: "A path inside the volume, like photos/2026.", ru: "Путь внутри тома, например photos/2026." } }

const method = (name: string, args: string, result: string, summary: Localized, parameters: SdkParameter[], example: string): Doc => ({
	name: `volume.${name}`,
	signature: `volume.${name}(${args}): ${result}`,
	summary: { en: `${summary.en} The same works on what storage.remote gives.`, ru: `${summary.ru} То же работает и для storage.remote.` },
	parameters,
	permission: null,
	example
});

const device = (name: string, args: string, result: string, summary: Localized, parameters: SdkParameter[], example: string): Doc => ({
	name: `device.${name}`,
	signature: `device.${name}(${args}): ${result}`,
	summary,
	parameters,
	permission: null,
	example
});

const api = (method: "get" | "post" | "put" | "delete", args: string, summary: Localized, example: string): Doc => ({
	module: "@shelly/sdk/ui",
	name: `api.${method}`,
	signature: `api.${method}<Data>(${args}): Promise<Data>`,
	summary,
	parameters: [
		{ name: "path", text: { en: "The handler path, like /videos. Errors from http.error come back as an exception with the status.", ru: "Путь обработчика, например /videos. Ошибки из http.error приходят исключением со статусом." } },
		...(args.includes("body") ? [{ name: "body", text: { en: "Anything that can be turned into JSON.", ru: "Всё, что превращается в JSON." } }] : [])
	],
	permission: null,
	example
});

const field = (type: string, extra: string, summary: Localized, parameters: SdkParameter[], example: string): Doc => ({
	module: "shelly.toml",
	name: `settings.${type}`,
	signature: `key = { type = "${type}"${extra} }`,
	summary,
	parameters,
	permission: null,
	example: `[settings]\n${example}`
});

const ui = (key: string, signature: string, summary: Localized, example: string): Doc => ({
	module: "shelly.toml",
	name: `ui.${key}`,
	signature,
	summary,
	parameters: [],
	permission: null,
	example: `[ui]\n${example}`
});

const widget = (key: string, signature: string, summary: Localized, example: string): Doc => ({
	module: "shelly.toml",
	name: `widgets.${key}`,
	signature,
	summary,
	parameters: [],
	permission: null,
	example: `[[widgets]]\n${example}`
});

const WIDGET_BASE = "id = \"now-playing\"\npage = \"widgets/now-playing.html\"\nsize = { width = 320, height = 160 }";

const JOB_NAME: SdkParameter = { name: "name", text: { en: "A short name, like clean-trash. The Tasks section shows the task under it, and lets you turn it off or run it by hand.", ru: "Короткое имя, например clean-trash. Под ним задача видна в разделе «Задачи», где её можно выключить или запустить вручную." } }

const DOCS: Doc[] = [
	project("id", "id = \"notes\"", { en: "The project id: 2–32 small latin letters, digits or -. It names the project's folder, address and container, so it cannot change after the project is created.", ru: "Id проекта: 2–32 маленькие латинские буквы, цифры или -. По нему названы папка, адрес и контейнер проекта, поэтому после создания он не меняется." }, [], "id = \"notes\""),
	project("language", "language = \"typescript\" | \"python\"", { en: "The language of the server code. typescript runs src/main.ts, python runs src/main.py. The page in ui is plain JavaScript, React or Vue either way.", ru: "Язык кода на сервере. typescript запускает src/main.ts, python — src/main.py. Страница в ui в любом случае на обычном JavaScript, React или Vue." }, [], "language = \"typescript\""),
	project("name", "name = \"Notes\" | { en = \"Notes\", ru = \"Заметки\" }", { en: "The name shown in the app. One text for every language, or a text per language.", ru: "Название в приложении. Один текст для всех языков или свой текст для каждого." }, [], "name = { en = \"Notes\", ru = \"Заметки\" }"),
	project("icon", "icon = \"assets/logo.svg\"", { en: "The project's icon: a picture file inside the project, so it travels with the code to git and back. PNG, JPEG, WebP, GIF, SVG or ICO up to 256 KB. It wins over the site's favicon. «Upload your own» in the app writes this file for you.", ru: "Значок проекта: файл картинки внутри проекта, поэтому он уходит вместе с кодом в git и возвращается обратно. PNG, JPEG, WebP, GIF, SVG или ICO до 256 КБ. Главнее значка сайта. Кнопка «Загрузить свой» в приложении сама кладёт этот файл." }, [], "icon = \"icon.png\""),
	project("description", "description = \"…\" | { en = \"…\", ru = \"…\" }", { en: "A short line about the project, shown under its name.", ru: "Короткая строка о проекте, видна под названием." }, [], "description = { en = \"Family notes\", ru = \"Семейные заметки\" }"),
	project("neighbors", "neighbors = [\"GET /rate\", \"/files/*\"]", {
		en: "The paths other projects on this server may call with projects.call, up to 50. A method in front opens only that method, :name matches any one part and /* everything below. Without this line the project is closed to neighbours. In the handler request.caller is the id of the project that asks, and isOwner is false.",
		ru: "Пути, которые другие проекты этого сервера могут вызывать через projects.call, до 50. Метод впереди открывает только его, :name — любая одна часть пути, /* — всё внутри. Без этой строки проект закрыт для соседей. В обработчике request.caller — id проекта, который спрашивает, а isOwner равно false."
	}, [], "neighbors = [\"GET /rate\"]"),
	permission("volumes", "volume", "volumes = [\"tank/files\"]", { en: "Asks for access to ZFS volumes. The project sees each one at /shelly/volumes/<pool>/<name> once the owner allows it.", ru: "Просит доступ к томам ZFS. Каждый том появляется у проекта в /shelly/volumes/<пул>/<имя>, когда владелец разрешит." }, "volumes = [\"tank/music\"]"),
	permission("network", "network", "network = [\"api.example.com\"]", { en: "Lets the project reach addresses on the internet, like api.telegram.org or *.example.com. Every other address stays closed. The owner sees every address on the Permissions tab.", ru: "Разрешает проекту обращаться к адресам в интернете, например api.telegram.org или *.example.com. Все остальные адреса закрыты. Владелец видит каждый адрес на вкладке «Разрешения»." }, "network = [\"api.telegram.org\"]"),
	permission("remotes", "remote", "remotes = [\"archive\"]", { en: "Asks for access to connected outside storages by their names from the Storage section.", ru: "Просит доступ к подключённым внешним хранилищам по их названиям из раздела «Хранилища»." }, "remotes = [\"archive\"]"),
	permission("devices", "device", "devices = [\"tv\"]", { en: "Asks for access to TVs, Chromecasts or speakers by their names from the Devices section.", ru: "Просит доступ к телевизорам, Chromecast или колонкам по их названиям из раздела «Устройства»." }, "devices = [\"tv\"]"),
	permission("computer", "computer", "computer = [\"system\" | \"cpu\" | \"memory\" | \"disks\" | \"network\" | \"battery\" | \"media\"]", {
		en: "Asks to see the computer the page is open on: its name and uptime (system), the processor load, memory, disks, network speed, battery, and what plays with the volume (media). The pages read it with app.computer in the Shelly app — in widgets, in the project's own window and on the Interface tab. The data stays on that computer and reaches the server only if the page sends it. The owner allows each part on the Permissions tab.",
		ru: "Просит видеть компьютер, на котором открыта страница: его имя и время работы (system), загрузку процессора, память, диски, скорость сети, батарею, а ещё что играет и громкость (media). Страницы читают это через app.computer в приложении Shelly — в виджетах, в собственном окне проекта и на вкладке «Интерфейс». Данные остаются на этом компьютере и попадают на сервер, только если страница сама их отправит. Каждую часть владелец разрешает на вкладке «Разрешения»."
	}, "computer = [\"cpu\", \"memory\", \"network\"]"),
	permission("public", "public", "public = true", { en: "Lets the project have paths that work without signing in.", ru: "Разрешает проекту пути, которые работают без входа." }, "public = true"),
	permission("domain", "domain", "domain = true", { en: "Lets the project be connected to its own domain.", ru: "Разрешает подключить к проекту собственный домен." }, "domain = true"),
	permission("jobs", "jobs", "jobs = true", { en: "Lets the project run background tasks.", ru: "Разрешает проекту фоновые задачи." }, "jobs = true"),
	permission("notifications", "notify", "notifications = true", { en: "Lets the project send notifications to the app.", ru: "Разрешает проекту присылать уведомления в приложение." }, "notifications = true"),
	permission("gpu", "gpu", "gpu = true", {
		en: "Asks for the server's graphics cards for heavy work like upscaling photos and video. The owner chooses which cards the project gets; each card is shared, so the work waits in its queue with other projects.",
		ru: "Просит видеокарты сервера для тяжёлой работы вроде апскейла фото и видео. Какие карты достанутся проекту, выбирает владелец; каждая карта общая, поэтому работа ждёт в её очереди вместе с другими проектами."
	}, "gpu = true"),
	permission("torrents", "torrent", "torrents = true", {
		en: "Lets the project download torrents to the volumes it may use. Shelly runs the engine apart from the project: it reaches the internet but not the home network. While it downloads, others in the swarm see the server's address.",
		ru: "Разрешает проекту скачивать торренты на тома, к которым у него есть доступ. Движок Shelly запускает отдельно от проекта: ему доступен интернет, но не домашняя сеть. Во время загрузки другие участники раздачи видят адрес сервера."
	}, "torrents = true"),
	permission("projects", "project", "projects = [\"currency\"]", {
		en: "Asks to call other projects on this server by their ids. Each one shows up on the Permissions tab; the called project answers only on the paths it opens to neighbours.",
		ru: "Просит вызывать другие проекты этого сервера по их id. Каждый виден на вкладке «Разрешения»; вызванный проект отвечает только на те пути, которые сам открыл соседям."
	}, "projects = [\"currency\"]"),
	field("volume", "", { en: "A ZFS volume picked in the project settings.", ru: "Том ZFS, который выбирают в настройках проекта." }, [], "library = { type = \"volume\" }"),
	field("number", ", min = 1, max = 10, default = 5", { en: "A whole number within limits.", ru: "Целое число в заданных пределах." },
		[{ name: "min, max, default", text: { en: "The smallest and largest value and the starting one.", ru: "Наименьшее, наибольшее и начальное значение." } }], "trashDays = { type = \"number\", min = 1, max = 365, default = 30 }"),
	field("toggle", "", { en: "A switch that is on or off.", ru: "Переключатель: включено или выключено." }, [], "videoPreviews = { type = \"toggle\" }"),
	field("choice", ", options = [\"a\", \"b\"]", { en: "One value out of a list.", ru: "Одно значение из списка." },
		[{ name: "options", text: { en: "The values to choose from.", ru: "Значения, из которых выбирают." } }], "interval = { type = \"choice\", options = [\"15m\", \"1h\", \"6h\"] }"),
	field("folders", "", { en: "Folders picked in the project settings.", ru: "Папки, которые выбирают в настройках проекта." }, [], "cloudCopy = { type = \"folders\" }"),
	field("secret", "", { en: "A token or a key. It is stored encrypted and never shown again in full.", ru: "Токен или ключ. Хранится в зашифрованном виде и целиком больше не показывается." }, [], "token = { type = \"secret\" }"),
	ui("framework", "framework = \"react\" | \"vue\"", {
		en: "Then the core installs the packages from ui/package.json on deploy, builds the ui folder with Vite and serves ui/dist. A failed build lands in the logs and the old version keeps running. Without [ui], ui/index.html is served as it is.",
		ru: "Тогда при выкладке ядро ставит пакеты из ui/package.json, собирает папку ui через Vite и отдаёт ui/dist. Если сборка упала, ошибка попадает в логи, а работать продолжает старая версия. Без [ui] страница ui/index.html отдаётся как есть."
	}, "framework = \"react\""),
	ui("build", "build = \"seo-build\"", { en: "Your own build: runs this script from ui/package.json instead of Vite.", ru: "Своя сборка: запускает этот скрипт из ui/package.json вместо Vite." }, "build = \"seo-build\""),
	ui("output", "output = \"dist\"", { en: "The folder inside ui that your own build makes, ui/dist by default. Works only together with build.", ru: "Папка внутри ui, которую делает своя сборка, по умолчанию ui/dist. Работает только вместе с build." }, "build = \"build\"\noutput = \"out/site\""),
	ui("window", "window = { width = 1100, height = 720, titlebar = false }", {
		en: "Lets the project open in its own window of the Shelly app, with its icon, its name and its own taskbar button and without the Shelly menu, so it looks like a separate program. titlebar = false hides the system title bar, and the page draws its own with app.window; true by default. On the Interface tab the owner opens the window and makes a shortcut — on the desktop and in Start on Windows, in Applications on a Mac, in the app menu on Linux — which opens it even when Shelly is closed. When the site is public, Chrome and Edge also offer to install it as an app on a computer or a phone, with the same name and icon. window = true takes 1100 × 720; sides are 320–3840. minWidth and minHeight keep the window from getting smaller, 60% of the size by default. Sign-in and permissions stay the same.",
		ru: "Позволяет открыть проект в собственном окне приложения Shelly — со своим значком, названием и кнопкой в панели задач, без меню Shelly, поэтому он выглядит как отдельная программа. titlebar = false убирает системный заголовок окна, и страница рисует свой через app.window; по умолчанию true. На вкладке «Интерфейс» владелец открывает окно и делает ярлык — на рабочем столе и в «Пуске» на Windows, в «Программах» на Mac, в меню приложений на Linux: он открывает окно, даже когда Shelly закрыт. Если сайт публичный, Chrome и Edge ещё и предлагают установить его как приложение на компьютер или телефон, с тем же названием и значком. window = true — это 1100 × 720; стороны от 320 до 3840. minWidth и minHeight не дают окну стать меньше, по умолчанию 60% от размера. Вход и разрешения те же."
	}, "window = { width = 1100, height = 720, titlebar = false }"),
	{
		module: "shelly.toml",
		name: "site.index",
		signature: "index = true",
		summary: {
			en: "Lets search engines into the public site. Without it every answer carries noindex and robots.txt closes the whole site, so a personal project never shows up in search. Pages for search engines come from http.page and http.sitemap.",
			ru: "Пускает поисковики на публичный сайт. Без этого каждый ответ идёт с noindex, а robots.txt закрывает весь сайт — личный проект никогда не попадёт в поиск. Страницы для поисковиков дают http.page и http.sitemap."
		},
		parameters: [],
		permission: null,
		example: "[site]\nindex = true"
	},
	ui("tv", "tv = \"tv/index.html\"", {
		en: "A separate page for a TV: big, without a mouse, moved around with the arrows of the remote. It opens in the TV's browser or on a Chromecast through device.show; the page gets the remote's buttons from app.on(\"key\").",
		ru: "Отдельная страница для телевизора: крупная, без мыши, управляется стрелками пульта. Открывается во встроенном браузере телевизора или на Chromecast через device.show; кнопки пульта страница получает из app.on(\"key\")."
	}, "tv = \"tv/index.html\""),
	widget("id", "id = \"now-playing\"", {
		en: "A desktop widget: a small page of the project that the owner adds from the Interface tab, drags to any place on any monitor and resizes. Each [[widgets]] block is one widget, up to ten. The id is 1–32 small latin letters, digits or -.",
		ru: "Виджет на рабочем столе: маленькая страница проекта, которую владелец добавляет на вкладке «Интерфейс», перетаскивает в любое место на любом мониторе и меняет размер. Каждый блок [[widgets]] — один виджет, всего до десяти. Id — 1–32 маленькие латинские буквы, цифры или -."
	}, WIDGET_BASE),
	widget("page", "page = \"widgets/now-playing.html\"", {
		en: "The widget's page inside ui. It is drawn by the project on a transparent background and talks to the server through @shelly/sdk/ui like any page: api, live, app.theme. With [ui] framework, Vite builds it next to index.html.",
		ru: "Страница виджета внутри ui. Её рисует сам проект на прозрачном фоне, а с сервером она говорит через @shelly/sdk/ui, как любая страница: api, live, app.theme. С [ui] framework Vite собирает её рядом с index.html."
	}, WIDGET_BASE),
	widget("name", "name = \"Now playing\" | { en = \"Now playing\", ru = \"Сейчас играет\" }", { en: "The name in the app's list of widgets. The id by default.", ru: "Название в списке виджетов в приложении. По умолчанию — id." }, `${"id = \"now-playing\""}\nname = { en = \"Now playing\", ru = \"Сейчас играет\" }\npage = \"widgets/now-playing.html\"\nsize = { width = 320, height = 160 }`),
	widget("size", "size = { width = 320, height = 160 }", { en: "The starting size in pixels, each side 80–1600.", ru: "Начальный размер в пикселях, каждая сторона 80–1600." }, WIDGET_BASE),
	widget("min", "min = { width = 240, height = 120 }  max = { width = 640, height = 320 }", { en: "How far the owner can shrink and grow the widget. Without them it goes from half to double its size.", ru: "Насколько владелец может уменьшить и увеличить виджет. Без них — от половины до двойного размера." }, `${"id = \"now-playing\""}\npage = \"widgets/now-playing.html\"\nsize = { width = 320, height = 160 }\nmin = { width = 240, height = 120 }\nmax = { width = 640, height = 320 }`),
	widget("glass", "glass = true | { opacity = 0.4 }", {
		en: "Puts the widget on frosted glass: Shelly blurs whatever is behind the window and tints it with the app theme. opacity is how much of the tint covers the blur, from 0 (only blur) to 1 (solid), 0.5 with glass = true. The page then keeps its background transparent and draws only its content. Windows and macOS blur natively; on Linux the tint is solid.",
		ru: "Ставит виджет на матовое стекло: Shelly размывает всё, что под окном, и тонирует цветом темы приложения. opacity — насколько тон перекрывает размытие, от 0 (только размытие) до 1 (сплошной цвет), при glass = true — 0.5. Страница тогда оставляет свой фон прозрачным и рисует только содержимое. Windows и macOS размывают системно, на Linux тон сплошной."
	}, `${"id = \"weather\""}\npage = \"widgets/weather.html\"\nsize = { width = 320, height = 160 }\nglass = { opacity = 0.4 }`),
	widget("resizable", "resizable = false", { en: "Keeps the widget at its size: the owner can move it but not resize it.", ru: "Оставляет виджет в его размере: двигать можно, менять размер — нет." }, `${"id = \"cover\""}\npage = \"widgets/cover.html\"\nsize = { width = 200, height = 200 }\nresizable = false`),
	{
		name: "settings",
		signature: "settings: Record<string, SettingValue>",
		summary: { en: "The current values of the project's settings. The keys come from [settings] in shelly.toml.", ru: "Текущие значения настроек проекта. Ключи — из [settings] в shelly.toml." },
		parameters: [],
		permission: null,
		example: "const library = storage.volume(settings.volume);"
	},
	{
		name: "storage.volume",
		signature: "storage.volume(name: string): Volume",
		summary: { en: "Opens a ZFS volume to read, write and list files in it.", ru: "Открывает том ZFS: читать, писать и перечислять файлы в нём." },
		parameters: [{ name: "name", text: { en: "The volume name, like tank/files. Usually taken from settings.", ru: "Имя тома, например tank/files. Обычно берётся из настроек." } }],
		permission: "volume",
		example: "const files = storage.volume(settings.volume);\nconst list = await files.list(\"/\");"
	},
	{
		name: "storage.remote",
		signature: "storage.remote(name: string): Bucket",
		summary: { en: "Opens a connected outside storage (R2, B2, Amazon S3 or another S3) by its name in Shelly. It has the same list, read, write, move, remove and info as a volume; the keys stay in Shelly and never reach the project.", ru: "Открывает подключённое внешнее хранилище (R2, B2, Amazon S3 или другой S3) по его названию в Shelly. У него те же list, read, write, move, remove и info, что у тома; ключи остаются в Shelly и в проект не попадают." },
		parameters: [{ name: "name", text: { en: "The storage name from the Storage section, like archive.", ru: "Название хранилища из раздела «Хранилища», например archive." } }],
		permission: "remote",
		example: "const archive = storage.remote(\"archive\");\nawait archive.write(\"backups/2026-11.zip\", data);\nconst files = await archive.list(\"backups\");"
	},
	{
		name: "media.thumbnail",
		signature: "media.thumbnail(source: { volume: Volume | string; path: string }, options?: { size?: number }): Promise<Uint8Array | null>",
		summary: {
			en: "Makes a JPEG preview of a picture, a video frame or a music cover with the same engine as the Files section, so the project needs neither sharp nor ffmpeg. Previews are kept in the core's cache, so asking again is instant. null when the file has no picture.",
			ru: "Делает превью в JPEG из картинки, кадра видео или обложки музыки тем же движком, что и раздел «Файлы», поэтому проекту не нужны ни sharp, ни ffmpeg. Превью хранятся в кэше ядра, поэтому повторный запрос мгновенный. null, если у файла нет картинки."
		},
		parameters: [
			{ name: "source", text: { en: "What storage.volume or storage.remote gave and the path of the file.", ru: "То, что вернул storage.volume или storage.remote, и путь к файлу." } },
			{ name: "options.size", text: { en: "The longest side in pixels, 480 by default, up to 1920.", ru: "Длинная сторона в пикселях, по умолчанию 480, до 1920." } }
		],
		permission: "volume",
		example: "http.get(\"/preview\", async request => {\n\tconst image = await media.thumbnail({ volume: photos, path: request.query.path });\n\tif (!image) throw http.error(404);\n\treturn http.respond({ headers: { \"content-type\": \"image/jpeg\" }, body: image });\n});"
	},
	{
		name: "media.info",
		signature: "media.info(source: { volume: Volume | string; path: string }): Promise<{ kind: \"image\" | \"video\" | \"audio\"; durationSeconds: number | null; width: number | null; height: number | null; videoCodec: string | null; audioCodec: string | null; hasCover: boolean; audio: { index: number; language: string | null; title: string | null; codec: string | null; channels: number | null; isDefault: boolean }[]; subtitles: { index: number; language: string | null; title: string | null; codec: string | null; isDefault: boolean; isForced: boolean; isText: boolean }[] } | null>",
		summary: {
			en: "Reads what a media file is: the length, the size of the picture, the codecs, whether music has a cover, and every sound track and subtitle track with its language and title. Handy to build a library, show 4K, sort by length or offer the dubs a film has. null when the file is not a picture, video or sound.",
			ru: "Читает, что за медиафайл: длину, размер картинки, кодеки, есть ли у музыки обложка, а ещё все звуковые дорожки и субтитры с языком и названием. Удобно, чтобы собрать библиотеку, показать 4K, сортировать по длине или предложить озвучки фильма. null, если файл не картинка, не видео и не звук."
		},
		parameters: [{ name: "source", text: { en: "What storage.volume or storage.remote gave and the path of the file.", ru: "То, что вернул storage.volume или storage.remote, и путь к файлу." } }],
		permission: "volume",
		example: "const info = await media.info({ volume: movies, path: \"Dune.mkv\" });\nif (info?.kind === \"video\") await database.run(\"UPDATE movies SET minutes = ? WHERE path = ?\", Math.round((info.durationSeconds ?? 0) / 60), \"Dune.mkv\");"
	},
	{
		module: "@shelly/sdk/ui",
		name: "settings",
		signature: "settings: Readonly<Record<string, SettingValue>>",
		summary: { en: "The project's settings on its page, read only. The same keys as on the server; secret settings are left out, so a token never reaches the page.", ru: "Настройки проекта на его странице, только для чтения. Ключи те же, что на сервере; секретные настройки сюда не попадают, поэтому токен никогда не окажется на странице." },
		parameters: [],
		permission: null,
		example: "import { media, settings } from \"@shelly/sdk/ui\";\n\nconst cover = await media.image(settings.volume, \"covers/album.jpg\");"
	},
	media("image", {
		en: "Shows a picture from a volume in the project's interface. The file gets no address of its own: the core checks the permission and hands the page a blob: link that works only there and only while the page is open. Use the link in your own <img> or as a CSS background, styled any way you like. Call revoke() when the picture is gone.",
		ru: "Показывает картинку с тома в интерфейсе проекта. У файла нет своего адреса: ядро проверяет разрешение и отдаёт странице ссылку blob:, которая работает только на ней и только пока она открыта. Ссылку ставите в свой <img> или в фон через CSS, оформление любое. Когда картинка больше не нужна, вызовите revoke()."
	}, "const cover = await media.image(settings.volume, \"covers/album.jpg\");\ndocument.querySelector(\".cover\").src = cover.url;"),
	{
		module: "@shelly/sdk/ui",
		name: "media.attach",
		signature: "media.attach(video: HTMLVideoElement, volume: string, path: string, options?: { audio?: number; start?: number; dub?: string }): Promise<{ kind: \"file\" | \"segments\" | \"stream\"; offset: number; destroy(): void }>",
		summary: {
			en: "Plays a video from a volume in your own <video> element, with any sound track and a dub, and with real length and rewinding. A file the browser plays as it is goes straight in. Otherwise the core cuts the video into pieces of about six seconds between key frames, turns the sound into AAC and does not re-encode the picture; the page feeds the pieces into the <video> with Media Source and keeps about half a minute ahead. currentTime is the real time in the film, so to rewind just set video.currentTime. Call destroy() before you attach another file.",
			ru: "Проигрывает видео с тома в вашем элементе <video> с любой звуковой дорожкой и озвучкой, с настоящей длиной и перемоткой. Файл, который браузер играет как есть, идёт напрямую. Иначе ядро режет видео на куски около шести секунд между ключевыми кадрами, переводит звук в AAC и не перекодирует картинку, а страница подаёт куски в <video> через Media Source и держит запас около полуминуты. currentTime — настоящее время в фильме, поэтому для перемотки достаточно задать video.currentTime. Перед тем как подключить другой файл, вызовите destroy()."
		},
		parameters: [
			{ name: "video", text: { en: "Your <video> element.", ru: "Ваш элемент <video>." } },
			MEDIA_VOLUME,
			MEDIA_PATH,
			{ name: "options.audio", text: { en: "The number of the sound track from media.info, 0 for the first.", ru: "Номер звуковой дорожки из media.info, 0 — первая." } },
			{ name: "options.start", text: { en: "Where to start, in seconds.", ru: "С какой секунды начать." } },
			{ name: "options.dub", text: { en: "A sound file on the same volume to play instead of the film's own sound, like a dub in .mka, .ac3 or .m4a.", ru: "Звуковой файл на том же томе, который играет вместо звука фильма, например озвучка в .mka, .ac3 или .m4a." } }
		],
		permission: "volume",
		example: "const info = await media.info(settings.volume, \"films/Dune.mkv\");\nconst russian = info.audio.find(track => track.language === \"rus\")?.index ?? 0;\nconst film = await media.attach(player, settings.volume, \"films/Dune.mkv\", { audio: russian, start: 600 });\nplayer.play();\nrewind.onclick = () => player.currentTime += 30;\nleave.onclick = () => film.destroy();"
	},
	{
		module: "@shelly/sdk/ui",
		name: "media.video",
		signature: "media.video(volume: string, path: string, options?: { audio?: number; start?: number; dub?: string }): Promise<MediaFile & { start: number }>",
		summary: {
			en: "Plays a video from a volume. Without options the file streams as it is in parts, so it starts at once and can be rewound. With audio, start or dub the core repacks the video on the fly without re-encoding the picture: it takes the chosen sound track, turns DTS, AC3 and other sounds browsers cannot play into AAC, and starts from the nearest key frame before start. start in the answer is where the video really begins, so the time on screen is start + currentTime; to rewind, ask for a new link. The link works only inside Shelly and only while the page is open.",
			ru: "Проигрывает видео с тома. Без параметров файл идёт как есть частями, поэтому начинается сразу и перематывается. С audio, start или dub ядро на лету перепаковывает видео, не перекодируя картинку: берёт выбранную звуковую дорожку, переводит DTS, AC3 и другой звук, который браузеры не играют, в AAC и начинает с ближайшего ключевого кадра перед start. start в ответе — где видео на самом деле начинается, поэтому время на экране — start + currentTime; для перемотки попросите новую ссылку. Ссылка работает только внутри Shelly и только пока страница открыта."
		},
		parameters: [
			MEDIA_VOLUME,
			MEDIA_PATH,
			{ name: "options.audio", text: { en: "The number of the sound track from media.info, 0 for the first.", ru: "Номер звуковой дорожки из media.info, 0 — первая." } },
			{ name: "options.start", text: { en: "Where to start, in seconds.", ru: "С какой секунды начать." } },
			{ name: "options.dub", text: { en: "A sound file on the same volume to play instead of the film's own sound, like a dub in .mka, .ac3 or .m4a.", ru: "Звуковой файл на том же томе, который играет вместо звука фильма, например озвучка в .mka, .ac3 или .m4a." } }
		],
		permission: "volume",
		example: "const info = await media.info(settings.volume, \"films/Dune.mkv\");\nconst russian = info.audio.find(track => track.language === \"rus\")?.index ?? 0;\nconst film = await media.video(settings.volume, \"films/Dune.mkv\", { audio: russian, start: 600 });\nplayer.src = film.url;\nplayer.ontimeupdate = () => clock.textContent = Math.floor(film.start + player.currentTime);"
	},
	{
		module: "@shelly/sdk/ui",
		name: "media.info",
		signature: "media.info(volume: string, path: string): Promise<{ kind: \"image\" | \"video\" | \"audio\"; durationSeconds: number | null; width: number | null; height: number | null; videoCodec: string | null; audioCodec: string | null; hasCover: boolean; audio: { index: number; language: string | null; title: string | null; codec: string | null; channels: number | null; isDefault: boolean }[]; subtitles: { index: number; language: string | null; title: string | null; codec: string | null; isDefault: boolean; isForced: boolean; isText: boolean }[] }>",
		summary: {
			en: "Reads a media file on the page: the length, the picture size, the codecs and every sound and subtitle track with its language and title, to offer a choice of dub and subtitles in your player.",
			ru: "Читает медиафайл на странице: длину, размер картинки, кодеки и все звуковые дорожки и субтитры с языком и названием, чтобы предложить в своём плеере выбор озвучки и субтитров."
		},
		parameters: [MEDIA_VOLUME, MEDIA_PATH],
		permission: "volume",
		example: "const info = await media.info(settings.volume, \"films/Dune.mkv\");\nfor (const track of info.audio) menu.append(new Option(track.title ?? track.language ?? `#${track.index + 1}`, track.index));"
	},
	{
		module: "@shelly/sdk/ui",
		name: "media.subtitles",
		signature: "media.subtitles(volume: string, path: string, track?: number): Promise<string>",
		summary: {
			en: "Gives subtitles as WebVTT text. With track it takes a subtitle track out of the video; without it the path is a subtitle file itself: .srt, .ass, .ssa or .vtt, in UTF-8 or the old Windows Cyrillic. Picture subtitles (PGS, VobSub) are not text and are refused. The first read of a big film takes a while, then the core keeps the result.",
			ru: "Отдаёт субтитры текстом WebVTT. С track достаёт дорожку субтитров из видео; без него путь — сам файл субтитров: .srt, .ass, .ssa или .vtt, в UTF-8 или старой кириллице Windows. Субтитры-картинки (PGS, VobSub) не текст, их не отдаёт. Первое чтение большого фильма занимает время, потом ядро хранит результат."
		},
		parameters: [
			MEDIA_VOLUME,
			MEDIA_PATH,
			{ name: "track", text: { en: "The number of the subtitle track from media.info.", ru: "Номер дорожки субтитров из media.info." } }
		],
		permission: "volume",
		example: "const text = await media.subtitles(settings.volume, \"films/Dune.mkv\", 0);\nconst cues = parseVtt(text).map(cue => ({ ...cue, from: cue.from - film.start, to: cue.to - film.start }));"
	},
	{
		module: "@shelly/sdk/ui",
		name: "media.frame",
		signature: "media.frame(volume: string, path: string, options?: { at?: number; width?: number }): MediaFile",
		summary: {
			en: "A JPEG frame of a video at the given second, for a backdrop, a poster or a preview over the progress bar. The width is rounded up to 240, 480, 960, 1280 or 1920 pixels. The core keeps frames, so asking again is instant.",
			ru: "Кадр видео в JPEG на нужной секунде — для фона, обложки или превью над полосой прогресса. Ширина округляется вверх до 240, 480, 960, 1280 или 1920 пикселей. Ядро хранит кадры, поэтому повторный запрос мгновенный."
		},
		parameters: [
			MEDIA_VOLUME,
			MEDIA_PATH,
			{ name: "options.at", text: { en: "The second of the frame, 0 by default.", ru: "Секунда кадра, по умолчанию 0." } },
			{ name: "options.width", text: { en: "The width in pixels, 480 by default.", ru: "Ширина в пикселях, по умолчанию 480." } }
		],
		permission: "volume",
		example: "hero.style.backgroundImage = `url(${media.frame(settings.volume, \"films/Dune.mkv\", { at: 900, width: 1920 }).url})`;"
	},
	media("audio", {
		en: "Plays music or any sound from a volume. Like video, it streams through a link that works only inside Shelly and can be rewound, and the file has no address of its own. Put the link into an <audio> without controls and draw your own player: cover, track list, buttons, any design. Call revoke() when the track changes.",
		ru: "Проигрывает музыку или любой звук с тома. Как и видео, идёт потоком по ссылке, которая работает только внутри Shelly, и перематывается, а у файла нет своего адреса. Ссылку ставите в <audio> без controls и рисуете свой плеер: обложка, список треков, кнопки, любой дизайн. При смене трека вызовите revoke()."
	}, "const track = await media.audio(settings.volume, \"music/intro.mp3\");\nconst audio = new Audio(track.url);\nawait audio.play();\nnextButton.onclick = () => track.revoke();"),
	{
		module: "@shelly/sdk/ui",
		name: "media.protect",
		signature: "media.protect(kind: \"image\" | \"video\" | \"audio\", source: { volume: string; path: string } | { remote: string; path: string }, options?: { watermark?: boolean; minutes?: number }): Promise<MediaFile>",
		summary: {
			en: "Shows a picture, video or sound from a volume or an outside storage like R2 so that it is hard to save. There is no link to the file at all: video and sound come in short encrypted pieces whose key changes and is given only to this page and this sign-in; MP3 and AAC are cut without re-encoding, so the sound keeps its quality, and a picture is drawn on a canvas from scrambled tiles. Network in the browser tools shows only pieces that do not open on their own, and they stop working after a few minutes. With watermark the viewer's name is drawn faintly over the picture, so a screen recording shows who made it. It does not stop a screen recording or a photo of the screen: no web page can, that needs DRM in the browser.",
			ru: "Показывает картинку, видео или звук с тома или из внешнего хранилища вроде R2 так, чтобы их было трудно сохранить. Ссылки на сам файл нет вообще: видео и звук идут короткими зашифрованными кусками, ключ к которым меняется и выдаётся только этой странице и этому входу; MP3 и AAC режутся без перекодирования, поэтому звук не теряет качества, а картинка собирается на canvas из перемешанных плиток. В Network инструментов браузера видны только куски, которые сами по себе не открываются, и через несколько минут они перестают работать. С watermark поверх изображения бледно рисуется имя зрителя, поэтому по записи экрана видно, кто её сделал. От записи экрана или фото экрана это не спасает: этого не может ни одна веб-страница, для этого нужен DRM в браузере."
		},
		parameters: [
			{ name: "kind", text: { en: "image, video or audio.", ru: "image, video или audio." } },
			{ name: "source", text: { en: "A volume and a path, or a storage name from remotes of [permissions] and a path.", ru: "Том и путь или название хранилища из remotes в [permissions] и путь." } },
			{ name: "options.watermark", text: { en: "Draw the viewer's name over the picture. Sound has nothing to draw on, so for audio it is ignored.", ru: "Рисовать имя зрителя поверх изображения. У звука рисовать не на чем, поэтому для audio он не действует." } },
			{ name: "options.minutes", text: { en: "How long the pieces work, 5 by default; the player asks for new ones by itself while the page is open.", ru: "Сколько работают куски, по умолчанию 5; пока страница открыта, плеер сам просит новые." } }
		],
		permission: "volume",
		example: "const film = await media.protect(\"video\", { remote: \"cinema\", path: \"films/premiere.mp4\" }, { watermark: true });\ndocument.querySelector(\"video\").src = film.url;"
	},
	http("get"),
	http("post"),
	http("put"),
	http("delete"),
	{
		name: "http.socket",
		signature: "http.socket(path: string, handler: (socket: Socket) => void): void",
		summary: {
			en: "Opens a WebSocket on a path of the project, for a chat, a game or a remote control where the page and the server talk both ways. The socket has send(event, data), on(event, handler), onClose(handler), close(), and id, params, query, ip and isOwner. Pages connect with socket() from @shelly/sdk/ui. On the public site a socket works only when the owner makes its path public on the API tab.",
			ru: "Открывает вебсокет по пути проекта — для чата, игры или пульта, где страница и сервер говорят в обе стороны. У сокета есть send(event, data), on(event, handler), onClose(handler), close(), а ещё id, params, query, ip и isOwner. Страница подключается через socket() из @shelly/sdk/ui. На публичном сайте сокет работает, только если владелец откроет его путь во вкладке «API»."
		},
		parameters: [
			{ name: "path", text: { en: "The path, like /chat/:room; :room comes in socket.params.", ru: "Путь, например /chat/:room; :room приходит в socket.params." } },
			{ name: "handler", text: { en: "Called for every page that connects. A message is up to 1 MB; a page that stops answering pings is let go.", ru: "Вызывается для каждой подключившейся страницы. Сообщение — до 1 МБ; страница, которая перестала отвечать на пинги, отключается." } }
		],
		permission: null,
		example: "const room = new Set<Socket>();\n\nhttp.socket(\"/chat\", socket => {\n\troom.add(socket);\n\tsocket.on(\"say\", text => room.forEach(other => other.send(\"said\", text)));\n\tsocket.onClose(() => room.delete(socket));\n});"
	},
	{
		name: "http.page",
		signature: "http.page(path: string, handler: (request: Request) => Page | Promise<Page>): void",
		summary: {
			en: "Answers an address of the public site for search engines and link previews. Without html the page stays the usual interface, and Shelly puts title, description and image into its <head> as <title>, the description and og: and twitter: tags. With html the address gets that HTML (Shelly adds the <head>); it goes out as written, so escape what comes from users. cache like \"10m\", \"1h\" or \"1d\" lets the browser and Cloudflare keep the answer. http.error(404) gives a not found page that search engines skip. A file built into the page wins; if the handler fails or takes over 5 seconds, the usual index.html goes out. /api, /media and /__shelly cannot be pages. Search engines see the site only with [site] index = true.",
			ru: "Отвечает на адрес публичного сайта для поисковиков и превью ссылок. Без html страница остаётся обычным интерфейсом, а Shelly вставляет title, description и image в её <head>: <title>, описание и теги og: и twitter:. С html адрес отдаёт этот HTML (<head> Shelly добавит сам); он уходит как есть, поэтому экранируйте то, что пришло от пользователей. cache вида \"10m\", \"1h\" или \"1d\" позволяет браузеру и Cloudflare хранить ответ. http.error(404) даёт страницу «не найдено», которую поисковики пропускают. Готовый файл сборки важнее; если обработчик упал или думает дольше 5 секунд, уходит обычный index.html. /api, /media и /__shelly занять нельзя. Поисковики видят сайт только с [site] index = true."
		},
		parameters: [
			{ name: "path", text: { en: "The address, like /movies/:id; :id comes in request.params.", ru: "Адрес, например /movies/:id; :id приходит в request.params." } },
			{ name: "handler", text: { en: "Returns { title, description, image, html, cache, status }; every field is optional.", ru: "Возвращает { title, description, image, html, cache, status }; все поля необязательны." } }
		],
		permission: null,
		example: "http.page(\"/movies/:id\", async request => {\n\tconst movie = await database.get(\"SELECT * FROM movies WHERE id = ?\", request.params.id);\n\tif (!movie) throw http.error(404);\n\treturn { title: movie.title, description: movie.overview, image: `/media/posters/${movie.id}.jpg`, cache: \"10m\" };\n});"
	},
	{
		name: "http.sitemap",
		signature: "http.sitemap(handler: () => SitemapEntry[] | Promise<SitemapEntry[]>): void",
		summary: {
			en: "Gives /sitemap.xml from the project's data, up to 50 000 addresses, and adds its line to /robots.txt. Every entry is { path, updatedAt }. A ui/robots.txt of your own is used instead and gets the Sitemap line if it has none. Works only with [site] index = true.",
			ru: "Отдаёт /sitemap.xml из данных проекта, до 50 000 адресов, и добавляет его строку в /robots.txt. Каждая запись — { path, updatedAt }. Свой ui/robots.txt важнее и получает строку Sitemap, если её нет. Работает только с [site] index = true."
		},
		parameters: [{ name: "handler", text: { en: "Returns the list of addresses; a plain string works as { path }.", ru: "Возвращает список адресов; обычная строка — то же, что { path }." } }],
		permission: null,
		example: "http.sitemap(async () => (await database.all(\"SELECT id, updated_at FROM movies\"))\n\t.map(movie => ({ path: `/movies/${movie.id}`, updatedAt: movie.updated_at })));"
	},
	{
		name: "jobs.every",
		signature: "jobs.every(name: string, interval: string, handler: () => Promise<unknown>): void",
		summary: { en: "Runs the code at a fixed interval, even when the app is closed.", ru: "Запускает код с заданным интервалом, даже когда приложение закрыто." },
		parameters: [JOB_NAME, { name: "interval", text: { en: "Like 15m, 1h or 1d.", ru: "Например 15m, 1h или 1d." } }, { name: "handler", text: { en: "The job. What it returns is shown as the run's result; a failed run lands in the logs, sends a notification and is retried next time.", ru: "Сама задача. То, что она вернёт, показывается как результат запуска; упавший запуск попадает в логи, присылает уведомление и повторяется в следующий раз." } }],
		permission: "jobs",
		example: "jobs.every(\"clean-trash\", \"1d\", async () => {\n\tawait files.trash.clean({ olderThanDays: settings.trashDays });\n});"
	},
	{
		name: "jobs.cron",
		signature: "jobs.cron(name: string, expression: string, handler: () => Promise<unknown>): void",
		summary: { en: "Runs the code on a cron schedule.", ru: "Запускает код по расписанию в формате cron." },
		parameters: [JOB_NAME, { name: "expression", text: { en: "Five fields, like 0 3 * * * for every night at 03:00.", ru: "Пять полей, например 0 3 * * * — каждую ночь в 03:00." } }, { name: "handler", text: { en: "The job.", ru: "Сама задача." } }],
		permission: "jobs",
		example: "jobs.cron(\"night-scan\", \"0 3 * * *\", async () => library.scan());"
	},
	{
		name: "jobs.history",
		signature: "jobs.history(name: string, limit?: number): Promise<{ at: number; durationMs: number; result: \"finished\" | \"failed\"; output: string | null }[]>",
		summary: {
			en: "Gives the last runs of a job, newest first: when it started, how long it took, how it ended and what it returned. Handy for a status page or to skip work that was just done.",
			ru: "Отдаёт последние запуски задачи, новые первыми: когда начался, сколько длился, чем закончился и что вернул. Удобно для страницы состояния или чтобы не повторять только что сделанную работу."
		},
		parameters: [JOB_NAME, { name: "limit", text: { en: "How many runs, 20 by default, up to 100.", ru: "Сколько запусков, по умолчанию 20, до 100." } }],
		permission: "jobs",
		example: "const [last] = await jobs.history(\"night-scan\", 1);\nif (last?.result === \"failed\") log.warn(\"the last scan failed\");"
	},
	{
		name: "jobs.task",
		signature: "jobs.task<Data>(name: string, handler: (data: Data) => Promise<unknown>, options?: { parallel?: number; retries?: number }): void",
		summary: {
			en: "Describes a one-off background task that jobs.run starts. Runs wait in a queue that survives a restart, so an http handler can answer at once and leave the slow part, like processing uploaded photos, to the task. The Tasks section shows every run.",
			ru: "Описывает разовую фоновую задачу, которую запускает jobs.run. Запуски ждут в очереди, которая переживает перезапуск, поэтому обработчик http может ответить сразу и оставить медленную часть задаче — например, обработку загруженных фото. Раздел «Задачи» показывает каждый запуск."
		},
		parameters: [
			JOB_NAME,
			{ name: "handler", text: { en: "Gets the data given to jobs.run.", ru: "Получает данные, переданные в jobs.run." } },
			{ name: "options.parallel", text: { en: "How many runs may go at once, 1 by default.", ru: "Сколько запусков могут идти одновременно, по умолчанию 1." } },
			{ name: "options.retries", text: { en: "How many times to try again after a failure, 0 by default.", ru: "Сколько раз повторить после ошибки, по умолчанию 0." } }
		],
		permission: "jobs",
		example: "jobs.task<{ path: string }>(\"process-photo\", async ({ path }) => {\n\tconst preview = await media.thumbnail({ volume: photos, path });\n\tawait photos.write(`previews/${path}`, preview);\n}, { parallel: 2, retries: 1 });"
	},
	{
		name: "jobs.run",
		signature: "jobs.run<Data>(name: string, data?: Data, options?: { after?: string; key?: string }): Promise<string>",
		summary: {
			en: "Puts a run of a task described by jobs.task into the queue and gives back its id at once. With key the same work is not queued twice while it waits.",
			ru: "Ставит в очередь запуск задачи из jobs.task и сразу возвращает его id. С key одна и та же работа не попадёт в очередь дважды, пока ждёт."
		},
		parameters: [
			JOB_NAME,
			{ name: "data", text: { en: "Anything that can be turned into JSON, up to 64 KB.", ru: "Всё, что превращается в JSON, до 64 КБ." } },
			{ name: "options.after", text: { en: "Start no sooner than this, like 10m or 1d.", ru: "Начать не раньше чем через это время, например 10m или 1d." } },
			{ name: "options.key", text: { en: "A name for the run, like the file path, to skip duplicates.", ru: "Имя запуска, например путь к файлу, чтобы не ставить дубликаты." } }
		],
		permission: "jobs",
		example: "http.post(\"/upload\", async request => {\n\tawait photos.write(`inbox/${request.query.name}`, request.rawBody);\n\tawait jobs.run(\"process-photo\", { path: request.query.name }, { key: request.query.name });\n\treturn { queued: true };\n});"
	},
	{
		name: "database.all",
		signature: "database.all<Row>(sql: string, ...values: unknown[]): Promise<Row[]>",
		summary: { en: "Reads all matching rows from the project's own SQLite database.", ru: "Читает все подходящие строки из собственной базы SQLite проекта." },
		parameters: [{ name: "sql", text: { en: "The query with ? placeholders.", ru: "Запрос с подстановками ?." } }, SQL_VALUES],
		permission: null,
		example: "const tracks = await database.all(\"SELECT * FROM tracks WHERE album = ?\", album);"
	},
	{
		name: "database.get",
		signature: "database.get<Row>(sql: string, ...values: unknown[]): Promise<Row | null>",
		summary: { en: "Reads one row, or null when nothing matches.", ru: "Читает одну строку или null, если ничего не нашлось." },
		parameters: [{ name: "sql", text: { en: "The query with ? placeholders.", ru: "Запрос с подстановками ?." } }, SQL_VALUES],
		permission: null,
		example: "const track = await database.get(\"SELECT * FROM tracks WHERE id = ?\", id);"
	},
	{
		name: "database.run",
		signature: "database.run(sql: string, ...values: unknown[]): Promise<{ changes: number; lastId: number }>",
		summary: {
			en: "Changes data in the project's database and tells how many rows changed and the id of the last added row.",
			ru: "Меняет данные в базе проекта и сообщает, сколько строк изменилось, и id последней добавленной строки."
		},
		parameters: [{ name: "sql", text: { en: "The statement with ? placeholders.", ru: "Команда с подстановками ?." } }, SQL_VALUES],
		permission: null,
		example: "const { changes } = await database.run(\"DELETE FROM tracks WHERE id = ?\", id);\nif (changes === 0) throw http.error(404);"
	},
	{
		name: "database.transaction",
		signature: "database.transaction<Result>(run: () => Promise<Result>): Promise<Result>",
		summary: {
			en: "Runs several queries as one: either all of them are saved, or none if the function throws. Other queries wait until it ends.",
			ru: "Выполняет несколько запросов как один: сохраняются все или ни одного, если функция выбросила ошибку. Остальные запросы ждут её конца."
		},
		parameters: [{ name: "run", text: { en: "An async function with the queries.", ru: "Асинхронная функция с запросами." } }],
		permission: null,
		example: "await database.transaction(async () => {\n\tawait database.run(\"UPDATE stock SET left = left - 1 WHERE id = ?\", id);\n\tawait database.run(\"INSERT INTO orders (item) VALUES (?)\", id);\n});"
	},
	{
		name: "database.migrate",
		signature: "database.migrate(folder: string): Promise<void>",
		summary: { en: "Applies the SQL files from a folder that have not been applied yet, in name order.", ru: "Применяет SQL-файлы из папки, которые ещё не применялись, по порядку имён." },
		parameters: [{ name: "folder", text: { en: "A folder inside the project, like migrations.", ru: "Папка внутри проекта, например migrations." } }],
		permission: null,
		example: "await database.migrate(\"migrations\");"
	},
	{
		name: "devices.get",
		signature: "devices.get(name: string): Device",
		summary: { en: "Gives a TV, Chromecast or speaker by its name in the Devices section.", ru: "Даёт телевизор, Chromecast или колонку по названию из раздела «Устройства»." },
		parameters: [{ name: "name", text: { en: "The device name from the Devices section, like tv.", ru: "Название устройства из раздела «Устройства», например tv." } }],
		permission: "device",
		example: "const tv = devices.get(\"tv\");"
	},
	device("play", "source: string | { volume, path, title? } | { url, title? }", "Promise<void>", {
		en: "Shows a movie, a song or a photo on the device. A file from a volume goes to the device by a one-time link that works only for it; the volume must be in volumes of [permissions].",
		ru: "Показывает на устройстве фильм, песню или фото. Файл с тома уходит устройству по одноразовой ссылке, которая работает только для него; этот том должен быть в volumes в [permissions]."
	}, [{ name: "source", text: { en: "A volume and a path, or a link. title is what the TV shows.", ru: "Том и путь или ссылка. title — то, что покажет телевизор." } }], "await tv.play({ volume: movies, path: \"Dune.mp4\", title: \"Dune\" });"),
	device("pause", "", "Promise<void>", { en: "Pauses what is playing.", ru: "Ставит на паузу." }, [], "await tv.pause();"),
	device("resume", "", "Promise<void>", { en: "Goes on after a pause.", ru: "Продолжает после паузы." }, [], "await tv.resume();"),
	device("stop", "", "Promise<void>", { en: "Stops playing.", ru: "Останавливает воспроизведение." }, [], "await tv.stop();"),
	device("seek", "seconds: number", "Promise<void>", { en: "Jumps to a moment.", ru: "Перематывает на момент." }, [{ name: "seconds", text: { en: "Seconds from the start.", ru: "Секунды от начала." } }], "await tv.seek(90 * 60);"),
	device("volume", "level: number", "Promise<void>", { en: "Sets the volume.", ru: "Ставит громкость." }, [{ name: "level", text: { en: "From 0 to 1.", ru: "От 0 до 1." } }], "await tv.volume(0.3);"),
	device("status", "", "Promise<DevicePlayback>", {
		en: "Tells what is playing: state (playing, paused, buffering, stopped, idle), title, position and duration in seconds, volume. Throws if the device is not online.",
		ru: "Говорит, что играет: состояние (playing, paused, buffering, stopped, idle), название, позиция и длина в секундах, громкость. Бросает ошибку, если устройство не на связи."
	}, [], "const { state, position } = await tv.status();"),
	device("show", "page?: \"tv\"", "Promise<void>", {
		en: "Shows the project's TV page from [ui] tv on a Chromecast or Google TV: not a video, but the interface itself. A phone can work as the remote through live or a socket. Throws if the device cannot show pages, like a DLNA TV.",
		ru: "Показывает TV-страницу проекта из [ui] tv на Chromecast или Google TV: не видео, а сам интерфейс. Пультом может быть телефон через live или сокет. Бросает ошибку, если устройство не умеет показывать страницы, например DLNA-телевизор."
	}, [{ name: "page", text: { en: "Which page, tv by default.", ru: "Какая страница, по умолчанию tv." } }], "await tv.show();\nlive.send(\"slides\", { index: 0 });"),
	{
		name: "server.on",
		signature: "server.on(name: \"disk\", handler: (event: DiskEvent) => unknown): void",
		summary: {
			en: "Listens to disk events of a pool the project has a volume on: the pool lost protection or came back, a disk is failing, a replaced disk finished copying.",
			ru: "Слушает события дисков пула, на котором у проекта есть том: пул остался без защиты или снова защищён, диск отказывает, замена диска закончилась."
		},
		parameters: [
			{ name: "name", text: { en: "Only disk for now.", ru: "Пока только disk." } },
			{
				name: "handler",
				text: {
					en: "Gets { type: pool | disk | replaced, pool, state, disk: { id, model, serial } | null, at }.",
					ru: "Получает { type: pool | disk | replaced, pool, state, disk: { id, model, serial } | null, at }."
				}
			}
		],
		permission: "volume",
		example: "server.on(\"disk\", async event => {\n\tif (event.type === \"disk\") await notifications.send(`${event.disk.model}: ${event.state}`);\n});"
	},
	{
		name: "server.on(\"backup\")",
		signature: "server.on(name: \"backup\", handler: (event: { result: \"finished\" | \"failed\"; at: number; volumes: string[]; sizeBytes: number }) => unknown): void",
		summary: {
			en: "Listens to the end of a backup that holds one of the project's volumes or its own data. Handy to check the project's own files after a backup or to tell the family that the photos are safe.",
			ru: "Слушает окончание бэкапа, в который попал том проекта или его собственные данные. Удобно, чтобы проверить свои файлы после бэкапа или сказать семье, что фото в сохранности."
		},
		parameters: [
			{ name: "name", text: { en: "backup.", ru: "backup." } },
			{ name: "handler", text: { en: "Gets how the backup ended, when, which volumes it held and its size.", ru: "Получает, чем закончился бэкап, когда, какие тома в нём и его размер." } }
		],
		permission: "volume",
		example: "server.on(\"backup\", async event => {\n\tif (event.result === \"failed\") await notifications.send(\"The photos were not backed up tonight\");\n});"
	},
	{
		name: "server.status",
		signature: "server.status(): Promise<{ uptimeSeconds: number; cpu: number; memory: { usedBytes: number; totalBytes: number }; temperature: number | null; volumes: { name: string; usedBytes: number; totalBytes: number }[]; lastBackup: { at: number; result: \"finished\" | \"failed\" } | null }>",
		summary: {
			en: "Gives the state of the server for dashboards: load, memory, temperature, free space on the project's volumes and the last backup. Only the volumes the project may use are listed.",
			ru: "Отдаёт состояние сервера для дашбордов: загрузку, память, температуру, свободное место на томах проекта и последний бэкап. В списке только тома, к которым у проекта есть доступ."
		},
		parameters: [],
		permission: null,
		example: "const status = await server.status();\nconst photos = status.volumes.find(volume => volume.name === settings.volume);\nif (photos && photos.usedBytes / photos.totalBytes > 0.9) await notifications.send(\"The photo volume is almost full\");"
	},
	{
		name: "torrents.add",
		signature: "torrents.add(source: { volume: Volume | string; folder?: string; magnet: string } | { volume: Volume | string; folder?: string; file: Uint8Array }): Promise<Torrent>",
		summary: {
			en: "Adds a torrent by a magnet link or the bytes of a .torrent file. Nothing downloads yet: the state is searching while the file list of a magnet link is being found, then choosing. Shelly runs the engine apart from the project; it reaches the internet but not the home network.",
			ru: "Добавляет торрент по magnet-ссылке или содержимому файла .torrent. Пока ничего не скачивается: состояние searching, пока ищется список файлов magnet-ссылки, затем choosing. Движок Shelly запускает отдельно от проекта; ему доступен интернет, но не домашняя сеть."
		},
		parameters: [
			{ name: "volume", text: { en: "The volume for the files. The project needs access to it.", ru: "Том для файлов. У проекта должен быть к нему доступ." } },
			{ name: "folder", text: { en: "The folder on the volume where whole files appear, / by default.", ru: "Папка на томе, где появятся готовые файлы, по умолчанию /." } },
			{ name: "magnet, file", text: { en: "A magnet link or a .torrent file, one of them.", ru: "Magnet-ссылка или файл .torrent, что-то одно." } }
		],
		permission: "torrent",
		example: "const torrent = await torrents.add({ magnet: request.body.magnet, volume: \"tank/films\", folder: \"/new\" });"
	},
	{
		name: "torrents.list",
		signature: "torrents.list(): Promise<Torrent[]>",
		summary: {
			en: "All torrents of this project, the newest first, with their state, files and progress from 0 to 1.",
			ru: "Все торренты этого проекта, новые сначала: состояние, файлы и прогресс от 0 до 1."
		},
		parameters: [],
		permission: "torrent",
		example: "http.get(\"/downloads\", async () => torrents.list());"
	},
	{
		name: "torrents.get",
		signature: "torrents.get(id: string): Promise<Torrent>",
		summary: {
			en: "One torrent. When it is done, savedAs of each chosen file is its path on the volume.",
			ru: "Один торрент. Когда он готов, savedAs каждого выбранного файла — его путь на томе."
		},
		parameters: [
			{ name: "id", text: { en: "The id of the torrent from add or list.", ru: "Id торрента из add или list." } }
		],
		permission: "torrent",
		example: "const { state, progress, files } = await torrents.get(id);"
	},
	{
		name: "torrents.choose",
		signature: "torrents.choose(id: string, files: number[]): Promise<Torrent>",
		summary: {
			en: "Chooses the files by their index and starts the download. Whole files appear in the folder at the end, unfinished ones never do. While it downloads, the engine also shares pieces with others, who see the server's address.",
			ru: "Выбирает файлы по их index и начинает загрузку. В папке появляются только готовые файлы, недокачанных там не бывает. Во время загрузки движок и раздаёт части другим, и они видят адрес сервера."
		},
		parameters: [
			{ name: "id", text: { en: "The id of the torrent from add or list.", ru: "Id торрента из add или list." } },
			{ name: "files", text: { en: "The index of each wanted file.", ru: "Index каждого нужного файла." } }
		],
		permission: "torrent",
		example: "const films = torrent.files.filter(file => file.path.endsWith(\".mkv\"));\nawait torrents.choose(torrent.id, films.map(file => file.index));"
	},
	{
		name: "torrents.pause",
		signature: "torrents.pause(id: string): Promise<Torrent>",
		summary: {
			en: "Pauses a download and keeps what is already there.",
			ru: "Ставит загрузку на паузу, скачанное сохраняется."
		},
		parameters: [
			{ name: "id", text: { en: "The id of the torrent from add or list.", ru: "Id торрента из add или list." } }
		],
		permission: "torrent",
		example: "await torrents.pause(id);"
	},
	{
		name: "torrents.resume",
		signature: "torrents.resume(id: string): Promise<Torrent>",
		summary: {
			en: "Goes on with a paused or failed download.",
			ru: "Продолжает загрузку после паузы или ошибки."
		},
		parameters: [
			{ name: "id", text: { en: "The id of the torrent from add or list.", ru: "Id торрента из add или list." } }
		],
		permission: "torrent",
		example: "await torrents.resume(id);"
	},
	{
		name: "torrents.remove",
		signature: "torrents.remove(id: string): Promise<void>",
		summary: {
			en: "Forgets a torrent and deletes its unfinished pieces. Files that are already in place stay.",
			ru: "Забывает торрент и удаляет недокачанные части. Уже готовые файлы остаются на месте."
		},
		parameters: [
			{ name: "id", text: { en: "The id of the torrent from add or list.", ru: "Id торрента из add или list." } }
		],
		permission: "torrent",
		example: "await torrents.remove(id);"
	},
	{
		name: "projects.call",
		signature: "projects.call<Answer>(id: string, path: string, options?: { method?: \"GET\" | \"POST\" | \"PUT\" | \"DELETE\"; body?: unknown }): Promise<Answer>",
		summary: {
			en: "Calls a path of another project on this server, like asking the currency project for a rate. The call goes through the gateway, never straight between containers, and reaches only the paths the other project opens to neighbours. The project map draws it as a link between the two projects.",
			ru: "Вызывает путь другого проекта на этом сервере — например, спрашивает курс у проекта валют. Вызов идёт через шлюз, а не напрямую между контейнерами, и доходит только до путей, которые другой проект открыл соседям. Карта проекта рисует его как связь между двумя проектами."
		},
		parameters: [
			{ name: "id", text: { en: "The id of the other project, listed in projects of [permissions].", ru: "Id другого проекта из projects в [permissions]." } },
			{ name: "path", text: { en: "The path inside that project, like /rate.", ru: "Путь внутри того проекта, например /rate." } },
			{ name: "options", text: { en: "The method, GET by default, and the body for POST and PUT.", ru: "Метод, по умолчанию GET, и тело для POST и PUT." } }
		],
		permission: "project",
		example: "const { rate } = await projects.call<{ rate: number }>(\"currency\", \"/rate?from=EUR&to=UAH\");\nawait database.run(\"UPDATE expenses SET uah = amount * ? WHERE currency = 'EUR'\", rate);"
	},
	{
		name: "notifications.send",
		signature: "notifications.send(text: string): Promise<void>",
		summary: { en: "Sends a notification to the Shelly app — up to 20 an hour from one project, text up to 255 characters.", ru: "Присылает уведомление в приложение Shelly — до 20 в час от одного проекта, текст до 255 символов." },
		parameters: [{ name: "text", text: { en: "The notification text.", ru: "Текст уведомления." } }],
		permission: "notify",
		example: "await notifications.send(\"6 new photos\");"
	},
	{
		name: "notifications.ask",
		signature: "notifications.ask<Choice extends string>(text: string, choices: Choice[], options?: { timeout?: string }): Promise<Choice | null>",
		summary: {
			en: "Sends a notification with buttons and waits until the owner presses one. Gives back the chosen button, or null when the time runs out. For questions like whether to delete duplicates or to install an update now.",
			ru: "Присылает уведомление с кнопками и ждёт, пока владелец нажмёт одну. Возвращает выбранную кнопку или null, если время вышло. Для вопросов вроде «удалить дубликаты?» или «поставить обновление сейчас?»."
		},
		parameters: [
			{ name: "text", text: { en: "The question, up to 255 characters.", ru: "Вопрос, до 255 символов." } },
			{ name: "choices", text: { en: "Two or three button labels.", ru: "Две или три подписи кнопок." } },
			{ name: "options.timeout", text: { en: "How long to wait, like 30m or 1d; 1d by default.", ru: "Сколько ждать, например 30m или 1d; по умолчанию 1d." } }
		],
		permission: "notify",
		example: "const answer = await notifications.ask(`Delete ${duplicates.length} duplicates?`, [\"Delete\", \"Keep\"]);\nif (answer === \"Delete\") await removeAll(duplicates);"
	},
	{
		name: "gpu.cards",
		signature: "gpu.cards(): Promise<{ id: string; name: string; vendor: \"nvidia\" | \"amd\" | \"intel\" | \"other\"; memory: number | null; isBusy: boolean }[]>",
		summary: {
			en: "Lists the graphics cards the owner lets projects use: a server may have several, like the graphics in the processor and a separate card. memory is the video memory in bytes, null for the graphics in the processor. An empty list means no card or no permission.",
			ru: "Перечисляет видеокарты, которые владелец разрешил проектам: на сервере их может быть несколько, например графика в процессоре и отдельная карта. memory — видеопамять в байтах, null у графики в процессоре. Пустой список — карты нет или нет разрешения."
		},
		parameters: [],
		permission: "gpu",
		example: "const cards = await gpu.cards();\nif (cards.length === 0) log.warn(\"no graphics card, upscaling is off\");\nconst free = cards.find(card => !card.isBusy);"
	},
	{
		name: "gpu.upscale",
		signature: "gpu.upscale(source: { volume: Volume | string; path: string }, options?: { scale?: 2 | 3 | 4; to?: string; card?: string; cards?: \"all\" | string[]; codec?: \"h264\" | \"hevc\"; quality?: \"small\" | \"balanced\" | \"best\"; onProgress?: (part: number) => void }): Promise<{ volume: string; path: string; cards: string[] }>",
		summary: {
			en: "Makes a photo or a video larger and sharper on graphics cards with Real-ESRGAN. A photo (png, jpg, webp) goes to one card. A video is cut into pieces of a few seconds; with cards the pieces go to several cards at once, a card that finished early helps the slowest one, a failed piece is redone on another card, and the pieces are joined back with the original sound. Each card has its own queue and projects take turns. A long video takes hours, so call it from a job.",
			ru: "Увеличивает фото или видео и делает их чётче на видеокартах с Real-ESRGAN. Фото (png, jpg, webp) идёт на одну карту. Видео режется на куски по несколько секунд; с cards куски идут на несколько карт сразу, освободившаяся карта помогает самой медленной, упавший кусок переделывается на другой карте, а потом куски склеиваются с исходным звуком. У каждой карты своя очередь, проекты идут по очереди. Длинное видео — это часы, поэтому вызывайте из задачи."
		},
		parameters: [
			{ name: "source", text: { en: "The photo or video on a volume the project may use.", ru: "Фото или видео на томе, к которому у проекта есть доступ." } },
			{ name: "options.scale", text: { en: "2 or 4 times, a video also 3; 2 by default.", ru: "Во сколько раз, 2 или 4, видео ещё и 3; по умолчанию 2." } },
			{ name: "options.to", text: { en: "Where to save on the same volume, like upscaled/photo.png; next to the original with -x2 or -x4 by default, a video as .mp4 so that Windows, phones and TVs show and play it. The extension picks the format.", ru: "Куда сохранить на том же томе, например upscaled/photo.png; по умолчанию рядом с оригиналом с -x2 или -x4, видео — в .mp4, чтобы его показывали и играли Windows, телефоны и телевизоры. Формат — по расширению." } },
			{ name: "options.card", text: { en: "The id of a card from gpu.cards(), to run on that card only; the fastest one by default.", ru: "id карты из gpu.cards(), чтобы работать только на ней; по умолчанию — самая быстрая." } },
			{ name: "options.cards", text: { en: "For a video: \"all\" to share the pieces between every card projects may use, or a list of ids.", ru: "Для видео: \"all\" — поделить куски между всеми картами, разрешёнными проектам, или список id." } },
			{ name: "options.codec", text: { en: "For a video: h264 or hevc; hevc by default. The pieces are encoded by the processor, so every card gives the same result.", ru: "Для видео: h264 или hevc; по умолчанию hevc. Куски кодирует процессор, поэтому у любой карты результат одинаковый." } },
			{ name: "options.quality", text: { en: "For a video: small, balanced or best.", ru: "Для видео: small, balanced или best." } },
			{ name: "options.onProgress", text: { en: "Gets the share done, from 0 to 1.", ru: "Получает долю готового, от 0 до 1." } }
		],
		permission: "gpu",
		example: "jobs.every(\"upscale-inbox\", \"15m\", async () => {\n\tfor (const file of await photos.list(\"inbox\")) {\n\t\tawait gpu.upscale({ volume: photos, path: file.path }, { scale: 4, to: `upscaled/${file.name}` });\n\t}\n});\n\nawait gpu.upscale({ volume: movies, path: \"Old film.avi\" }, { scale: 2, to: \"Old film x2.mkv\", cards: \"all\", onProgress: part => log.info(`${Math.round(part * 100)}%`) });"
	},
	{
		name: "gpu.transcode",
		signature: "gpu.transcode(source: { volume: Volume | string; path: string }, options: { to: string; codec?: \"h264\" | \"hevc\" | \"av1\"; height?: number; quality?: \"small\" | \"balanced\" | \"best\"; card?: string; onProgress?: (part: number) => void }): Promise<{ volume: string; path: string; sizeBytes: number }>",
		summary: {
			en: "Re-encodes a video on a graphics card with ffmpeg: to play a film on an old TV, to make a phone copy, or to shrink an archive with HEVC. The graphics built into Intel processors (Quick Sync) does this almost without loading the server. AV1 needs a newer card, like an RTX 40 or Intel Arc.",
			ru: "Перекодирует видео на видеокарте с ffmpeg: чтобы фильм пошёл на старом телевизоре, чтобы сделать копию для телефона или чтобы сжать архив в HEVC. Встроенная графика процессоров Intel (Quick Sync) делает это почти без нагрузки на сервер. Для AV1 нужна карта новее, например RTX 40 или Intel Arc."
		},
		parameters: [
			{ name: "source", text: { en: "The video on a volume the project may use.", ru: "Видео на томе, к которому у проекта есть доступ." } },
			{ name: "options.to", text: { en: "Where to save on the same volume: .mp4, .mkv, .mov or .m4v.", ru: "Куда сохранить на том же томе: .mp4, .mkv, .mov или .m4v." } },
			{ name: "options.codec", text: { en: "h264 plays everywhere, hevc and av1 are smaller; hevc by default.", ru: "h264 играет везде, hevc и av1 меньше; по умолчанию hevc." } },
			{ name: "options.height", text: { en: "Lower the picture, like 1080 or 720; the original by default.", ru: "Уменьшить картинку, например до 1080 или 720; по умолчанию — как в оригинале." } },
			{ name: "options.quality", text: { en: "small, balanced or best; balanced by default.", ru: "small, balanced или best; по умолчанию balanced." } },
			{ name: "options.card", text: { en: "The id of a card from gpu.cards().", ru: "id карты из gpu.cards()." } },
			{ name: "options.onProgress", text: { en: "Gets the share done, from 0 to 1.", ru: "Получает долю готового, от 0 до 1." } }
		],
		permission: "gpu",
		example: "await gpu.transcode({ volume: movies, path: \"Holiday.mov\" }, { to: \"phone/Holiday.mp4\", codec: \"h264\", height: 720, onProgress: part => log.info(`${Math.round(part * 100)}%`) });"
	},
	{
		name: "gpu.transcribe",
		signature: "gpu.transcribe(source: { volume: Volume | string; path: string }, options?: { language?: string; subtitles?: string; translateTo?: \"en\"; card?: string; onProgress?: (part: number) => void }): Promise<{ text: string; language: string; segments: { start: number; end: number; text: string }[]; volume: string | null; path: string | null; card: string }>",
		summary: {
			en: "Turns speech in an audio or a video into text with Whisper on a graphics card, without sending anything outside: subtitles for films and home videos, text of voice messages, search by words inside recordings. Works on NVIDIA, AMD and Intel cards. Parts without speech — music, noise, silence — are skipped, so Whisper does not invent phrases there; a video without speech gives an empty text. The first call downloads the model once, about 570 MB.",
			ru: "Превращает речь в аудио или видео в текст с помощью Whisper на видеокарте, ничего не отправляя наружу: субтитры для фильмов и домашних видео, текст голосовых сообщений, поиск по словам внутри записей. Работает на картах NVIDIA, AMD и Intel. Куски без речи — музыка, шум, тишина — пропускаются, поэтому Whisper не придумывает там фраз; видео без речи даёт пустой текст. Первый вызов один раз скачивает модель, около 570 МБ."
		},
		parameters: [
			{ name: "source", text: { en: "An audio or a video file.", ru: "Аудио- или видеофайл." } },
			{ name: "options.language", text: { en: "Like ru or en; found by itself by default.", ru: "Например ru или en; по умолчанию определяется сам." } },
			{ name: "options.subtitles", text: { en: "Also save subtitles to this .srt or .vtt file on the same volume.", ru: "Ещё сохранить субтитры в этот файл .srt или .vtt на том же томе." } },
			{ name: "options.translateTo", text: { en: "Only \"en\": Whisper translates speech into English.", ru: "Только \"en\": Whisper переводит речь на английский." } },
			{ name: "options.card", text: { en: "The id of a card from gpu.cards().", ru: "id карты из gpu.cards()." } },
			{ name: "options.onProgress", text: { en: "Gets the share done, from 0 to 1.", ru: "Получает долю готового, от 0 до 1." } }
		],
		permission: "gpu",
		example: "const { text } = await gpu.transcribe({ volume: inbox, path: \"voice.ogg\" });\nawait notifications.send(text.slice(0, 200));\n\nawait gpu.transcribe({ volume: movies, path: \"Holiday.mp4\" }, { subtitles: \"Holiday.srt\" });"
	},
	{
		name: "gpu.embed",
		signature: "gpu.embed(input: string | { volume: Volume | string; path: string } | (string | { volume: Volume | string; path: string })[]): Promise<number[] | (number[] | null)[]>",
		summary: {
			en: "Turns a text or a picture into 768 numbers (SigLIP 2) so the project can search photos by meaning — \"a dog on the beach\", \"a shop receipt\" — in many languages and find near duplicates. Keep the numbers in database and compare them with gpu.similarity; everything stays on the server. It runs on the server's processor, so it works without a graphics card too; the first call downloads the model once, about 660 MB.",
			ru: "Превращает текст или картинку в 768 чисел (SigLIP 2), чтобы проект искал фото по смыслу — «собака на пляже», «чек из магазина» — на многих языках и находил почти одинаковые снимки. Числа храните в database и сравнивайте через gpu.similarity; всё остаётся на сервере. Работает на процессоре сервера, поэтому и без видеокарты; первый вызов один раз скачивает модель, около 660 МБ."
		},
		parameters: [{ name: "input", text: { en: "A text, a picture on a volume, or a list of up to 256 of them at once — a list is much faster. In a list, a picture that cannot be read gives null.", ru: "Текст, картинка на томе или список до 256 штук сразу — списком намного быстрее. В списке картинка, которую не удалось прочитать, даёт null." } }],
		permission: "gpu",
		example: "const vectors = await gpu.embed(files.map(file => ({ volume: photos, path: file.path })));\n\nconst query = await gpu.embed(\"собака на пляже\");\nconst found = saved.filter(photo => gpu.similarity(photo.vector, query) > 0.05);"
	},
	{
		name: "gpu.similarity",
		signature: "gpu.similarity(left: number[], right: number[]): number",
		summary: {
			en: "How close two vectors from gpu.embed are: the higher, the closer in meaning. Between a text and a picture the numbers are small — around 0.05–0.15 means a match; between two pictures above 0.9 means near duplicates.",
			ru: "Насколько близки два вектора из gpu.embed: чем больше, тем ближе по смыслу. Между текстом и картинкой числа маленькие — примерно 0,05–0,15 уже совпадение; между двумя картинками больше 0,9 — почти одинаковые снимки."
		},
		parameters: [{ name: "left, right", text: { en: "Two vectors from gpu.embed.", ru: "Два вектора из gpu.embed." } }],
		permission: "gpu",
		example: "const best = saved\n\t.map(photo => ({ photo, score: gpu.similarity(photo.vector, query) }))\n\t.sort((left, right) => right.score - left.score)\n\t.slice(0, 20);"
	},
	{
		name: "gpu.chat",
		signature: "gpu.chat(messages: { role: \"system\" | \"user\" | \"assistant\"; text: string }[], options?: { model?: string; maxTokens?: number; onToken?: (text: string) => void }): Promise<string>",
		summary: {
			en: "Asks a language model that runs on the server's own graphics cards (through Ollama, on NVIDIA, AMD and Intel), so nothing leaves the home. Any open model works — from the Ollama library or a GGUF file from Hugging Face — if the server has the memory for it: before installing, Shelly estimates what the model needs and says whether it fits the video memory, fits only with RAM (slow) or does not fit. A big model can be spread over several cards. Models that exist only behind a provider's API are not run here. The owner installs the models; a project gets the answer word by word through onToken.",
			ru: "Спрашивает языковую модель, которая работает на видеокартах самого сервера (через Ollama, на NVIDIA, AMD и Intel), поэтому ничего не уходит из дома. Подходит любая открытая модель — из каталога Ollama или GGUF-файл с Hugging Face, — если серверу хватит памяти: перед установкой Shelly оценивает, сколько нужно модели, и говорит, влезет ли она в видеопамять, влезет только с оперативной памятью (медленно) или не влезет. Большую модель можно разложить на несколько карт. Модели, доступные только через API провайдера, здесь не запускаются. Модели ставит владелец; ответ можно получать по словам через onToken."
		},
		parameters: [
			{ name: "messages", text: { en: "The conversation so far.", ru: "Переписка до этого момента." } },
			{ name: "options.model", text: { en: "A model the owner installed, like qwen3:14b or a GGUF from Hugging Face; the owner's default by default.", ru: "Модель, которую установил владелец, например qwen3:14b или GGUF с Hugging Face; по умолчанию — выбранная владельцем." } },
			{ name: "options.maxTokens", text: { en: "Stop after this many tokens; up to the model by default.", ru: "Остановиться после стольких токенов; по умолчанию — когда модель закончит сама." } },
			{ name: "options.onToken", text: { en: "Gets the answer piece by piece while it is written.", ru: "Получает ответ по кусочкам, пока он пишется." } }
		],
		permission: "gpu",
		example: "const answer = await gpu.chat([\n\t{ role: \"system\", text: \"Отвечай коротко.\" },\n\t{ role: \"user\", text: question }\n], { onToken: part => live.send(\"answer\", part) });"
	},
	{
		name: "gpu.models",
		signature: "gpu.models(): Promise<{ name: string; sizeBytes: number; isDefault: boolean }[]>",
		summary: {
			en: "The language models the owner installed on the server, with the main one marked. Empty when there are none yet or the project may not use graphics cards.",
			ru: "Языковые модели, которые владелец установил на сервер; основная отмечена. Пусто, если моделей ещё нет или проекту нельзя пользоваться видеокартами."
		},
		parameters: [],
		permission: "gpu",
		example: "if ((await gpu.models()).length === 0) log.warn(\"Попросите владельца установить языковую модель\");"
	},
	{
		name: "gpu.run",
		signature: "gpu.run(image: string, command: string[], options?: { volumes?: (Volume | string)[]; card?: string; timeout?: string; onOutput?: (line: string) => void }): Promise<{ exitCode: number; output: string }>",
		summary: {
			en: "Runs any tool that needs a graphics card from a Docker image in a separate container, in the same queue as the other card tasks: a camera watcher, Stable Diffusion, your own model. Shelly downloads the image from its registry every time, so the tag gets its current version. Inside there is no network, no root and no extra rights, and only the volumes listed are visible, so models must live in the image or in a volume. Only /tmp (2 GB) and the volumes are writable; memory is limited to half of the server memory, up to 16 GB, and processor threads to half. Images come from Docker Hub, ghcr.io, quay.io, nvcr.io, registry.gitlab.com, public.ecr.aws, mcr.microsoft.com or gcr.io. A project keeps up to 4 card tasks at once; they stop when the project stops or loses the permission. The container is removed when the command ends; a non-zero exitCode is returned, not thrown. Images nobody used for two weeks are removed from the server.",
			ru: "Запускает любой инструмент, которому нужна видеокарта, из образа Docker в отдельном контейнере — в той же очереди, что и другие задачи карты: распознавание на камерах, Stable Diffusion, своя модель. Shelly каждый раз скачивает образ из его реестра, так что по тегу берётся текущая версия. Внутри нет сети, root и лишних прав, видны только перечисленные тома — поэтому модели должны лежать в образе или в томе. Писать можно только в /tmp (2 ГБ) и в тома; память ограничена половиной памяти сервера, до 16 ГБ, потоки процессора — половиной. Образы берутся из Docker Hub, ghcr.io, quay.io, nvcr.io, registry.gitlab.com, public.ecr.aws, mcr.microsoft.com или gcr.io. У проекта одновременно не больше 4 задач на картах; они останавливаются, когда проект остановлен или потерял разрешение. После команды контейнер удаляется; ненулевой exitCode возвращается, а не бросается ошибкой. Образы, которыми две недели никто не пользовался, удаляются с сервера."
		},
		parameters: [
			{ name: "image", text: { en: "A Docker image, like ghcr.io/owner/tool:1.2.", ru: "Образ Docker, например ghcr.io/owner/tool:1.2." } },
			{ name: "command", text: { en: "The command and its arguments.", ru: "Команда и её аргументы." } },
			{ name: "options.volumes", text: { en: "Volumes the project may use, mounted at /volumes/<name> with / in the name turned into -, like /volumes/tank-photos.", ru: "Тома, к которым у проекта есть доступ; видны в /volumes/<имя>, где / в имени становится -, например /volumes/tank-photos." } },
			{ name: "options.card", text: { en: "A card from gpu.cards(); the first free one by default.", ru: "Карта из gpu.cards(); по умолчанию первая свободная." } },
			{ name: "options.timeout", text: { en: "Stop after this long, like 90s, 30m or 2h, up to 24h; 1h by default.", ru: "Остановить через это время, например 90s, 30m или 2h, до 24h; по умолчанию 1h." } },
			{ name: "options.onOutput", text: { en: "Gets each line the command prints while it runs.", ru: "Получает каждую строку, которую печатает команда, пока она работает." } }
		],
		permission: "gpu",
		example: "const { exitCode } = await gpu.run(\"ghcr.io/example/restore-faces:1\", [\"restore\", \"/volumes/tank-photos/old\"], {\n\tvolumes: [photos],\n\ttimeout: \"2h\",\n\tonOutput: line => log.info(line)\n});"
	},
	{
		name: "journal.record",
		signature: "journal.record(text: string, details?: string): Promise<void>",
		summary: {
			en: "Writes a line to the server journal on behalf of the project, next to sign-ins and backups. The owner sees the project's name as the source and can filter by it. Up to 60 lines an hour.",
			ru: "Пишет строку в журнал сервера от имени проекта — рядом со входами и бэкапами. Владелец видит имя проекта как источник и может отфильтровать по нему. До 60 строк в час."
		},
		parameters: [
			{ name: "text", text: { en: "What happened, up to 255 characters.", ru: "Что произошло, до 255 символов." } },
			{ name: "details", text: { en: "A short addition shown under the text, like a file name.", ru: "Короткое дополнение под текстом, например имя файла." } }
		],
		permission: null,
		example: "await journal.record(\"Imported photos\", `${count} files from the phone`);"
	},
	{
		module: "@shelly/sdk/react",
		name: "useMedia",
		signature: "useMedia(kind: \"image\" | \"video\" | \"audio\", volume: string, path: string | null): MediaFile | null",
		summary: {
			en: "A React hook over media.image, media.video and media.audio. Gives null while the file is on its way, then the file with its blob: link. When the path changes or the component goes away, it calls revoke() by itself.",
			ru: "Хук React поверх media.image, media.video и media.audio. Пока файл загружается, отдаёт null, потом файл со ссылкой blob:. Когда путь меняется или компонент убирается со страницы, сам вызывает revoke()."
		},
		parameters: [
			{ name: "kind", text: { en: "What to open: image, video or audio.", ru: "Что открыть: image, video или audio." } },
			MEDIA_VOLUME,
			{ name: "path", text: { en: "The file path inside the volume; null opens nothing.", ru: "Путь к файлу внутри тома; null — ничего не открывать." } }
		],
		permission: "volume",
		example: "import { useMedia } from \"@shelly/sdk/react\";\nimport { settings } from \"@shelly/sdk/ui\";\n\nexport const Player = ({ path }: { path: string }) => {\n\tconst clip = useMedia(\"video\", settings.volume, path);\n\tif (!clip) return <p>Loading…</p>;\n\treturn <video src={clip.url} playsInline className=\"player\" />;\n}"
	},
	{
		module: "@shelly/sdk/vue",
		name: "useMedia",
		signature: "useMedia(kind: \"image\" | \"video\" | \"audio\", volume: string, path: MaybeRefOrGetter<string | null>): Ref<MediaFile | null>",
		summary: {
			en: "A Vue composable over media.image, media.video and media.audio. The ref holds null while the file is on its way, then the file with its blob: link. It follows the path, and calls revoke() by itself when the path changes or the component is unmounted.",
			ru: "Composable для Vue поверх media.image, media.video и media.audio. Пока файл загружается, в ref лежит null, потом файл со ссылкой blob:. Следит за путём и сам вызывает revoke(), когда путь меняется или компонент убирается."
		},
		parameters: [
			{ name: "kind", text: { en: "What to open: image, video or audio.", ru: "Что открыть: image, video или audio." } },
			MEDIA_VOLUME,
			{ name: "path", text: { en: "A string, a ref or a getter; null opens nothing.", ru: "Строка, ref или геттер; null — ничего не открывать." } }
		],
		permission: "volume",
		example: "<script setup lang=\"ts\">\nimport { useMedia } from \"@shelly/sdk/vue\";\nimport { settings } from \"@shelly/sdk/ui\";\n\nconst props = defineProps<{ path: string }>();\nconst clip = useMedia(\"video\", settings.volume, () => props.path);\n</script>\n\n<template>\n\t<video v-if=\"clip\" :src=\"clip.url\" playsinline class=\"player\" />\n\t<p v-else>Loading…</p>\n</template>"
	},
	method("list", "path: string", "Promise<FileEntry[]>", { en: "Lists the files and folders in a folder: name, path, size, kind and the time of the last change.", ru: "Перечисляет файлы и папки в папке: имя, путь, размер, вид и время последнего изменения." }, [VOLUME_PATH], "const entries = await files.list(\"/photos\");"),
	method("read", "path: string", "Promise<Uint8Array>", { en: "Reads a whole file. For big files use http.file or media.* on the page instead.", ru: "Читает файл целиком. Большие файлы лучше отдавать через http.file или media.* на странице." }, [VOLUME_PATH], "const text = new TextDecoder().decode(await files.read(\"notes/todo.txt\"));"),
	method("write", "path: string, data: Uint8Array | string, options?: { at?: number }", "Promise<void>", { en: "Writes a file, making the folders on the way. An existing file is replaced. With at the data goes in from that byte and the rest of the file stays; at may not be past the end of the file.", ru: "Записывает файл и создаёт папки по пути. Существующий файл заменяется. С at данные пишутся с этого байта, а остальной файл остаётся; at не может быть дальше конца файла." }, [VOLUME_PATH, { name: "data", text: { en: "Bytes or text.", ru: "Байты или текст." } }, { name: "options.at", text: { en: "The byte to write from, from 0 up to the file size.", ru: "Байт, с которого писать, от 0 до размера файла." } }], "await files.write(\"inbox/photo.jpg\", request.body);\nawait files.write(\"log.bin\", part, { at: 1024 });"),
	method("receive", "request: Request, path: string", "Promise<{ received: number; total: number; isDone: boolean }>", { en: "Takes a file that the page sends with api.upload and writes it to the path. A big file comes in parts of 16 MB, each written in its place, so a broken upload goes on from where it stopped. Write to a hidden folder like .uploads and move the file when isDone is true, so nobody sees half a file. Give back what it returns.", ru: "Принимает файл, который страница отправляет через api.upload, и пишет его по пути. Большой файл приходит частями по 16 МБ, каждая ложится на своё место, поэтому оборванная загрузка продолжается с того места, где остановилась. Пишите в скрытую папку вроде .uploads и переносите файл, когда isDone равно true, чтобы никто не увидел половину файла. Верните то, что он отдал." }, [{ name: "request", text: { en: "The request of the POST handler.", ru: "Запрос обработчика POST." } }, VOLUME_PATH], "http.post(\"/upload\", async request => {\n\tconst name = request.query.name;\n\tconst upload = await files.receive(request, `.uploads/${name}`);\n\tif (upload.isDone) await files.move(`.uploads/${name}`, `inbox/${name}`);\n\treturn upload;\n});"),
	method("move", "from: string, to: string", "Promise<void>", { en: "Moves or renames a file or a folder inside the same volume.", ru: "Перемещает или переименовывает файл или папку внутри того же тома." }, [{ name: "from", text: { en: "Where it is now.", ru: "Где лежит сейчас." } }, { name: "to", text: { en: "Where it goes.", ru: "Куда переложить." } }], "await files.move(\"inbox/photo.jpg\", \"2026/11/photo.jpg\");"),
	method("remove", "path: string", "Promise<void>", { en: "Moves a file or a folder to the volume's trash. It can be brought back from the Files section until the trash is emptied.", ru: "Перемещает файл или папку в корзину тома. Пока корзину не очистили, файл можно вернуть в разделе «Файлы»." }, [VOLUME_PATH], "await files.remove(\"inbox/duplicate.jpg\");"),
	method("info", "path: string", "Promise<FileEntry | null>", { en: "Gives the size, kind and time of the last change of one file, or null when there is no such file.", ru: "Отдаёт размер, вид и время последнего изменения одного файла или null, если файла нет." }, [VOLUME_PATH], "const cover = await files.info(\"covers/album.jpg\");\nif (!cover) log.warn(\"no cover\");"),
	method("watch", "path: string, handler: (change: FileChange) => void", "() => void", { en: "Calls the handler when a file appears, changes or goes away in a folder or in the folders inside it. Changes that come together are gathered for 0.3 s; hidden files are skipped. Gives back a function that stops watching.", ru: "Вызывает обработчик, когда в папке или во вложенных папках появляется, меняется или пропадает файл. Изменения, пришедшие разом, собираются за 0,3 с; скрытые файлы пропускаются. Возвращает функцию, которая прекращает слежение." }, [VOLUME_PATH, { name: "handler", text: { en: "Gets the kind of change (added, changed, removed), the path and the entry with its size, or null after a removal.", ru: "Получает вид изменения (added, changed, removed), путь и запись с размером, а после удаления — null." } }], "files.watch(\"inbox\", change => {\n\tif (change.kind === \"added\") log.info(`new file ${change.path}`);\n});"),
	{
		name: "volume.share",
		signature: "volume.share(path: string, options: { days: 1 | 7 | 30 }): Promise<{ url: string; expiresAt: number }>",
		summary: {
			en: "Makes a link to a file or a folder that opens without signing in, like the Share button in the Files section. The link lives the chosen number of days, shows up in the owner's list of shared links with the project as its source, closes when the file is moved or removed, and every share goes to the journal.",
			ru: "Делает ссылку на файл или папку, которая открывается без входа, — как кнопка «Поделиться» в разделе «Файлы». Ссылка живёт выбранное число дней, видна в списке ссылок владельца с проектом как источником, закрывается, если файл переместили или удалили, а каждая выдача попадает в журнал."
		},
		parameters: [VOLUME_PATH, { name: "options.days", text: { en: "How long the link works: 1, 7 or 30 days.", ru: "Сколько работает ссылка: 1, 7 или 30 дней." } }],
		permission: "public",
		example: "const { url } = await photos.share(\"albums/2026-summer\", { days: 7 });\nawait notifications.send(`Album link for grandma: ${url}`);"
	},
	{
		name: "request",
		signature: "request: { params: Record<string, string>; query: Record<string, string>; body: unknown; rawBody: Uint8Array | null; headers: Record<string, string>; cookies: Record<string, string>; ip: string | null; caller: string | null; isOwner: boolean }",
		summary: { en: "What an http handler gets. params come from the path (/share/:token), query from ?a=1, body from the request body. rawBody is the body exactly as it came — to check webhook signatures. On the public site cookies, the authorization header and x-* headers (like webhook signatures) come from the visitor, and ip is their address. isOwner is false when a public path is opened without signing in to Shelly.", ru: "То, что получает обработчик http. params — из пути (/share/:token), query — из ?a=1, body — тело запроса. rawBody — тело ровно в том виде, как пришло, — для проверки подписей вебхуков. На публичном сайте cookies, заголовок authorization и заголовки x-* (например, подписи вебхуков) приходят от посетителя, а ip — его адрес. isOwner равно false, когда публичный путь открыли без входа в Shelly." },
		parameters: [],
		permission: null,
		example: "http.get(\"/me\", async request => {\n\tconst session = await database.get(\"SELECT name FROM sessions WHERE token = ?\", request.cookies.session ?? \"\");\n\tif (!session) throw http.error(401, \"sign in first\");\n\treturn session;\n});"
	},
	{
		name: "request.user",
		signature: "request.user: { id: string; name: string; role: \"owner\" | \"member\" } | null",
		summary: {
			en: "Who of the family opened the page: the id stays the same forever, so data can be kept per person, like their own expenses or playlists. null for visitors of the public site. Comes together with family accounts in Shelly.",
			ru: "Кто из семьи открыл страницу: id не меняется никогда, поэтому по нему можно хранить данные каждого — например, свои расходы или плейлисты. null у посетителей публичного сайта. Появится вместе с семейными аккаунтами в Shelly."
		},
		parameters: [],
		permission: null,
		example: "http.get(\"/my-expenses\", async request => {\n\tif (!request.user) throw http.error(401);\n\treturn database.all(\"SELECT * FROM expenses WHERE user = ?\", request.user.id);\n});"
	},
	{
		name: "http.file",
		signature: "http.file(volume: Volume | Bucket, path: string): Response",
		summary: { en: "Answers with a file from a volume. It is sent in parts, with the right type, and can be resumed. External storages are not supported yet: read the file with remote.read instead.", ru: "Отвечает файлом с тома. Файл отдаётся частями, с правильным типом, и докачивается. Внешние хранилища пока не поддерживаются: прочитайте файл через remote.read." },
		parameters: [{ name: "volume", text: { en: "What storage.volume gave.", ru: "То, что вернул storage.volume." } }, VOLUME_PATH],
		permission: null,
		example: "http.get(\"/download\", async request => http.file(files, request.query.path));"
	},
	{
		name: "http.error",
		signature: "http.error(status: number, text?: string): HttpError",
		summary: { en: "An error to throw from a handler: the caller gets this status and text instead of 500.", ru: "Ошибка, которую бросают из обработчика: вызывающий получит этот статус и текст вместо 500." },
		parameters: [{ name: "status", text: { en: "Like 400, 403 or 404.", ru: "Например 400, 403 или 404." } }, { name: "text", text: { en: "An optional explanation.", ru: "Необязательное пояснение." } }],
		permission: null,
		example: "if (!request.query.path) throw http.error(400, \"path is required\");"
	},
	{
		name: "http.respond",
		signature: "http.respond(answer: { status?: number; headers?: Record<string, string>; cookies?: Record<string, string | null | { value: string; maxAge?: number }>; body?: unknown }): Response",
		summary: { en: "Answers with your own status, headers and cookies. Cookies are set only for this project's public site, are hidden from page scripts and are removed with null. The answer can also be thrown — handy for errors with your own code deep inside the code.", ru: "Отвечает со своим статусом, заголовками и cookie. Cookie ставятся только для публичного сайта этого проекта, скрыты от скриптов страницы и удаляются через null. Ответ можно и выбросить — удобно для ошибок со своим кодом глубоко внутри кода." },
		parameters: [{ name: "answer", text: { en: "status (200 by default, 301–308 for a redirect), headers (content-type, cache-control, content-disposition, location — a path of the site like /thanks or a full https address), cookies by name, and body — text, bytes or anything for JSON.", ru: "status (по умолчанию 200, 301–308 — перенаправление), headers (content-type, cache-control, content-disposition, location — путь сайта вроде /thanks или полный https-адрес), cookies по имени и body — текст, байты или что угодно для JSON." } }],
		permission: null,
		example: "return http.respond({\n\tcookies: { session: { value: token, maxAge: 30 * 24 * 3600 } },\n\tbody: { ok: true }\n});"
	},
	{
		name: "password.hash",
		signature: "password.hash(text: string): Promise<string>",
		summary: { en: "Turns a visitor's password into a hash you can keep in the database. The password itself is never stored.", ru: "Превращает пароль посетителя в хеш, который можно хранить в базе. Сам пароль нигде не хранится." },
		parameters: [{ name: "text", text: { en: "The password, up to 1024 characters.", ru: "Пароль, до 1024 символов." } }],
		permission: null,
		example: "await database.run(\"INSERT INTO users (name, hash) VALUES (?, ?)\", name, await password.hash(request.body.password));"
	},
	{
		name: "password.check",
		signature: "password.check(text: string, hash: string): Promise<boolean>",
		summary: { en: "Checks a password against a hash from password.hash.", ru: "Сверяет пароль с хешем из password.hash." },
		parameters: [{ name: "text", text: { en: "The password the visitor typed.", ru: "Пароль, который ввёл посетитель." } }, { name: "hash", text: { en: "The hash kept in the database.", ru: "Хеш, сохранённый в базе." } }],
		permission: null,
		example: "if (!user || !await password.check(request.body.password, user.hash)) throw http.error(401);"
	},
	{
		name: "live.send",
		signature: "live.send(channel: string, data: unknown, options?: { isPublic?: boolean }): void",
		summary: { en: "Sends data to every open page of the project. The page gets it with live.on or useLive. A page that opens later gets the last data of each channel at once. Simpler than a socket when the page only has to show fresh data.", ru: "Отправляет данные всем открытым страницам проекта. Страница получает их через live.on или useLive. Страница, открытая позже, сразу получает последние данные каждого канала. Проще вебсокета, когда странице нужно только показывать свежие данные." },
		parameters: [
			{ name: "channel", text: { en: "A name the page listens to, like tracks: letters, digits and : . _ -, up to 64 characters.", ru: "Имя, которое слушает страница, например tracks: буквы, цифры и : . _ -, до 64 символов." } },
			{ name: "data", text: { en: "Anything that can be turned into JSON, up to 1 MB.", ru: "Всё, что превращается в JSON, до 1 МБ." } },
			{ name: "options.isPublic", text: { en: "Also send it to visitors of the public site. Without it only the owner's pages in Shelly get the data.", ru: "Отправлять и посетителям публичного сайта. Без него данные получают только страницы владельца в Shelly." } }
		],
		permission: null,
		example: "live.send(\"tracks\", await library.list(\"/\"));\nlive.send(\"visitors\", count, { isPublic: true });"
	},
	{
		name: "store.get",
		signature: "store.get<Value>(key: string): Promise<Value | null>",
		summary: { en: "Reads a value from the project's small key–value store. Handy for things like the last track or the last check; for tables use database.", ru: "Читает значение из небольшого хранилища «ключ — значение» проекта. Удобно для мелочей вроде последнего трека или времени проверки; для таблиц — database." },
		parameters: [{ name: "key", text: { en: "Any name, like last-track.", ru: "Любое имя, например last-track." } }],
		permission: null,
		example: "const last = await store.get<string>(\"last-track\");"
	},
	{
		name: "store.set",
		signature: "store.set(key: string, value: unknown): Promise<void>",
		summary: { en: "Saves a value under a key. The value is kept as JSON, up to 64 KB.", ru: "Сохраняет значение под ключом. Значение хранится как JSON, до 64 КБ." },
		parameters: [{ name: "key", text: { en: "The name.", ru: "Имя." } }, { name: "value", text: { en: "Anything that can be turned into JSON.", ru: "Всё, что превращается в JSON." } }],
		permission: null,
		example: "await store.set(\"last-track\", track.id);"
	},
	{
		name: "store.remove",
		signature: "store.remove(key: string): Promise<void>",
		summary: { en: "Removes a key.", ru: "Удаляет ключ." },
		parameters: [{ name: "key", text: { en: "The name.", ru: "Имя." } }],
		permission: null,
		example: "await store.remove(\"last-track\");"
	},
	{
		name: "store.remember",
		signature: "store.remember<Value>(key: string, lifetime: string, compute: () => Promise<Value>): Promise<Value>",
		summary: {
			en: "Gives the value kept under the key while it is fresh, otherwise runs compute, keeps the answer for the lifetime and gives it. For rates, weather and other answers of outside services that should not be asked on every request. Calls that come together while compute runs wait for the same answer.",
			ru: "Отдаёт значение под ключом, пока оно свежее, а иначе вызывает compute, хранит ответ указанное время и отдаёт его. Для курсов, погоды и других ответов внешних сервисов, которые не стоит спрашивать на каждый запрос. Вызовы, пришедшие разом, пока compute работает, ждут один и тот же ответ."
		},
		parameters: [
			{ name: "key", text: { en: "The name.", ru: "Имя." } },
			{ name: "lifetime", text: { en: "How long the value stays fresh, like 30s, 10m or 1d.", ru: "Сколько значение остаётся свежим, например 30s, 10m или 1d." } },
			{ name: "compute", text: { en: "Gets a new value; what it returns must turn into JSON, up to 64 KB.", ru: "Получает новое значение; то, что вернёт, должно превращаться в JSON, до 64 КБ." } }
		],
		permission: null,
		example: "const weather = await store.remember(\"weather\", \"15m\", async () => (await fetch(\"https://api.example.com/weather\")).json());"
	},
	{
		name: "project",
		signature: "project: { id: string; version: string; address: string }",
		summary: { en: "What the project is: its id, the deployed version and the address it answers on, like https://files.example.com or https://server/apps/files.", ru: "Сведения о проекте: id, выложенная версия и адрес, по которому он отвечает, например https://files.example.com или https://server/apps/files." },
		parameters: [],
		permission: null,
		example: "const link = `${project.address}/share/${token}`;"
	},
	api("get", "path: string", { en: "Sends a GET request to the project's own server. The address and the owner's sign-in are added by themselves; what the handler returned comes back as data.", ru: "Отправляет запрос GET на сервер своего проекта. Адрес и вход владельца подставляются сами; что вернул обработчик, приходит как данные." }, "const videos = await api.get(\"/videos\");"),
	api("post", "path: string, body?: unknown", { en: "Sends a POST request to the project's own server with a JSON body.", ru: "Отправляет запрос POST на сервер своего проекта с телом в JSON." }, "await api.post(\"/playlists\", { name: \"Evening\" });"),
	api("put", "path: string, body?: unknown", { en: "Sends a PUT request to the project's own server with a JSON body.", ru: "Отправляет запрос PUT на сервер своего проекта с телом в JSON." }, "await api.put(\"/playlists/1\", { name: \"Night\" });"),
	api("delete", "path: string", { en: "Sends a DELETE request to the project's own server.", ru: "Отправляет запрос DELETE на сервер своего проекта." }, "await api.delete(\"/playlists/1\");"),
	{
		module: "@shelly/sdk/ui",
		name: "api.upload",
		signature: "api.upload(path: string, file: File, options?: { onProgress?: (part: number) => void; signal?: AbortSignal }): Promise<unknown>",
		summary: { en: "Sends a file to a POST handler of the project with progress. A file up to 16 MB goes at once; a bigger one goes in parts of 16 MB, asks first how much is already there, and sends a part again after a network failure, so a file of any size gets through and an upload goes on after a break. The handler takes it with volume.receive.", ru: "Отправляет файл в обработчик POST проекта и показывает прогресс. Файл до 16 МБ уходит сразу, больше — частями по 16 МБ: сначала спрашивает, сколько уже есть, и после сбоя сети повторяет часть, поэтому проходит файл любого размера, а загрузка продолжается после обрыва. Обработчик принимает его через volume.receive." },
		parameters: [{ name: "path", text: { en: "The handler path, like /upload.", ru: "Путь обработчика, например /upload." } }, { name: "file", text: { en: "A file from <input type=\"file\"> or drag and drop.", ru: "Файл из <input type=\"file\"> или перетаскивания." } }, { name: "onProgress", text: { en: "Gets a number from 0 to 1.", ru: "Получает число от 0 до 1." } }, { name: "signal", text: { en: "Stops the upload from an AbortController; it can go on later from the same place.", ru: "Останавливает загрузку через AbortController; потом её можно продолжить с того же места." } }],
		permission: null,
		example: "await api.upload(`/upload?name=${file.name}`, file, {\n\tonProgress: part => (bar.value = part)\n});"
	},
	{
		module: "@shelly/sdk/ui",
		name: "live.on",
		signature: "live.on(channel: string, handler: (data: unknown) => void): () => void",
		summary: { en: "Gets what the server sends with live.send. Comes back by itself after the connection drops. Gives back a function that stops listening.", ru: "Получает то, что сервер отправляет через live.send. После обрыва связи подключается сам. Возвращает функцию, которая прекращает приём." },
		parameters: [{ name: "channel", text: { en: "The same name as in live.send.", ru: "То же имя, что в live.send." } }, { name: "handler", text: { en: "Gets the data.", ru: "Получает данные." } }],
		permission: null,
		example: "const stop = live.on(\"tracks\", tracks => render(tracks));"
	},
	{
		module: "@shelly/sdk/ui",
		name: "socket",
		signature: "socket(path: string): { send(event: string, data?: unknown): void; on(event: string, handler: (data: unknown) => void): () => void; close(): void; isOpen: boolean }",
		summary: {
			en: "Connects the page to an http.socket of the project. Messages sent before the connection opens wait in a queue. After a drop it connects again by itself; the open and close events tell the page about it.",
			ru: "Подключает страницу к http.socket проекта. Сообщения, отправленные до подключения, ждут в очереди. После обрыва подключается сама; события open и close сообщают об этом странице."
		},
		parameters: [{ name: "path", text: { en: "The same path as in http.socket, like chat/kitchen.", ru: "Тот же путь, что в http.socket, например chat/kitchen." } }],
		permission: null,
		example: "const chat = socket(\"chat/kitchen\");\nchat.on(\"said\", text => show(text));\nchat.send(\"say\", \"привет\");"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.theme",
		signature: "app.theme: \"light\" | \"dark\"",
		summary: { en: "The theme Shelly shows right now, so the page can look like a part of the app. Shelly also puts it on <html data-theme> before the page draws, so CSS can use :root[data-theme=\"dark\"] without a flash.", ru: "Тема, которая сейчас в Shelly, чтобы страница выглядела частью приложения. Shelly ещё и ставит её в <html data-theme> до первой отрисовки, так что в CSS можно писать :root[data-theme=\"dark\"] без вспышки." },
		parameters: [],
		permission: null,
		example: "document.documentElement.dataset.theme = app.theme;"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.language",
		signature: "app.language: \"en\" | \"ru\"",
		summary: { en: "The language of Shelly.", ru: "Язык Shelly." },
		parameters: [],
		permission: null,
		example: "title.textContent = app.language === \"ru\" ? \"Музыка\" : \"Music\";"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.storage",
		signature: "app.storage: { get(key: string): Promise<any>; set(key: string, value: any): Promise<void>; remove(key: string): Promise<void> }",
		summary: {
			en: "A small store of the page on this computer, its own for every project: what the person picked, which tab was open, whether the intro was shown. Values are anything JSON can hold, up to 64 KB each and 512 KB together; a key is up to 100 characters. get gives null for a missing key, set with null removes it. Every computer keeps its own values and nothing reaches the server: use the database for what must be shared. In a browser outside Shelly it uses the browser's localStorage.",
			ru: "Маленькое хранилище страницы на этом компьютере, своё у каждого проекта: что человек выбрал, какая вкладка была открыта, показана ли заставка. Значения — всё, что умеет JSON, до 64 КБ каждое и до 512 КБ вместе; ключ до 100 символов. get для отсутствующего ключа даёт null, set с null удаляет ключ. На каждом компьютере свои значения, на сервер ничего не уходит: общее храните в базе данных. В браузере без Shelly используется localStorage браузера."
		},
		parameters: [{ name: "key", text: { en: "The name of the value.", ru: "Имя значения." } }, { name: "value", text: { en: "Anything JSON can hold.", ru: "Всё, что умеет JSON." } }],
		permission: null,
		example: "const profile = await app.storage.get(\"profile\");\nif (profile) open(profile);\npicker.onchange = () => app.storage.set(\"profile\", picker.value);"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.isVisible",
		signature: "app.isVisible: boolean",
		summary: {
			en: "Whether anyone can see the page now. It is false while the window is minimized or hidden in the tray and while the browser tab is in the background. app.on(\"visible\") calls the handler when it changes, so the page can stop timers, animations and polling nobody sees and go on where it stopped.",
			ru: "Видна ли страница сейчас. Равно false, пока окно свёрнуто или спрятано в трей и пока вкладка браузера в фоне. app.on(\"visible\") вызывает обработчик при каждой смене, поэтому страница может остановить таймеры, анимации и опросы, которые никто не видит, и продолжить с того же места."
		},
		parameters: [],
		permission: null,
		example: "let timer = 0;\nconst run = isVisible => {\n\tclearInterval(timer);\n\tif (isVisible) timer = setInterval(nextSlide, 9000);\n}\nrun(app.isVisible);\napp.on(\"visible\", run);"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.on",
		signature: "app.on(event: \"theme\" | \"language\", handler: (value: string) => void): () => void",
		summary: { en: "Calls the handler when the theme or the language changes in Shelly. Gives back a function that stops listening.", ru: "Вызывает обработчик, когда в Shelly меняется тема или язык. Возвращает функцию, которая прекращает слежение." },
		parameters: [{ name: "event", text: { en: "theme or language.", ru: "theme или language." } }, { name: "handler", text: { en: "Gets the new value.", ru: "Получает новое значение." } }],
		permission: null,
		example: "app.on(\"theme\", theme => (document.documentElement.dataset.theme = theme));"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.window",
		signature: "app.window: { titlebar: boolean; inset: number; isMaximized: boolean; minimize(): void; toggleMaximize(): void; close(): void }",
		summary: {
			en: "The page's own title bar for a window with [ui] window = { titlebar = false }. titlebar is false only in such a window, so the page shows its bar there and hides it in a browser and in Shelly. Any element with data-shelly-drag moves the window, and a double click on it maximizes it; buttons, links, fields and data-shelly-no-drag stay clickable. On macOS the system buttons stay at the top left over the page: inset is the room to leave for them (0 on Windows and Linux), also in the CSS variable --shelly-titlebar-inset, and there the page hides its own buttons. app.on(\"maximize\") follows isMaximized. In other windows the calls do nothing.",
			ru: "Свой заголовок страницы для окна с [ui] window = { titlebar = false }. titlebar равен false только в таком окне, поэтому там страница показывает свою полосу, а в браузере и в Shelly прячет. Любой элемент с data-shelly-drag двигает окно, двойной клик по нему разворачивает окно; кнопки, ссылки, поля и data-shelly-no-drag остаются нажимаемыми. На macOS системные кнопки остаются слева сверху поверх страницы: inset — сколько места им оставить (на Windows и Linux 0), то же значение есть в CSS-переменной --shelly-titlebar-inset, и там страница прячет свои кнопки. app.on(\"maximize\") следит за isMaximized. В других окнах вызовы ничего не делают."
		},
		parameters: [],
		permission: null,
		example: "bar.hidden = app.window.titlebar;\nbar.dataset.shellyDrag = \"\";\nbar.style.paddingLeft = `${app.window.inset}px`;\nbuttons.hidden = app.window.inset > 0;\nclose.onclick = () => app.window.close();\napp.on(\"maximize\", isMaximized => (maximize.textContent = isMaximized ? \"❐\" : \"□\"));"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.computer",
		signature: "app.computer: { system; cpu; memory; disks; network; battery; media; parts: string[] }",
		summary: {
			en: "The computer the page is open on, refreshed every 1.5 seconds while someone listens to app.on(\"computer\"). Each part is null until it comes and stays null without its permission; parts lists the allowed ones. system: { name, os, uptime } with uptime in seconds. cpu: { usage, cores, frequency, brand } with the load in percent overall and per core, the frequency in MHz. memory: { total, used, swapTotal, swapUsed } and disks: [{ name, mount, total, free, isRemovable }] in bytes. network: { received, sent } in bytes per second. battery: { level, isCharging, secondsLeft }, null without a battery. media: { playing, volume } with what plays on the computer (title, subtitle, app, cover, isPlaying, position, duration) and the volume { level, isMuted }; on macOS and Linux both are null for now. Works only inside the Shelly app: in a browser everything stays null.",
			ru: "Компьютер, на котором открыта страница; обновляется каждые 1,5 секунды, пока кто-то слушает app.on(\"computer\"). Каждая часть равна null, пока не пришла, и остаётся null без своего разрешения; parts — список разрешённых. system: { name, os, uptime }, uptime в секундах. cpu: { usage, cores, frequency, brand } — загрузка в процентах общая и по ядрам, частота в МГц. memory: { total, used, swapTotal, swapUsed } и disks: [{ name, mount, total, free, isRemovable }] — в байтах. network: { received, sent } — байт в секунду. battery: { level, isCharging, secondsLeft }, null, если батареи нет. media: { playing, volume } — что играет на компьютере (title, subtitle, app, cover, isPlaying, position, duration) и громкость { level, isMuted }; на macOS и Linux пока null. Работает только внутри приложения Shelly: в браузере всё остаётся null."
		},
		parameters: [],
		permission: "computer",
		example: "app.on(\"computer\", () => {\n\tload.textContent = `${Math.round(app.computer.cpu.usage)}%`;\n\tmemory.value = app.computer.memory.used / app.computer.memory.total;\n});"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.on(\"computer\")",
		signature: "app.on(event: \"computer\", handler: (computer: { system?; cpu?; memory?; disks?; network?; battery?; media? }) => void): () => void",
		summary: {
			en: "Starts reading the computer and calls the handler with fresh data every 1.5 seconds, at once with the last data if there is some. Only the allowed parts come. The app reads the computer only while at least one handler is on and the window is visible; the returned function turns the handler off.",
			ru: "Начинает читать компьютер и вызывает обработчик со свежими данными каждые 1,5 секунды, а сразу — с последними, если они уже есть. Приходят только разрешённые части. Приложение читает компьютер, только пока включён хотя бы один обработчик и окно видно; возвращённая функция выключает обработчик."
		},
		parameters: [{ name: "event", text: { en: "computer.", ru: "computer." } }, { name: "handler", text: { en: "Gets the allowed parts.", ru: "Получает разрешённые части." } }],
		permission: "computer",
		example: "const stop = app.on(\"computer\", ({ cpu, network }) => {\n\tchart.push(cpu.usage);\n\tspeed.textContent = `${Math.round(network.received / 1024)} KB/s`;\n});"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.playing",
		signature: "app.playing(info: { title: string; subtitle?: string; cover?: string; isPlaying?: boolean; position?: number; duration?: number } | null): void",
		summary: {
			en: "Tells Shelly what the page plays right now: a film, a song, a stream. The island in the taskbar or the menu bar shows the cover, the name and the time, and its buttons come back through app.on(\"media\"). Shelly goes first: while a project plays, the island shows it instead of what plays on the computer. Call it again when something changes, and with null when nothing plays. Position and duration are in seconds; the cover is a link or a path of the page.",
			ru: "Сообщает Shelly, что страница сейчас играет: фильм, песню, трансляцию. Остров в панели задач или в строке меню показывает обложку, название и время, а его кнопки приходят обратно через app.on(\"media\"). Shelly главнее: пока играет проект, остров показывает его, а не то, что играет на компьютере. Вызывайте снова, когда что-то меняется, и с null, когда ничего не играет. Позиция и длительность — в секундах; обложка — ссылка или путь страницы."
		},
		parameters: [{ name: "info", text: { en: "What plays, or null.", ru: "Что играет, или null." } }],
		permission: null,
		example: "video.onplay = video.onpause = () => app.playing({\n\ttitle: \"Interstellar\",\n\tsubtitle: \"Cinema\",\n\tcover: \"covers/interstellar.jpg\",\n\tisPlaying: !video.paused,\n\tposition: video.currentTime,\n\tduration: video.duration\n});"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.on(\"media\")",
		signature: "app.on(event: \"media\", handler: (action: \"play\" | \"pause\" | \"toggle\" | \"next\" | \"previous\") => void): () => void",
		summary: {
			en: "Calls the handler when the owner presses a player button in the island for what this page reported with app.playing.",
			ru: "Вызывает обработчик, когда владелец нажимает кнопку плеера в острове для того, что страница сообщила через app.playing."
		},
		parameters: [{ name: "event", text: { en: "media.", ru: "media." } }, { name: "handler", text: { en: "Gets the button.", ru: "Получает кнопку." } }],
		permission: null,
		example: "app.on(\"media\", action => {\n\tif (action === \"next\") playNext();\n\telse if (action === \"previous\") playPrevious();\n\telse video.paused ? video.play() : video.pause();\n});"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.on(\"key\")",
		signature: "app.on(event: \"key\", handler: (key: \"up\" | \"down\" | \"left\" | \"right\" | \"ok\" | \"back\" | \"play\" | \"pause\") => void): () => void",
		summary: {
			en: "Calls the handler when a button of the TV remote is pressed on the TV page. The same names come from a keyboard, a game pad and the TV's own remote, so the page needs no code per TV. Arrows also move the focus between buttons and links by themselves.",
			ru: "Вызывает обработчик, когда на TV-странице нажали кнопку пульта. Одни и те же имена приходят от клавиатуры, геймпада и родного пульта телевизора, поэтому странице не нужен свой код под каждый телевизор. Стрелки к тому же сами двигают фокус между кнопками и ссылками."
		},
		parameters: [{ name: "event", text: { en: "key.", ru: "key." } }, { name: "handler", text: { en: "Gets the button.", ru: "Получает кнопку." } }],
		permission: null,
		example: "app.on(\"key\", key => {\n\tif (key === \"play\") player.play();\n\tif (key === \"back\") history.back();\n});"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.native.isAvailable",
		signature: "app.native.isAvailable: boolean",
		summary: {
			en: "true inside an app built from the project, false in Shelly and in a browser. In a browser the other app.native calls throw, so check it first.",
			ru: "true внутри приложения, собранного из проекта, и false в Shelly и в браузере. В браузере остальные вызовы app.native бросают ошибку, поэтому сначала проверьте его."
		},
		parameters: [],
		permission: null,
		example: "if (app.native.isAvailable) await app.native.autostart(true);"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.native.tray",
		signature: "app.native.tray(options: { tooltip?: string; menu: { label: string; onClick: () => void }[] }): Promise<void>",
		summary: {
			en: "Puts the app's icon in the tray next to the clock, with a menu. Closing the window then hides it to the tray instead of quitting.",
			ru: "Ставит значок приложения в трей рядом с часами, с меню. Закрытие окна после этого прячет его в трей, а не завершает приложение."
		},
		parameters: [
			{ name: "options.tooltip", text: { en: "The hint over the icon.", ru: "Подсказка над значком." } },
			{ name: "options.menu", text: { en: "The menu items.", ru: "Пункты меню." } }
		],
		permission: null,
		example: "await app.native.tray({ tooltip: \"Expenses\", menu: [{ label: \"Add expense\", onClick: openForm }] });"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.native.notify",
		signature: "app.native.notify(title: string, text?: string): Promise<void>",
		summary: {
			en: "Shows a notification of the operating system from the app, even when its window is hidden.",
			ru: "Показывает уведомление операционной системы от имени приложения, даже когда его окно скрыто."
		},
		parameters: [{ name: "title", text: { en: "The title.", ru: "Заголовок." } }, { name: "text", text: { en: "The text under it.", ru: "Текст под ним." } }],
		permission: null,
		example: "live.on(\"orders\", order => app.native.notify(\"New order\", order.title));"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.native.autostart",
		signature: "app.native.autostart(isOn: boolean): Promise<void>",
		summary: {
			en: "Starts the app together with the system, or stops doing so.",
			ru: "Запускает приложение вместе с системой или перестаёт это делать."
		},
		parameters: [{ name: "isOn", text: { en: "true to start with the system.", ru: "true — запускать вместе с системой." } }],
		permission: null,
		example: "await app.native.autostart(true);"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.native.hotkey",
		signature: "app.native.hotkey(keys: string, handler: () => void): Promise<() => void>",
		summary: {
			en: "Calls the handler when the keys are pressed anywhere in the system, even when the app is in the background. Gives back a function that frees the keys.",
			ru: "Вызывает обработчик, когда клавиши нажали где угодно в системе, даже когда приложение в фоне. Возвращает функцию, которая освобождает клавиши."
		},
		parameters: [{ name: "keys", text: { en: "Like Ctrl+Shift+E.", ru: "Например Ctrl+Shift+E." } }, { name: "handler", text: { en: "What to do.", ru: "Что сделать." } }],
		permission: null,
		example: "await app.native.hotkey(\"Ctrl+Shift+E\", openForm);"
	},
	{
		module: "@shelly/sdk/ui",
		name: "app.toast",
		signature: "app.toast(text: string, options?: { tone?: \"neutral\" | \"success\" | \"warning\" }): void",
		summary: { en: "Shows a short message in Shelly's own style at the bottom of the window.", ru: "Показывает короткое сообщение в стиле Shelly внизу окна." },
		parameters: [{ name: "text", text: { en: "The message.", ru: "Сообщение." } }, { name: "tone", text: { en: "neutral by default.", ru: "По умолчанию neutral." } }],
		permission: null,
		example: "app.toast(\"Playlist saved\", { tone: \"success\" });"
	},
	{
		module: "@shelly/sdk/react",
		name: "useApi",
		signature: "useApi<Data>(path: string | null): { data: Data | null; error: Error | null; isLoading: boolean; reload: () => void }",
		summary: { en: "Loads data from the project's own server with api.get and keeps it in the component. null as the path loads nothing.", ru: "Загружает данные с сервера своего проекта через api.get и держит их в компоненте. null вместо пути — ничего не загружать." },
		parameters: [{ name: "path", text: { en: "The handler path, like /videos.", ru: "Путь обработчика, например /videos." } }],
		permission: null,
		example: "const { data: videos, isLoading } = useApi<Video[]>(\"/videos\");"
	},
	{
		module: "@shelly/sdk/react",
		name: "useLive",
		signature: "useLive<Data>(channel: string, initial: Data): Data",
		summary: { en: "Gives the latest data the server sent with live.send, starting from initial.", ru: "Отдаёт последние данные, которые сервер прислал через live.send; до первых данных — initial." },
		parameters: [{ name: "channel", text: { en: "The same name as in live.send.", ru: "То же имя, что в live.send." } }, { name: "initial", text: { en: "What to show before the first message.", ru: "Что показывать до первого сообщения." } }],
		permission: null,
		example: "const tracks = useLive<Track[]>(\"tracks\", []);"
	},
	{
		module: "@shelly/sdk/react",
		name: "useSocket",
		signature: "useSocket(path: string | null): { isOpen: boolean; send(event: string, data?: unknown): void; on(event: string, handler: (data: unknown) => void): () => void }",
		summary: {
			en: "A React hook over socket(): connects while the component is on the page and closes when it leaves. isOpen redraws the component when the connection opens or drops.",
			ru: "Хук React поверх socket(): подключается, пока компонент на странице, и закрывает связь, когда он уходит. isOpen перерисовывает компонент, когда связь открывается или рвётся."
		},
		parameters: [{ name: "path", text: { en: "The same path as in http.socket; null connects nowhere.", ru: "Тот же путь, что в http.socket; null — никуда не подключаться." } }],
		permission: null,
		example: "const chat = useSocket(\"chat/kitchen\");\nuseEffect(() => chat.on(\"said\", add), [chat]);\nreturn <button disabled={!chat.isOpen} onClick={() => chat.send(\"say\", text)}>Send</button>;"
	},
	{
		module: "@shelly/sdk/react",
		name: "useComputer",
		signature: "useComputer(): { system?; cpu?; memory?; disks?; network?; battery?; media? } | null",
		summary: { en: "The computer the page is open on, like app.computer; the component redraws every 1.5 seconds. null until the first data comes.", ru: "Компьютер, на котором открыта страница, как app.computer; компонент перерисовывается каждые 1,5 секунды. null, пока не пришли первые данные." },
		parameters: [],
		permission: "computer",
		example: "const computer = useComputer();\nreturn <meter value={computer?.cpu?.usage ?? 0} max={100} />;"
	},
	{
		module: "@shelly/sdk/react",
		name: "useAppTheme",
		signature: "useAppTheme(): { theme: \"light\" | \"dark\"; language: \"en\" | \"ru\" }",
		summary: { en: "The theme and the language of Shelly; the component redraws when they change.", ru: "Тема и язык Shelly; компонент перерисовывается, когда они меняются." },
		parameters: [],
		permission: null,
		example: "const { theme } = useAppTheme();\nreturn <main data-theme={theme}>…</main>;"
	},
	{
		module: "@shelly/sdk/vue",
		name: "useApi",
		signature: "useApi<Data>(path: MaybeRefOrGetter<string | null>): { data: Ref<Data | null>; error: Ref<Error | null>; isLoading: Ref<boolean>; reload: () => void }",
		summary: { en: "Loads data from the project's own server with api.get and loads it again when the path changes. null as the path loads nothing.", ru: "Загружает данные с сервера своего проекта через api.get и загружает заново, когда путь меняется. null вместо пути — ничего не загружать." },
		parameters: [{ name: "path", text: { en: "A string, a ref or a getter.", ru: "Строка, ref или геттер." } }],
		permission: null,
		example: "const { data: videos, isLoading } = useApi<Video[]>(\"/videos\");"
	},
	{
		module: "@shelly/sdk/vue",
		name: "useLive",
		signature: "useLive<Data>(channel: string, initial: Data): Ref<Data>",
		summary: { en: "A ref with the latest data the server sent with live.send, starting from initial.", ru: "Ref с последними данными, которые сервер прислал через live.send; до первых данных — initial." },
		parameters: [{ name: "channel", text: { en: "The same name as in live.send.", ru: "То же имя, что в live.send." } }, { name: "initial", text: { en: "What to show before the first message.", ru: "Что показывать до первого сообщения." } }],
		permission: null,
		example: "const tracks = useLive<Track[]>(\"tracks\", []);"
	},
	{
		module: "@shelly/sdk/vue",
		name: "useSocket",
		signature: "useSocket(path: MaybeRefOrGetter<string | null>): { isOpen: Ref<boolean>; send(event: string, data?: unknown): void; on(event: string, handler: (data: unknown) => void): () => void }",
		summary: {
			en: "A Vue composable over socket(): follows the path, closes the connection when the component goes away, and keeps isOpen in a ref.",
			ru: "Composable для Vue поверх socket(): следит за путём, закрывает связь, когда компонент убирается, и держит isOpen в ref."
		},
		parameters: [{ name: "path", text: { en: "A string, a ref or a getter; null connects nowhere.", ru: "Строка, ref или геттер; null — никуда не подключаться." } }],
		permission: null,
		example: "const chat = useSocket(\"chat/kitchen\");\nchat.on(\"said\", text => messages.value.push(text));"
	},
	{
		module: "@shelly/sdk/vue",
		name: "useComputer",
		signature: "useComputer(): Ref<{ system?; cpu?; memory?; disks?; network?; battery?; media? } | null>",
		summary: { en: "A ref with the computer the page is open on, like app.computer, updated every 1.5 seconds.", ru: "Ref с компьютером, на котором открыта страница, как app.computer; обновляется каждые 1,5 секунды." },
		parameters: [],
		permission: "computer",
		example: "const computer = useComputer();"
	},
	{
		module: "@shelly/sdk/vue",
		name: "useAppTheme",
		signature: "useAppTheme(): { theme: Ref<\"light\" | \"dark\">; language: Ref<\"en\" | \"ru\"> }",
		summary: { en: "Refs with the theme and the language of Shelly.", ru: "Ref с темой и языком Shelly." },
		parameters: [],
		permission: null,
		example: "const { theme } = useAppTheme();"
	},
	log("info", { en: "Writes an ordinary line to the project's logs.", ru: "Пишет обычную строку в логи проекта." }),
	log("warn", { en: "Writes a warning to the project's logs.", ru: "Пишет предупреждение в логи проекта." }),
	log("error", { en: "Writes an error to the project's logs.", ru: "Пишет ошибку в логи проекта." })
];

const PLANNED = new Set(["@shelly/sdk:jobs.history", "@shelly/sdk:notifications.ask", "@shelly/sdk:journal.record", "@shelly/sdk/react:useSocket", "@shelly/sdk/vue:useSocket",
	"@shelly/sdk:volume.share", "@shelly/sdk:jobs.task", "@shelly/sdk:jobs.run",
	"@shelly/sdk:store.remember", "@shelly/sdk:request.user", "@shelly/sdk:server.status", "@shelly/sdk:server.on(\"backup\")", "@shelly/sdk/ui:media.protect",
	"shelly.toml:ui.tv", "@shelly/sdk:device.show", "@shelly/sdk/ui:app.on(\"key\")", "@shelly/sdk/ui:app.native.isAvailable", "@shelly/sdk/ui:app.native.tray",
	"@shelly/sdk/ui:app.native.notify", "@shelly/sdk/ui:app.native.autostart", "@shelly/sdk/ui:app.native.hotkey"]);

export const sdkDocsMock = (): SdkDoc[] => DOCS.map(doc => {
	const module = doc.module ?? "@shelly/sdk";
	return { ...doc, module, variants: module === "@shelly/sdk" && PYTHON_DOCS[doc.name] ? { python: PYTHON_DOCS[doc.name] } : {}, isPlanned: PLANNED.has(`${module}:${doc.name}`) }
});