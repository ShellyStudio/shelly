use reqwest::{Method, StatusCode};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

use crate::application::session::{self, AppState};
use crate::application::settings;

pub const EVENT: &str = "gpu-helper";

const WATCH_EVERY: Duration = Duration::from_secs(60);
const BEAT_EVERY: Duration = Duration::from_secs(15);
const PAUSE_CHECK: Duration = Duration::from_secs(15);
const TICK: Duration = Duration::from_millis(500);
const NETWORK_TRIES: u32 = 3;
const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
const READ_TIMEOUT: Duration = Duration::from_secs(120);
const LEASE_LOST: &str = "lease lost";
const QUEUED_FRAMES: u64 = 8;
const MAX_SAVERS: u64 = 8;

struct Tool {
    name: &'static str,
    url: &'static str,
    sha256: &'static str,
    exe: &'static str
}

#[cfg(windows)]
const TOOLS: [Tool; 2] = [
    Tool {
        name: "realesrgan",
        url: "https://github.com/xinntao/Real-ESRGAN/releases/download/v0.2.5.0/realesrgan-ncnn-vulkan-20220424-windows.zip",
        sha256: "abc02804e17982a3be33675e4d471e91ea374e65b70167abc09e31acb412802d",
        exe: "realesrgan-ncnn-vulkan.exe"
    },
    Tool {
        name: "ffmpeg",
        url: "https://github.com/GyanD/codexffmpeg/releases/download/9.1/ffmpeg-9.1-essentials_build.zip",
        sha256: "b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd",
        exe: "ffmpeg.exe"
    }
];

#[cfg(not(windows))]
const TOOLS: [Tool; 0] = [];

const INTEGRATED: [&str; 9] = ["(tm) graphics", "radeon graphics", "intel", "uhd", "iris", "microsoft basic", "llvmpipe", "swiftshader", "vega 8"];

#[derive(Serialize, Clone, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HelperStatus {
    pub state: String,
    pub is_supported: bool,
    pub is_auto: bool,
    pub offer: Option<Value>,
    pub card: Option<String>,
    pub piece: Option<u64>,
    pub pieces: Option<u64>,
    pub progress: Option<f64>,
    pub fps: Option<f64>,
    pub install: Option<f64>,
    pub done: u64,
    pub error: Option<String>
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Recipe {
    seek: String,
    frames: u64,
    scale: u64,
    fps: String,
    model: String,
    encode: Vec<String>,
    #[serde(default)]
    width: u64,
    #[serde(default)]
    height: u64
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Piece {
    lease_id: String,
    work_id: String,
    index: u64,
    total: u64,
    recipe: Recipe,
    source_bytes: u64
}

#[derive(Clone)]
struct Tools {
    realesrgan: PathBuf,
    models: PathBuf,
    ffmpeg: PathBuf,
    gpu: u32,
    card: String
}

static STATUS: OnceLock<Mutex<HelperStatus>> = OnceLock::new();
static RUNNING: AtomicBool = AtomicBool::new(false);
static STOP: AtomicBool = AtomicBool::new(false);
static DISMISSED: OnceLock<Mutex<Vec<String>>> = OnceLock::new();
static TOOLS_READY: OnceLock<Mutex<Option<Tools>>> = OnceLock::new();
static GENERATION: AtomicU64 = AtomicU64::new(0);
static CURRENT_WORK: OnceLock<Mutex<Option<String>>> = OnceLock::new();

fn status_cell() -> &'static Mutex<HelperStatus> {
    STATUS.get_or_init(|| Mutex::new(HelperStatus { state: "idle".into(), is_supported: cfg!(windows), ..HelperStatus::default() }))
}

pub fn status(app: &AppHandle) -> HelperStatus {
    let mut current = status_cell().lock().map(|status| status.clone()).unwrap_or_default();
    current.is_auto = is_auto(app);
    current
}

fn update(app: &AppHandle, change: impl FnOnce(&mut HelperStatus)) {
    let changed = {
        let Ok(mut status) = status_cell().lock() else {
            return;
        };
        let before = status.clone();
        change(&mut status);
        before != *status
    };
    if changed {
        let _ = app.emit(EVENT, status(app));
    }
}

fn client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .connect_timeout(CONNECT_TIMEOUT)
            .read_timeout(READ_TIMEOUT)
            .user_agent(concat!("Shelly/", env!("CARGO_PKG_VERSION")))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap_or_default()
    })
}

