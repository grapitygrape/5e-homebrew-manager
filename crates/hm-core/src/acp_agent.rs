//! Answers one model request (a Build New Source or Prepare for Foundry call)
//! with the creator's own coding agent, the way Zed runs external agents: the
//! agent is started as a subprocess and spoken to over the Agent Client
//! Protocol (JSON-RPC 2.0, one message per line on its stdin and stdout). It
//! runs on the creator's own sign-in and plan, so no API key is involved.
//!
//! The agent is the one saved in `{data folder}/content/intake/settings.json`
//! (`"agent": {"id": "claude-acp"}`, or `{"id": "custom", "command": "…"}`),
//! never one named by the caller: a request from the web build must not be
//! able to start a program, so `rpc.rs` refuses this outside the desktop app.
//! Saved as `{"id": "api", …}`, the request goes to an API instead
//! (model_api.rs), the backup for a creator with no agent.
//!
//! The agent gets no file system or terminal from us, and a request holds all
//! it needs: the answer is the text the agent writes back. What the agent asks
//! permission for (reading a file, fetching a page) is refused, unless the
//! caller asks to confirm: then each request goes to the window as a
//! `PERMISSION_EVENT` and waits for the creator's pick (`permission_reply`).
//! Build New Source's batch runs, with no one watching, never confirm.
//!
//! The model and thinking level: an agent may report its session settings in
//! `session/new` (ACP's `configOptions`). The values the creator picked, kept
//! in the setting's `config` by category (`model`, `thought_level`), are set
//! on every session with `session/set_config_option`, and the answer says
//! which the session ran with. An agent that reports none runs as it is.

use crate::config::resolve_paths;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use crate::runtime::emit_event;
use std::collections::{BTreeMap, HashMap};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

/// A whole class in one request can take the agent a while.
const TIMEOUT: Duration = Duration::from_secs(30 * 60);

/// The agents from the ACP registry a creator can pick by name: id, name, npm package, its arguments.
const PRESETS: &[(&str, &str, &str, &[&str])] = &[
  ("claude-acp", "Claude", "@agentclientprotocol/claude-agent-acp", &[]),
  ("gemini", "Gemini CLI", "@google/gemini-cli", &["--acp"]),
  ("codex-acp", "Codex", "@agentclientprotocol/codex-acp", &[]),
];

/// The agent saved in the intake settings.
#[derive(Deserialize, Clone, Debug, PartialEq)]
pub struct AgentSetting {
  pub id: String,
  /// For `custom`: the command line that starts an ACP agent.
  #[serde(default)]
  pub command: String,
  /// The value picked for each session setting, by ACP category (`model`, `thought_level`).
  #[serde(default)]
  pub config: BTreeMap<String, String>,
}

/// The settings the page offers, by ACP category.
const CATEGORIES: &[&str] = &["model", "thought_level"];

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AgentAnswer {
  /// Everything the agent wrote back, in order.
  pub text: String,
  /// ACP's stop reason: `end_turn`, `max_tokens`, `max_turn_requests`, `refusal` or `cancelled`.
  pub stop_reason: String,
  /// The model and thinking level the session ran with, by name, when the agent reported them.
  #[serde(skip_serializing_if = "Option::is_none")]
  pub used: Option<UsedSettings>,
}

#[derive(Serialize, Debug, PartialEq, Default)]
pub struct UsedSettings {
  #[serde(skip_serializing_if = "Option::is_none")]
  pub model: Option<String>,
  #[serde(skip_serializing_if = "Option::is_none")]
  pub thinking: Option<String>,
}

/// One setting the agent offers, flattened for the page.
#[derive(Serialize, Debug, PartialEq)]
pub struct SettingOption {
  pub category: String,
  pub name: String,
  pub current: String,
  pub choices: Vec<SettingChoice>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct SettingChoice {
  pub value: String,
  pub name: String,
}

fn intake_dir() -> PathBuf {
  resolve_paths().data_dir.join("content").join("intake")
}

/// The agent the creator picked, from `content/intake/settings.json`, and the setting as saved.
pub fn saved_agent() -> Result<(AgentSetting, Value), String> {
  let none = || "Pick the agent to answer with first.".to_string();
  let text = std::fs::read_to_string(intake_dir().join("settings.json")).map_err(|_| none())?;
  let v: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).map_err(|_| none())?;
  let saved = v.get("agent").cloned().ok_or_else(none)?;
  let agent: AgentSetting = serde_json::from_value(saved.clone()).map_err(|_| none())?;
  Ok((agent, saved))
}

