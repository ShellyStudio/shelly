use std::io::Read;
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::time::Duration;

use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

use crate::application::session::AppState;
use crate::application::settings;
use crate::backend::api::ApiError;
use crate::backend::installer::{self, Installed};

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalState {
    pub is_supported: bool,
    pub has_wsl: bool,
    pub is_installed: bool,
    pub is_running: bool,
    pub is_pending: bool
}

const FIRST_PORT: u16 = 3100;
const LAST_PORT: u16 = 3199;
pub(crate) const LOG_LINES: usize = 60;
const START_TIMEOUT: Duration = Duration::from_secs(180);

pub(crate) fn text(bytes: &[u8]) -> String {
    String::from_utf8_lossy(bytes).replace('\0', "")
}

pub(crate) fn read_lines(source: Option<impl Read>, mut on_line: impl FnMut(&str)) {
    let Some(mut source) = source else { return };
    let mut pending: Vec<u8> = Vec::new();
    let mut buffer = [0u8; 4096];
    let mut flush = |pending: &mut Vec<u8>| {
        let line = installer::strip_ansi(&text(pending));
        pending.clear();
        if !line.trim().is_empty() {
            on_line(line.trim_end());
        }
    };
    while let Ok(count) = source.read(&mut buffer) {
        if count == 0 {
            break;
        }
        for byte in &buffer[..count] {
            if *byte == b'\n' || *byte == b'\r' {
                flush(&mut pending);
            } else {
                pending.push(*byte);
            }
        }
    }
    flush(&mut pending);
}

fn is_answering(port: u16) -> bool {
    let targets = [SocketAddr::from(([127, 0, 0, 1], port)), SocketAddr::from(([0, 0, 0, 0, 0, 0, 0, 1], port))];
    targets.iter().any(|target| TcpStream::connect_timeout(target, Duration::from_millis(200)).is_ok())
}

fn is_free(port: u16) -> bool {
    !is_answering(port) && TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], port))).is_ok() && TcpListener::bind(("0.0.0.0", port)).is_ok()
}

pub fn free_port() -> u16 {
    (FIRST_PORT..=LAST_PORT).find(|port| is_free(*port)).unwrap_or(FIRST_PORT)
}

pub fn wait_port(port: u16) -> bool {
    let deadline = std::time::Instant::now() + START_TIMEOUT;
    while std::time::Instant::now() < deadline {
        if is_answering(port) {
            return true;
        }
        std::thread::sleep(Duration::from_millis(500));
    }
    false
}

fn remember(app: &AppHandle, is_local: bool) {
    let state = app.state::<AppState>();
    let Ok(mut stored) = state.settings.lock() else { return };
    stored.local_server = Some(is_local);
    let _ = settings::save(&state.data_dir, &stored);
}

fn set_pending(app: &AppHandle, is_pending: bool) {
    let state = app.state::<AppState>();
    let Ok(mut stored) = state.settings.lock() else { return };
    if stored.local_pending.unwrap_or(false) == is_pending {
        return;
    }
    stored.local_pending = Some(is_pending);
    let _ = settings::save(&state.data_dir, &stored);
}

fn is_pending(app: &AppHandle) -> bool {
    let state = app.state::<AppState>();
    let stored = state.settings.lock().map(|settings| settings.local_pending).unwrap_or(None);
    stored.unwrap_or(false)
}

fn is_remembered(app: &AppHandle) -> bool {
    let state = app.state::<AppState>();
    let stored = state.settings.lock().map(|settings| settings.local_server).unwrap_or(None);
    stored.unwrap_or(false)
}

pub async fn state() -> LocalState {
    tauri::async_runtime::spawn_blocking(host::state).await.unwrap_or(LocalState { is_supported: false, has_wsl: false, is_installed: false, is_running: false, is_pending: false })
}

pub async fn status(app: &AppHandle) -> LocalState {
    LocalState { is_pending: is_pending(app), ..state().await }
}