fn downloads() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .connect_timeout(CONNECT_TIMEOUT)
            .read_timeout(READ_TIMEOUT)
            .user_agent(concat!("Shelly/", env!("CARGO_PKG_VERSION")))
            .https_only(true)
            .redirect(reqwest::redirect::Policy::limited(5))
            .build()
            .unwrap_or_default()
    })
}

fn root(app: &AppHandle) -> PathBuf {
    app.state::<AppState>().data_dir.join("gpu-helper")
}

fn is_auto(app: &AppHandle) -> bool {
    let state = app.state::<AppState>();
    let stored = state.settings.lock().map(|settings| settings.gpu_helper_auto).unwrap_or(None);
    stored.unwrap_or(false)
}

pub fn set_auto(app: &AppHandle, is_enabled: bool) -> Result<HelperStatus, String> {
    {
        let state = app.state::<AppState>();
        let mut stored = state.settings.lock().map_err(|_| "storage".to_string())?;
        stored.gpu_helper_auto = Some(is_enabled);
        settings::save(&state.data_dir, &stored)?;
    }
    let current = status(app);
    let _ = app.emit(EVENT, current.clone());
    Ok(current)
}

fn helper_id(app: &AppHandle) -> Option<String> {
    let state = app.state::<AppState>();
    let mut stored = state.settings.lock().ok()?;
    if let Some(id) = stored.gpu_helper_id.clone() {
        return Some(id);
    }
    let mut bytes = [0u8; 12];
    getrandom::fill(&mut bytes).ok()?;
    let id = bytes.iter().map(|byte| format!("{byte:02x}")).collect::<String>();
    stored.gpu_helper_id = Some(id.clone());
    settings::save(&state.data_dir, &stored).ok()?;
    Some(id)
}

fn helper_name() -> String {
    let name: String = gethostname::gethostname().to_string_lossy().chars().filter(|char| char.is_ascii_alphanumeric() || *char == '-').take(64).collect();
    if name.is_empty() { "pc".into() } else { name }
}

enum Reply {
    Json(Value),
    Empty,
    Gone,
    Failed(String)
}

async fn call(app: &AppHandle, method: Method, path: &str, body: Option<Value>) -> Reply {
    let Some(origin) = app.state::<AppState>().origin() else {
        return Reply::Failed("no-server".into());
    };
    let Some(token) = session::token(app) else {
        return Reply::Failed("signed-out".into());
    };
    let mut request = client().request(method, format!("{origin}/api{path}")).bearer_auth(token).timeout(READ_TIMEOUT);
    if let Some(body) = body {
        request = request.json(&body);
    }
    let Ok(response) = request.send().await else {
        return Reply::Failed("network".into());
    };
    match response.status() {
        StatusCode::NO_CONTENT => Reply::Empty,
        StatusCode::GONE => Reply::Gone,
        status if status.is_success() => Reply::Json(response.json::<Value>().await.unwrap_or(Value::Null)),
        status => Reply::Failed(format!("server {}", status.as_u16()))
    }
}

fn is_dismissed(work_id: &str) -> bool {
    DISMISSED.get_or_init(|| Mutex::new(Vec::new())).lock().map(|list| list.iter().any(|id| id == work_id)).unwrap_or(false)
}

pub fn dismiss(app: &AppHandle) -> HelperStatus {
    let work = status_cell().lock().ok().and_then(|status| status.offer.as_ref().and_then(|offer| offer.get("workId")).and_then(Value::as_str).map(str::to_string));
    if let (Some(work), Ok(mut list)) = (work, DISMISSED.get_or_init(|| Mutex::new(Vec::new())).lock()) {
        list.push(work);
    }
    update(app, |status| {
        if status.state == "offer" {
            status.state = "idle".into();
            status.offer = None;
        }
    });
    status(app)
}

pub fn setup(app: &AppHandle) {
    if TOOLS.is_empty() {
        return;
    }
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(20)).await;
        loop {
            if !RUNNING.load(Ordering::SeqCst) {
                watch(&app).await;
            }
            tokio::time::sleep(WATCH_EVERY).await;
        }
    });
}

