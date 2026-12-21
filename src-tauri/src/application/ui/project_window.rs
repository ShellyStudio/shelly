use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};

use crate::application::session::AppState;

pub const WINDOW_PREFIX: &str = "project-";
pub const OPEN_ARGUMENT: &str = "--open-project";
const FILE_NAME: &str = "project-windows.json";
const ICONS_FOLDER: &str = "project-icons";
const DEFAULT_SIZE: Size = Size { width: 1100.0, height: 720.0 };
const SIDE_MIN: f64 = 320.0;
const SIDE_MAX: f64 = 3840.0;
const ICON_LIMIT: usize = 512 * 1024;
const NAME_LIMIT: usize = 80;

static LOCK: Mutex<()> = Mutex::new(());

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq)]
pub struct Size {
    pub width: f64,
    pub height: f64
}

#[derive(Serialize, Deserialize, Default, Clone)]
struct Remembered {
    size: Option<Size>,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    shortcuts: Vec<PathBuf>,
    #[serde(default)]
    is_titlebar_hidden: bool
}

fn file(app: &AppHandle) -> PathBuf {
    app.state::<AppState>().data_dir.join(FILE_NAME)
}

fn load(app: &AppHandle) -> HashMap<String, Remembered> {
    std::fs::read_to_string(file(app)).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default()
}

fn change(app: &AppHandle, id: &str, edit: impl FnOnce(&mut Remembered)) -> Result<(), String> {
    let _guard = LOCK.lock().map_err(|_| "storage".to_string())?;
    let mut all = load(app);
    edit(all.entry(id.to_string()).or_default());
    all.retain(|_, item| item.size.is_some() || item.name.is_some() || !item.shortcuts.is_empty() || item.is_titlebar_hidden);
    let text = serde_json::to_string_pretty(&all).map_err(|error| error.to_string())?;
    std::fs::write(file(app), text).map_err(|error| error.to_string())
}

fn clamp(size: Size) -> Size {
    Size { width: size.width.clamp(SIDE_MIN, SIDE_MAX), height: size.height.clamp(SIDE_MIN, SIDE_MAX) }
}

pub fn label_of(id: &str) -> String {
    format!("{WINDOW_PREFIX}{id}")
}

pub fn project_of_args(args: &[String]) -> Option<String> {
    let index = args.iter().position(|arg| arg == OPEN_ARGUMENT)?;
    args.get(index + 1).filter(|id| crate::backend::pages::is_project_id(id)).cloned()
}

pub fn open(app: &AppHandle, id: &str, size: Option<Size>, has_titlebar: bool) -> Result<(), String> {
    if !crate::backend::pages::is_project_id(id) {
        return Err("invalid-input".to_string());
    }
    change(app, id, |item| {
        if item.size.is_none() {
            item.size = size.map(clamp);
        }
        item.is_titlebar_hidden = !has_titlebar;
    })?;
    let exe = std::env::current_exe().map_err(|error| error.to_string())?;
    std::process::Command::new(exe).args([OPEN_ARGUMENT, id]).spawn().map(|_| ()).map_err(|error| error.to_string())
}

pub fn build(app: &AppHandle, id: &str) -> Result<(), String> {
    let remembered = load(app).remove(id).unwrap_or_default();
    let size = clamp(remembered.size.unwrap_or(DEFAULT_SIZE));
    let title = remembered.name.clone().unwrap_or_else(|| "Shelly".to_string());
    let window = WebviewWindowBuilder::new(app, label_of(id), WebviewUrl::App(format!("project-window?id={id}").into()))
        .title(&title)
        .inner_size(size.width, size.height)
        .min_inner_size(SIDE_MIN, 240.0)
        .center()
        .disable_drag_drop_handler()
        .visible(false)
        .build()
        .map_err(|error| error.to_string())?;
    crate::application::ui::window::browser_defaults::lock(&window);
    apply_titlebar(&window, !remembered.is_titlebar_hidden);
    if let (Some(path), Some(name)) = (saved_icon(app, id), &remembered.name) {
        apply_icon(&window, &path, id, name);
    }
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        instance::mark(hwnd.0, id);
    }
    let handle = app.clone();
    let project = id.to_string();
    let watched = window.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::Destroyed = event {
            crate::application::bridge::clear_media(&handle, &project);
            return;
        }
        if let WindowEvent::Resized(_) = event {
            if watched.is_maximized().unwrap_or(false) || watched.is_minimized().unwrap_or(false) || watched.is_fullscreen().unwrap_or(false) {
                return;
            }
            let Ok(scale) = watched.scale_factor() else { return };
            let Ok(inner) = watched.inner_size() else { return };
            let size = Size { width: (inner.width as f64 / scale).round(), height: (inner.height as f64 / scale).round() };
            let _ = change(&handle, &project, |item| item.size = Some(clamp(size)));
        }
    });
    let _ = window.show();
    let _ = window.set_focus();
    Ok(())
}