pub async fn enable(app: &AppHandle) -> Result<&'static str, ApiError> {
    if state().await.has_wsl {
        return Ok("ready");
    }
    match tauri::async_runtime::spawn_blocking(host::enable).await {
        Ok(Ok(_)) => {
            set_pending(app, true);
            Ok("restart")
        }
        Ok(Err(true)) => Err(installer::error("wsl-denied", json!({}))),
        _ => Err(installer::error("wsl-enable-failed", json!({})))
    }
}

pub fn restart_computer() {
    host::restart_computer();
}

pub async fn install(app: &AppHandle, progress: &(dyn Fn(Value) + Sync)) -> Result<Installed, ApiError> {
    installer::begin()?;
    let result = install_inner(app, progress).await;
    installer::end();
    result
}

async fn core_archive(progress: &(dyn Fn(Value) + Sync)) -> Result<Vec<u8>, ApiError> {
    if let Some(archive) = tauri::async_runtime::spawn_blocking(host::dev_archive).await.ok().flatten() {
        progress(json!({ "line": "Shelly core from the local sources" }));
        return Ok(archive);
    }
    let core = crate::backend::updates::latest_core().await?;
    progress(json!({ "line": format!("Shelly core {}", core.version) }));
    Ok(core.archive)
}

async fn install_inner(app: &AppHandle, progress: &(dyn Fn(Value) + Sync)) -> Result<Installed, ApiError> {
    set_pending(app, false);
    let current = state().await;
    if !current.is_supported {
        return Err(installer::error("local-unsupported", json!({})));
    }
    if !current.has_wsl {
        return Err(installer::error("wsl-missing", json!({})));
    }
    if !current.is_installed {
        progress(json!({ "step": "distro" }));
        create_server(app, progress).await?;
    }
    progress(json!({ "step": "download" }));
    let archive = core_archive(progress).await?;
    progress(json!({ "step": "upload" }));
    let port = free_port();
    let (lines, log, status) = std::thread::scope(|scope| {
        scope.spawn(|| {
            host::configure()?;
            host::keep_alive();
            host::upload(&archive)?;
            progress(json!({ "step": "start" }));
            let mut lines = installer::Lines::default();
            let (log, status) = host::run_installer(port, |line| lines.read(line, progress))?;
            Ok::<_, ApiError>((lines, log, status))
        }).join().unwrap_or_else(|_| Err(installer::error("install-failed", json!({}))))
    })?;
    match (status, lines.done.clone()) {
        (true, Some((port, setup_key, _))) => {
            remember(app, true);
            Ok(Installed { address: format!("http://localhost:{port}"), setup_key })
        }
        _ => Err(lines.failed(log))
    }
}

fn local_root(app: &AppHandle) -> Result<std::path::PathBuf, ApiError> {
    app.path().app_local_data_dir().map_err(|_| installer::error("install-failed", json!({})))
}

#[cfg(target_os = "windows")]
async fn create_server(app: &AppHandle, progress: &(dyn Fn(Value) + Sync)) -> Result<(), ApiError> {
    let emit = |line: String| progress(json!({ "line": line }));
    let folder = local_root(app)?.join("wsl");
    std::fs::create_dir_all(&folder).map_err(|_| installer::error("install-failed", json!({})))?;
    let file = folder.join("shelly-linux.tar.gz");
    match crate::backend::updates::download_linux_image("windows-x64.tar.gz", &file).await {
        Ok(Some(version)) => {
            progress(json!({ "line": format!("Shelly Linux {version}") }));
            tauri::async_runtime::spawn_blocking(move || wsl::import(&folder, &file)).await.unwrap_or_else(|_| Err(installer::error("install-failed", json!({}))))
        }
        Err(error) if error.code == "update-signature" => Err(error),
        _ => wsl::create(&emit)
    }
}

