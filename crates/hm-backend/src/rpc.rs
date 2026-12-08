//! Internal JSON/SSE RPC router for `hm-backend` (`127.0.0.1:5059`).
//!
//! Exposes:
//! - `GET /internal/health` & `GET /api/health`
//! - `GET /api/events` (SSE stream for `pipeline-event`, `setup-progress`, `site-blocklist-added`, `site-shops-changed`)
//! - `POST /api/rpc/{command}` (unified command dispatcher backed by `hm_core::rpc::dispatch`)
//! - `.merge(hm_core::foundry::router())` so `/api/foundry/{stream,result,state,status}` share the exact same bridge registry as `:5051`.

use axum::body::Bytes;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use futures_core::Stream;
use hm_core::foundry;
use hm_core::rpc::{self, RpcErrorKind, RpcRuntime};
use serde_json::{json, Map, Value};
use std::convert::Infallible;
use std::pin::Pin;
use std::task::{Context, Poll};
use std::time::Duration;
use tokio::sync::{broadcast, mpsc};

const PING_SECS: u64 = 25;

pub type EventTx = broadcast::Sender<(String, Value)>;

struct SseEventStream {
  rx: mpsc::UnboundedReceiver<Event>,
}

impl Stream for SseEventStream {
  type Item = Result<Event, Infallible>;

  fn poll_next(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Option<Self::Item>> {
    self.rx.poll_recv(cx).map(|opt| opt.map(Ok))
  }
}

fn err_json(status: StatusCode, msg: &str) -> Response {
  (
    status,
    Json(json!({
      "message": msg,
      "error": {
        "code": if status == StatusCode::BAD_REQUEST { "BAD_REQUEST" } else { "BACKEND_ERROR" },
        "message": msg,
      }
    })),
  )
    .into_response()
}

async fn health() -> Json<Value> {
  Json(json!({ "ok": true }))
}

async fn events(State(tx): State<EventTx>) -> Response {
  let mut bcast_rx = tx.subscribe();
  let (mpsc_tx, mpsc_rx) = mpsc::unbounded_channel::<Event>();
  tokio::spawn(async move {
    loop {
      match bcast_rx.recv().await {
        Ok((name, payload)) => {
          let ev = Event::default().event(name).data(payload.to_string());
          if mpsc_tx.send(ev).is_err() {
            break;
          }
        }
        Err(broadcast::error::RecvError::Lagged(_)) => continue,
        Err(broadcast::error::RecvError::Closed) => break,
      }
    }
  });
  let keep_alive = KeepAlive::new()
    .interval(Duration::from_secs(PING_SECS))
    .event(Event::default().event("ping").data("{}"));
  let sse = Sse::new(SseEventStream { rx: mpsc_rx }).keep_alive(keep_alive);
  ([("x-accel-buffering", "no")], sse).into_response()
}

async fn rpc_handler(Path(command): Path<String>, body: Bytes) -> Response {
  let args = if body.is_empty() {
    Value::Object(Map::new())
  } else {
    match serde_json::from_slice::<Value>(&body) {
      Ok(v) => v,
      Err(e) => return err_json(StatusCode::BAD_REQUEST, &format!("Invalid JSON payload: {e}")),
    }
  };

  match rpc::dispatch(&command, args, RpcRuntime::Headless).await {
    Ok(v) => (StatusCode::OK, Json(v)).into_response(),
    Err(err) => {
      let status = match err.kind {
        RpcErrorKind::BadRequest => StatusCode::BAD_REQUEST,
        RpcErrorKind::NotFound => StatusCode::NOT_FOUND,
        RpcErrorKind::Internal => StatusCode::INTERNAL_SERVER_ERROR,
      };
      err_json(status, &err.message)
    }
  }
}

pub fn router(tx: EventTx) -> Router {
  Router::new()
    .route("/internal/health", get(health))
    .route("/api/health", get(health))
    .route("/api/events", get(events))
    .route("/api/rpc/{command}", post(rpc_handler))
    .with_state(tx)
    .merge(foundry::router())
}

#[cfg(test)]
mod tests {
  use super::*;
  use std::net::SocketAddr;
  use tokio::net::TcpListener;

  async fn spawn_test_rpc() -> (String, EventTx) {
    let (tx, _rx) = broadcast::channel(64);
    let app = router(tx.clone());
    let listener = TcpListener::bind(SocketAddr::from(([127, 0, 0, 1], 0)))
      .await
      .unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
      let _ = axum::serve(listener, app).await;
    });
    (format!("http://{addr}"), tx)
  }

  #[tokio::test]
  async fn health_and_rpc_commands_respond_over_http() {
    let (base, _tx) = spawn_test_rpc().await;
    let client = reqwest::Client::new();

    let health_res: Value = client
      .get(format!("{base}/internal/health"))
      .send()
      .await
      .unwrap()
      .json()
      .await
      .unwrap();
    assert_eq!(health_res["ok"], true);

    let git_res = client
      .post(format!("{base}/api/rpc/git_version"))
      .json(&json!({}))
      .send()
      .await
      .unwrap();
    assert_eq!(git_res.status(), 200);

    let unknown_res = client
      .post(format!("{base}/api/rpc/does_not_exist"))
      .json(&json!({}))
      .send()
      .await
      .unwrap();
    assert_eq!(unknown_res.status(), 404);
  }

  #[tokio::test]
  async fn sse_events_stream_broadcasts_emitted_events() {
    let (base, tx) = spawn_test_rpc().await;
    let client = reqwest::Client::new();

    let mut res = client
      .get(format!("{base}/api/events"))
      .send()
      .await
      .unwrap();
    assert_eq!(res.status(), 200);
    assert_eq!(
      res.headers().get("x-accel-buffering").and_then(|v| v.to_str().ok()),
      Some("no")
    );

    let _ = tx.send((
      "pipeline-event".to_string(),
      json!({ "step": "build", "phase": "prepare", "level": "info", "message": "Hello SSE" }),
    ));

    let chunk = tokio::time::timeout(Duration::from_secs(3), res.chunk())
      .await
      .unwrap()
      .unwrap()
      .unwrap();
    let text = String::from_utf8_lossy(&chunk);
    assert!(text.contains("event: pipeline-event"), "{text}");
    assert!(text.contains("Hello SSE"), "{text}");
  }
}
