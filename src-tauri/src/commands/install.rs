use serde::Serialize;
use std::path::PathBuf;
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

use crate::backend::api::ApiError;
use crate::backend::installer::{self, Auth, Installed, Target, Vps};
use crate::backend::local::{self, LocalState};

const KEY_NAMES: [&str; 4] = ["id_ed25519", "id_ecdsa", "id_rsa", "shelly_ed25519"];
const CREATED_KEY: &str = "shelly_ed25519";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SshKey {
    path: String,
    public_key: Option<String>
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn install_server(app: AppHandle, host: String, user: String, password: Option<String>, key_path: Option<String>, passphrase: Option<String>, fingerprint: Option<String>, with_zfs: bool, tailscale_key: Option<String>, is_keys_only: bool) -> Result<Installed, ApiError> {
    let (host, port) = installer::split_host(&host).ok_or_else(|| ApiError::new(0, "invalid-address"))?;
    let user = user.trim().to_string();
    if user.is_empty() || user.len() > 64 {
        return Err(ApiError::new(0, "invalid-input"));
    }
    let auth = match (key_path.filter(|path| !path.trim().is_empty() && path.len() <= 1024), password.filter(|password| !password.is_empty() && password.len() <= 256)) {
        (Some(path), _) => Auth::Key { path: path.trim().to_string(), passphrase: passphrase.filter(|value| !value.is_empty() && value.len() <= 256) },
        (None, Some(password)) => Auth::Password(password),
        (None, None) => return Err(ApiError::new(0, "invalid-input"))
    };
    let vps = match tailscale_key.map(|key| key.trim().to_string()) {
        Some(key) if installer::is_tailscale_key(&key) => Some(Vps { tailscale_key: key, is_keys_only }),
        Some(_) => return Err(ApiError::new(0, "tailscale-key-invalid")),
        None => None
    };
    let fingerprint = fingerprint.filter(|value| value.starts_with("SHA256:") && value.len() <= 100);
    let progress = |payload| {
        let _ = app.emit("install:progress", payload);
    };
    installer::install(&progress, Target { host, port, user, auth, fingerprint, with_zfs, vps }).await
}

fn ssh_folder(app: &AppHandle) -> Option<PathBuf> {
    app.path().home_dir().ok().map(|home| home.join(".ssh"))
}

fn public_key_of(path: &std::path::Path) -> Option<String> {
    let mut public = path.as_os_str().to_owned();
    public.push(".pub");
    std::fs::read_to_string(PathBuf::from(public)).ok().map(|text| text.trim().to_string()).filter(|text| !text.is_empty())
}

#[tauri::command]
pub async fn install_find_key(app: AppHandle) -> Option<SshKey> {
    let folder = ssh_folder(&app)?;
    KEY_NAMES.iter().map(|name| folder.join(name)).find(|path| path.is_file()).map(|path| SshKey { public_key: public_key_of(&path), path: path.to_string_lossy().into_owned() })
}

#[tauri::command]
pub async fn install_pick_key(window: WebviewWindow, title: String) -> Option<SshKey> {
    let mut dialog = window.dialog().file().set_parent(&window).set_title(title);
    if let Some(folder) = ssh_folder(window.app_handle()).filter(|folder| folder.is_dir()) {
        dialog = dialog.set_directory(folder);
    }
    let path = dialog.blocking_pick_file()?.into_path().ok()?;
    Some(SshKey { public_key: public_key_of(&path), path: path.to_string_lossy().into_owned() })
}

#[tauri::command]
pub async fn install_create_key(app: AppHandle) -> Result<SshKey, ApiError> {
    let folder = ssh_folder(&app).ok_or_else(|| ApiError::new(0, "key-create-failed"))?;
    let path = folder.join(CREATED_KEY);
    if !path.is_file() {
        std::fs::create_dir_all(&folder).map_err(|_| ApiError::new(0, "key-create-failed"))?;
        let mut command = tokio::process::Command::new("ssh-keygen");
        command.args(["-q", "-t", "ed25519", "-N", "", "-C", "shelly", "-f"]).arg(&path).stdin(std::process::Stdio::null()).stdout(std::process::Stdio::null()).stderr(std::process::Stdio::null());
        #[cfg(windows)]
        command.creation_flags(0x0800_0000);
        let status = command.status().await.map_err(|_| ApiError::new(0, "key-create-failed"))?;
        if !status.success() || !path.is_file() {
            return Err(ApiError::new(0, "key-create-failed"));
        }
    }
    Ok(SshKey { public_key: public_key_of(&path), path: path.to_string_lossy().into_owned() })
}

#[tauri::command]
pub async fn local_server_state(app: AppHandle) -> LocalState {
    local::status(&app).await
}

#[tauri::command]
pub async fn local_server_enable_wsl(app: AppHandle) -> Result<&'static str, ApiError> {
    local::enable(&app).await
}

#[tauri::command]
pub async fn local_server_restart_computer() {
    local::restart_computer()
}

#[tauri::command]
pub async fn local_server_start(app: AppHandle, port: u16) -> Result<(), ApiError> {
    local::start(&app, port).await
}

#[tauri::command]
pub async fn local_server_memory() -> local::MemoryLimit {
    local::memory().await
}

#[tauri::command]
pub async fn local_server_set_memory(limit_gb: Option<u32>, port: u16) -> Result<local::MemoryLimit, ApiError> {
    local::set_memory(limit_gb, port).await
}

#[tauri::command]
pub async fn local_server_stop(app: AppHandle) {
    local::stop(&app).await
}

#[tauri::command]
pub async fn local_server_remove(app: AppHandle) -> Result<(), ApiError> {
    local::remove(&app).await
}

#[tauri::command]
pub async fn local_server_install(app: AppHandle) -> Result<Installed, ApiError> {
    let progress = |payload| {
        let _ = app.emit("install:progress", payload);
    };
    local::install(&app, &progress).await
}