#[cfg(target_os = "macos")]
async fn create_server(app: &AppHandle, progress: &(dyn Fn(Value) + Sync)) -> Result<(), ApiError> {
    let emit = |line: String| progress(json!({ "line": line }));
    crate::backend::lima::create(local_root(app)?.join("vm"), &emit).await
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
async fn create_server(_app: &AppHandle, _progress: &(dyn Fn(Value) + Sync)) -> Result<(), ApiError> {
    Err(installer::error("local-unsupported", json!({})))
}

#[derive(Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MemoryLimit {
    pub limit_gb: Option<u32>,
    pub total_gb: u32
}

pub async fn memory() -> MemoryLimit {
    tauri::async_runtime::spawn_blocking(|| MemoryLimit { limit_gb: host::memory_limit(), total_gb: host::total_memory_gb() })
        .await
        .unwrap_or(MemoryLimit { limit_gb: None, total_gb: 0 })
}

pub async fn set_memory(limit_gb: Option<u32>, port: u16) -> Result<MemoryLimit, ApiError> {
    let total = host::total_memory_gb();
    if limit_gb.is_some_and(|limit| limit < 2 || (total > 0 && limit >= total)) {
        return Err(installer::error("local-memory-invalid", json!({})));
    }
    let is_up = tauri::async_runtime::spawn_blocking(move || {
        host::set_memory_limit(limit_gb)?;
        host::restart_all();
        Ok::<_, ApiError>(wait_port(port))
    }).await.unwrap_or_else(|_| Err(installer::error("local-start-failed", json!({}))))?;
    if !is_up {
        return Err(installer::error("local-start-failed", json!({})));
    }
    Ok(memory().await)
}

fn section_of(line: &str) -> Option<String> {
    let trimmed = line.trim();
    (trimmed.starts_with('[') && trimmed.ends_with(']')).then(|| trimmed[1..trimmed.len() - 1].trim().to_lowercase())
}

fn is_memory_line(line: &str) -> bool {
    line.split_once('=').is_some_and(|(key, _)| key.trim().eq_ignore_ascii_case("memory"))
}

fn memory_in(text: &str) -> Option<u32> {
    let mut section = String::new();
    for line in text.lines() {
        if let Some(name) = section_of(line) {
            section = name;
            continue;
        }
        if section == "wsl2" && is_memory_line(line) {
            let value = line.split_once('=')?.1.trim().to_uppercase();
            let number: f64 = value.trim_end_matches(char::is_alphabetic).trim().parse().ok()?;
            let gb = if value.ends_with("MB") { number / 1024.0 } else if value.ends_with("TB") { number * 1024.0 } else { number };
            return Some(gb.round() as u32);
        }
    }
    None
}

fn insert_setting(lines: &mut Vec<String>, setting: &Option<String>) {
    let Some(setting) = setting else { return };
    let at = lines.iter().rposition(|line| !line.trim().is_empty()).map(|index| index + 1).unwrap_or(lines.len());
    lines.insert(at, setting.clone());
}

fn with_memory(text: &str, limit_gb: Option<u32>) -> String {
    let setting = limit_gb.map(|limit| format!("memory={limit}GB"));
    let mut lines: Vec<String> = Vec::new();
    let mut section = String::new();
    let mut has_section = false;
    for line in text.lines() {
        if let Some(name) = section_of(line) {
            if section == "wsl2" {
                insert_setting(&mut lines, &setting);
            }
            has_section |= name == "wsl2";
            section = name;
            lines.push(line.to_string());
            continue;
        }
        if section == "wsl2" && is_memory_line(line) {
            continue;
        }
        lines.push(line.to_string());
    }
    if section == "wsl2" {
        insert_setting(&mut lines, &setting);
    }
    if !has_section {
        if let Some(setting) = setting {
            if lines.last().is_some_and(|line| !line.trim().is_empty()) {
                lines.push(String::new());
            }
            lines.push("[wsl2]".to_string());
            lines.push(setting);
        }
    }
    let mut result = lines.join("\r\n");
    result.push_str("\r\n");
    result
}

