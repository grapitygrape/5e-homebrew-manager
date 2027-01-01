//! A creator-watched agent run (Fix issues, the Homebrew wizard): named by the
//! window, so it can be stopped, say what it is doing, and be asked a
//! follow-up. The window makes the id; a request without one (Build New
//! Source's batches) still answers, only silently.
//!
//! After a turn that asked to be kept, the session is held here for the next
//! one, until the window ends the run or it sits unused for `IDLE`.

use crate::runtime::emit_event;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

/// How long a finished run's session waits for a follow-up.
const IDLE: Duration = Duration::from_secs(15 * 60);
/// The answer's text goes to the window in pieces no closer together than this.
const TEXT_EVERY: Duration = Duration::from_millis(150);

/// The event a run's progress goes to the window on.
pub const PROGRESS_EVENT: &str = "agent-progress";

/// What a kept run needs to go on: the agent's open session, or an API's messages so far.
pub enum Held {
  Acp(Box<crate::acp_agent::Session>),
  Api(crate::model_api::Chat),
}

pub struct Run {
  id: String,
  stopped: AtomicBool,
  /// A program to end at once on Stop (an API's curl; an agent is told first).
  pid: AtomicU32,
  held: Mutex<Option<Held>>,
  /// Counts holds, so an idle timer only drops the one it was set for.
  holds: AtomicU64,
}

fn runs() -> &'static Mutex<HashMap<String, Arc<Run>>> {
  static RUNS: OnceLock<Mutex<HashMap<String, Arc<Run>>>> = OnceLock::new();
  RUNS.get_or_init(|| Mutex::new(HashMap::new()))
}

/// The run's next turn: a new run, or the one held under this id.
pub fn begin(id: &str) -> Arc<Run> {
  let mut all = runs().lock().unwrap_or_else(|e| e.into_inner());
  let run = all.entry(id.to_string()).or_insert_with(|| {
    Arc::new(Run {
      id: id.to_string(),
      stopped: AtomicBool::new(false),
      pid: AtomicU32::new(0),
      held: Mutex::new(None),
      holds: AtomicU64::new(0),
    })
  });
  run.stopped.store(false, Ordering::SeqCst);
  run.clone()
}

/// Stop the turn under way. False when there is none by this id.
pub fn stop(id: &str) -> bool {
  let run = runs().lock().unwrap_or_else(|e| e.into_inner()).get(id).cloned();
  let Some(run) = run else { return false };
  run.stopped.store(true, Ordering::SeqCst);
  let pid = run.pid.swap(0, Ordering::SeqCst);
  if pid != 0 {
    crate::process::kill_tree(pid);
  }
  true
}

/// The window is done with the run: stop what it's doing and close its session.
pub fn end(id: &str) {
  stop(id);
  let run = runs().lock().unwrap_or_else(|e| e.into_inner()).remove(id);
  // Dropped after the lock: closing a session waits for its program.
  if let Some(run) = run {
    drop(run.take());
  }
}

impl Run {
  pub fn stopped(&self) -> bool {
    self.stopped.load(Ordering::SeqCst)
  }

  /// The program Stop ends; 0 once it's done.
  pub fn set_pid(&self, pid: u32) {
    self.pid.store(pid, Ordering::SeqCst);
  }

  pub fn take(&self) -> Option<Held> {
    self.held.lock().unwrap_or_else(|e| e.into_inner()).take()
  }

  /// Keep what the next turn needs, for `IDLE` at most.
  pub fn hold(self: &Arc<Self>, held: Held) {
    // Hold the runs lock across the check + store so `end()` can't race and leave an orphaned process.
    let turn = {
      let all = runs().lock().unwrap_or_else(|e| e.into_inner());
      if !all.contains_key(&self.id) || self.stopped() {
        return;
      }
      *self.held.lock().unwrap_or_else(|e| e.into_inner()) = Some(held);
      self.holds.fetch_add(1, Ordering::SeqCst) + 1
    };
    let run = Arc::downgrade(self);
    let expire = move || {
      if let Some(run) = run.upgrade() {
        if run.holds.load(Ordering::SeqCst) == turn {
          let stale = run.take();
          // Also remove from the map if nothing replaced it so `RUNS` doesn't leak.
          run.finish();
          drop(stale);
        }
      }
    };
    // Prefer a Tokio timer over spawning a sleeping OS thread when inside a runtime.
    if let Ok(handle) = tokio::runtime::Handle::try_current() {
      handle.spawn(async move {
        tokio::time::sleep(IDLE).await;
        let _ = tokio::task::spawn_blocking(expire).await;
      });
    } else {
      std::thread::spawn(move || {
        std::thread::sleep(IDLE);
        expire();
      });
    }
  }