/// A command line run by the system's shell (a custom agent is whatever the creator typed).
fn shell(line: &str) -> Command {
  #[cfg(target_os = "windows")]
  {
    let mut c = crate::process::cmd("cmd");
    c.args(["/C", line]);
    c
  }
  #[cfg(not(target_os = "windows"))]
  {
    let mut c = crate::process::cmd("sh");
    c.args(["-c", line]);
    c
  }
}

/// How to start the agent, and its name for messages.
fn command_for(agent: &AgentSetting) -> Result<(Command, String), String> {
  if agent.id == "custom" {
    let line = agent.command.trim();
    if line.is_empty() {
      return Err("Enter the command that starts your agent.".into());
    }
    return Ok((shell(line), line.to_string()));
  }
  let (_, name, package, args) = PRESETS
    .iter()
    .find(|(id, ..)| *id == agent.id)
    .ok_or_else(|| format!("\"{}\" isn't an agent this app knows.", agent.id))?;
  // npx is a script on Windows (npx.cmd), so it goes through the shell there; the arguments are our own.
  let line = std::iter::once(format!("npx -y {package}")).chain(args.iter().map(|a| a.to_string())).collect::<Vec<_>>().join(" ");
  Ok((shell(&line), name.to_string()))
}

/// An empty folder of its own: the agent has nothing to look at but the request.
fn work_dir() -> Result<PathBuf, String> {
  let cwd = intake_dir().join("agent-work");
  std::fs::create_dir_all(&cwd).map_err(|e| format!("Couldn't make {}: {e}", cwd.display()))?;
  Ok(cwd)
}

/// The event a permission request goes to the window on.
pub const PERMISSION_EVENT: &str = "agent-permission";

/// Permission requests waiting for the creator, by id: the option picked, or None to refuse.
fn waiting_permissions() -> &'static Mutex<HashMap<String, mpsc::Sender<Option<String>>>> {
  static WAITING: OnceLock<Mutex<HashMap<String, mpsc::Sender<Option<String>>>>> = OnceLock::new();
  WAITING.get_or_init(|| Mutex::new(HashMap::new()))
}

/// The window's answer to a permission request: the option picked, or none to refuse.
pub fn permission_reply(id: String, option_id: Option<String>) -> Result<Value, String> {
  let tx = waiting_permissions().lock().map_err(|e| e.to_string())?.remove(&id);
  let Some(tx) = tx else { return Ok(json!({ "ok": false })) };
  let _ = tx.send(option_id);
  Ok(json!({ "ok": true }))
}

/// What the window shows of a request: the agent's options and what the tool call would do.
fn permission_event(id: &str, agent: &str, params: &Value) -> Value {
  let call = &params["toolCall"];
  // The input can be a whole file to write: enough of it to judge by.
  let input = call.get("rawInput").filter(|v| !v.is_null()).map(|v| {
    let s = if let Some(s) = v.as_str() { s.to_string() } else { serde_json::to_string_pretty(v).unwrap_or_default() };
    if s.chars().count() > 2000 { format!("{}…", s.chars().take(2000).collect::<String>()) } else { s }
  });
  let paths: Vec<&str> =
    call.get("locations").and_then(Value::as_array).into_iter().flatten().filter_map(|l| l.get("path").and_then(Value::as_str)).collect();
  json!({
    "id": id,
    "agent": agent,
    "title": call.get("title").and_then(Value::as_str).unwrap_or("Use a tool"),
    "kind": call.get("kind").and_then(Value::as_str),
    "paths": paths,
    "input": input,
    "options": params.get("options").cloned().unwrap_or(Value::Null),
  })
}

/// Ask the window about one permission request and wait (on the agent's own thread) for the pick.
/// No answer before the deadline, or an option the agent didn't offer, refuses.
fn ask_window(agent: &str, params: &Value, deadline: Instant) -> Value {
  let id = uuid::Uuid::new_v4().simple().to_string();
  let (tx, rx) = mpsc::channel();
  match waiting_permissions().lock() {
    Ok(mut w) => w.insert(id.clone(), tx),
    Err(_) => return refuse(params),
  };
  emit_event(PERMISSION_EVENT, &permission_event(&id, agent, params));
  let picked = rx.recv_timeout(deadline.saturating_duration_since(Instant::now())).ok().flatten();
  if let Ok(mut w) = waiting_permissions().lock() {
    w.remove(&id);
  }
  let offered = params.get("options").and_then(Value::as_array).is_some_and(|opts| {
    opts.iter().any(|o| o.get("optionId").and_then(Value::as_str) == picked.as_deref())
  });
  match picked {
    Some(option) if offered => json!({"outcome": {"outcome": "selected", "optionId": option}}),
    _ => refuse(params),
  }
}