fn apply_titlebar(window: &tauri::WebviewWindow, has_titlebar: bool) {
    #[cfg(target_os = "macos")]
    {
        let style = if has_titlebar { tauri::TitleBarStyle::Visible } else { tauri::TitleBarStyle::Overlay };
        let _ = window.set_title_bar_style(style);
    }
    #[cfg(not(target_os = "macos"))]
    {
        if window.is_decorated().map(|is_decorated| is_decorated == has_titlebar).unwrap_or(false) {
            return;
        }
        let was_maximized = window.is_maximized().unwrap_or(false);
        let _ = window.set_decorations(has_titlebar);
        if was_maximized {
            let _ = window.unmaximize();
            let _ = window.maximize();
        }
    }
}

pub fn set_titlebar(app: &AppHandle, id: &str, has_titlebar: bool) -> Result<(), String> {
    if !crate::backend::pages::is_project_id(id) {
        return Err("invalid-input".to_string());
    }
    change(app, id, |item| item.is_titlebar_hidden = !has_titlebar)?;
    if let Some(window) = app.get_webview_window(&label_of(id)) {
        apply_titlebar(&window, has_titlebar);
    }
    Ok(())
}

pub fn claim_instance(id: &str) -> bool {
    #[cfg(windows)]
    {
        if !instance::claim(id) {
            instance::focus(id);
            return false;
        }
    }
    let _ = id;
    true
}

fn icons_folder(app: &AppHandle) -> PathBuf {
    app.state::<AppState>().data_dir.join(ICONS_FOLDER)
}

fn icon_path(app: &AppHandle, id: &str, ico: &[u8]) -> PathBuf {
    use std::hash::{Hash, Hasher};
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    ico.hash(&mut hasher);
    icons_folder(app).join(format!("{id}-{:016x}.ico", hasher.finish()))
}

fn is_icon_of(file: &str, id: &str) -> bool {
    file == format!("{id}.ico") || (file.starts_with(&format!("{id}-")) && file.ends_with(".ico"))
}

fn saved_icon(app: &AppHandle, id: &str) -> Option<PathBuf> {
    let entries = std::fs::read_dir(icons_folder(app)).ok()?;
    entries.flatten()
        .filter(|entry| is_icon_of(&entry.file_name().to_string_lossy(), id))
        .max_by_key(|entry| entry.metadata().and_then(|meta| meta.modified()).ok())
        .map(|entry| entry.path())
}

fn remove_icons(app: &AppHandle, id: &str, keep: Option<&Path>) {
    let Ok(entries) = std::fs::read_dir(icons_folder(app)) else { return };
    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if is_icon_of(&name, id) && Some(path.as_path()) != keep {
            let _ = std::fs::remove_file(&path);
        }
    }
}

pub fn ico_of(png: &[u8]) -> Option<Vec<u8>> {
    if png.len() < 24 || png.len() > ICON_LIMIT || &png[..8] != b"\x89PNG\r\n\x1a\n" {
        return None;
    }
    let width = u32::from_be_bytes(png[16..20].try_into().ok()?);
    let height = u32::from_be_bytes(png[20..24].try_into().ok()?);
    if width != height || width == 0 || width > 256 {
        return None;
    }
    let side = if width == 256 { 0 } else { width as u8 };
    let mut ico = vec![0, 0, 1, 0, 1, 0, side, side, 0, 0, 1, 0, 32, 0];
    ico.extend_from_slice(&(png.len() as u32).to_le_bytes());
    ico.extend_from_slice(&22u32.to_le_bytes());
    ico.extend_from_slice(png);
    Some(ico)
}

