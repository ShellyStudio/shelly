interface PythonDoc {
	signature: string;
	example: string;
}

const route = (method: "get" | "post" | "put" | "delete"): PythonDoc => ({
	signature: `@http.${method}(path: str)\ndef handler(request: Request) -> Any`,
	example: `@http.${method}("/tracks")\ndef tracks(request):\n    return library.list(request.query.get("path", "/"))`
});

const level = (name: "info" | "warn" | "error"): PythonDoc => ({
	signature: `log.${name}(text: str) -> None`,
	example: `log.${name}("rescan finished")`
});

const volume = (name: string, signature: string, example: string): [string, PythonDoc] => [`volume.${name}`, { signature: `volume.${name}${signature}`, example }];

const device = (name: string, signature: string, example: string): [string, PythonDoc] => [`device.${name}`, { signature: `device.${name}${signature}`, example }];

export const PYTHON_DOCS: Record<string, PythonDoc> = {
	"http.get": route("get"),
	"torrents.add": {
		signature: "torrents.add(volume: Volume | str, magnet: str | None = None, file: bytes | None = None, folder: str = \"/\") -> dict",
		example: "torrent = torrents.add(\"tank/films\", magnet=request.body[\"magnet\"], folder=\"/new\")"
	},
	"torrents.list": {
		signature: "torrents.list() -> list[dict]",
		example: "downloads = torrents.list()"
	},
	"torrents.get": {
		signature: "torrents.get(id: str) -> dict",
		example: "torrent = torrents.get(id)"
	},
	"torrents.choose": {
		signature: "torrents.choose(id: str, files: list[int]) -> dict",
		example: "torrents.choose(torrent[\"id\"], [file[\"index\"] for file in torrent[\"files\"] if file[\"path\"].endswith(\".mkv\")])"
	},
	"torrents.pause": {
		signature: "torrents.pause(id: str) -> dict",
		example: "torrents.pause(id)"
	},
	"torrents.resume": {
		signature: "torrents.resume(id: str) -> dict",
		example: "torrents.resume(id)"
	},
	"torrents.remove": {
		signature: "torrents.remove(id: str) -> None",
		example: "torrents.remove(id)"
	},
	"projects.call": {
		signature: "projects.call(id: str, path: str, method: str = \"GET\", body: Any = None) -> Any",
		example: "rate = projects.call(\"currency\", \"/rate?from=EUR&to=UAH\")[\"rate\"]\ndatabase.run(\"UPDATE expenses SET uah = amount * ? WHERE currency = 'EUR'\", rate)"
	},
	"http.post": route("post"),
	"http.put": route("put"),
	"http.delete": route("delete"),
	"http.socket": {
		signature: "@http.socket(path: str)\ndef handler(socket: Socket) -> None",
		example: "room = set()\n\n\n@http.socket(\"/chat\")\ndef chat(socket):\n    room.add(socket)\n\n    @socket.on(\"say\")\n    def say(text):\n        for other in room:\n            other.send(\"said\", text)\n\n    socket.on_close(lambda: room.discard(socket))"
	},
	"http.page": {
		signature: "@http.page(path: str)\ndef handler(request: Request) -> dict",
		example: "@http.page(\"/movies/:id\")\ndef movie(request):\n    movie = database.get(\"SELECT * FROM movies WHERE id = ?\", request.params[\"id\"])\n    if not movie:\n        raise http.error(404)\n    return {\"title\": movie[\"title\"], \"description\": movie[\"overview\"], \"cache\": \"10m\"}"
	},
	"http.sitemap": {
		signature: "@http.sitemap\ndef handler() -> list[dict]",
		example: "@http.sitemap\ndef sitemap():\n    return [{\"path\": f\"/movies/{row['id']}\", \"updated_at\": row[\"updated_at\"]} for row in database.all(\"SELECT id, updated_at FROM movies\")]"
	},
	"http.error": {
		signature: "http.error(status: int, text: str | None = None) -> HttpError",
		example: "if note is None:\n    raise http.error(404, \"no such note\")"
	},
	"http.file": {
		signature: "http.file(volume: Volume, path: str) -> FileAnswer",
		example: "@http.get(\"/cover/:name\")\ndef cover(request):\n    return http.file(library, f\"covers/{request.params['name']}\")"
	},
	"http.respond": {
		signature: "http.respond(status: int = 200, headers: dict | None = None, cookies: dict | None = None, body: Any = None) -> Answer",
		example: "return http.respond(status=201, cookies={\"session\": {\"value\": token, \"max_age\": 3600}}, body={\"ok\": True})"
	},
	"request": {
		signature: "request.method, request.path, request.params, request.query, request.body, request.raw_body, request.headers, request.cookies, request.ip, request.is_owner",
		example: "@http.post(\"/notes/:id\")\ndef update(request):\n    text = request.body[\"text\"]\n    return database.run(\"UPDATE notes SET text = ? WHERE id = ?\", text, int(request.params[\"id\"]))"
	},
	"settings": {
		signature: "settings: Mapping[str, Any]",
		example: "library = storage.volume(settings[\"volume\"])"
	},
	"project": {
		signature: "project.id: str, project.version: str, project.address: str",
		example: "log.info(f\"{project.id} {project.version} started\")"
	},
	"storage.volume": {
		signature: "storage.volume(name: str) -> Volume",
		example: "files = storage.volume(settings[\"volume\"])\nentries = files.list(\"/\")"
	},
	"storage.remote": {
		signature: "storage.remote(name: str) -> Bucket",
		example: "archive = storage.remote(\"archive\")\narchive.write(\"backups/2026-11.zip\", data)\nfiles = archive.list(\"backups\")"
	},
	...Object.fromEntries([
		volume("list", "(path: str = \"/\") -> list[dict]", "entries = files.list(\"/photos\")"),
		volume("read", "(path: str) -> bytes", "text = files.read(\"notes/todo.txt\").decode(\"utf-8\")"),
		volume("write", "(path: str, data: bytes | str, at: int | None = None) -> None", "files.write(\"inbox/photo.jpg\", request.raw_body)"),
		volume("receive", "(request: Request, path: str) -> dict", "@http.post(\"/upload\")\ndef upload(request):\n    name = request.query[\"name\"]\n    result = files.receive(request, f\".uploads/{name}\")\n    if result[\"is_done\"]:\n        files.move(f\".uploads/{name}\", f\"inbox/{name}\")\n    return result"),
		volume("move", "(source: str, target: str) -> None", "files.move(\"inbox/photo.jpg\", \"2026/11/photo.jpg\")"),
		volume("remove", "(path: str) -> None", "files.remove(\"inbox/old.jpg\")"),
		volume("info", "(path: str) -> dict | None", "entry = files.info(\"photos/cat.jpg\")\nif entry:\n    log.info(f\"{entry['size']} bytes\")"),
		volume("watch", "(path: str, handler: Callable[[dict], Any]) -> Callable[[], None]", "def changed(change):\n    log.info(f\"{change['kind']} {change['path']}\")\n\n\nstop = files.watch(\"/inbox\", changed)"),
		device("status", "() -> dict", "state = devices.get(\"tv\").status()"),
		device("play", "(source: str | dict, title: str | None = None) -> None", "devices.get(\"tv\").play({\"volume\": settings[\"volume\"], \"path\": \"movies/trip.mp4\"})"),
		device("pause", "() -> None", "devices.get(\"tv\").pause()"),
		device("resume", "() -> None", "devices.get(\"tv\").resume()"),
		device("stop", "() -> None", "devices.get(\"tv\").stop()"),
		device("seek", "(seconds: float) -> None", "devices.get(\"tv\").seek(90)"),
		device("volume", "(level: float) -> None", "devices.get(\"speaker\").volume(0.4)")
	]),
	"devices.get": {
		signature: "devices.get(name: str) -> Device",
		example: "tv = devices.get(\"tv\")\ntv.play(\"https://example.com/stream.m3u8\")"
	},
	"jobs.every": {
		signature: "@jobs.every(name: str, interval: str)\ndef job() -> Any",
		example: "@jobs.every(\"clean-trash\", \"1d\")\ndef clean_trash():\n    return files.list(\"/.trash\")"
	},
	"jobs.cron": {
		signature: "@jobs.cron(name: str, expression: str)\ndef job() -> Any",
		example: "@jobs.cron(\"night-scan\", \"0 3 * * *\")\ndef night_scan():\n    return library.list(\"/\")"
	},
	"server.on": {
		signature: "@server.on(event: \"disk\")\ndef handler(event: dict) -> None",
		example: "@server.on(\"disk\")\ndef disk(event):\n    notifications.send(f\"Pool {event['pool']}: {event['state']}\")"
	},
	"live.send": {
		signature: "live.send(channel: str, data: Any = None, is_public: bool = False) -> None",
		example: "live.send(\"queue\", {\"left\": len(queue)})"
	},
	"gpu.cards": {
		signature: "gpu.cards() -> list[dict]",
		example: "cards = gpu.cards()\nif not cards:\n    log.warn(\"no graphics card, upscaling is off\")"
	},
	"gpu.upscale": {
		signature: "gpu.upscale(source: dict, scale: int = 2, to: str | None = None, card: str | None = None, cards: str | list[str] | None = None, codec: str | None = None, quality: str | None = None, on_progress: Callable[[float], None] | None = None) -> dict",
		example: "@jobs.every(\"upscale-inbox\", \"15m\")\ndef upscale_inbox():\n    for file in photos.list(\"inbox\"):\n        gpu.upscale({\"volume\": photos, \"path\": file[\"path\"]}, scale=4, to=f\"upscaled/{file['name']}\")"
	},
	"gpu.transcode": {
		signature: "gpu.transcode(source: dict, to: str, codec: str = \"hevc\", height: int | None = None, quality: str = \"balanced\", card: str | None = None, on_progress: Callable[[float], None] | None = None) -> dict",
		example: "gpu.transcode({\"volume\": movies, \"path\": \"Holiday.mov\"}, to=\"phone/Holiday.mp4\", codec=\"h264\", height=720)"
	},
	"gpu.transcribe": {
		signature: "gpu.transcribe(source: dict, language: str = \"auto\", translate_to: str | None = None, subtitles: str | None = None, card: str | None = None, on_progress: Callable[[float], None] | None = None) -> dict",
		example: "text = gpu.transcribe({\"volume\": inbox, \"path\": \"voice.ogg\"})[\"text\"]\ngpu.transcribe({\"volume\": movies, \"path\": \"Holiday.mp4\"}, subtitles=\"Holiday.srt\")"
	},
	"gpu.chat": {
		signature: "gpu.chat(messages: list[dict], model: str | None = None, max_tokens: int | None = None, on_token: Callable[[str], None] | None = None) -> str",
		example: "answer = gpu.chat([\n    {\"role\": \"system\", \"text\": \"Отвечай коротко.\"},\n    {\"role\": \"user\", \"text\": question},\n])"
	},
	"gpu.run": {
		signature: "gpu.run(image: str, command: list[str], volumes: list[Volume | str] | None = None, card: str | None = None, timeout: str | None = None, on_output: Callable[[str], None] | None = None) -> dict",
		example: "result = gpu.run(\n    \"ghcr.io/example/restore-faces:1\",\n    [\"restore\", \"/volumes/tank-photos/old\"],\n    volumes=[photos],\n    on_output=log.info,\n)"
	},
	"media.info": {
		signature: "media.info(source: dict) -> dict | None",
		example: "info = media.info({\"volume\": movies, \"path\": \"Dune.mkv\"})\nif info and info[\"height\"] >= 2160:\n    database.run(\"UPDATE movies SET is_4k = 1 WHERE path = ?\", \"Dune.mkv\")"
	},
	"media.thumbnail": {
		signature: "media.thumbnail(source: dict, size: int = 480) -> bytes | None",
		example: "image = media.thumbnail({\"volume\": movies, \"path\": request.query[\"path\"]}, size=1280)\nif image is None:\n    raise http.error(404)\nreturn http.respond(headers={\"content-type\": \"image/jpeg\"}, body=image)"
	},
	"gpu.models": {
		signature: "gpu.models() -> list[dict]",
		example: "if not gpu.models():\n    log.warn(\"Попросите владельца установить языковую модель\")"
	},
	"gpu.embed": {
		signature: "gpu.embed(value: str | dict | list) -> list[float] | list[list[float] | None]",
		example: "query = gpu.embed(\"собака на пляже\")\nfound = [photo for photo in saved if gpu.similarity(photo[\"vector\"], query) > 0.05]"
	},
	"gpu.similarity": {
		signature: "gpu.similarity(left: list[float], right: list[float]) -> float",
		example: "score = gpu.similarity(photo[\"vector\"], query)"
	},
	"notifications.send": {
		signature: "notifications.send(text: str) -> None",
		example: "notifications.send(\"The backup is ready\")"
	},
	"database.all": {
		signature: "database.all(sql: str, *values) -> list[dict]",
		example: "rows = database.all(\"SELECT * FROM notes WHERE owner = ?\", owner)"
	},
	"database.get": {
		signature: "database.get(sql: str, *values) -> dict | None",
		example: "note = database.get(\"SELECT * FROM notes WHERE id = ?\", note_id)"
	},
	"database.run": {
		signature: "database.run(sql: str, *values) -> RunResult",
		example: "result = database.run(\"INSERT INTO notes (text) VALUES (?)\", text)\nreturn {\"id\": result.last_id}"
	},
	"database.transaction": {
		signature: "with database.transaction(): ...",
		example: "with database.transaction():\n    database.run(\"UPDATE accounts SET money = money - ? WHERE id = ?\", amount, source)\n    database.run(\"UPDATE accounts SET money = money + ? WHERE id = ?\", amount, target)"
	},
	"database.migrate": {
		signature: "database.migrate(folder: str) -> None",
		example: "database.migrate(\"migrations\")"
	},
	"store.get": {
		signature: "store.get(key: str) -> Any",
		example: "count = store.get(\"visits\") or 0"
	},
	"store.set": {
		signature: "store.set(key: str, value: Any) -> None",
		example: "store.set(\"visits\", count + 1)"
	},
	"store.remove": {
		signature: "store.remove(key: str) -> None",
		example: "store.remove(\"visits\")"
	},
	"password.hash": {
		signature: "password.hash(text: str) -> str",
		example: "database.run(\"INSERT INTO users (name, hash) VALUES (?, ?)\", name, password.hash(secret))"
	},
	"password.check": {
		signature: "password.check(text: str, stored: str) -> bool",
		example: "if not password.check(request.body[\"password\"], user[\"hash\"]):\n    raise http.error(401, \"wrong password\")"
	},
	"log.info": level("info"),
	"log.warn": level("warn"),
	"log.error": level("error")
}