/// Answer `prompt` with the saved agent, or the saved API. `confirm`: the
/// creator is watching and picks the answer to each permission request.
pub async fn answer(prompt: String, confirm: bool) -> Result<AgentAnswer, String> {
  let (agent, saved) = saved_agent()?;
  let cwd = work_dir()?;
  if agent.id == "api" {
    return crate::model_api::answer(crate::model_api::ApiSetting::from_saved(&saved)?, cwd, prompt).await;
  }
  tokio::task::spawn_blocking(move || {
    let deadline = Instant::now() + TIMEOUT;
    let name = command_for(&agent).map(|(_, n)| n).unwrap_or_default();
    let mut decide = |params: &Value| if confirm { ask_window(&name, params, deadline) } else { refuse(params) };
    run(&agent, cwd, |rx, w, cwd| converse(rx, w, cwd, &prompt, &agent.config, deadline, &mut decide))
  })
  .await
  .map_err(|e| e.to_string())?
}

/// The model and thinking settings the saved agent offers, from a session it opens for the asking.
/// An API, or an agent that reports none, has none to offer.
pub async fn options() -> Result<Vec<SettingOption>, String> {
  let (agent, _) = saved_agent()?;
  if agent.id == "api" {
    return Ok(Vec::new());
  }
  let cwd = work_dir()?;
  tokio::task::spawn_blocking(move || {
    // Starting with npx can take a while the first time; this is still much less than an answer.
    run(&agent, cwd, |rx, w, cwd| session_options(rx, w, cwd, Instant::now() + Duration::from_secs(5 * 60)))
  })
  .await
  .map_err(|e| e.to_string())?
}

/// Start the agent, let `talk` speak to it, and stop it; an error carries the end of what it logged.
fn run<T>(
  agent: &AgentSetting,
  cwd: PathBuf,
  talk: impl FnOnce(&Receiver<String>, &mut std::process::ChildStdin, &str) -> Result<T, String>,
) -> Result<T, String> {
  let (mut cmd, name) = command_for(agent)?;
  let mut child = cmd
    .current_dir(&cwd)
    .stdin(Stdio::piped())
    .stdout(Stdio::piped())
    .stderr(Stdio::piped())
    .spawn()
    .map_err(|e| format!("Couldn't start {name}: {e}"))?;
  let stdout = child.stdout.take().ok_or("no stdout")?;
  let stderr = child.stderr.take().ok_or("no stderr")?;
  let mut stdin = child.stdin.take().ok_or("no stdin")?;

  let (tx, rx) = mpsc::channel::<String>();
  std::thread::spawn(move || {
    for line in BufReader::new(stdout).lines() {
      let Ok(line) = line else { break };
      if tx.send(line).is_err() {
        break;
      }
    }
  });
  // The end of what it logged, to say why it stopped.
  let log = Arc::new(Mutex::new(String::new()));
  let keep = Arc::clone(&log);
  std::thread::spawn(move || {
    let mut buf = [0u8; 4096];
    let mut err = stderr;
    while let Ok(n) = err.read(&mut buf) {
      if n == 0 {
        break;
      }
      let mut l = keep.lock().unwrap();
      l.push_str(&String::from_utf8_lossy(&buf[..n]));
      let len = l.len();
      if len > 4000 {
        let cut = l.char_indices().map(|(i, _)| i).find(|&i| i >= len - 2000).unwrap_or(0);
        l.drain(..cut);
      }
    }
  });

  let out = talk(&rx, &mut stdin, &cwd.to_string_lossy());
  drop(stdin);
  let _ = child.kill();
  let _ = child.wait();
  out.map_err(|e| {
    let tail = log.lock().map(|l| l.trim().to_string()).unwrap_or_default();
    let tail: String = tail.chars().rev().take(600).collect::<Vec<_>>().into_iter().rev().collect();
    if tail.is_empty() {
      format!("{name}: {e}")
    } else {
      format!("{name}: {e} It said: {tail}")
    }
  })
}

fn send(w: &mut impl Write, msg: &Value) -> Result<(), String> {
  let line = serde_json::to_string(msg).map_err(|e| e.to_string())?;
  w.write_all(line.as_bytes())
    .and_then(|_| w.write_all(b"\n"))
    .and_then(|_| w.flush())
    .map_err(|_| "The agent stopped before answering.".to_string())
}

