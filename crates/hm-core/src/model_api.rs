//! The backup to the creator's own agent (acp_agent.rs): one model request
//! sent to an OpenAI-compatible endpoint the creator enters (base URL, model,
//! how many at once), as notes-app does, so any provider that speaks it
//! works: OpenAI, Anthropic, Gemini, OpenRouter, or a local LM Studio or
//! Ollama.
//!
//! The request goes out through the system's curl, as the update check's do.
//! The key is read from the environment or the data folder's `.env` (which
//! the creator writes, never the app), and reaches curl on its stdin, so it is
//! never on disk or on a command line.

use crate::acp_agent::{AgentAnswer, Ask, Image};
use crate::agent_runs::{Held, Progress, Run};
use crate::app_update::{split_status, system_tool};
use crate::config::{load_dotenv_vars, resolve_paths};
use serde_json::{json, Value};
use std::io::Write;
use std::path::Path;
use std::process::Stdio;
use std::sync::Arc;

/// A whole class in one request can take a model a while.
const MAX_SECONDS: &str = "1800";

/// Where the endpoint is and which model to ask; from the intake settings' `"agent"` when its id is `api`.
#[derive(Debug, Clone, PartialEq)]
pub struct ApiSetting {
  pub base_url: String,
  pub model: String,
}

impl ApiSetting {
  pub fn from_saved(agent: &Value) -> Result<Self, String> {
    let field = |k: &str| agent.get(k).and_then(Value::as_str).map(str::trim).unwrap_or("").to_string();
    let (base_url, model) = (field("baseUrl"), field("model"));
    if base_url.is_empty() || model.is_empty() {
      return Err("Enter the API's base URL and the model to ask.".into());
    }
    Ok(Self { base_url, model })
  }
}

/// What was said so far, for a follow-up: an API remembers nothing between requests.
#[derive(Default)]
pub struct Chat {
  api: Option<ApiSetting>,
  messages: Vec<Value>,
}

fn user_message(text: &str, images: &[Image]) -> Value {
  if images.is_empty() {
    return json!({"role": "user", "content": text});
  }
  let mut parts = vec![json!({"type": "text", "text": text})];
  parts.extend(images.iter().map(|i| {
    json!({"type": "image_url", "image_url": {"url": format!("data:{};base64,{}", i.mime_type, i.data)}})
  }));
  json!({"role": "user", "content": parts})
}

fn host(base_url: &str) -> String {
  url::Url::parse(base_url).ok().and_then(|u| u.host_str().map(str::to_lowercase)).unwrap_or_default()
}

fn is_local(base_url: &str) -> bool {
  matches!(host(base_url).as_str(), "localhost" | "127.0.0.1" | "0.0.0.0" | "[::1]" | "::1")
}

/// The provider's own key variable, by the endpoint's host.
const PROVIDER_KEYS: &[(&str, &str)] = &[
  ("anthropic.com", "ANTHROPIC_API_KEY"),
  ("openai.com", "OPENAI_API_KEY"),
  ("googleapis.com", "GEMINI_API_KEY"),
  ("openrouter.ai", "OPENROUTER_API_KEY"),
];

/// `HBM_API_KEY`, else the provider's own variable. A cloud key never goes to a local server.
fn api_key(base_url: &str, var: impl Fn(&str) -> Option<String>) -> Option<String> {
  let set = |name: &str| var(name).map(|v| v.trim().to_string()).filter(|v| !v.is_empty());
  if let Some(k) = set("HBM_API_KEY") {
    return Some(k);
  }
  if is_local(base_url) {
    return None;
  }
  let host = host(base_url);
  PROVIDER_KEYS
    .iter()
    .find(|(domain, _)| host == *domain || host.ends_with(&format!(".{domain}")))
    .and_then(|(_, name)| set(name))
}

/// A value in curl's config syntax.
fn quoted(s: &str) -> String {
  let mut out = String::from("\"");
  for c in s.chars() {
    match c {
      '\\' => out.push_str("\\\\"),
      '"' => out.push_str("\\\""),
      '\n' => out.push_str("\\n"),
      '\r' => out.push_str("\\r"),
      '\t' => out.push_str("\\t"),
      c => out.push(c),
    }
  }
  out.push('"');
  out
}

/// What curl reads on its stdin: where to post, the headers (the key among them) and the body's file.
fn curl_config(url: &str, base_url: &str, key: Option<&str>, body: &Path) -> String {
  let mut lines = vec![format!("url = {}", quoted(url)), format!("header = {}", quoted("Content-Type: application/json"))];
  if let Some(k) = key {
    lines.push(format!("header = {}", quoted(&format!("Authorization: Bearer {k}"))));
    if host(base_url).ends_with("anthropic.com") {
      lines.push(format!("header = {}", quoted(&format!("x-api-key: {k}"))));
      lines.push(format!("header = {}", quoted("anthropic-version: 2023-06-01")));
    }
  }
  lines.push(format!("data-binary = {}", quoted(&format!("@{}", body.display()))));
  lines.join("\n") + "\n"
}

