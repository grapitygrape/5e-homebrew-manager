//! Headless Rust backend for Homebrew Manager (`hm-backend`).
//!
//! Default mode (no arguments) runs the daemon alongside the SvelteKit Node server:
//! - Internal JSON/SSE RPC server on `HBM_BACKEND_BIND` (default `127.0.0.1:5059`)
//! - Foundry SSE bridge server on `:5051` (`hm_core::foundry`)
//! - Candidate preview server on `:5050` (`hm_core::server`)
//! - Self-contained live 5etools site server on `:8080` (`hm_core::server`)
//!
//! One-shot CLI modes:
//! - `hm-backend run <prepare|local|publish|full> [--dry-run]`
//!   Runs a pipeline action directly and exits 0 on success, 1 on failure.
//! - `hm-backend check`
//!   Runs publish preflight checks (supported version, customizations, homebrew JSON)
//!   and exits 0 when ready to publish, 1 otherwise.

mod rpc;

use hm_core::{data_folder, foundry, modules, pipeline, preflight, runtime, server};
use serde_json::Value;
use std::net::SocketAddr;
use std::process::ExitCode;
use std::sync::Arc;
use tokio::net::TcpListener;
use tokio::sync::broadcast;

#[derive(Debug, PartialEq, Eq)]
enum CliMode {
  Serve,
  Run { action: String, dry_run: bool },
  Check,
  Help,
}

fn parse_cli_args<I, S>(args: I) -> Result<CliMode, String>
where
  I: IntoIterator<Item = S>,
  S: Into<String>,
{
  let items: Vec<String> = args.into_iter().map(Into::into).collect();
  if items.is_empty() {
    return Ok(CliMode::Serve);
  }
  match items[0].as_str() {
    "-h" | "--help" | "help" => Ok(CliMode::Help),
    "check" => {
      for arg in &items[1..] {
        match arg.as_str() {
          "-h" | "--help" => return Ok(CliMode::Help),
          other => return Err(format!("Unknown argument for check: {other}")),
        }
      }
      Ok(CliMode::Check)
    }
    "run" => {
      let mut action: Option<String> = None;
      let mut dry_run = false;
      for arg in &items[1..] {
        match arg.as_str() {
          "--dry-run" => dry_run = true,
          "-h" | "--help" => return Ok(CliMode::Help),
          other if other.starts_with('-') => {
            return Err(format!("Unknown flag: {other}"));
          }
          other => {
            if action.is_some() {
              return Err(format!("Unexpected extra argument: {other}"));
            }
            action = Some(other.to_string());
          }
        }
      }
      let action = action.ok_or_else(|| {
        "Missing pipeline action. Usage: hm-backend run <prepare|local|publish|full> [--dry-run]"
          .to_string()
      })?;
      Ok(CliMode::Run { action, dry_run })
    }
    other => Err(format!("Unknown command: {other}")),
  }
}

fn print_usage() {
  println!(
    "Usage:\n  hm-backend                                   Start HTTP/SSE daemon\n  hm-backend run <action> [--dry-run]          Run a pipeline action (prepare, local, publish, full)\n  hm-backend check                             Run publish preflight checks"
  );
}

fn format_pipeline_event(payload: &Value) -> Option<(bool, String)> {
  let level = payload.get("level")?.as_str()?;
  let message = payload.get("message")?.as_str()?;
  match level {
    "step" => Some((false, format!("\n{message}"))),
    "warn" => Some((false, format!("  [warn] {message}"))),
    "error" => Some((true, format!("  [error] {message}"))),
    "done" => Some((false, format!("\n{message}"))),
    _ => Some((false, format!("  {message}"))),
  }
}

fn backend_bind_addr() -> SocketAddr {
  if let Ok(raw) = std::env::var("HBM_BACKEND_BIND") {
    if let Ok(addr) = raw.trim().parse::<SocketAddr>() {
      return addr;
    }
  }
  let port = std::env::var("HBM_BACKEND_PORT")
    .ok()
    .and_then(|s| s.trim().parse::<u16>().ok())
    .unwrap_or(5059);
  SocketAddr::from(([127, 0, 0, 1], port))
}

