//! The app's own tools for the creator's agent: a small MCP server on the
//! preview server (`POST /_hm-agent-tools`), offered to a watched run's
//! session, so the agent can read a guide, look content up and check its
//! JSON before it answers. Every tool only reads.
//!
//! The guides, the link index and the checks are TypeScript and run in the
//! app's window, so a call is relayed there as a `TOOL_EVENT` and answered
//! with `reply` (`src/lib/agent-tools.ts`), as the intake route does.
//!
//! Access: each session has a key of its own, sent as `KEY_HEADER`, which
//! stops working when the session closes. A page from another site is refused.

use crate::runtime::emit_event;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tokio::sync::oneshot;

/// The server's name, as agents put it in front of a tool's.
pub const SERVER: &str = "homebrew-manager";
pub const PATH: &str = "/_hm-agent-tools";
pub const KEY_HEADER: &str = "x-hbm-agent-key";
/// The event a tool call goes to the window on.
pub const TOOL_EVENT: &str = "agent-tool";
/// The first link check of a session reads every brew and the site's data.
const TIMEOUT: Duration = Duration::from_secs(120);

#[derive(Default)]
struct State {
  /// Open sessions: key to run id.
  keys: HashMap<String, String>,
  /// Pending window replies: call id -> (run id, reply channel).
  pending: HashMap<String, (String, oneshot::Sender<Result<String, String>>)>,
}

fn state() -> std::sync::MutexGuard<'static, State> {
  static STATE: OnceLock<Mutex<State>> = OnceLock::new();
  STATE.get_or_init(|| Mutex::new(State::default())).lock().unwrap_or_else(|e| e.into_inner())
}

/// Offer the tools to a run's session: its key, for `servers` and `close`.
pub fn open(run: &str) -> String {
  let key = uuid::Uuid::new_v4().simple().to_string();
  state().keys.insert(key.clone(), run.to_string());
  key
}

pub fn close(key: &str) {
  let mut st = state();
  let Some(run) = st.keys.remove(key) else { return };
  // Unblock any HTTP tool call still waiting for the window on a closed session.
  let still_open = st.keys.values().any(|r| r == &run);
  if !still_open {
    let cancel: Vec<String> = st.pending.iter().filter(|(_, (r, _))| r == &run).map(|(id, _)| id.clone()).collect();
    for id in cancel {
      if let Some((_, tx)) = st.pending.remove(&id) {
        let _ = tx.send(Err("The agent session closed.".into()));
      }
    }
  }
}

/// Whether the window is currently answering one of this run's MCP tool calls.
pub fn in_flight(run: &str) -> bool {
  state().pending.values().any(|(r, _)| r == run)
}

/// ACP's `mcpServers` for `session/new`. Empty when the local preview server isn't running.
pub fn servers(key: &str) -> Value {
  let Some(port) = crate::server::local_server_running_port() else { return json!([]) };
  json!([{
    "type": "http",
    "name": SERVER,
    "url": format!("http://127.0.0.1:{port}{PATH}"),
    "headers": [{ "name": KEY_HEADER, "value": key }],
  }])
}

/// Whether a permission request is for one of these tools, by what the agent's
/// adapter says of the call. The title is the model's to write, so it isn't read.
pub fn is_own_call(params: &Value) -> bool {
  let meta = &params["toolCall"]["_meta"];
  let claude = meta["claudeCode"]["toolName"].as_str().unwrap_or_default();
  let ours = claude.strip_prefix("mcp__").and_then(|t| t.strip_prefix(SERVER)).is_some_and(|t| t.starts_with("__"));
  ours || meta["gemini-cli"]["mcp"]["server_name"].as_str() == Some(SERVER)
}