pub async fn start(app: &AppHandle, port: u16) -> Result<(), ApiError> {
    if !state().await.is_installed {
        return Err(installer::error("local-missing", json!({})));
    }
    remember(app, true);
    let is_up = tauri::async_runtime::spawn_blocking(move || {
        host::keep_alive();
        wait_port(port)
    }).await.unwrap_or(false);
    if is_up { Ok(()) } else { Err(installer::error("local-start-failed", json!({}))) }
}

pub async fn stop(app: &AppHandle) {
    remember(app, false);
    let _ = tauri::async_runtime::spawn_blocking(host::stop).await;
}

pub async fn remove(app: &AppHandle) -> Result<(), ApiError> {
    remember(app, false);
    let is_removed = tauri::async_runtime::spawn_blocking(host::remove).await.unwrap_or(false);
    if is_removed { Ok(()) } else { Err(installer::error("local-remove-failed", json!({}))) }
}

pub fn setup(app: &AppHandle) {
    #[cfg(target_os = "macos")]
    if let Ok(root) = local_root(app) {
        crate::backend::lima::init(root.join("vm"));
    }
    if !is_remembered(app) {
        return;
    }
    std::thread::spawn(host::keep_alive);
}

#[cfg(target_os = "windows")]
use wsl as host;

#[cfg(target_os = "macos")]
use crate::backend::lima as host;

#[cfg(target_os = "windows")]
mod wsl {
    use std::collections::VecDeque;
    use std::io::{Read, Write};
    use std::os::windows::process::CommandExt;
    use std::process::{Child, Command, Stdio};
    use std::sync::Mutex;

    use serde_json::json;

    use super::{read_lines, text, LocalState, LOG_LINES};
    use crate::backend::api::ApiError;
    use crate::backend::installer;

    const DISTRO: &str = "shelly-core";
    const NO_WINDOW: u32 = 0x0800_0000;
    const WSL_CONF: &str = "grep -q '^appendWindowsPath=false' /etc/wsl.conf 2>/dev/null && exit 0; printf '[boot]\\nsystemd=true\\n\\n[interop]\\nappendWindowsPath=false\\n' > /etc/wsl.conf && exit 3";
    const UPLOAD: &str = r#"rm -rf /root/.shelly-install && mkdir -p /root/.shelly-install && tar -xzf - -C /root/.shelly-install && sed -i 's/\r$//' /root/.shelly-install/scripts/*.sh"#;

    static KEEPER: Mutex<Option<Child>> = Mutex::new(None);

    fn wsl() -> Command {
        let mut command = Command::new("wsl.exe");
        command.env("WSL_UTF8", "1").creation_flags(NO_WINDOW).stdin(Stdio::null());
        command
    }

    fn names(running: bool) -> Vec<String> {
        let mut command = wsl();
        command.args(if running { vec!["--list", "--running", "--quiet"] } else { vec!["--list", "--quiet"] });
        command.output().map(|output| text(&output.stdout).lines().map(|line| line.trim().to_string()).filter(|line| !line.is_empty()).collect()).unwrap_or_default()
    }

    fn has_wsl() -> bool {
        wsl().arg("--status").stdout(Stdio::null()).stderr(Stdio::null()).status().map(|status| status.success()).unwrap_or(false)
    }

    pub fn state() -> LocalState {
        let has_wsl = has_wsl();
        LocalState {
            is_supported: true,
            has_wsl,
            is_installed: has_wsl && names(false).iter().any(|name| name == DISTRO),
            is_running: has_wsl && names(true).iter().any(|name| name == DISTRO),
            is_pending: false
        }
    }