async fn watch(app: &AppHandle) {
    let Reply::Json(state) = call(app, Method::GET, "/gpu/helper", None).await else {
        update(app, |status| {
            if status.state == "offer" {
                status.state = "idle".into();
                status.offer = None;
            }
        });
        return;
    };
    let offer = state.get("offer").filter(|offer| !offer.is_null()).cloned();
    let work = offer.as_ref().and_then(|offer| offer.get("workId")).and_then(Value::as_str).map(str::to_string);
    match (offer, work) {
        (Some(_), Some(work)) if is_auto(app) && !is_dismissed(&work) => start(app),
        (Some(offer), Some(work)) if !is_dismissed(&work) => update(app, |status| {
            status.state = "offer".into();
            status.offer = Some(offer);
            status.error = None;
        }),
        _ => update(app, |status| {
            if status.state == "offer" {
                status.state = "idle".into();
                status.offer = None;
            }
        })
    }
}

pub fn start(app: &AppHandle) {
    if TOOLS.is_empty() || RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    STOP.store(false, Ordering::SeqCst);
    let generation = GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    update(app, |status| {
        status.state = "preparing".into();
        status.offer = None;
        status.error = None;
        status.done = 0;
    });
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let error = work(&app).await.err();
        if GENERATION.load(Ordering::SeqCst) == generation {
            RUNNING.store(false, Ordering::SeqCst);
        }
        update(&app, |status| {
            status.state = if error.is_some() { "error".into() } else { "idle".into() };
            status.error = error;
            status.piece = None;
            status.pieces = None;
            status.progress = None;
            status.fps = None;
            status.install = None;
        });
    });
}

pub fn stop(app: &AppHandle) -> HelperStatus {
    STOP.store(true, Ordering::SeqCst);
    let work = CURRENT_WORK.get_or_init(|| Mutex::new(None)).lock().ok().and_then(|work| work.clone());
    if let (Some(work), Ok(mut list)) = (work, DISMISSED.get_or_init(|| Mutex::new(Vec::new())).lock()) {
        list.push(work);
    }
    update(app, |status| {
        if status.state == "error" {
            status.state = "idle".into();
            status.error = None;
        }
    });
    status(app)
}

fn is_stopped() -> bool {
    STOP.load(Ordering::SeqCst)
}

async fn work(app: &AppHandle) -> Result<(), String> {
    let helper = helper_id(app).ok_or("storage")?;
    let name = helper_name();
    let tools = tools(app).await?;
    update(app, |status| status.card = Some(tools.card.clone()));
    let mut network_errors = 0;
    while !is_stopped() {
        if is_busy_screen() {
            update(app, |status| status.state = "paused".into());
            sleep_unless_stopped(PAUSE_CHECK).await;
            continue;
        }
        let piece = match call(app, Method::POST, "/gpu/helper/leases", Some(json!({ "helper": helper, "name": name }))).await {
            Reply::Json(value) => serde_json::from_value::<Piece>(value).map_err(|_| "server")?,
            Reply::Empty | Reply::Gone => return Ok(()),
            Reply::Failed(error) => {
                network_errors += 1;
                if network_errors >= NETWORK_TRIES {
                    return Err(error);
                }
                sleep_unless_stopped(PAUSE_CHECK).await;
                continue;
            }
        };
        network_errors = 0;
        if let Ok(mut work) = CURRENT_WORK.get_or_init(|| Mutex::new(None)).lock() {
            *work = Some(piece.work_id.clone());
        }
        update(app, |status| {
            status.state = "working".into();
            status.piece = Some(piece.index + 1);
            status.pieces = Some(piece.total);
            status.progress = Some(0.0);
        });
        match run_piece(app, &tools, &helper, &piece).await {
            Ok(true) => update(app, |status| status.done += 1),
            Ok(false) => {}
            Err(error) if error == LEASE_LOST => {}
            Err(error) => {
                if is_id(&piece.lease_id) {
                    let _ = call(app, Method::POST, &format!("/gpu/helper/leases/{}/release", piece.lease_id), Some(json!({ "helper": helper, "isFailed": !is_stopped() }))).await;
                }
                if is_stopped() {
                    return Ok(());
                }
                return Err(error);
            }
        }
    }
    Ok(())
}

async fn sleep_unless_stopped(duration: Duration) {
    let until = Instant::now() + duration;
    while Instant::now() < until && !is_stopped() {
        tokio::time::sleep(TICK).await;
    }
}