/// The reply's text and its finish reason in ACP's words, so both routes read the same.
fn read_reply(body: &[u8]) -> Result<AgentAnswer, String> {
  let v: Value = serde_json::from_slice(body).map_err(|_| "it sent back something that isn't JSON.".to_string())?;
  let choice = v.get("choices").and_then(|c| c.get(0)).ok_or("its answer had no choices.")?;
  let content = &choice["message"]["content"];
  let text = match content {
    Value::String(s) => s.clone(),
    // Some providers send the content in parts.
    Value::Array(parts) => parts.iter().filter_map(|p| p.get("text").and_then(Value::as_str)).collect(),
    _ => String::new(),
  };
  let stop_reason = match choice.get("finish_reason").and_then(Value::as_str).unwrap_or("stop") {
    "stop" | "end_turn" | "stop_sequence" => "end_turn",
    "length" | "max_tokens" => "max_tokens",
    "content_filter" | "refusal" => "refusal",
    other => other,
  };
  Ok(AgentAnswer { text, stop_reason: stop_reason.to_string(), used: None })
}

/// Ask the endpoint once, with this key; `work` holds the request's body while it's sent.
/// Stopping the `run` ends the request.
pub(crate) fn ask(api: &ApiSetting, key: Option<&str>, work: &Path, messages: &[Value], run: Option<&Run>) -> Result<AgentAnswer, String> {
  let url = format!("{}/chat/completions", api.base_url.trim_end_matches('/'));
  if key.is_none() && !is_local(&api.base_url) {
    return Err(format!(
      "No API key for {url}. Set HBM_API_KEY (or the provider's own, such as OPENAI_API_KEY) in your environment or in the data folder's .env."
    ));
  }
  let body = work.join(format!("api-{}.json", uuid::Uuid::new_v4()));
  let payload = json!({"model": api.model, "messages": messages});
  std::fs::write(&body, payload.to_string()).map_err(|e| format!("Couldn't write {}: {e}", body.display()))?;
  let out = (|| {
    let mut child = crate::process::cmd(system_tool("curl.exe"))
      .args(["-sS", "--proto", "=http,https", "-A", "5e-homebrew-manager", "--max-time", MAX_SECONDS, "-w", "\n%{http_code}", "--config", "-"])
      .stdin(Stdio::piped())
      .stdout(Stdio::piped())
      .stderr(Stdio::piped())
      .spawn()
      .map_err(|e| format!("Couldn't run curl: {e}"))?;
    let config = curl_config(&url, &api.base_url, key, &body);
    if let Some(run) = run {
      run.set_pid(child.id());
      // Stopped before there was a program to end.
      if run.stopped() {
        let _ = child.kill();
      }
    }
    child.stdin.take().ok_or("no stdin")?.write_all(config.as_bytes()).map_err(|e| e.to_string())?;
    child.wait_with_output().map_err(|e| e.to_string())
  })();
  if let Some(run) = run {
    run.set_pid(0);
  }
  let _ = std::fs::remove_file(&body);
  let out = out?;
  if !out.status.success() {
    return Err(format!("Couldn't reach {url}: {}", String::from_utf8_lossy(&out.stderr).trim()));
  }
  match split_status(&out.stdout) {
    (body, 200..=299) => read_reply(body).map_err(|e| format!("{url}: {e}")),
    (body, code) => {
      let preview: String = String::from_utf8_lossy(body).chars().take(600).collect();
      Err(format!("{url} answered HTTP {code}: {}", preview.trim()))
    }
  }
}