    pub fn enable() -> Result<u32, bool> {
        use windows::core::w;
        use windows::Win32::Foundation::{CloseHandle, ERROR_CANCELLED};
        use windows::Win32::System::Threading::{GetExitCodeProcess, WaitForSingleObject, INFINITE};
        use windows::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_NOASYNC, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
        use windows::Win32::UI::WindowsAndMessaging::SW_HIDE;

        let mut info = SHELLEXECUTEINFOW {
            cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
            fMask: SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC,
            lpVerb: w!("runas"),
            lpFile: w!("wsl.exe"),
            lpParameters: w!("--install --no-distribution"),
            nShow: SW_HIDE.0,
            ..Default::default()
        };
        unsafe { ShellExecuteExW(&mut info) }.map_err(|error| error.code() == ERROR_CANCELLED.to_hresult())?;
        if info.hProcess.is_invalid() {
            return Err(false);
        }
        let mut code = 1u32;
        unsafe {
            WaitForSingleObject(info.hProcess, INFINITE);
            let _ = GetExitCodeProcess(info.hProcess, &mut code);
            let _ = CloseHandle(info.hProcess);
        }
        if code == 0 || code == 3010 { Ok(code) } else { Err(false) }
    }

    pub fn restart_computer() {
        let _ = Command::new("shutdown.exe").args(["/r", "/t", "0"]).creation_flags(NO_WINDOW).spawn();
    }

    fn failed(log: Vec<String>) -> ApiError {
        installer::error("install-failed", json!({ "log": log }))
    }

    fn as_root(script: &str) -> Command {
        let mut command = wsl();
        command.args(["-d", DISTRO, "-u", "root", "--", "sh", "-c", script]);
        command
    }

    pub fn create(emit: &dyn Fn(String)) -> Result<(), ApiError> {
        let mut child = wsl()
            .args(["--install", "-d", "Debian", "--name", DISTRO, "--no-launch"])
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .map_err(|_| failed(vec!["wsl.exe did not start".to_string()]))?;
        let mut log: VecDeque<String> = VecDeque::new();
        read_lines(child.stdout.take(), |line| {
            emit(line.to_string());
            log.push_back(line.to_string());
            if log.len() > LOG_LINES {
                log.pop_front();
            }
        });
        let status = child.wait().map(|status| status.success()).unwrap_or(false);
        if !status {
            let mut errors = String::new();
            if let Some(mut stderr) = child.stderr.take() {
                let _ = stderr.read_to_string(&mut errors);
            }
            log.extend(text(errors.as_bytes()).lines().map(str::to_string));
            return Err(failed(Vec::from(log)));
        }
        Ok(())
    }

    pub fn import(folder: &std::path::Path, file: &std::path::Path) -> Result<(), ApiError> {
        let disk = folder.join(DISTRO);
        std::fs::create_dir_all(&disk).map_err(|_| failed(vec!["could not create the WSL folder".to_string()]))?;
        let output = wsl().arg("--import").arg(DISTRO).arg(&disk).arg(file).args(["--version", "2"]).output();
        let _ = std::fs::remove_file(file);
        match output {
            Ok(output) if output.status.success() => Ok(()),
            Ok(output) => Err(failed(text(&[output.stdout, output.stderr].concat()).lines().map(str::to_string).filter(|line| !line.trim().is_empty()).collect())),
            Err(_) => Err(failed(vec!["wsl.exe did not start".to_string()]))
        }
    }

    pub fn configure() -> Result<(), ApiError> {
        match as_root(WSL_CONF).output().ok().and_then(|output| output.status.code()) {
            Some(0) => Ok(()),
            Some(3) => {
                stop();
                Ok(())
            }
            _ => Err(failed(vec!["could not write /etc/wsl.conf".to_string()]))
        }
    }

