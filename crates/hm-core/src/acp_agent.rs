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
//! The agent gets no file system or terminal from us and every permission it
//! asks for is refused: a request holds all it needs, and the answer is the
//! text the agent writes back.

use crate::config::resolve_paths;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::mpsc::{self, Receiver, RecvTimeoutError};
use std::sync::{Arc, Mutex};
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
}

#[derive(Serialize, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AgentAnswer {
  /// Everything the agent wrote back, in order.
  pub text: String,
  /// ACP's stop reason: `end_turn`, `max_tokens`, `max_turn_requests`, `refusal` or `cancelled`.
  pub stop_reason: String,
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

/// Answer `prompt` with the saved agent, or the saved API.
pub async fn answer(prompt: String) -> Result<AgentAnswer, String> {
  let (agent, saved) = saved_agent()?;
  // An empty folder of its own: the agent has nothing to look at but the request.
  let cwd = intake_dir().join("agent-work");
  std::fs::create_dir_all(&cwd).map_err(|e| format!("Couldn't make {}: {e}", cwd.display()))?;
  if agent.id == "api" {
    return crate::model_api::answer(crate::model_api::ApiSetting::from_saved(&saved)?, cwd, prompt).await;
  }
  tokio::task::spawn_blocking(move || run(&agent, cwd, &prompt))
    .await
    .map_err(|e| e.to_string())?
}

fn run(agent: &AgentSetting, cwd: PathBuf, prompt: &str) -> Result<AgentAnswer, String> {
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

  let out = converse(&rx, &mut stdin, &cwd.to_string_lossy(), prompt, Instant::now() + TIMEOUT);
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
          json!({"jsonrpc": "2.0", "id": mid, "result": refuse(&msg["params"])})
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

/// One request, start to end: initialize, a new session, the prompt; the agent's message text is the answer.
pub(crate) fn converse(
  rx: &Receiver<String>,
  w: &mut impl Write,
  cwd: &str,
  prompt: &str,
  deadline: Instant,
) -> Result<AgentAnswer, String> {
  let mut ignore = |_: &Value| {};
  send(
    w,
    &json!({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
      "protocolVersion": 1,
      "clientCapabilities": {},
      "clientInfo": {"name": "homebrew-manager", "title": "5e Homebrew Manager", "version": env!("CARGO_PKG_VERSION")}
    }}),
  )?;
  wait_for(rx, w, 1, deadline, &mut ignore)?;
  send(w, &json!({"jsonrpc": "2.0", "id": 2, "method": "session/new", "params": {"cwd": cwd, "mcpServers": []}}))?;
  let session = wait_for(rx, w, 2, deadline, &mut ignore)?;
  let sid = session.get("sessionId").cloned().ok_or("it made no session.")?;
  send(
    w,
    &json!({"jsonrpc": "2.0", "id": 3, "method": "session/prompt", "params": {
      "sessionId": sid,
      "prompt": [{"type": "text", "text": prompt}]
    }}),
  )?;
  let mut text = String::new();
  let done = wait_for(rx, w, 3, deadline, &mut |u: &Value| {
    if u.get("sessionUpdate").and_then(Value::as_str) == Some("agent_message_chunk") {
      if let Some(t) = u.get("content").filter(|c| c.get("type").and_then(Value::as_str) == Some("text")).and_then(|c| c.get("text")).and_then(Value::as_str) {
        text.push_str(t);
      }
    }
  })?;
  let stop_reason = done.get("stopReason").and_then(Value::as_str).unwrap_or("end_turn").to_string();
  Ok(AgentAnswer { text, stop_reason })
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
    let got = converse(&rx, &mut w, "/work", "Convert this.", Instant::now() + Duration::from_secs(5)).unwrap();
    assert_eq!(got, AgentAnswer { text: "```json\n{\"spell\": []}\n```".into(), stop_reason: "end_turn".into() });

    let out = sent(&w);
    assert_eq!(out[0]["method"], "initialize");
    assert_eq!(out[1]["params"], json!({"cwd": "/work", "mcpServers": []}));
    assert_eq!(out[2]["params"]["sessionId"], "s1");
    assert_eq!(out[2]["params"]["prompt"], json!([{"type": "text", "text": "Convert this."}]));
    let permission = out.iter().find(|m| m["id"] == 7).unwrap();
    assert_eq!(permission["result"]["outcome"], json!({"outcome": "selected", "optionId": "no"}));
    assert_eq!(out.iter().find(|m| m["id"] == 8).unwrap()["error"]["code"], -32601);
  }

  #[test]
  fn says_to_sign_in_when_the_agent_needs_it() {
    let (_tx, rx) = agent_says(&[
      json!({"jsonrpc": "2.0", "id": 1, "result": {"protocolVersion": 1}}),
      json!({"jsonrpc": "2.0", "id": 2, "error": {"code": -32000, "message": "Authentication required"}}),
    ]);
    let err = converse(&rx, &mut Vec::new(), "/w", "p", Instant::now() + Duration::from_secs(5)).unwrap_err();
    assert!(err.contains("sign in"), "{err}");
  }

  #[test]
  fn gives_up_when_the_agent_stops_or_takes_too_long() {
    let (tx, rx) = agent_says(&[json!({"jsonrpc": "2.0", "id": 1, "result": {}})]);
    let err = converse(&rx, &mut Vec::new(), "/w", "p", Instant::now() + Duration::from_millis(50)).unwrap_err();
    assert!(err.contains("too long"), "{err}");
    drop(tx);
    let err = converse(&rx, &mut Vec::new(), "/w", "p", Instant::now() + Duration::from_secs(5)).unwrap_err();
    assert!(err.contains("stopped"), "{err}");
  }

  #[test]
  fn starts_a_registry_agent_with_npx_and_a_custom_one_as_typed() {
    let (c, name) = command_for(&AgentSetting { id: "gemini".into(), command: String::new() }).unwrap();
    assert_eq!(name, "Gemini CLI");
    let line: Vec<String> = c.get_args().map(|a| a.to_string_lossy().into_owned()).collect();
    assert_eq!(line.last().unwrap(), "npx -y @google/gemini-cli --acp");
    let (c, _) = command_for(&AgentSetting { id: "custom".into(), command: " my-agent --acp ".into() }).unwrap();
    assert_eq!(c.get_args().last().unwrap().to_string_lossy(), "my-agent --acp");
    assert!(command_for(&AgentSetting { id: "custom".into(), command: " ".into() }).is_err());
    assert!(command_for(&AgentSetting { id: "nope".into(), command: String::new() }).is_err());
  }
}