  /// Forget a run that keeps nothing.
  pub fn finish(&self) {
    // Acquire `runs` before `held` (matching `hold` and `end`) to keep lock ordering consistent.
    let mut all = runs().lock().unwrap_or_else(|e| e.into_inner());
    if self.held.lock().unwrap_or_else(|e| e.into_inner()).is_none() {
      all.remove(&self.id);
    }
  }
}

/// Tells the window what a run is doing, from the agent's own updates.
pub struct Progress {
  run: Option<String>,
  kind: &'static str,
  text: String,
  sent: Instant,
}

impl Progress {
  pub fn new(run: Option<&Arc<Run>>) -> Self {
    Self { run: run.map(|r| r.id.clone()), kind: "", text: String::new(), sent: Instant::now() }
  }

  fn emit(&self, mut event: Value) {
    if let Some(run) = &self.run {
      event["run"] = json!(run);
      emit_event(PROGRESS_EVENT, &event);
    }
  }

  /// The agent's program is starting.
  pub fn starting(&self) {
    self.emit(json!({ "kind": "start" }));
  }

  /// One ACP `session/update`.
  pub fn update(&mut self, u: &Value) {
    match u.get("sessionUpdate").and_then(Value::as_str) {
      Some("agent_thought_chunk") => {
        self.flush();
        if self.kind != "think" {
          self.emit(json!({ "kind": "think" }));
        }
        self.kind = "think";
      }
      Some("tool_call") => {
        self.flush();
        self.kind = "tool";
        let title = u.get("title").and_then(Value::as_str).unwrap_or_default();
        self.emit(json!({ "kind": "tool", "title": title.chars().take(200).collect::<String>() }));
      }
      Some("agent_message_chunk") => {
        if let Some(t) = message_text(u) {
          self.kind = "text";
          self.text.push_str(t);
          if self.sent.elapsed() >= TEXT_EVERY {
            self.flush();
          }
        }
      }
      _ => {}
    }
  }

  pub fn flush(&mut self) {
    if !self.text.is_empty() {
      self.emit(json!({ "kind": "text", "text": self.text }));
      self.text.clear();
      self.sent = Instant::now();
    }
  }
}

/// The text of an `agent_message_chunk`.
pub fn message_text(u: &Value) -> Option<&str> {
  u.get("content").filter(|c| c.get("type").and_then(Value::as_str) == Some("text"))?.get("text")?.as_str()
}

#[cfg(test)]
mod tests {
  use super::*;

  fn chat() -> Held {
    Held::Api(crate::model_api::Chat::default())
  }

  #[test]
  fn a_kept_run_goes_on_and_an_ended_one_starts_over() {
    let run = begin("kept");
    run.hold(chat());
    run.finish();
    assert!(begin("kept").take().is_some());

    let run = begin("kept");
    run.hold(chat());
    end("kept");
    assert!(run.stopped());
    assert!(begin("kept").take().is_none());

    // Ended during a turn: what the turn then keeps is dropped.
    let run = begin("late");
    end("late");
    run.hold(chat());
    assert!(run.take().is_none());
  }

  #[test]
  fn stop_reaches_only_a_run_under_way_and_the_next_turn_starts_clear() {
    assert!(!stop("nobody"));
    let run = begin("stopping");
    assert!(stop("stopping"));
    assert!(run.stopped());
    assert!(!begin("stopping").stopped());
    run.finish();
    assert!(!stop("stopping"));
  }
}