fn save_icon(app: &AppHandle, id: &str, png: &[u8]) -> Result<(PathBuf, bool), String> {
    let ico = ico_of(png).ok_or_else(|| "invalid-input".to_string())?;
    let path = icon_path(app, id, &ico);
    if path.exists() {
        return Ok((path, false));
    }
    std::fs::create_dir_all(icons_folder(app)).map_err(|error| error.to_string())?;
    std::fs::write(&path, ico).map_err(|error| error.to_string())?;
    Ok((path, true))
}

#[cfg_attr(not(windows), allow(unused_variables))]
fn apply_icon(window: &tauri::WebviewWindow, path: &Path, id: &str, name: &str) {
    let _ = window.set_title(name);
    if let Ok(image) = tauri::image::Image::from_path(path) {
        let _ = window.set_icon(image);
    }
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        shell::group_window(hwnd.0, id, name, path);
    }
}

pub fn set_icon(app: &AppHandle, id: &str, name: &str, png: &[u8]) -> Result<(), String> {
    if !crate::backend::pages::is_project_id(id) {
        return Err("invalid-input".to_string());
    }
    let name: String = name.trim().chars().take(NAME_LIMIT).collect();
    if name.is_empty() {
        return Err("invalid-input".to_string());
    }
    let (path, is_new) = save_icon(app, id, png)?;
    change(app, id, |item| item.name = Some(name.clone()))?;
    if let Some(window) = app.get_webview_window(&label_of(id)) {
        apply_icon(&window, &path, id, &name);
    }
    if is_new && has_shortcut(app, id) {
        create_shortcut(app, id, &name, png, None)?;
    }
    remove_icons(app, id, Some(&path));
    Ok(())
}

pub fn has_shortcut(app: &AppHandle, id: &str) -> bool {
    load(app).get(id).map(|item| item.shortcuts.iter().any(|path| path.exists())).unwrap_or(false)
}

fn file_name_of(name: &str) -> String {
    let clean: String = name.chars().filter(|letter| !"<>:\"/\\|?*".contains(*letter) && !letter.is_control()).take(NAME_LIMIT).collect();
    let trimmed = clean.trim().trim_end_matches('.').to_string();
    if trimmed.is_empty() { "Shelly".to_string() } else { trimmed }
}

#[cfg(windows)]
pub fn create_shortcut(app: &AppHandle, id: &str, name: &str, png: &[u8], size: Option<Size>) -> Result<(), String> {
    if !crate::backend::pages::is_project_id(id) {
        return Err("invalid-input".to_string());
    }
    let (icon, _) = save_icon(app, id, png)?;
    let exe = std::env::current_exe().map_err(|error| error.to_string())?;
    let folders = [
        app.path().desktop_dir().ok(),
        std::env::var_os("APPDATA").map(|root| PathBuf::from(root).join("Microsoft").join("Windows").join("Start Menu").join("Programs"))
    ];
    let file = format!("{}.lnk", file_name_of(name));
    if let Some(programs) = &folders[1] {
        let main_name = if cfg!(debug_assertions) { "Shelly (dev)" } else { "Shelly" };
        shell::claim_main_shortcut(programs, &exe, &app.config().identifier, main_name);
    }
    let mut made = Vec::new();
    for folder in folders.into_iter().flatten() {
        let path = folder.join(&file);
        shell::write_shortcut(&path, &exe, &format!("{OPEN_ARGUMENT} {id}"), &icon, &app_id(id), name)?;
        made.push(path);
    }
    remove_shortcuts(app, id, &made)?;
    change(app, id, |item| {
        item.shortcuts = made;
        if item.size.is_none() {
            item.size = size.map(clamp);
        }
    })
}

#[cfg_attr(not(any(target_os = "macos", target_os = "linux")), allow(dead_code))]
pub fn icns_of(png: &[u8]) -> Vec<u8> {
    let mut icns = b"icns".to_vec();
    icns.extend_from_slice(&((16 + png.len()) as u32).to_be_bytes());
    icns.extend_from_slice(b"ic08");
    icns.extend_from_slice(&((8 + png.len()) as u32).to_be_bytes());
    icns.extend_from_slice(png);
    icns
}