/// The answer to a permission request: its first "reject" option, else cancelled.
fn refuse(params: &Value) -> Value {
  let reject = params
    .get("options")
    .and_then(Value::as_array)
    .and_then(|opts| {
      opts.iter().find(|o| o.get("kind").and_then(Value::as_str).is_some_and(|k| k.starts_with("reject")))
    })
    .and_then(|o| o.get("optionId").cloned());
  match reject {
    Some(id) => json!({"outcome": {"outcome": "selected", "optionId": id}}),
    None => json!({"outcome": {"outcome": "cancelled"}}),
  }
}

fn error_text(e: &Value) -> String {
  let msg = e.get("message").and_then(Value::as_str).unwrap_or("an error");
  // ACP's auth_required.
  if e.get("code").and_then(Value::as_i64) == Some(-32000) || msg.to_lowercase().contains("auth") {
    return format!("it needs you to sign in ({msg}). Run it once in a terminal and sign in, then try again.");
  }
  format!("it answered with an error: {msg}.")
}

/// Wait for the response to request `id`, answering what the agent asks meanwhile and passing on its updates.
fn wait_for(
  rx: &Receiver<String>,
  w: &mut impl Write,
  id: u64,
  deadline: Instant,
  on_update: &mut dyn FnMut(&Value),
  decide: &mut dyn FnMut(&Value) -> Value,
) -> Result<Value, String> {
  loop {
    let left = deadline.saturating_duration_since(Instant::now());
    let line = match rx.recv_timeout(left) {
      Ok(l) => l,
      Err(RecvTimeoutError::Timeout) => return Err("it took too long to answer.".into()),
      Err(RecvTimeoutError::Disconnected) => return Err("it stopped before answering.".into()),
    };
    // Only ACP messages belong on stdout; anything else is skipped.
    let Ok(msg) = serde_json::from_str::<Value>(line.trim()) else { continue };
    let method = msg.get("method").and_then(Value::as_str);
    match (msg.get("id"), method) {
      (Some(mid), Some(m)) => {
        let reply = if m == "session/request_permission" {
          json!({"jsonrpc": "2.0", "id": mid, "result": decide(&msg["params"])})
        } else {
          json!({"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": format!("{m} isn't offered")}})
        };
        send(w, &reply)?;
      }
      (None, Some("session/update")) => on_update(&msg["params"]["update"]),
      (Some(mid), None) if mid.as_u64() == Some(id) => {
        if let Some(e) = msg.get("error") {
          return Err(error_text(e));
        }
        return Ok(msg.get("result").cloned().unwrap_or(Value::Null));
      }
      _ => {}
    }
  }
}

/// Initialize and open a session; its result (`sessionId`, and `configOptions` when the agent has them).
fn open_session(rx: &Receiver<String>, w: &mut impl Write, cwd: &str, deadline: Instant) -> Result<Value, String> {
  let mut ignore = |_: &Value| {};
  send(
    w,
    &json!({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
      "protocolVersion": 1,
      "clientCapabilities": {},
      "clientInfo": {"name": "homebrew-manager", "title": "5e Homebrew Manager", "version": env!("CARGO_PKG_VERSION")}
    }}),
  )?;
  wait_for(rx, w, 1, deadline, &mut ignore, &mut refuse)?;
  send(w, &json!({"jsonrpc": "2.0", "id": 2, "method": "session/new", "params": {"cwd": cwd, "mcpServers": []}}))?;
  wait_for(rx, w, 2, deadline, &mut ignore, &mut refuse)
}

/// A select option's choices, flat or in groups.
fn choices_of(option: &Value) -> Vec<SettingChoice> {
  let mut out = Vec::new();
  for o in option.get("options").and_then(Value::as_array).into_iter().flatten() {
    let inner = o.get("options").and_then(Value::as_array);
    for c in inner.map(|v| v.iter().collect::<Vec<_>>()).unwrap_or_else(|| vec![o]) {
      if let Some(value) = c.get("value").and_then(Value::as_str) {
        let name = c.get("name").and_then(Value::as_str).unwrap_or(value);
        out.push(SettingChoice { value: value.into(), name: name.into() });
      }
    }
  }
  out
}

