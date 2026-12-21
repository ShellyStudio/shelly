use reqwest::{Method, StatusCode};
use serde::Serialize;
use serde_json::{Map, Value};
use std::sync::OnceLock;
use std::time::Duration;
use tauri::{AppHandle, Manager};

use crate::application::session::{self, AppState};

const REQUEST_TIMEOUT: Duration = Duration::from_secs(15);
const DEPLOY_TIMEOUT: Duration = Duration::from_secs(10 * 60);

#[derive(Serialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ApiError {
    pub status: u16,
    pub code: String,
    pub details: Map<String, Value>
}

impl ApiError {
    pub fn new(status: u16, code: &str) -> Self {
        Self { status, code: code.to_string(), details: Map::new() }
    }

    pub fn network() -> Self {
        Self::new(0, "network")
    }

    pub fn is_unauthorized(&self) -> bool {
        self.status == StatusCode::UNAUTHORIZED.as_u16() && self.code == "unauthorized"
    }
}

pub fn client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .timeout(REQUEST_TIMEOUT)
            .user_agent(concat!("Shelly/", env!("CARGO_PKG_VERSION")))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap_or_default()
    })
}

pub fn streaming_client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .connect_timeout(REQUEST_TIMEOUT)
            .timeout(Duration::from_secs(120))
            .user_agent(concat!("Shelly/", env!("CARGO_PKG_VERSION")))
            .redirect(reqwest::redirect::Policy::none())
            .build()
            .unwrap_or_default()
    })
}

pub async fn send(origin: &str, method: Method, path: &str, token: Option<&str>, body: Option<&Value>) -> Result<Value, ApiError> {
    let mut request = client().request(method, format!("{origin}/api{path}"));
    let route = path.split('?').next().unwrap_or_default();
    if ["/deploy", "/running", "/restart", "/terminal", "/pull", "/push", "/project-imports", "/project-imports/folder"].iter().any(|ending| route.ends_with(ending)) {
        request = request.timeout(DEPLOY_TIMEOUT);
    }
    if let Some(token) = token {
        request = request.bearer_auth(token);
    }
    if let Some(body) = body {
        request = request.json(body);
    }
    let response = request.send().await.map_err(|_| ApiError::network())?;
    let status = response.status();
    if status == StatusCode::NO_CONTENT {
        return Ok(Value::Null);
    }
    let value = response.json::<Value>().await.unwrap_or(Value::Null);
    if status.is_success() {
        return Ok(value);
    }
    let mut details = value.as_object().cloned().unwrap_or_default();
    let code = details.remove("code").and_then(|code| code.as_str().map(str::to_string)).unwrap_or_else(|| "server-unavailable".to_string());
    Err(ApiError { status: status.as_u16(), code, details })
}

pub fn origin(app: &AppHandle) -> Result<String, ApiError> {
    app.state::<AppState>().origin().ok_or_else(|| ApiError::new(0, "no-server"))
}

pub async fn authed(app: &AppHandle, method: Method, path: &str, body: Option<&Value>) -> Result<Value, ApiError> {
    let origin = origin(app)?;
    let token = session::token(app);
    let result = send(&origin, method, path, token.as_deref(), body).await;
    if let Err(error) = &result {
        if error.is_unauthorized() && token.is_some() {
            session::end_for(app, &origin, "unauthorized");
        }
    }
    result
}

pub fn is_allowed_path(path: &str) -> bool {
    let route = path.split('?').next().unwrap_or_default();
    let is_shaped = route.starts_with('/')
        && path.len() <= 4096
        && !route.contains("..")
        && !route.contains("//")
        && path.chars().all(|char| char.is_ascii_alphanumeric() || "/-_.?=&%".contains(char));
    is_shaped && !matches!(route, "/owner/sign-in" | "/owner/setup/finish")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lets_through_only_plain_api_paths() {
        assert!(is_allowed_path("/owner/state"));
        assert!(is_allowed_path("/sessions/0e1f9a2c-3b4d-4e5f-8a9b-0c1d2e3f4a5b"));
        assert!(is_allowed_path("/files?page=2&query=a%20b"));
        assert!(is_allowed_path("/files?volume=tank%2Fprivate&path=Dainty%20Wilder%20%282%29"));
        assert!(is_allowed_path("/files?volume=tank%2Ffiles&path=notes..txt"));
        assert!(is_allowed_path(&format!("/files?path={}", "%D0%90".repeat(500))));
        assert!(!is_allowed_path(&format!("/files?path={}", "a".repeat(4096))));
        assert!(!is_allowed_path("/files?path=a+b"));
        assert!(!is_allowed_path("/files/../owner?x=1"));
        assert!(!is_allowed_path("owner/state"));
        assert!(!is_allowed_path("/../secret"));
        assert!(!is_allowed_path("//evil.example/api"));
        assert!(!is_allowed_path("/files#x"));
        assert!(!is_allowed_path("/owner/sign-in"));
        assert!(!is_allowed_path("/owner/setup/finish?x=1"));
    }
}