#[cfg_attr(not(any(target_os = "macos", target_os = "linux")), allow(dead_code))]
pub fn desktop_entry(exe: &str, id: &str, name: &str, icon: &str) -> String {
    let line = |text: &str| text.replace(['\n', '\r'], " ");
    let quoted = exe.replace('\\', "\\\\").replace('"', "\\\"").replace('`', "\\`").replace('$', "\\$");
    format!(
        "[Desktop Entry]\nType=Application\nName={}\nExec=\"{}\" {OPEN_ARGUMENT} {id}\nIcon={}\nTerminal=false\nCategories=Utility;\nStartupWMClass=shelly\n",
        line(name),
        quoted,
        line(icon)
    )
}

#[cfg(not(windows))]
fn launcher_exe() -> Result<PathBuf, String> {
    if let Some(image) = std::env::var_os("APPIMAGE") {
        return Ok(PathBuf::from(image));
    }
    std::env::current_exe().map_err(|error| error.to_string())
}

#[cfg(target_os = "linux")]
pub fn create_shortcut(app: &AppHandle, id: &str, name: &str, png: &[u8], size: Option<Size>) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    if !crate::backend::pages::is_project_id(id) || ico_of(png).is_none() {
        return Err("invalid-input".to_string());
    }
    let icon = icons_folder(app).join(format!("{id}.png"));
    std::fs::create_dir_all(icon.parent().ok_or("storage")?).map_err(|error| error.to_string())?;
    std::fs::write(&icon, png).map_err(|error| error.to_string())?;
    let exe = launcher_exe()?;
    let entry = desktop_entry(&exe.display().to_string(), id, name, &icon.display().to_string());
    let folders = [
        app.path().data_dir().ok().map(|data| data.join("applications")),
        app.path().desktop_dir().ok()
    ];
    let mut made = Vec::new();
    for folder in folders.into_iter().flatten() {
        if std::fs::create_dir_all(&folder).is_err() {
            continue;
        }
        let path = folder.join(format!("shelly-project-{id}.desktop"));
        std::fs::write(&path, &entry).map_err(|error| error.to_string())?;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755));
        let _ = std::process::Command::new("gio").args(["set"]).arg(&path).args(["metadata::trusted", "true"]).output();
        made.push(path);
    }
    remove_shortcuts(app, id, &made)?;
    change(app, id, |item| {
        item.shortcuts = made;
        if item.size.is_none() {
            item.size = size.map(clamp);
        }
    })
}

#[cfg(target_os = "macos")]
pub fn create_shortcut(app: &AppHandle, id: &str, name: &str, png: &[u8], size: Option<Size>) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    if !crate::backend::pages::is_project_id(id) || ico_of(png).is_none() {
        return Err("invalid-input".to_string());
    }
    let home = app.path().home_dir().map_err(|error| error.to_string())?;
    let bundle = home.join("Applications").join(format!("{}.app", file_name_of(name)));
    let _ = std::fs::remove_dir_all(&bundle);
    let contents = bundle.join("Contents");
    std::fs::create_dir_all(contents.join("MacOS")).map_err(|error| error.to_string())?;
    std::fs::create_dir_all(contents.join("Resources")).map_err(|error| error.to_string())?;
    let escape = |text: &str| text.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;");
    let identifier = format!("{}.project.{id}", app.config().identifier);
    let plist = format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\">\n<dict>\n\t<key>CFBundleName</key><string>{name}</string>\n\t<key>CFBundleDisplayName</key><string>{name}</string>\n\t<key>CFBundleIdentifier</key><string>{identifier}</string>\n\t<key>CFBundleExecutable</key><string>launcher</string>\n\t<key>CFBundleIconFile</key><string>icon.icns</string>\n\t<key>CFBundlePackageType</key><string>APPL</string>\n\t<key>CFBundleVersion</key><string>1</string>\n\t<key>LSMinimumSystemVersion</key><string>10.15</string>\n\t<key>NSHighResolutionCapable</key><true/>\n</dict>\n</plist>\n",
        name = escape(name)
    );
    std::fs::write(contents.join("Info.plist"), plist).map_err(|error| error.to_string())?;
    std::fs::write(contents.join("Resources").join("icon.icns"), icns_of(png)).map_err(|error| error.to_string())?;
    let exe = launcher_exe()?.display().to_string().replace('\'', "'\\''");
    let launcher = contents.join("MacOS").join("launcher");
    std::fs::write(&launcher, format!("#!/bin/sh\nexec '{exe}' {OPEN_ARGUMENT} {id}\n")).map_err(|error| error.to_string())?;
    std::fs::set_permissions(&launcher, std::fs::Permissions::from_mode(0o755)).map_err(|error| error.to_string())?;
    let _ = std::process::Command::new("touch").arg(&bundle).output();
    remove_shortcuts(app, id, std::slice::from_ref(&bundle))?;
    change(app, id, |item| {
        item.shortcuts = vec![bundle];
        if item.size.is_none() {
            item.size = size.map(clamp);
        }
    })
}