    pub fn keep_alive() {
        let Ok(mut keeper) = KEEPER.lock() else { return };
        if let Some(child) = keeper.as_mut() {
            if matches!(child.try_wait(), Ok(None)) {
                return;
            }
        }
        *keeper = wsl().args(["-d", DISTRO, "-u", "root", "--", "sleep", "infinity"]).stdout(Stdio::null()).stderr(Stdio::null()).spawn().ok();
    }

    fn release() {
        if let Ok(mut keeper) = KEEPER.lock() {
            if let Some(mut child) = keeper.take() {
                let _ = child.kill();
            }
        }
    }

    fn wslconfig() -> Option<std::path::PathBuf> {
        std::env::var_os("USERPROFILE").map(|home| std::path::PathBuf::from(home).join(".wslconfig"))
    }

    pub fn memory_limit() -> Option<u32> {
        super::memory_in(&std::fs::read_to_string(wslconfig()?).ok()?)
    }

    pub fn set_memory_limit(limit_gb: Option<u32>) -> Result<(), ApiError> {
        let path = wslconfig().ok_or_else(|| failed(vec!["no user profile".to_string()]))?;
        let text = std::fs::read_to_string(&path).unwrap_or_default();
        if text.is_empty() && limit_gb.is_none() {
            return Ok(());
        }
        std::fs::write(&path, super::with_memory(&text, limit_gb)).map_err(|_| failed(vec!["could not write .wslconfig".to_string()]))
    }

    pub fn total_memory_gb() -> u32 {
        use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};
        let mut status = MEMORYSTATUSEX { dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32, ..Default::default() };
        if unsafe { GlobalMemoryStatusEx(&mut status) }.is_err() {
            return 0;
        }
        (status.ullTotalPhys as f64 / 1024.0 / 1024.0 / 1024.0).round() as u32
    }

    pub fn restart_all() {
        release();
        let _ = wsl().arg("--shutdown").output();
        keep_alive();
    }

    pub fn stop() {
        release();
        let _ = wsl().args(["--terminate", DISTRO]).output();
    }

    pub fn remove() -> bool {
        release();
        let _ = wsl().args(["--terminate", DISTRO]).output();
        wsl().args(["--unregister", DISTRO]).output().map(|output| output.status.success()).unwrap_or(false) && !names(false).iter().any(|name| name == DISTRO)
    }

    pub fn upload(archive: &[u8]) -> Result<(), ApiError> {
        let mut child = as_root(UPLOAD).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::piped()).spawn().map_err(|_| failed(vec!["wsl.exe did not start".to_string()]))?;
        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(archive);
        }
        let output = child.wait_with_output().map_err(|_| failed(vec![]))?;
        if output.status.success() {
            return Ok(());
        }
        Err(failed(text(&output.stderr).lines().map(str::to_string).collect()))
    }

    pub fn run_installer(port: u16, mut on_line: impl FnMut(&str)) -> Result<(Vec<String>, bool), ApiError> {
        let script = format!("bash /root/.shelly-install/scripts/install.sh --machine --no-zfs --port={port} 2>&1");
        let mut child = as_root(&script).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().map_err(|_| failed(vec!["wsl.exe did not start".to_string()]))?;
        let mut log: VecDeque<String> = VecDeque::new();
        read_lines(child.stdout.take(), |line| {
            on_line(line);
            log.push_back(line.to_string());
            if log.len() > LOG_LINES {
                log.pop_front();
            }
        });
        let status = child.wait().map(|status| status.success()).unwrap_or(false);
        Ok((Vec::from(log), status))
    }

    pub fn dev_archive() -> Option<Vec<u8>> {
        if !cfg!(debug_assertions) {
            return None;
        }
        let source = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../backend");
        if !source.join("scripts/install.sh").is_file() {
            return None;
        }
        let output = Command::new("tar.exe")
            .creation_flags(NO_WINDOW)
            .args(["-czf", "-", "--exclude", "./node_modules", "--exclude", "./data", "--exclude", "./dist", "--exclude", "./.git", "--exclude", "./.env", "-C"])
            .arg(&source)
            .arg(".")
            .output()
            .ok()?;
        output.status.success().then_some(output.stdout)
    }
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
mod host {
    use super::LocalState;
    use crate::backend::api::ApiError;
    use crate::backend::installer;