fn is_id(value: &str) -> bool {
    !value.is_empty() && value.len() <= 64 && value.chars().all(|letter| letter.is_ascii_alphanumeric() || letter == '-')
}

fn is_rate(value: &str) -> bool {
    let mut parts = value.split('/');
    let is_number = |part: &str| !part.is_empty() && part.len() <= 12 && part.chars().all(|letter| letter.is_ascii_digit() || letter == '.') && part.parse::<f64>().map(|number| number > 0.0).unwrap_or(false);
    match (parts.next(), parts.next(), parts.next()) {
        (Some(top), None, None) => is_number(top),
        (Some(top), Some(bottom), None) => is_number(top) && is_number(bottom),
        _ => false
    }
}

fn is_encode(encode: &[String]) -> bool {
    let list: Vec<&str> = encode.iter().map(String::as_str).collect();
    let crf = |value: &str| value.parse::<u32>().map(|number| number <= 51).unwrap_or(false);
    match list.as_slice() {
        ["-c:v", "libx264", "-preset", "medium", "-crf", quality, "-pix_fmt", "yuv420p", "-x264-params", "repeat-headers=1"] => crf(quality),
        ["-c:v", "libx265", "-preset", "medium", "-crf", quality, "-pix_fmt", "yuv420p", "-x265-params", "log-level=error:repeat-headers=1"] => crf(quality),
        _ => false
    }
}

fn is_safe(piece: &Piece) -> bool {
    let recipe = &piece.recipe;
    is_id(&piece.lease_id)
        && is_id(&piece.work_id)
        && recipe.seek.len() <= 24
        && recipe.seek.parse::<f64>().map(|seek| seek.is_finite() && seek >= 0.0).unwrap_or(false)
        && is_rate(&recipe.fps)
        && recipe.model == "realesr-animevideov3"
        && (2..=4).contains(&recipe.scale)
        && recipe.frames <= 10_000_000
        && is_encode(&recipe.encode)
}

async fn run_piece(app: &AppHandle, tools: &Tools, helper: &str, piece: &Piece) -> Result<bool, String> {
    if !is_safe(piece) {
        return Err("the server sent a recipe this app does not run".into());
    }
    let source = source(app, helper, piece).await?;
    let folder = root(app).join("work");
    let _ = tokio::fs::remove_dir_all(&folder).await;
    let input = folder.join("in");
    let upscaled = folder.join("up");
    tokio::fs::create_dir_all(&input).await.map_err(|error| error.to_string())?;
    tokio::fs::create_dir_all(&upscaled).await.map_err(|error| error.to_string())?;
    let output = folder.join("piece.mkv");
    let lease = Lease::new(app.clone(), helper.to_string(), piece.lease_id.clone());
    let recipe = &piece.recipe;
    let mut extract = Command::new(&tools.ffmpeg);
    extract.args(["-nostdin", "-hide_banner", "-loglevel", "error", "-ss", &recipe.seek, "-i"]).arg(&source)
        .args(["-frames:v", &recipe.frames.to_string(), "-an", "-sn", "-fps_mode", "passthrough"]).arg(input.join("%06d.png"));
    run(extract, &lease, None).await?;
    let frames = count_files(&input).await;
    if frames == 0 {
        return Err("no frames".into());
    }
    lease.set_progress(0.05);
    update(app, |status| status.progress = Some(0.05));
    let started = Instant::now();
    let threads = upscale_threads(recipe.width, recipe.height, processor_threads() / 2, total_memory() / 2);
    let mut upscale = Command::new(&tools.realesrgan);
    upscale.arg("-i").arg(&input).arg("-o").arg(&upscaled).arg("-m").arg(&tools.models)
        .args(["-n", &recipe.model, "-s", &recipe.scale.to_string(), "-f", "png", "-g", &tools.gpu.to_string(), "-j", &threads]);
    let watched = (upscaled.clone(), frames, app.clone(), started);
    run(upscale, &lease, Some(watched)).await?;
    if count_files(&upscaled).await < frames {
        return Err("the card did not finish the frames".into());
    }
    let _ = tokio::fs::remove_dir_all(&input).await;
    lease.set_progress(0.9);
    update(app, |status| status.progress = Some(0.9));
    let mut encode = Command::new(&tools.ffmpeg);
    encode.args(["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-framerate", &recipe.fps, "-i"]).arg(upscaled.join("%06d.png"))
        .args(&recipe.encode).arg(&output);
    run(encode, &lease, None).await?;
    let _ = tokio::fs::remove_dir_all(&upscaled).await;
    let state = upload(app, helper, piece, &output).await;
    lease.end();
    let _ = tokio::fs::remove_dir_all(&folder).await;
    match state?.as_str() {
        "done" => Ok(true),
        "late" => Ok(false),
        _ => Err("the server did not accept the piece".into())
    }
}