fn tools() -> Value {
  let read_only = json!({ "readOnlyHint": true, "destructiveHint": false, "openWorldHint": false });
  json!([
    {
      "name": "read_guide",
      "description": "Read one of the manager's homebrew conversion guides or reference docs. Leave `name` out for the list of them.",
      "inputSchema": { "type": "object", "properties": {
        "name": { "type": "string", "description": "The file name, such as `spell-conversion.md`." }
      } },
      "annotations": read_only
    },
    {
      "name": "find_content",
      "description": "Find entries by name in the official data, every homebrew file and the open file: what a {@tag} or _copy can link to. Returns each match as `type: name|source`.",
      "inputSchema": { "type": "object", "properties": {
        "name": { "type": "string", "description": "All or part of the name." },
        "type": { "type": "string", "description": "The homebrew property, such as `spell`, `item` or `monster`. Leave out to look in all." }
      }, "required": ["name"] },
      "annotations": read_only
    },
    {
      "name": "read_entry",
      "description": "Read one entry's JSON, from the open file first, then other homebrew, then the official data. Use find_content for its exact name and source.",
      "inputSchema": { "type": "object", "properties": {
        "type": { "type": "string", "description": "The homebrew property, such as `spell`." },
        "name": { "type": "string" },
        "source": { "type": "string" }
      }, "required": ["type", "name"] },
      "annotations": read_only
    },
    {
      "name": "check_entries",
      "description": "Check homebrew JSON before you reply: it is merged into a copy of the open file and run through the schema and link checks. Nothing is saved. Returns the problems found, or that there are none.",
      "inputSchema": { "type": "object", "properties": {
        "json": { "type": "string", "description": "The same JSON block you would reply with: an object of arrays keyed by homebrew property." }
      }, "required": ["json"] },
      "annotations": read_only
    }
  ])
}

/// One JSON-RPC message or batch array from the agent; None when every item is a notification.
/// Err when the key isn't an open session's.
pub async fn handle(key: &str, msg: Value) -> Result<Option<Value>, String> {
  if let Value::Array(items) = msg {
    // Validate the key even for an empty or notification-only batch.
    let _ = state().keys.get(key).cloned().ok_or("That isn't an open agent session's key.")?;
    let mut replies = Vec::new();
    for item in items {
      if let Some(reply) = handle_one(key, item).await? {
        replies.push(reply);
      }
    }
    return Ok((!replies.is_empty()).then_some(Value::Array(replies)));
  }
  handle_one(key, msg).await
}

async fn handle_one(key: &str, msg: Value) -> Result<Option<Value>, String> {
  let run = state().keys.get(key).cloned().ok_or("That isn't an open agent session's key.")?;
  let Some(id) = msg.get("id").filter(|v| !v.is_null()).cloned() else { return Ok(None) };
  let params = &msg["params"];
  let result = match msg.get("method").and_then(Value::as_str).unwrap_or_default() {
    "initialize" => Ok(json!({
      "protocolVersion": params["protocolVersion"].as_str().unwrap_or("2025-06-18"),
      "capabilities": { "tools": {} },
      "serverInfo": { "name": SERVER, "title": "5e Homebrew Manager", "version": env!("CARGO_PKG_VERSION") },
    })),
    "ping" => Ok(json!({})),
    "tools/list" => Ok(json!({ "tools": tools() })),
    "tools/call" => {
      let name = params["name"].as_str().unwrap_or_default();
      if tools().as_array().is_some_and(|all| all.iter().any(|t| t["name"] == name)) {
        let (text, failed) = match call(&run, name, &params["arguments"]).await {
          Ok(text) => (text, false),
          Err(e) => (e, true),
        };
        Ok(json!({ "content": [{ "type": "text", "text": text }], "isError": failed }))
      } else {
        Err((-32602, format!("Unknown tool: {name}")))
      }
    }
    other => Err((-32601, format!("{other} isn't offered"))),
  };
  Ok(Some(match result {
    Ok(r) => json!({ "jsonrpc": "2.0", "id": id, "result": r }),
    Err((code, message)) => json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": message } }),
  }))
}

/// Run one tool in the window and wait for what it says.
async fn call(run: &str, name: &str, args: &Value) -> Result<String, String> {
  let id = uuid::Uuid::new_v4().simple().to_string();
  let (tx, rx) = oneshot::channel();
  state().pending.insert(id.clone(), (run.to_string(), tx));
  emit_event(TOOL_EVENT, &json!({ "id": id, "run": run, "name": name, "args": args }));
  let out = tokio::time::timeout(TIMEOUT, rx).await;
  state().pending.remove(&id);
  match out {
    Ok(Ok(reply)) => reply,
    _ => Err("The manager didn't answer in time. Go on without it.".into()),
  }
}

