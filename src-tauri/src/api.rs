//! Local agent API: an HTTP endpoint on 127.0.0.1 that forwards JSON-RPC calls into the webview.
//!
//! * Discovery file: `$XDG_CONFIG_HOME/flowcraft/api.json` (or `~/.config/...`) with port + token, mode 0600.
//! * Every request needs `Authorization: Bearer <token>`; requests carrying an `Origin` header
//!   (i.e. from a web page) are refused.
//! * `GET /ping` and `POST /rpc` with `{"method": ..., "params": {...}}`.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::time::Duration;

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State};
use tiny_http::{Header, Method, Request, Response, Server};

const MAX_BODY: u64 = 32 * 1024 * 1024;
const TIMEOUT: Duration = Duration::from_secs(600);

#[derive(Default)]
pub struct ApiState {
    pending: Mutex<HashMap<u64, mpsc::Sender<String>>>,
    next_id: AtomicU64,
    ready: AtomicBool,
}

pub fn discovery_path() -> Option<PathBuf> {
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .map(PathBuf::from)
        .or_else(|| {
            // USERPROFILE is the home folder on Windows, where HOME is normally unset.
            std::env::var_os("HOME")
                .or_else(|| std::env::var_os("USERPROFILE"))
                .map(|h| PathBuf::from(h).join(".config"))
        })?;
    Some(base.join("flowcraft").join("api.json"))
}

fn token() -> String {
    let mut buf = [0u8; 24];
    getrandom::fill(&mut buf).expect("no OS randomness");
    buf.iter().map(|b| format!("{b:02x}")).collect()
}

fn json_response(status: u16, body: String) -> Response<std::io::Cursor<Vec<u8>>> {
    Response::from_string(body)
        .with_status_code(status)
        .with_header(Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..]).unwrap())
}

fn error(status: u16, msg: &str) -> Response<std::io::Cursor<Vec<u8>>> {
    json_response(status, json!({ "ok": false, "error": msg }).to_string())
}

fn header<'a>(req: &'a Request, name: &'static str) -> Option<&'a str> {
    req.headers().iter().find(|h| h.field.equiv(name)).map(|h| h.value.as_str())
}

fn handle(app: &AppHandle, token: &str, mut req: Request) {
    if header(&req, "Origin").is_some() {
        let _ = req.respond(error(403, "browser requests are not allowed"));
        return;
    }
    if header(&req, "Authorization") != Some(&format!("Bearer {token}")) {
        let _ = req.respond(error(401, "missing or wrong token"));
        return;
    }
    let state = app.state::<ApiState>();
    match (req.method(), req.url()) {
        (Method::Get, "/ping") => {
            let body = json!({
                "ok": true,
                "app": "flowcraft",
                "version": app.package_info().version.to_string(),
                "ready": state.ready.load(Ordering::SeqCst),
            });
            let _ = req.respond(json_response(200, body.to_string()));
        }
        (Method::Post, "/rpc") => {
            if !state.ready.load(Ordering::SeqCst) {
                let _ = req.respond(error(503, "the Flowcraft window is still loading"));
                return;
            }
            let mut body = String::new();
            if req.as_reader().take(MAX_BODY).read_to_string(&mut body).is_err() {
                let _ = req.respond(error(400, "unreadable body"));
                return;
            }
            let parsed: Value = match serde_json::from_str(&body) {
                Ok(v) => v,
                Err(e) => {
                    let _ = req.respond(error(400, &format!("invalid JSON: {e}")));
                    return;
                }
            };
            let Some(method) = parsed.get("method").and_then(Value::as_str) else {
                let _ = req.respond(error(400, "missing \"method\""));
                return;
            };
            let params = parsed.get("params").cloned().unwrap_or_else(|| json!({}));
            let id = state.next_id.fetch_add(1, Ordering::SeqCst);
            let (tx, rx) = mpsc::channel();
            state.pending.lock().unwrap().insert(id, tx);
            let payload = json!({ "id": id, "method": method, "params": params });
            if let Err(e) = app.emit_to("main", "flowcraft://api", payload) {
                state.pending.lock().unwrap().remove(&id);
                let _ = req.respond(error(500, &format!("could not reach the window: {e}")));
                return;
            }
            let reply = rx.recv_timeout(TIMEOUT);
            state.pending.lock().unwrap().remove(&id);
            match reply {
                Ok(text) => {
                    let _ = req.respond(json_response(200, text));
                }
                Err(_) => {
                    let _ = req.respond(error(504, "the app did not answer in time"));
                }
            }
        }
        _ => {
            let _ = req.respond(error(404, "use GET /ping or POST /rpc"));
        }
    }
}

pub fn start(app: AppHandle) -> Result<(), String> {
    let server = Server::http("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = server
        .server_addr()
        .to_ip()
        .map(|a| a.port())
        .ok_or("no TCP port")?;
    let token = token();

    if let Some(path) = discovery_path() {
        if let Some(dir) = path.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let info = json!({ "port": port, "token": token, "pid": std::process::id() });
        // The file holds the token: create it private, and tighten a leftover file before writing to it.
        let mut opts = std::fs::OpenOptions::new();
        opts.write(true).create(true).truncate(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let mut file = opts.open(&path).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            file.set_permissions(std::fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())?;
        }
        file.write_all(info.to_string().as_bytes()).map_err(|e| e.to_string())?;
    }

    let server = Arc::new(server);
    let token = Arc::new(token);
    std::thread::spawn(move || {
        for req in server.incoming_requests() {
            let app = app.clone();
            let token = token.clone();
            std::thread::spawn(move || handle(&app, &token, req));
        }
    });
    Ok(())
}

/// Remove the discovery file if it is ours.
pub fn cleanup() {
    if let Some(path) = discovery_path() {
        if let Ok(text) = std::fs::read_to_string(&path) {
            if let Ok(v) = serde_json::from_str::<Value>(&text) {
                if v.get("pid").and_then(Value::as_u64) == Some(std::process::id() as u64) {
                    let _ = std::fs::remove_file(path);
                }
            }
        }
    }
}

#[tauri::command]
pub fn api_reply(state: State<ApiState>, id: u64, response: String) {
    if let Some(tx) = state.pending.lock().unwrap().remove(&id) {
        let _ = tx.send(response);
    }
}

#[tauri::command]
pub fn api_ready(state: State<ApiState>) {
    state.ready.store(true, Ordering::SeqCst);
}