fn processor_threads() -> u64 {
    std::thread::available_parallelism().map(|count| count.get() as u64).unwrap_or(2)
}

fn total_memory() -> u64 {
    let mut system = sysinfo::System::new();
    system.refresh_memory();
    system.total_memory()
}

fn upscale_threads(width: u64, height: u64, threads: u64, memory: u64) -> String {
    let frame = width.saturating_mul(height).saturating_mul(3).max(1);
    let by_memory = (memory / 2).saturating_sub(frame.saturating_mul(QUEUED_FRAMES)) / frame.saturating_mul(2);
    let savers = threads.min(by_memory).clamp(2, MAX_SAVERS);
    format!("{}:2:{savers}", if threads >= 4 { 2 } else { 1 })
}

async fn count_files(folder: &Path) -> u64 {
    let Ok(mut entries) = tokio::fs::read_dir(folder).await else {
        return 0;
    };
    let mut count = 0;
    while let Ok(Some(_)) = entries.next_entry().await {
        count += 1;
    }
    count
}

struct Lease {
    lost: std::sync::Arc<AtomicBool>,
    progress: std::sync::Arc<Mutex<f64>>,
    ended: std::sync::Arc<AtomicBool>
}

impl Lease {
    fn new(app: AppHandle, helper: String, id: String) -> Self {
        let lost = std::sync::Arc::new(AtomicBool::new(false));
        let progress = std::sync::Arc::new(Mutex::new(0.0));
        let ended = std::sync::Arc::new(AtomicBool::new(false));
        let (lost_flag, progress_value, ended_flag) = (lost.clone(), progress.clone(), ended.clone());
        tauri::async_runtime::spawn(async move {
            let mut last = Instant::now();
            while !ended_flag.load(Ordering::SeqCst) {
                tokio::time::sleep(TICK).await;
                if last.elapsed() < BEAT_EVERY {
                    continue;
                }
                last = Instant::now();
                let progress = progress_value.lock().map(|value| *value).unwrap_or(0.0);
                if let Reply::Gone = call(&app, Method::POST, &format!("/gpu/helper/leases/{id}/beat"), Some(json!({ "helper": helper, "progress": progress }))).await {
                    lost_flag.store(true, Ordering::SeqCst);
                    return;
                }
            }
        });
        Self { lost, progress, ended }
    }

    fn set_progress(&self, value: f64) {
        if let Ok(mut progress) = self.progress.lock() {
            *progress = value.clamp(0.0, 1.0);
        }
    }

    fn is_lost(&self) -> bool {
        self.lost.load(Ordering::SeqCst)
    }

    fn end(&self) {
        self.ended.store(true, Ordering::SeqCst);
    }
}

impl Drop for Lease {
    fn drop(&mut self) {
        self.end();
    }
}

async fn run(mut command: Command, lease: &Lease, watched: Option<(PathBuf, u64, AppHandle, Instant)>) -> Result<(), String> {
    command.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped()).kill_on_drop(true);
    #[cfg(windows)]
    command.creation_flags(0x0800_0000);
    let mut child = command.spawn().map_err(|error| error.to_string())?;
    let stderr = child.stderr.take();
    let collected = tauri::async_runtime::spawn(async move {
        let mut text = String::new();
        if let Some(mut stderr) = stderr {
            let _ = tokio::io::AsyncReadExt::read_to_string(&mut stderr, &mut text).await;
        }
        text
    });
    loop {
        tokio::select! {
            exit = child.wait() => {
                let exit = exit.map_err(|error| error.to_string())?;
                if exit.success() {
                    return Ok(());
                }
                let text = collected.await.unwrap_or_default();
                let line = text.lines().map(str::trim).filter(|line| !line.is_empty() && !line.ends_with('%')).last().unwrap_or("").chars().take(300).collect::<String>();
                return Err(if line.is_empty() { format!("exit {}", exit.code().unwrap_or(-1)) } else { line });
            }
            _ = tokio::time::sleep(TICK) => {
                if is_stopped() || lease.is_lost() {
                    let _ = child.kill().await;
                    return Err(if is_stopped() { "stopped".into() } else { LEASE_LOST.into() });
                }
                if let Some((folder, total, app, started)) = &watched {
                    let done = count_files(folder).await;
                    let part = 0.05 + 0.85 * (done as f64 / *total as f64).min(1.0);
                    let seconds = started.elapsed().as_secs_f64();
                    lease.set_progress(part);
                    update(app, |status| {
                        status.progress = Some(part);
                        status.fps = if seconds > 1.0 && done > 0 { Some((done as f64 / seconds * 10.0).round() / 10.0) } else { None };
                    });
                }
            }
        }
    }
}