async fn run_cli(action: String, dry_run: bool) -> ExitCode {
  runtime::set_event_sink(Arc::new(|event, payload| {
    if event != "pipeline-event" {
      return;
    }
    if let Some((is_err, line)) = format_pipeline_event(&payload) {
      if is_err {
        eprintln!("{line}");
      } else {
        println!("{line}");
      }
    }
  }));

  data_folder::prepare();
  server::set_modules_dir(modules::modules_dir());

  match pipeline::run_pipeline(action, dry_run).await {
    Ok(summary) if summary.ok => ExitCode::SUCCESS,
    Ok(_) => ExitCode::FAILURE,
    Err(err) => {
      eprintln!("Pipeline error: {err}");
      ExitCode::FAILURE
    }
  }
}

async fn run_check_cli() -> ExitCode {
  data_folder::prepare();
  server::set_modules_dir(modules::modules_dir());

  let report = preflight::preflight_publish().await;
  for warn in &report.warnings {
    println!("  [warn] {warn}");
  }
  for err in &report.errors {
    eprintln!("  [error] {err}");
  }
  if report.ok {
    println!("  ✔ Publish preflight checks passed.");
    ExitCode::SUCCESS
  } else {
    ExitCode::FAILURE
  }
}

async fn run_server() -> ExitCode {
  let (tx, _rx) = broadcast::channel::<(String, Value)>(512);
  let sink_tx = tx.clone();
  runtime::set_event_sink(Arc::new(move |event, payload| {
    let _ = sink_tx.send((event.to_string(), payload));
  }));

  data_folder::prepare();
  server::set_modules_dir(modules::modules_dir());

  // Start the :5050 candidate preview server, :8080 live 5etools site server,
  // and :5051 Foundry SSE bridge.
  server::start_or_restart_local_server(None).await;
  server::start_or_restart_live_site_server(None).await;
  tokio::spawn(foundry::start_bridge_server());

  let addr = backend_bind_addr();
  let listener = TcpListener::bind(addr)
    .await
    .unwrap_or_else(|e| panic!("hm-backend failed to bind {addr}: {e}"));
  println!("hm-backend listening on http://{addr}");

  let app = rpc::router(tx);
  axum::serve(listener, app)
    .with_graceful_shutdown(shutdown_signal())
    .await
    .expect("hm-backend server error");
  ExitCode::SUCCESS
}

#[tokio::main]
async fn main() -> ExitCode {
  match parse_cli_args(std::env::args().skip(1)) {
    Ok(CliMode::Serve) => run_server().await,
    Ok(CliMode::Run { action, dry_run }) => run_cli(action, dry_run).await,
    Ok(CliMode::Check) => run_check_cli().await,
    Ok(CliMode::Help) => {
      print_usage();
      ExitCode::SUCCESS
    }
    Err(err) => {
      eprintln!("{err}");
      print_usage();
      ExitCode::from(2)
    }
  }
}

async fn shutdown_signal() {
  let ctrl_c = async {
    let _ = tokio::signal::ctrl_c().await;
  };

  #[cfg(unix)]
  let terminate = async {
    if let Ok(mut sig) = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate()) {
      sig.recv().await;
    }
  };

  #[cfg(not(unix))]
  let terminate = std::future::pending::<()>();

  tokio::select! {
    _ = ctrl_c => {},
    _ = terminate => {},
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn parse_cli_args_handles_serve_run_check_and_errors() {
    assert_eq!(parse_cli_args::<_, &str>([]), Ok(CliMode::Serve));
    assert_eq!(parse_cli_args(["check"]), Ok(CliMode::Check));
    assert_eq!(
      parse_cli_args(["run", "prepare"]),
      Ok(CliMode::Run {
        action: "prepare".into(),
        dry_run: false,
      })
    );
    assert_eq!(
      parse_cli_args(["run", "local", "--dry-run"]),
      Ok(CliMode::Run {
        action: "local".into(),
        dry_run: true,
      })
    );
    assert_eq!(parse_cli_args(["--help"]), Ok(CliMode::Help));
    assert!(parse_cli_args(["run"]).is_err());
    assert!(parse_cli_args(["run", "local", "--bogus"]).is_err());
    assert!(parse_cli_args(["check", "--bogus"]).is_err());
    assert!(parse_cli_args(["unknown"]).is_err());
  }
}
