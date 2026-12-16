//! The intake's agent route: lets a coding agent (Claude Code with the
//! `homebrew-intake` skill) run the Prepare for Foundry steps (plan, check,
//! status, accept…) on the running app, without the creator clicking.
//!
//! The intake engine is TypeScript and runs in the app's window (the desktop
//! webview, or a browser tab on the web build), so this only relays: a
//! `POST /_hm-intake/{op}` on the preview server (`server.rs`) becomes an
//! `intake-agent-request` event to the window that last said it is ready
//! (`intake_agent_ready`, every 30 s); the window runs the step
//! (`src/lib/intake-agent.ts`) and answers with `intake_agent_reply`, which
//! becomes the HTTP response.
//!
//! Access: a request needs the key in `x-hbm-intake-key`, and a browser page
//! from another site is refused. The key and the address live in
//! `{data folder}/content/intake/agent.json`, next to the intake's own files,
//! which an agent working on the intake reads anyway.

use crate::config::resolve_paths;
use crate::runtime::emit_event;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tokio::sync::oneshot;

/// The event a window runs a step on.
pub const REQUEST_EVENT: &str = "intake-agent-request";
/// The header a request carries the key in.
pub const KEY_HEADER: &str = "x-hbm-intake-key";
/// A window that hasn't said it's ready for this long is gone.
const ALIVE: Duration = Duration::from_secs(75);
/// Checking a big book's replies runs one export per call.
const TIMEOUT: Duration = Duration::from_secs(30 * 60);

type Reply = Result<Value, String>;

#[derive(Default)]
struct Agent {
  /// The window that runs the steps, and when it last said so.
  client: Option<(String, Instant)>,
  pending: HashMap<String, oneshot::Sender<Reply>>,
}

fn agent() -> &'static Mutex<Agent> {
  static AGENT: OnceLock<Mutex<Agent>> = OnceLock::new();
  AGENT.get_or_init(|| Mutex::new(Agent::default()))
}

fn agent_file() -> PathBuf {
  resolve_paths().data_dir.join("content").join("intake").join("agent.json")
}

/// The key in agent.json, made on first use.
fn stored_key() -> Option<String> {
  let text = std::fs::read_to_string(agent_file()).ok()?;
  let v: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
  v.get("key").and_then(Value::as_str).filter(|k| k.len() >= 16).map(str::to_string)
}

fn key() -> String {
  stored_key().unwrap_or_else(|| uuid::Uuid::new_v4().simple().to_string())
}

/// Whether `given` is the key (compared in full, whatever matches first).
pub fn check_key(given: &str) -> bool {
  let Some(key) = stored_key() else { return false };
  let (a, b) = (key.as_bytes(), given.trim().as_bytes());
  a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// A window is ready to run steps: it becomes the one requests go to, and
/// agent.json gets the address and key (written only when they change).
pub fn ready(client: String) -> Result<Value, String> {
  if client.trim().is_empty() {
    return Err("No client id.".into());
  }
  agent().lock().map_err(|e| e.to_string())?.client = Some((client, Instant::now()));
  let port = crate::server::local_server_port();
  let file = json!({
    "url": format!("http://127.0.0.1:{port}/_hm-intake"),
    "key": key(),
    "about": "The 5e Homebrew Manager's intake route for a coding agent: POST <url>/<op> with the key in the x-hbm-intake-key header (see the homebrew-intake skill). Works while the manager is open.",
  });
  let path = agent_file();
  let text = format!("{}\n", serde_json::to_string_pretty(&file).map_err(|e| e.to_string())?);
  if std::fs::read_to_string(&path).ok().as_deref() != Some(text.as_str()) {
    if let Some(dir) = path.parent() {
      std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    std::fs::write(&path, text).map_err(|e| e.to_string())?;
  }
  Ok(json!({ "ok": true }))
}

/// Run one step in the window and wait for its answer.
pub async fn request(op: String, args: Value) -> Reply {
  let id = uuid::Uuid::new_v4().simple().to_string();
  let (tx, rx) = oneshot::channel();
  let client = {
    let mut a = agent().lock().map_err(|e| e.to_string())?;
    let Some((client, seen)) = a.client.clone() else {
      return Err("The manager isn't open. Open it (the desktop app, or the web app in a browser tab) and try again.".into());
    };
    if seen.elapsed() > ALIVE {
      return Err("The manager's window isn't answering. Open it (or reload its tab) and try again.".into());
    }
    a.pending.insert(id.clone(), tx);
    client
  };
  emit_event(REQUEST_EVENT, &json!({ "id": id, "client": client, "op": op, "args": args }));
  let out = tokio::time::timeout(TIMEOUT, rx).await;
  if let Ok(mut a) = agent().lock() {
    a.pending.remove(&id);
  }
  match out {
    Ok(Ok(reply)) => reply,
    Ok(Err(_)) => Err("The manager dropped the request.".into()),
    Err(_) => Err("The manager didn't answer in time.".into()),
  }
}

/// The window's answer to a request.
pub fn reply(id: String, ok: bool, value: Value, error: Option<String>) -> Result<Value, String> {
  let tx = agent().lock().map_err(|e| e.to_string())?.pending.remove(&id);
  let Some(tx) = tx else { return Ok(json!({ "ok": false })) };
  let _ = tx.send(if ok { Ok(value) } else { Err(error.unwrap_or_else(|| "The step failed.".into())) });
  Ok(json!({ "ok": true }))
}

#[cfg(test)]
mod tests {
  use super::*;

  // One test: the agent is process-wide state.
  #[tokio::test]
  async fn a_request_waits_for_the_windows_reply_and_needs_a_window() {
    agent().lock().unwrap().client = Some(("w1".into(), Instant::now()));
    let req = tokio::spawn(request("status".into(), json!({ "file": "x.json" })));
    // The request is pending until the window answers.
    let id = loop {
      if let Some(id) = agent().lock().unwrap().pending.keys().next().cloned() {
        break id;
      }
      tokio::task::yield_now().await;
    };
    reply(id, true, json!({ "done": 1 }), None).unwrap();
    assert_eq!(req.await.unwrap().unwrap(), json!({ "done": 1 }));

    // A window that stopped saying it's ready: an error at once, not a wait.
    if let Some(long_ago) = Instant::now().checked_sub(Duration::from_secs(600)) {
      agent().lock().unwrap().client = Some(("w1".into(), long_ago));
      assert!(request("status".into(), Value::Null).await.unwrap_err().contains("isn't answering"));
    }
  }
}