async fn source(app: &AppHandle, helper: &str, piece: &Piece) -> Result<PathBuf, String> {
    let folder = root(app).join("source");
    tokio::fs::create_dir_all(&folder).await.map_err(|error| error.to_string())?;
    let file = folder.join(format!("{}.video", piece.work_id));
    if let Ok(mut entries) = tokio::fs::read_dir(&folder).await {
        while let Ok(Some(entry)) = entries.next_entry().await {
            if entry.path() != file {
                let _ = tokio::fs::remove_file(entry.path()).await;
            }
        }
    }
    let mut have = tokio::fs::metadata(&file).await.map(|meta| meta.len()).unwrap_or(0);
    if have > piece.source_bytes {
        let _ = tokio::fs::remove_file(&file).await;
        have = 0;
    }
    if have == piece.source_bytes {
        return Ok(file);
    }
    update(app, |status| status.state = "downloading".into());
    let origin = app.state::<AppState>().origin().ok_or("no-server")?;
    let token = session::token(app).ok_or("signed-out")?;
    let response = client().get(format!("{origin}/api/gpu/helper/works/{}/source?helper={helper}", piece.work_id))
        .bearer_auth(token)
        .header("range", format!("bytes={have}-"))
        .send().await.map_err(|_| "network")?;
    let resumed = response.status() == StatusCode::PARTIAL_CONTENT;
    if !resumed && response.status() != StatusCode::OK {
        return Err(format!("server {}", response.status().as_u16()));
    }
    let mut output = tokio::fs::OpenOptions::new().create(true).write(true).append(resumed).truncate(!resumed).open(&file).await.map_err(|error| error.to_string())?;
    let mut written = if resumed { have } else { 0 };
    let mut response = response;
    while let Some(chunk) = response.chunk().await.map_err(|_| "network")? {
        if is_stopped() {
            return Err("stopped".into());
        }
        output.write_all(&chunk).await.map_err(|error| error.to_string())?;
        written += chunk.len() as u64;
        let part = written as f64 / piece.source_bytes.max(1) as f64;
        update(app, |status| status.install = Some((part * 100.0).round() / 100.0));
    }
    output.flush().await.map_err(|error| error.to_string())?;
    update(app, |status| {
        status.install = None;
        status.state = "working".into();
    });
    if written != piece.source_bytes {
        return Err("the video did not download whole".into());
    }
    Ok(file)
}

async fn upload(app: &AppHandle, helper: &str, piece: &Piece, file: &Path) -> Result<String, String> {
    let origin = app.state::<AppState>().origin().ok_or("no-server")?;
    let token = session::token(app).ok_or("signed-out")?;
    let opened = tokio::fs::File::open(file).await.map_err(|error| error.to_string())?;
    let size = opened.metadata().await.map_err(|error| error.to_string())?.len();
    let response = client().put(format!("{origin}/api/gpu/helper/leases/{}?helper={helper}", piece.lease_id))
        .bearer_auth(token)
        .header("content-type", "application/octet-stream")
        .header("content-length", size)
        .body(reqwest::Body::from(opened))
        .send().await.map_err(|_| "network")?;
    if response.status() == StatusCode::GONE {
        return Ok("late".into());
    }
    if !response.status().is_success() {
        return Err(format!("server {}", response.status().as_u16()));
    }
    let value = response.json::<Value>().await.map_err(|_| "server")?;
    Ok(value.get("state").and_then(Value::as_str).unwrap_or("bad").to_string())
}