/// The options of the categories the page offers, in the agent's order.
pub(crate) fn offered(config_options: &Value) -> Vec<SettingOption> {
  config_options
    .as_array()
    .into_iter()
    .flatten()
    .filter_map(|o| {
      let category = o.get("category").and_then(Value::as_str)?;
      if !CATEGORIES.contains(&category) || o.get("type").and_then(Value::as_str) != Some("select") {
        return None;
      }
      Some(SettingOption {
        category: category.into(),
        name: o.get("name").and_then(Value::as_str).unwrap_or(category).into(),
        current: o.get("currentValue").and_then(Value::as_str).unwrap_or_default().into(),
        choices: choices_of(o),
      })
    })
    .collect()
}

/// The names of the model and thinking level the options are set to now.
fn used_of(config_options: &Value) -> Option<UsedSettings> {
  let mut used = UsedSettings::default();
  for o in offered(config_options) {
    let name = o.choices.iter().find(|c| c.value == o.current).map(|c| c.name.clone()).unwrap_or(o.current);
    match o.category.as_str() {
      "model" => used.model = Some(name),
      _ => used.thinking = Some(name),
    }
  }
  (used != UsedSettings::default()).then_some(used)
}

/// Set each picked value the agent offers and isn't using yet; returns the options as the agent then reports them.
/// A value it no longer offers is skipped, and one it refuses is left at its own: the answer says what was used.
fn apply_config(
  rx: &Receiver<String>,
  w: &mut impl Write,
  sid: &Value,
  mut config_options: Value,
  config: &BTreeMap<String, String>,
  deadline: Instant,
) -> Result<Value, String> {
  let mut next_id = 10;
  for (category, value) in config {
    // Only what the page offers: a saved file can't switch the agent's mode or permissions.
    if !CATEGORIES.contains(&category.as_str()) {
      continue;
    }
    let Some(option) = config_options
      .as_array()
      .and_then(|all| all.iter().find(|o| o.get("category").and_then(Value::as_str) == Some(category.as_str())))
      .cloned()
    else {
      continue;
    };
    let current = option.get("currentValue").and_then(Value::as_str);
    if current == Some(value.as_str()) || !choices_of(&option).iter().any(|c| &c.value == value) {
      continue;
    }
    let Some(config_id) = option.get("id").cloned() else { continue };
    send(
      w,
      &json!({"jsonrpc": "2.0", "id": next_id, "method": "session/set_config_option", "params": {
        "sessionId": sid, "configId": config_id, "value": value
      }}),
    )?;
    let mut ignore = |_: &Value| {};
    if let Ok(result) = wait_for(rx, w, next_id, deadline, &mut ignore, &mut refuse) {
      if let Some(now) = result.get("configOptions") {
        config_options = now.clone();
      }
    }
    next_id += 1;
  }
  Ok(config_options)
}

/// What the agent offers, from a new session (nothing is prompted).
pub(crate) fn session_options(
  rx: &Receiver<String>,
  w: &mut impl Write,
  cwd: &str,
  deadline: Instant,
) -> Result<Vec<SettingOption>, String> {
  let session = open_session(rx, w, cwd, deadline)?;
  Ok(offered(session.get("configOptions").unwrap_or(&Value::Null)))
}

/// One request, start to end: initialize, a new session with the picked settings, the prompt; the agent's message text is the answer.
pub(crate) fn converse(
  rx: &Receiver<String>,
  w: &mut impl Write,
  cwd: &str,
  prompt: &str,
  config: &BTreeMap<String, String>,
  deadline: Instant,
  decide: &mut dyn FnMut(&Value) -> Value,
) -> Result<AgentAnswer, String> {
  let session = open_session(rx, w, cwd, deadline)?;
  let sid = session.get("sessionId").cloned().ok_or("it made no session.")?;
  let mut config_options = apply_config(
    rx,
    w,
    &sid,
    session.get("configOptions").cloned().unwrap_or(Value::Null),
    config,
    deadline,
  )?;
  send(
    w,
    &json!({"jsonrpc": "2.0", "id": 3, "method": "session/prompt", "params": {
      "sessionId": sid,
      "prompt": [{"type": "text", "text": prompt}]
    }}),
  )?;
  let mut text = String::new();
  let done = wait_for(rx, w, 3, deadline, &mut |u: &Value| match u.get("sessionUpdate").and_then(Value::as_str) {
    Some("agent_message_chunk") => {
      if let Some(t) = u.get("content").filter(|c| c.get("type").and_then(Value::as_str) == Some("text")).and_then(|c| c.get("text")).and_then(Value::as_str) {
        text.push_str(t);
      }
    }
    // The agent changed a setting itself (a model it fell back to, say).
    Some("config_option_update") => {
      if let Some(now) = u.get("configOptions") {
        config_options = now.clone();
      }
    }
    _ => {}
  }, decide)?;
  let stop_reason = done.get("stopReason").and_then(Value::as_str).unwrap_or("end_turn").to_string();
  Ok(AgentAnswer { text, stop_reason, used: used_of(&config_options) })
}