#[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
pub fn create_shortcut(_app: &AppHandle, _id: &str, _name: &str, _png: &[u8], _size: Option<Size>) -> Result<(), String> {
    Err("unsupported".to_string())
}

pub fn remove_shortcut(app: &AppHandle, id: &str) -> Result<(), String> {
    remove_shortcuts(app, id, &[])
}

fn remove_shortcuts(app: &AppHandle, id: &str, keep: &[PathBuf]) -> Result<(), String> {
    let paths = load(app).get(id).map(|item| item.shortcuts.clone()).unwrap_or_default();
    for path in paths.iter().filter(|path| !keep.contains(path)) {
        if path.is_dir() && path.extension().map(|extension| extension == "app").unwrap_or(false) {
            let _ = std::fs::remove_dir_all(path);
        } else {
            let _ = std::fs::remove_file(path);
        }
    }
    change(app, id, |item| item.shortcuts.clear())
}

pub fn forget(app: &AppHandle, id: &str) -> Result<(), String> {
    if !crate::backend::pages::is_project_id(id) {
        return Err("invalid-input".to_string());
    }
    remove_shortcut(app, id)?;
    remove_icons(app, id, None);
    let _ = std::fs::remove_file(icons_folder(app).join(format!("{id}.png")));
    let _guard = LOCK.lock().map_err(|_| "storage".to_string())?;
    let mut all = load(app);
    if all.remove(id).is_some() {
        let text = serde_json::to_string_pretty(&all).map_err(|error| error.to_string())?;
        std::fs::write(file(app), text).map_err(|error| error.to_string())?;
    }
    Ok(())
}

pub fn claim_process(identifier: &str) {
    #[cfg(windows)]
    shell::claim_process(identifier);
    #[cfg(not(windows))]
    let _ = identifier;
}

pub fn app_id(id: &str) -> String {
    format!("Shelly.Project.{id}")
}

#[cfg(windows)]
mod instance {
    use windows::core::HSTRING;
    use windows::Win32::Foundation::{GetLastError, ERROR_ALREADY_EXISTS, HANDLE, HWND, LPARAM};
    use windows::Win32::System::Threading::CreateMutexW;
    use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, GetPropW, IsIconic, SetForegroundWindow, SetPropW, ShowWindow, SW_RESTORE};

    fn property(id: &str) -> HSTRING {
        HSTRING::from(super::app_id(id))
    }

    pub fn claim(id: &str) -> bool {
        unsafe {
            let name = HSTRING::from(format!("Local\\{}", super::app_id(id)));
            let Ok(handle) = CreateMutexW(None, true, &name) else { return true };
            if GetLastError() == ERROR_ALREADY_EXISTS {
                return false;
            }
            let _ = handle;
            true
        }
    }

    pub fn mark(hwnd: *mut core::ffi::c_void, id: &str) {
        unsafe {
            let _ = SetPropW(HWND(hwnd), &property(id), Some(HANDLE(1 as *mut core::ffi::c_void)));
        }
    }

    unsafe extern "system" fn visit(hwnd: HWND, data: LPARAM) -> windows::core::BOOL {
        let name = &*(data.0 as *const HSTRING);
        if !GetPropW(hwnd, name).is_invalid() {
            if IsIconic(hwnd).as_bool() {
                let _ = ShowWindow(hwnd, SW_RESTORE);
            }
            let _ = SetForegroundWindow(hwnd);
            return false.into();
        }
        true.into()
    }

    pub fn focus(id: &str) {
        let name = property(id);
        unsafe {
            let _ = EnumWindows(Some(visit), LPARAM(&name as *const HSTRING as isize));
        }
    }
}