async fn tools(app: &AppHandle) -> Result<Tools, String> {
    if let Some(ready) = TOOLS_READY.get_or_init(|| Mutex::new(None)).lock().ok().and_then(|tools| tools.clone()) {
        return Ok(ready);
    }
    let folder = root(app).join("tools");
    let mut paths = Vec::new();
    for (index, tool) in TOOLS.iter().enumerate() {
        let target = folder.join(tool.name);
        let marker = target.join(".sha256");
        let is_ready = tokio::fs::read_to_string(&marker).await.map(|text| text.trim() == tool.sha256).unwrap_or(false);
        if !is_ready {
            install(app, tool, &target, index).await?;
        }
        paths.push(find(&target, tool.exe).ok_or_else(|| format!("{} is missing", tool.exe))?);
    }
    update(app, |status| status.install = None);
    let realesrgan = paths[0].clone();
    let models = realesrgan.parent().map(|folder| folder.join("models")).ok_or("models")?;
    let (gpu, card) = pick_gpu(&realesrgan, &models, &paths[1], &folder).await;
    let ready = Tools { realesrgan, models, ffmpeg: paths[1].clone(), gpu, card };
    if let Ok(mut stored) = TOOLS_READY.get_or_init(|| Mutex::new(None)).lock() {
        *stored = Some(ready.clone());
    }
    Ok(ready)
}

fn find(folder: &Path, name: &str) -> Option<PathBuf> {
    let direct = folder.join(name);
    if direct.is_file() {
        return Some(direct);
    }
    for entry in std::fs::read_dir(folder).ok()?.flatten() {
        if entry.path().is_dir() {
            if let Some(found) = find(&entry.path(), name) {
                return Some(found);
            }
        }
    }
    None
}

async fn install(app: &AppHandle, tool: &Tool, target: &Path, index: usize) -> Result<(), String> {
    update(app, |status| {
        status.state = "installing".into();
        status.install = Some(index as f64 / TOOLS.len() as f64);
    });
    let _ = tokio::fs::remove_dir_all(target).await;
    tokio::fs::create_dir_all(target).await.map_err(|error| error.to_string())?;
    let archive = target.with_extension("zip");
    let mut response = downloads().get(tool.url).send().await.map_err(|_| "network")?;
    if !response.status().is_success() {
        return Err(format!("download {}", response.status().as_u16()));
    }
    let total = response.content_length().unwrap_or(0).max(1);
    let mut output = tokio::fs::File::create(&archive).await.map_err(|error| error.to_string())?;
    let mut hasher = Sha256::new();
    let mut written = 0u64;
    while let Some(chunk) = response.chunk().await.map_err(|_| "network")? {
        if is_stopped() {
            let _ = tokio::fs::remove_file(&archive).await;
            return Err("stopped".into());
        }
        hasher.update(&chunk);
        output.write_all(&chunk).await.map_err(|error| error.to_string())?;
        written += chunk.len() as u64;
        let part = (index as f64 + written as f64 / total as f64) / TOOLS.len() as f64;
        update(app, |status| status.install = Some((part * 100.0).round() / 100.0));
    }
    output.flush().await.map_err(|error| error.to_string())?;
    drop(output);
    let digest = hasher.finalize().iter().map(|byte| format!("{byte:02x}")).collect::<String>();
    if digest != tool.sha256 {
        let _ = tokio::fs::remove_file(&archive).await;
        return Err(format!("{} failed the checksum", tool.name));
    }
    let unpacked = unpack(&archive, target).await;
    let _ = tokio::fs::remove_file(&archive).await;
    unpacked?;
    tokio::fs::write(target.join(".sha256"), tool.sha256).await.map_err(|error| error.to_string())
}

#[cfg(windows)]
async fn unpack(archive: &Path, target: &Path) -> Result<(), String> {
    let system = std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".into());
    let mut command = Command::new(Path::new(&system).join("System32").join("tar.exe"));
    command.arg("-xf").arg(archive).arg("-C").arg(target).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).creation_flags(0x0800_0000);
    let exit = command.status().await.map_err(|error| error.to_string())?;
    if exit.success() { Ok(()) } else { Err("the archive did not unpack".into()) }
}