    fn unsupported() -> ApiError {
        installer::error("local-unsupported", serde_json::json!({}))
    }

    pub fn state() -> LocalState {
        LocalState { is_supported: false, has_wsl: false, is_installed: false, is_running: false, is_pending: false }
    }

    pub fn keep_alive() {}

    pub fn enable() -> Result<u32, bool> {
        Err(false)
    }

    pub fn restart_computer() {}

    pub fn stop() {}

    pub fn memory_limit() -> Option<u32> {
        None
    }

    pub fn set_memory_limit(_limit_gb: Option<u32>) -> Result<(), ApiError> {
        Err(unsupported())
    }

    pub fn total_memory_gb() -> u32 {
        0
    }

    pub fn restart_all() {}

    pub fn remove() -> bool {
        false
    }

    pub fn configure() -> Result<(), ApiError> {
        Err(unsupported())
    }

    pub fn upload(_archive: &[u8]) -> Result<(), ApiError> {
        Err(unsupported())
    }

    pub fn run_installer(_port: u16, _on_line: impl FnMut(&str)) -> Result<(Vec<String>, bool), ApiError> {
        Err(unsupported())
    }

    pub fn dev_archive() -> Option<Vec<u8>> {
        None
    }
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::*;

    #[test]
    fn keeps_other_wslconfig_settings() {
        let text = "[wsl2]\r\nprocessors=4\r\nmemory=6GB\r\n\r\n[experimental]\r\nautoMemoryReclaim=gradual\r\n";
        assert_eq!(memory_in(text), Some(6));
        let changed = with_memory(text, Some(4));
        assert_eq!(changed, "[wsl2]\r\nprocessors=4\r\nmemory=4GB\r\n\r\n[experimental]\r\nautoMemoryReclaim=gradual\r\n");
        assert_eq!(memory_in(&changed), Some(4));
        let removed = with_memory(text, None);
        assert_eq!(memory_in(&removed), None);
        assert!(removed.contains("processors=4") && removed.contains("autoMemoryReclaim=gradual"));
    }

    #[test]
    fn adds_the_wsl2_section_when_missing() {
        assert_eq!(with_memory("", Some(4)), "[wsl2]\r\nmemory=4GB\r\n");
        assert_eq!(with_memory("[experimental]\nsparseVhd=true\n", Some(8)), "[experimental]\r\nsparseVhd=true\r\n\r\n[wsl2]\r\nmemory=8GB\r\n");
        assert_eq!(memory_in("[wsl2]\nmemory = 4096MB\n"), Some(4));
        assert_eq!(memory_in("[experimental]\nmemory=4GB\n"), None);
    }

    #[test]
    #[ignore]
    fn installs_on_this_computer() {
        let emit = |value: Value| println!("{value}");
        let current = wsl::state();
        println!("state wsl={} installed={} running={}", current.has_wsl, current.is_installed, current.is_running);
        if !current.is_installed {
            emit(json!({ "step": "distro" }));
            wsl::create(&|line| println!("  {line}")).expect("distro");
        }
        wsl::configure().expect("configure");
        wsl::keep_alive();
        let archive = wsl::dev_archive().expect("archive");
        println!("archive {} bytes", archive.len());
        wsl::upload(&archive).expect("upload");
        let port = free_port();
        println!("port {port}");
        let mut lines = installer::Lines::default();
        let (log, status) = wsl::run_installer(port, |line| lines.read(line, &emit)).expect("installer");
        println!("status {status} done {:?} failure {:?}", lines.done, lines.failure);
        if !status {
            println!("{}", log.join("\n"));
        }
        assert!(status && lines.done.is_some());
    }
}