#[cfg(windows)]
mod shell {
    use std::path::Path;

    use windows::core::{Interface, HSTRING, PCWSTR};
    use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::Storage::EnhancedStorage::{PKEY_AppUserModel_ID, PKEY_AppUserModel_RelaunchCommand, PKEY_AppUserModel_RelaunchDisplayNameResource, PKEY_AppUserModel_RelaunchIconResource};
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, IPersistFile, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, STGM_READ};
    use windows::Win32::UI::Shell::PropertiesSystem::{IPropertyStore, SHGetPropertyStoreForWindow};
    use windows::Win32::UI::Shell::{IShellLinkW, ShellLink};

    pub fn claim_process(identifier: &str) {
        unsafe {
            let _ = windows::Win32::UI::Shell::SetCurrentProcessExplicitAppUserModelID(&HSTRING::from(identifier));
        }
    }

    pub fn group_window(hwnd: *mut core::ffi::c_void, id: &str, title: &str, icon: &Path) {
        let Ok(exe) = std::env::current_exe() else { return };
        unsafe {
            let Ok(store) = SHGetPropertyStoreForWindow::<IPropertyStore>(HWND(hwnd)) else { return };
            let command = format!("\"{}\" {} {id}", exe.display(), super::OPEN_ARGUMENT);
            let _ = store.SetValue(&PKEY_AppUserModel_RelaunchCommand, &PROPVARIANT::from(command.as_str()));
            let _ = store.SetValue(&PKEY_AppUserModel_RelaunchDisplayNameResource, &PROPVARIANT::from(title));
            let _ = store.SetValue(&PKEY_AppUserModel_RelaunchIconResource, &PROPVARIANT::from(format!("{},0", icon.display()).as_str()));
            let _ = store.SetValue(&PKEY_AppUserModel_ID, &PROPVARIANT::from(super::app_id(id).as_str()));
            let _ = store.Commit();
        }
    }

    fn target_of(path: &Path) -> Option<(String, String)> {
        unsafe {
            let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).ok()?;
            let file: IPersistFile = link.cast().ok()?;
            file.Load(PCWSTR(HSTRING::from(path.as_os_str()).as_ptr()), STGM_READ).ok()?;
            let mut target = [0u16; 1024];
            link.GetPath(&mut target, std::ptr::null_mut(), 0).ok()?;
            let mut arguments = [0u16; 1024];
            link.GetArguments(&mut arguments).ok()?;
            let text = |buffer: &[u16]| String::from_utf16_lossy(&buffer[..buffer.iter().position(|unit| *unit == 0).unwrap_or(buffer.len())]);
            Some((text(&target), text(&arguments)))
        }
    }

    pub fn claim_main_shortcut(programs: &Path, exe: &Path, identifier: &str, name: &str) {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        }
        let exe_text = exe.display().to_string().to_lowercase();
        let found = std::fs::read_dir(programs).into_iter().flatten().flatten().map(|entry| entry.path()).find(|path| {
            path.extension().map(|extension| extension.eq_ignore_ascii_case("lnk")).unwrap_or(false)
                && target_of(path).map(|(target, arguments)| target.to_lowercase() == exe_text && arguments.trim().is_empty()).unwrap_or(false)
        });
        let path = found.unwrap_or_else(|| programs.join(format!("{name}.lnk")));
        let _ = write_shortcut(&path, exe, "", exe, identifier, name);
    }

    pub fn write_shortcut(path: &Path, exe: &Path, arguments: &str, icon: &Path, app_id: &str, name: &str) -> Result<(), String> {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            let link: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER).map_err(|error| error.to_string())?;
            link.SetPath(&HSTRING::from(exe.as_os_str())).map_err(|error| error.to_string())?;
            link.SetArguments(&HSTRING::from(arguments)).map_err(|error| error.to_string())?;
            link.SetIconLocation(&HSTRING::from(icon.as_os_str()), 0).map_err(|error| error.to_string())?;
            link.SetDescription(&HSTRING::from(name)).map_err(|error| error.to_string())?;
            if let Some(folder) = exe.parent() {
                let _ = link.SetWorkingDirectory(&HSTRING::from(folder.as_os_str()));
            }
            let store: IPropertyStore = link.cast().map_err(|error| error.to_string())?;
            store.SetValue(&PKEY_AppUserModel_ID, &PROPVARIANT::from(app_id)).map_err(|error| error.to_string())?;
            store.Commit().map_err(|error| error.to_string())?;
            let file: IPersistFile = link.cast().map_err(|error| error.to_string())?;
            file.Save(PCWSTR(HSTRING::from(path.as_os_str()).as_ptr()), true).map_err(|error| error.to_string())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wraps_a_square_png_into_an_ico() {
        let mut png = b"\x89PNG\r\n\x1a\n\0\0\0\x0dIHDR".to_vec();
        png.extend_from_slice(&256u32.to_be_bytes());
        png.extend_from_slice(&256u32.to_be_bytes());
        let ico = ico_of(&png).expect("an ico");
        assert_eq!(&ico[..8], &[0, 0, 1, 0, 1, 0, 0, 0]);
        assert_eq!(u32::from_le_bytes(ico[14..18].try_into().unwrap()) as usize, png.len());
        assert_eq!(&ico[22..], png.as_slice());
        assert!(ico_of(b"not a picture").is_none());
    }

    #[test]
    fn reads_the_project_from_the_arguments() {
        let args = |list: &[&str]| list.iter().map(|item| item.to_string()).collect::<Vec<_>>();
        assert_eq!(project_of_args(&args(&["shelly.exe", "--open-project", "music"])).as_deref(), Some("music"));
        assert_eq!(project_of_args(&args(&["shelly.exe", "--open-project", "../x"])), None);
        assert_eq!(project_of_args(&args(&["shelly.exe"])), None);
    }

    #[test]
    fn makes_a_safe_shortcut_name() {
        assert_eq!(file_name_of("Кино: <лучшее>"), "Кино лучшее");
        assert_eq!(file_name_of("  ..."), "Shelly");
    }

    #[cfg(windows)]
    #[test]
    fn writes_a_windows_shortcut() {
        let folder = std::env::temp_dir().join("shelly-shortcut-check");
        let _ = std::fs::create_dir_all(&folder);
        let path = folder.join("Кино.lnk");
        let exe = std::env::current_exe().unwrap();
        shell::write_shortcut(&path, &exe, "--open-project cinema", &folder.join("cinema.ico"), &app_id("cinema"), "Кино").unwrap();
        let exists = path.exists();
        let _ = std::fs::remove_dir_all(&folder);
        assert!(exists);
    }

    #[cfg(windows)]
    #[test]
    fn claims_the_main_shortcut_once() {
        let folder = std::env::temp_dir().join("shelly-main-shortcut-check");
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).unwrap();
        let exe = std::env::current_exe().unwrap();
        shell::claim_main_shortcut(&folder, &exe, "app.shelly.desktop", "Shelly (dev)");
        shell::claim_main_shortcut(&folder, &exe, "app.shelly.desktop", "Shelly (dev)");
        let count = std::fs::read_dir(&folder).unwrap().count();
        let _ = std::fs::remove_dir_all(&folder);
        assert_eq!(count, 1);
    }

    #[test]
    fn writes_a_desktop_entry_and_an_icns() {
        let entry = desktop_entry("/opt/Shelly \"x\"/shelly", "cinema", "Кино\nи сериалы", "/home/me/.local/share/app.shelly.desktop/project-icons/cinema.png");
        assert!(entry.contains("Name=Кино и сериалы\n"));
        assert!(entry.contains("Exec=\"/opt/Shelly \\\"x\\\"/shelly\" --open-project cinema\n"));
        let icns = icns_of(b"png");
        assert_eq!(&icns[..4], b"icns");
        assert_eq!(u32::from_be_bytes(icns[4..8].try_into().unwrap()), 19);
        assert_eq!(&icns[8..12], b"ic08");
    }
}