#[cfg(not(windows))]
async fn unpack(_archive: &Path, _target: &Path) -> Result<(), String> {
    Err("unsupported".into())
}

async fn pick_gpu(realesrgan: &Path, models: &Path, ffmpeg: &Path, folder: &Path) -> (u32, String) {
    let probe = folder.join("probe.png");
    let result = folder.join("probe-x2.png");
    let mut make = Command::new(ffmpeg);
    make.args(["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi", "-i", "color=c=black:s=16x16", "-frames:v", "1"]).arg(&probe).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    #[cfg(windows)]
    make.creation_flags(0x0800_0000);
    let _ = make.status().await;
    let mut list = Command::new(realesrgan);
    list.arg("-i").arg(&probe).arg("-o").arg(&result).arg("-m").arg(models).args(["-n", "realesr-animevideov3", "-s", "2"]).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped());
    #[cfg(windows)]
    list.creation_flags(0x0800_0000);
    let text = list.output().await.map(|output| String::from_utf8_lossy(&output.stderr).to_string()).unwrap_or_default();
    let _ = tokio::fs::remove_file(&probe).await;
    let _ = tokio::fs::remove_file(&result).await;
    let cards = gpus_of(&text);
    cards.iter().find(|(_, name)| !INTEGRATED.iter().any(|word| name.to_lowercase().contains(word)))
        .or_else(|| cards.first())
        .cloned()
        .unwrap_or((0, String::new()))
}

fn gpus_of(text: &str) -> Vec<(u32, String)> {
    let mut cards: Vec<(u32, String)> = Vec::new();
    for line in text.lines() {
        let Some(rest) = line.trim().strip_prefix('[') else {
            continue;
        };
        let Some((head, _)) = rest.split_once(']') else {
            continue;
        };
        let Some((index, name)) = head.split_once(' ') else {
            continue;
        };
        let Ok(index) = index.parse::<u32>() else {
            continue;
        };
        if !cards.iter().any(|(known, _)| *known == index) {
            cards.push((index, name.trim().to_string()));
        }
    }
    cards
}

#[cfg(windows)]
fn is_busy_screen() -> bool {
    use windows::Win32::UI::Shell::{SHQueryUserNotificationState, QUNS_BUSY, QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN};
    match unsafe { SHQueryUserNotificationState() } {
        Ok(state) => state == QUNS_BUSY || state == QUNS_RUNNING_D3D_FULL_SCREEN || state == QUNS_PRESENTATION_MODE,
        Err(_) => false
    }
}

#[cfg(not(windows))]
fn is_busy_screen() -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_cards_real_esrgan_lists() {
        let text = "[0 AMD Radeon RX 7700 XT]  queueC=1[8]  queueG=0[8]  queueT=2[1]\n[0 AMD Radeon RX 7700 XT]  bugsbn1=0\n[1 AMD Radeon(TM) Graphics]  queueC=1[4]\n0,00%";
        assert_eq!(gpus_of(text), vec![(0, "AMD Radeon RX 7700 XT".to_string()), (1, "AMD Radeon(TM) Graphics".to_string())]);
        let cards = gpus_of("[0 Intel(R) UHD Graphics 770]  queueC=0[1]\n[1 NVIDIA GeForce RTX 3050 Laptop GPU]  queueC=2[8]");
        let chosen = cards.iter().find(|(_, name)| !INTEGRATED.iter().any(|word| name.to_lowercase().contains(word))).cloned();
        assert_eq!(chosen, Some((1, "NVIDIA GeForce RTX 3050 Laptop GPU".to_string())));
    }

    #[test]
    fn picks_the_upscaling_threads() {
        let gibibyte = 1024 * 1024 * 1024;
        assert_eq!(upscale_threads(3840, 2160, 12, 16 * gibibyte), "2:2:8");
        assert_eq!(upscale_threads(3840, 2160, 3, 4 * gibibyte), "1:2:3");
        assert_eq!(upscale_threads(7680, 4320, 8, 4 * gibibyte), "2:2:6");
        assert_eq!(upscale_threads(7680, 4320, 8, 2 * gibibyte), "2:2:2");
        assert_eq!(upscale_threads(0, 0, 1, 2 * gibibyte), "1:2:2");
        assert_eq!(upscale_threads(u64::MAX, u64::MAX, 8, gibibyte), "2:2:2");
    }
}