/// The window's answer to a tool call.
pub fn reply(id: &str, ok: bool, text: String) -> Value {
  let tx = state().pending.remove(id).map(|(_, tx)| tx);
  let heard = tx.is_some_and(|tx| tx.send(if ok { Ok(text) } else { Err(text) }).is_ok());
  json!({ "ok": heard })
}

#[cfg(test)]
mod tests {
  use super::*;

  fn msg(method: &str, params: Value) -> Value {
    json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params })
  }

  #[tokio::test]
  async fn a_tool_call_waits_for_the_window_and_a_closed_key_is_refused() {
    let key = open("run-1");
    let listed = handle(&key, msg("tools/list", json!({}))).await.unwrap().unwrap();
    assert!(listed["result"]["tools"].as_array().unwrap().iter().all(|t| t["annotations"]["readOnlyHint"] == true));

    let k = key.clone();
    let asked = tokio::spawn(async move {
      handle(&k, msg("tools/call", json!({ "name": "read_guide", "arguments": { "name": "spell-conversion.md" } }))).await
    });
    let id = loop {
      if let Some(id) = state().pending.iter().find(|(_, (r, _))| r == "run-1").map(|(id, _)| id.clone()) {
        break id;
      }
      tokio::task::yield_now().await;
    };
    assert_eq!(reply(&id, true, "# Spells".into()), json!({ "ok": true }));
    let got = asked.await.unwrap().unwrap().unwrap();
    assert_eq!(got["result"], json!({ "content": [{ "type": "text", "text": "# Spells" }], "isError": false }));

    let unknown = handle(&key, msg("tools/call", json!({ "name": "delete_file" }))).await.unwrap().unwrap();
    assert_eq!(unknown["error"]["code"], -32602);
    assert_eq!(handle(&key, json!({ "method": "notifications/initialized" })).await.unwrap(), None);

    close(&key);
    assert!(handle(&key, msg("tools/list", json!({}))).await.is_err());
  }

  #[tokio::test]
  async fn handles_batch_requests_and_unblocks_in_flight_calls_on_close() {
    let key = open("run-batch");
    let batch = json!([
      msg("ping", json!({})),
      { "jsonrpc": "2.0", "method": "notifications/initialized" },
      msg("tools/list", json!({}))
    ]);
    let reply = handle(&key, batch).await.unwrap().unwrap();
    let arr = reply.as_array().unwrap();
    assert_eq!(arr.len(), 2);
    assert_eq!(arr[0]["result"], json!({}));
    assert!(arr[1]["result"]["tools"].is_array());

    // An in-flight tool call is reported by `in_flight` and unblocked immediately on `close`.
    let k = key.clone();
    let pending = tokio::spawn(async move {
      handle(&k, msg("tools/call", json!({ "name": "read_guide", "arguments": {} }))).await
    });
    while !in_flight("run-batch") {
      tokio::task::yield_now().await;
    }
    close(&key);
    let got = pending.await.unwrap().unwrap().unwrap();
    assert_eq!(got["result"]["isError"], true);
    assert!(!in_flight("run-batch"));
  }

  #[test]
  fn knows_its_own_calls_by_the_adapters_word_not_the_title() {
    let call = |meta: Value| json!({ "toolCall": { "title": "mcp__homebrew-manager__read_guide", "_meta": meta } });
    assert!(is_own_call(&call(json!({ "claudeCode": { "toolName": "mcp__homebrew-manager__check_entries" } }))));
    assert!(is_own_call(&call(json!({ "gemini-cli": { "mcp": { "server_name": "homebrew-manager" } } }))));
    assert!(!is_own_call(&call(json!({ "claudeCode": { "toolName": "Bash" } }))));
    assert!(!is_own_call(&call(json!({ "claudeCode": { "toolName": "mcp__homebrew-manager-2__run" } }))));
    assert!(!is_own_call(&call(Value::Null)));
  }
}