/// Answer one request with the saved endpoint; the key from the environment, else the data folder's `.env`.
pub async fn answer(api: ApiSetting, work: std::path::PathBuf, req: Ask, run: Option<Arc<Run>>) -> Result<AgentAnswer, String> {
  let dotenv = load_dotenv_vars(&resolve_paths().data_dir);
  let key = api_key(&api.base_url, |name| std::env::var(name).ok().or_else(|| dotenv.get(name).cloned()));
  let mut messages = match run.as_ref().and_then(|r| r.take()) {
    Some(Held::Api(chat)) if chat.api.as_ref() == Some(&api) => chat.messages,
    _ => Vec::new(),
  };
  messages.push(match &req.follow_up {
    Some(text) if !messages.is_empty() => user_message(text, &[]),
    _ => user_message(&req.prompt, &req.images),
  });
  Progress::new(run.as_ref()).starting();
  tokio::task::spawn_blocking(move || {
    let got = ask(&api, key.as_deref(), &work, &messages, run.as_deref())?;
    if let (Some(run), true, "end_turn") = (&run, req.keep, got.stop_reason.as_str()) {
      messages.push(json!({"role": "assistant", "content": got.text}));
      run.hold(Held::Api(Chat { api: Some(api), messages }));
    }
    Ok(got)
  })
  .await
  .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
  use super::*;
  use std::collections::HashMap;

  fn vars(pairs: &[(&str, &str)]) -> impl Fn(&str) -> Option<String> {
    let map: HashMap<String, String> = pairs.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
    move |name| map.get(name).cloned()
  }

  #[test]
  fn a_key_goes_only_to_its_own_provider_and_never_a_cloud_key_to_a_local_server() {
    let env = vars(&[("OPENAI_API_KEY", "sk-o"), ("ANTHROPIC_API_KEY", "sk-a")]);
    assert_eq!(api_key("https://api.openai.com/v1", &env), Some("sk-o".into()));
    assert_eq!(api_key("https://api.anthropic.com/v1/", &env), Some("sk-a".into()));
    assert_eq!(api_key("http://localhost:1234/v1", &env), None);
    assert_eq!(api_key("https://example.com/v1", &env), None);
    // A look-alike host isn't the provider.
    assert_eq!(api_key("https://openai.com.example.net/v1", &env), None);
    // The app's own variable is for whatever endpoint the creator entered.
    let own = vars(&[("HBM_API_KEY", " sk-h "), ("OPENAI_API_KEY", "sk-o")]);
    assert_eq!(api_key("https://api.openai.com/v1", &own), Some("sk-h".into()));
    assert_eq!(api_key("http://127.0.0.1:11434/v1", &own), Some("sk-h".into()));
  }

  #[test]
  fn reads_the_text_and_the_finish_reason_in_acps_words() {
    let reply = |finish: &str, content: Value| {
      read_reply(json!({"choices": [{"message": {"content": content}, "finish_reason": finish}]}).to_string().as_bytes()).unwrap()
    };
    assert_eq!(reply("stop", json!("```json\n{}\n```")), AgentAnswer { text: "```json\n{}\n```".into(), stop_reason: "end_turn".into(), used: None });
    assert_eq!(reply("length", json!("```json\n{")).stop_reason, "max_tokens");
    assert_eq!(reply("content_filter", json!(null)).stop_reason, "refusal");
    assert_eq!(reply("stop", json!([{"type": "text", "text": "a"}, {"type": "text", "text": "b"}])).text, "ab");
    assert!(read_reply(b"<html>").is_err());
  }

  #[test]
  fn a_picture_goes_beside_the_text() {
    let picture = Image { mime_type: "image/png".into(), data: "AAAA".into() };
    let sent = user_message("Read this.", &[picture]);
    assert_eq!(sent["content"][0]["text"], "Read this.");
    assert_eq!(sent["content"][1]["image_url"]["url"], "data:image/png;base64,AAAA");
  }

  /// A real round trip through the system's curl, against a stand-in server on this machine.
  #[tokio::test(flavor = "multi_thread")]
  async fn posts_the_prompt_with_the_key_through_curl() {
    use axum::{http::HeaderMap, routing::post, Json, Router};
    let seen = std::sync::Arc::new(std::sync::Mutex::new(None::<(String, Value)>));
    let keep = seen.clone();
    let app = Router::new().route(
      "/v1/chat/completions",
      post(move |headers: HeaderMap, Json(body): Json<Value>| {
        let keep = keep.clone();
        async move {
          let auth = headers.get("authorization").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
          *keep.lock().unwrap() = Some((auth, body));
          Json(json!({"choices": [{"message": {"role": "assistant", "content": "```json\n{\"ok\": true}\n```"}, "finish_reason": "stop"}]}))
        }
      }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = format!("http://127.0.0.1:{}/v1", listener.local_addr().unwrap().port());
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });

    let work = std::env::temp_dir().join(format!("hm-api-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&work).unwrap();
    let api = ApiSetting { base_url: base, model: "local-model".into() };
    let prompt = "Convert \"this\" \\ that.\nLine two.".to_string();
    let (a, w, m) = (api.clone(), work.clone(), [user_message(&prompt, &[])]);
    let got = tokio::task::spawn_blocking(move || ask(&a, Some("sk-\"test\""), &w, &m, None)).await.unwrap().unwrap();
    assert_eq!(got, AgentAnswer { text: "```json\n{\"ok\": true}\n```".into(), stop_reason: "end_turn".into(), used: None });

    let (auth, body) = seen.lock().unwrap().clone().unwrap();
    assert_eq!(auth, "Bearer sk-\"test\"");
    assert_eq!(body, json!({"model": "local-model", "messages": [{"role": "user", "content": prompt}]}));
    // The body's file is gone once it's sent.
    assert_eq!(std::fs::read_dir(&work).unwrap().count(), 0);
    let _ = std::fs::remove_dir_all(&work);
  }
}