#[cfg(test)]
mod tests {
  use super::*;

  fn agent_says(lines: &[Value]) -> (mpsc::Sender<String>, Receiver<String>) {
    let (tx, rx) = mpsc::channel();
    for l in lines {
      tx.send(l.to_string()).unwrap();
    }
    (tx, rx)
  }

  fn sent(w: &[u8]) -> Vec<Value> {
    String::from_utf8_lossy(w).lines().map(|l| serde_json::from_str(l).unwrap()).collect()
  }

  #[test]
  fn answers_with_the_agents_text_and_refuses_its_permission_requests() {
    let (_tx, rx) = agent_says(&[
      json!({"jsonrpc": "2.0", "id": 1, "result": {"protocolVersion": 1, "agentCapabilities": {}, "authMethods": []}}),
      json!({"jsonrpc": "2.0", "id": 2, "result": {"sessionId": "s1"}}),
      json!({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "s1", "update": {"sessionUpdate": "agent_thought_chunk", "content": {"type": "text", "text": "hmm"}}}}),
      json!({"jsonrpc": "2.0", "id": 7, "method": "session/request_permission", "params": {"sessionId": "s1", "toolCall": {}, "options": [
        {"optionId": "yes", "name": "Allow", "kind": "allow_once"}, {"optionId": "no", "name": "Reject", "kind": "reject_once"}]}}),
      json!({"jsonrpc": "2.0", "id": 8, "method": "fs/read_text_file", "params": {}}),
      json!({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "s1", "update": {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "```json\n{\"spell\": "}}}}),
      "not json from a chatty agent".into(),
      json!({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "s1", "update": {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "[]}\n```"}}}}),
      json!({"jsonrpc": "2.0", "id": 3, "result": {"stopReason": "end_turn"}}),
    ]);
    let mut w = Vec::new();
    let got = converse(&rx, &mut w, "/work", "Convert this.", &BTreeMap::new(), Instant::now() + Duration::from_secs(5), &mut refuse).unwrap();
    assert_eq!(got, AgentAnswer { text: "```json\n{\"spell\": []}\n```".into(), stop_reason: "end_turn".into(), used: None });

    let out = sent(&w);
    assert_eq!(out[0]["method"], "initialize");
    assert_eq!(out[1]["params"], json!({"cwd": "/work", "mcpServers": []}));
    assert_eq!(out[2]["params"]["sessionId"], "s1");
    assert_eq!(out[2]["params"]["prompt"], json!([{"type": "text", "text": "Convert this."}]));
    let permission = out.iter().find(|m| m["id"] == 7).unwrap();
    assert_eq!(permission["result"]["outcome"], json!({"outcome": "selected", "optionId": "no"}));
    assert_eq!(out.iter().find(|m| m["id"] == 8).unwrap()["error"]["code"], -32601);
  }

  /// The window picks an answer to each request it is asked about, in turn.
  fn window_picks(picks: Vec<Option<&'static str>>) -> std::thread::JoinHandle<()> {
    std::thread::spawn(move || {
      for pick in picks {
        let id = loop {
          if let Some(id) = waiting_permissions().lock().unwrap().keys().next().cloned() {
            break id;
          }
          std::thread::sleep(Duration::from_millis(5));
        };
        permission_reply(id, pick.map(str::to_string)).unwrap();
      }
    })
  }

  // One test: the waiting requests are process-wide.
  #[test]
  fn a_confirmed_request_takes_the_windows_pick_and_refuses_anything_else() {
    let ask = |id: u64| {
      json!({"jsonrpc": "2.0", "id": id, "method": "session/request_permission", "params": {"sessionId": "s1",
        "toolCall": {"title": "Fetch https://example.com/guide.md", "kind": "fetch"}, "options": [
        {"optionId": "yes", "name": "Allow", "kind": "allow_once"}, {"optionId": "no", "name": "Reject", "kind": "reject_once"}]}})
    };
    let (_tx, rx) = agent_says(&[
      json!({"jsonrpc": "2.0", "id": 1, "result": {"protocolVersion": 1}}),
      json!({"jsonrpc": "2.0", "id": 2, "result": {"sessionId": "s1"}}),
      ask(7),
      ask(8),
      ask(9),
      json!({"jsonrpc": "2.0", "id": 3, "result": {"stopReason": "end_turn"}}),
    ]);
    // Allowed; an option the agent never offered; refused by the creator.
    let window = window_picks(vec![Some("yes"), Some("always"), None]);
    let deadline = Instant::now() + Duration::from_secs(5);
    let mut w = Vec::new();
    converse(&rx, &mut w, "/w", "p", &BTreeMap::new(), deadline, &mut |p: &Value| ask_window("Claude", p, deadline)).unwrap();
    window.join().unwrap();
    let out = sent(&w);
    let picked = |id: u64| out.iter().find(|m| m["id"] == id).unwrap()["result"]["outcome"].clone();
    assert_eq!(picked(7), json!({"outcome": "selected", "optionId": "yes"}));
    assert_eq!(picked(8), json!({"outcome": "selected", "optionId": "no"}));
    assert_eq!(picked(9), json!({"outcome": "selected", "optionId": "no"}));
  }

  #[test]
  fn says_to_sign_in_when_the_agent_needs_it() {
    let (_tx, rx) = agent_says(&[
      json!({"jsonrpc": "2.0", "id": 1, "result": {"protocolVersion": 1}}),
      json!({"jsonrpc": "2.0", "id": 2, "error": {"code": -32000, "message": "Authentication required"}}),
    ]);
    let err = converse(&rx, &mut Vec::new(), "/w", "p", &BTreeMap::new(), Instant::now() + Duration::from_secs(5), &mut refuse).unwrap_err();
    assert!(err.contains("sign in"), "{err}");
  }

  #[test]
  fn gives_up_when_the_agent_stops_or_takes_too_long() {
    let (tx, rx) = agent_says(&[json!({"jsonrpc": "2.0", "id": 1, "result": {}})]);
    let err = converse(&rx, &mut Vec::new(), "/w", "p", &BTreeMap::new(), Instant::now() + Duration::from_millis(50), &mut refuse).unwrap_err();
    assert!(err.contains("too long"), "{err}");
    drop(tx);
    let err = converse(&rx, &mut Vec::new(), "/w", "p", &BTreeMap::new(), Instant::now() + Duration::from_secs(5), &mut refuse).unwrap_err();
    assert!(err.contains("stopped"), "{err}");
  }

  /// A Claude-style session with a model list (flat) and a thinking level (grouped), as the agent reports them.
  fn config_options(model: &str, thinking: &str) -> Value {
    json!([
      {"id": "mode", "name": "Mode", "category": "mode", "type": "select", "currentValue": "default",
        "options": [{"value": "default", "name": "Default"}, {"value": "bypassPermissions", "name": "Bypass"}]},
      {"id": "model", "name": "Model", "category": "model", "type": "select", "currentValue": model,
        "options": [{"value": "opus", "name": "Opus"}, {"value": "sonnet", "name": "Sonnet"}]},
      {"id": "effort", "name": "Thinking", "category": "thought_level", "type": "select", "currentValue": thinking,
        "options": [{"group": "levels", "name": "Levels", "options": [{"value": "low", "name": "Low"}, {"value": "high", "name": "High"}]}]}
    ])
  }

  #[test]
  fn sets_the_picked_model_and_thinking_and_says_what_the_session_ran_with() {
    let (_tx, rx) = agent_says(&[
      json!({"jsonrpc": "2.0", "id": 1, "result": {"protocolVersion": 1}}),
      json!({"jsonrpc": "2.0", "id": 2, "result": {"sessionId": "s1", "configOptions": config_options("sonnet", "low")}}),
      json!({"jsonrpc": "2.0", "id": 10, "result": {"configOptions": config_options("opus", "low")}}),
      json!({"jsonrpc": "2.0", "id": 11, "result": {"configOptions": config_options("opus", "high")}}),
      json!({"jsonrpc": "2.0", "method": "session/update", "params": {"sessionId": "s1", "update": {"sessionUpdate": "agent_message_chunk", "content": {"type": "text", "text": "ok"}}}}),
      json!({"jsonrpc": "2.0", "id": 3, "result": {"stopReason": "end_turn"}}),
    ]);
    let mut w = Vec::new();
    // A mode is never set from here, even if a saved file asks for one.
    let config: BTreeMap<String, String> =
      [("model", "opus"), ("thought_level", "high"), ("mode", "bypassPermissions")].into_iter().map(|(k, v)| (k.into(), v.into())).collect();
    let got = converse(&rx, &mut w, "/w", "p", &config, Instant::now() + Duration::from_secs(5), &mut refuse).unwrap();
    assert_eq!(got.used, Some(UsedSettings { model: Some("Opus".into()), thinking: Some("High".into()) }));
    let sets: Vec<Value> = sent(&w).into_iter().filter(|m| m["method"] == "session/set_config_option").collect();
    assert_eq!(sets.len(), 2);
    assert_eq!(sets[0]["params"], json!({"sessionId": "s1", "configId": "model", "value": "opus"}));
    assert_eq!(sets[1]["params"], json!({"sessionId": "s1", "configId": "effort", "value": "high"}));
  }

  #[test]
  fn leaves_a_setting_the_agent_no_longer_offers_and_one_already_set() {
    let (_tx, rx) = agent_says(&[
      json!({"jsonrpc": "2.0", "id": 1, "result": {"protocolVersion": 1}}),
      json!({"jsonrpc": "2.0", "id": 2, "result": {"sessionId": "s1", "configOptions": config_options("opus", "low")}}),
      json!({"jsonrpc": "2.0", "id": 3, "result": {"stopReason": "end_turn"}}),
    ]);
    let mut w = Vec::new();
    let config: BTreeMap<String, String> =
      [("model", "opus"), ("thought_level", "gone")].into_iter().map(|(k, v)| (k.into(), v.into())).collect();
    let got = converse(&rx, &mut w, "/w", "p", &config, Instant::now() + Duration::from_secs(5), &mut refuse).unwrap();
    assert!(sent(&w).iter().all(|m| m["method"] != "session/set_config_option"));
    assert_eq!(got.used, Some(UsedSettings { model: Some("Opus".into()), thinking: Some("Low".into()) }));
  }

  #[test]
  fn an_agent_without_settings_runs_as_it_is_and_reports_none() {
    let (_tx, rx) = agent_says(&[
      json!({"jsonrpc": "2.0", "id": 1, "result": {"protocolVersion": 1}}),
      json!({"jsonrpc": "2.0", "id": 2, "result": {"sessionId": "s1"}}),
      json!({"jsonrpc": "2.0", "id": 3, "result": {"stopReason": "end_turn"}}),
    ]);
    let config: BTreeMap<String, String> = [("model".to_string(), "opus".to_string())].into_iter().collect();
    let got = converse(&rx, &mut Vec::new(), "/w", "p", &config, Instant::now() + Duration::from_secs(5), &mut refuse).unwrap();
    assert_eq!(got.used, None);
    assert!(!serde_json::to_string(&got).unwrap().contains("used"));
  }

  #[test]
  fn lists_the_model_and_thinking_settings_with_grouped_choices_flattened() {
    let (_tx, rx) = agent_says(&[
      json!({"jsonrpc": "2.0", "id": 1, "result": {"protocolVersion": 1}}),
      json!({"jsonrpc": "2.0", "id": 2, "result": {"sessionId": "s1", "configOptions": config_options("sonnet", "high")}}),
    ]);
    let got = session_options(&rx, &mut Vec::new(), "/w", Instant::now() + Duration::from_secs(5)).unwrap();
    assert_eq!(got.iter().map(|o| o.category.as_str()).collect::<Vec<_>>(), ["model", "thought_level"]);
    assert_eq!(got[0].current, "sonnet");
    assert_eq!(got[1].name, "Thinking");
    assert_eq!(got[1].choices.iter().map(|c| c.name.as_str()).collect::<Vec<_>>(), ["Low", "High"]);
  }

  #[test]
  fn starts_a_registry_agent_with_npx_and_a_custom_one_as_typed() {
    let (c, name) = command_for(&AgentSetting { id: "gemini".into(), command: String::new(), config: BTreeMap::new() }).unwrap();
    assert_eq!(name, "Gemini CLI");
    let line: Vec<String> = c.get_args().map(|a| a.to_string_lossy().into_owned()).collect();
    assert_eq!(line.last().unwrap(), "npx -y @google/gemini-cli --acp");
    let (c, _) = command_for(&AgentSetting { id: "custom".into(), command: " my-agent --acp ".into(), config: BTreeMap::new() }).unwrap();
    assert_eq!(c.get_args().last().unwrap().to_string_lossy(), "my-agent --acp");
    assert!(command_for(&AgentSetting { id: "custom".into(), command: " ".into(), config: BTreeMap::new() }).is_err());
    assert!(command_for(&AgentSetting { id: "nope".into(), command: String::new(), config: BTreeMap::new() }).is_err());
  }
}
