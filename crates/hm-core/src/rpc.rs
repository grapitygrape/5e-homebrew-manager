//! Unified JSON command dispatcher shared by the desktop Tauri shell (`rpc_call`)
//! and the headless HTTP daemon (`POST /api/rpc/{command}`).

use serde::Deserialize;
use serde_json::{Map, Value};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RpcRuntime {
  Desktop,
  Headless,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RpcErrorKind {
  BadRequest,
  NotFound,
  Internal,
}

#[derive(Debug, Clone)]
pub struct RpcError {
  pub kind: RpcErrorKind,
  pub message: String,
}

fn ok_val<T: serde::Serialize>(val: T) -> Result<Value, RpcError> {
  serde_json::to_value(val).map_err(|e| RpcError {
    kind: RpcErrorKind::Internal,
    message: e.to_string(),
  })
}

fn res_val<T: serde::Serialize>(res: Result<T, String>) -> Result<Value, RpcError> {
  match res {
    Ok(val) => ok_val(val),
    Err(message) => Err(RpcError {
      kind: RpcErrorKind::BadRequest,
      message,
    }),
  }
}

fn parse_args<T: serde::de::DeserializeOwned>(args: Value) -> Result<T, RpcError> {
  let normalized = if args.is_null() {
    Value::Object(Map::new())
  } else {
    args
  };
  serde_json::from_value(normalized).map_err(|e| RpcError {
    kind: RpcErrorKind::BadRequest,
    message: format!("Invalid JSON payload: {e}"),
  })
}

// --- camelCase argument structs ------------------------------------------------

#[derive(Deserialize)]
struct HomebrewFileArgs {
  file: String,
}

#[derive(Deserialize)]
struct AgentRunArgs {
  run: String,
}

#[derive(Deserialize)]
struct AgentToolReplyArgs {
  id: String,
  ok: bool,
  text: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AgentPermissionReplyArgs {
  id: String,
  /// The option picked; none refuses.
  #[serde(default)]
  option_id: Option<String>,
}

#[derive(Deserialize)]
struct IntakeReadyArgs {
  client: String,
}

#[derive(Deserialize)]
struct IntakeReplyArgs {
  id: String,
  ok: bool,
  #[serde(default)]
  value: Value,
  #[serde(default)]
  error: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveConfigArgs {
  #[serde(default)]
  patch: Map<String, Value>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FoundryAskArgs {
  client_id: String,
  query: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FoundryCommandArgs {
  client_id: String,
  command: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SetRepoLockArgs {
  repo_id: String,
  locked: bool,
  #[serde(default)]
  pin_current: bool,
  mode: Option<String>,
  #[serde(rename = "follow5ePackageJson")]
  follow5e_package_json: Option<bool>,
  #[serde(rename = "follow5eDate")]
  follow5e_date: Option<bool>,
  note: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LockAllArgs {
  note: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CheckoutRepoRefArgs {
  repo_id: String,
  target_ref: String,
  #[serde(default)]
  lock_after: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CheckUpstreamArgs {
  fetch: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SetDeployModuleArgs {
  module_id: String,
  enabled: bool,
  options: Option<Map<String, Value>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SaveDeployScriptArgs {
  script: crate::deploy_scripts::DeployScriptInput,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct DeleteDeployScriptArgs {
  script_id: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RunPipelineArgs {
  action: String,
  #[serde(default)]
  dry_run: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RestartServerArgs {
  port: Option<u16>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct InspectSetupFolderArgs {
  path: String,
  url: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncSetupRepoArgs {
  id: String,
  url: String,
  path: String,
  lock_id: Option<String>,
}

pub async fn dispatch(cmd: &str, args: Value, runtime: RpcRuntime) -> Result<Value, RpcError> {
  match cmd {
    "get_config_path" => ok_val(crate::config::get_config_path()),
    "read_config" => ok_val(crate::config::read_config()),
    "save_config" => {
      let args: SaveConfigArgs = parse_args(args)?;
      res_val(crate::config::save_config(args.patch))
    }
    "get_installed_setup" => ok_val(crate::config::get_installed_setup()),
    "import_installed_setup" => res_val(crate::config::import_installed_setup()),

    "foundry_status" => res_val(crate::foundry::foundry_status().await),
    "foundry_ask" => {
      let args: FoundryAskArgs = parse_args(args)?;
      res_val(crate::foundry::foundry_ask(args.client_id, args.query).await)
    }
    "foundry_command" => {
      let args: FoundryCommandArgs = parse_args(args)?;
      res_val(crate::foundry::foundry_command(args.client_id, args.command).await)
    }

    "get_repos_overview" => res_val(crate::repos::get_repos_overview().await),
    "homebrew_repo_status" => res_val(crate::brew_refresh::homebrew_repo_status().await),
    "homebrew_update_source" => {
      let args: HomebrewFileArgs = parse_args(args)?;
      res_val(crate::brew_update::homebrew_update_source(args.file).await)
    }
    "fetch_all_repos" => res_val(crate::repos::fetch_all_repos().await),
    "set_repo_lock" => {
      let args: SetRepoLockArgs = parse_args(args)?;
      res_val(
        crate::repos::set_repo_lock(
          args.repo_id,
          args.locked,
          args.pin_current,
          args.mode,
          args.follow5e_package_json,
          args.follow5e_date,
          args.note,
        )
        .await,
      )
    }
    "switch_5e_to_supported" => res_val(crate::repos::switch_5e_to_supported().await),
    "lock_all_at_current" => {
      let args: LockAllArgs = parse_args(args)?;
      res_val(crate::repos::lock_all_at_current(args.note).await)
    }
    "unlock_all_repos" => res_val(crate::repos::unlock_all_repos().await),
    "checkout_repo_ref" => {
      let args: CheckoutRepoRefArgs = parse_args(args)?;
      res_val(
        crate::repos::checkout_repo_ref(args.repo_id, args.target_ref, args.lock_after).await,
      )
    }
    "sync_utils_to_5e" => res_val(crate::repos::sync_utils_to_5e().await),
    "sync_homebrew_to_5e_date" => res_val(crate::repos::sync_homebrew_to_5e_date().await),
    "roll_back_to_published" => res_val(crate::repos::roll_back_to_published().await),
    "check_upstream_updates" => {
      let args: CheckUpstreamArgs = parse_args(args)?;
      res_val(crate::upstream::check_upstream_updates(args.fetch).await)
    }

    "check_deploy_modules" => res_val(crate::patch_runner::check_deploy_modules().await),
    "check_script_names" => res_val(crate::script_names::check_script_names().await),
    "list_deploy_modules" => res_val(crate::modules::list_deploy_modules()),
    "set_deploy_module" => {
      let args: SetDeployModuleArgs = parse_args(args)?;
      res_val(crate::modules::set_deploy_module(
        args.module_id,
        args.enabled,
        args.options,
      ))
    }
    "list_deploy_images" => ok_val(crate::run_history::list_deploy_images()),
    "get_last_deploy_run" => ok_val(crate::run_history::get_last_deploy_run()),
    "get_last_prepare" => ok_val(crate::run_history::get_last_prepare()),
    "list_deploy_scripts" => ok_val(crate::deploy_scripts::list_deploy_scripts()),
    "save_deploy_script" => {
      let script = if let Ok(wrapped) = parse_args::<SaveDeployScriptArgs>(args.clone()) {
        wrapped.script
      } else {
        parse_args::<crate::deploy_scripts::DeployScriptInput>(args)?
      };
      res_val(crate::deploy_scripts::save_deploy_script(script))
    }
    "delete_deploy_script" => {
      let args: DeleteDeployScriptArgs = parse_args(args)?;
      res_val(crate::deploy_scripts::delete_deploy_script(args.script_id))
    }
    "preflight_publish" => ok_val(crate::preflight::preflight_publish().await),
    "run_pipeline" => {
      let args: RunPipelineArgs = parse_args(args)?;
      res_val(crate::pipeline::run_pipeline(args.action, args.dry_run).await)
    }

    "get_local_server_status" => res_val(crate::server::get_local_server_status().await),
    "restart_local_server" => {
      let args: RestartServerArgs = parse_args(args)?;
      res_val(crate::server::restart_local_server(args.port).await)
    }
    "take_site_blocklist_rules" => ok_val(crate::site_browser::take_site_blocklist_rules()),
    "list_sync_key" => res_val(crate::list_sync::sync_key()),
    "intake_agent_ready" => {
      let args: IntakeReadyArgs = parse_args(args)?;
      res_val(crate::intake_agent::ready(args.client))
    }
    "intake_agent_reply" => {
      let args: IntakeReplyArgs = parse_args(args)?;
      res_val(crate::intake_agent::reply(args.id, args.ok, args.value, args.error))
    }
    "new_list_sync_key" => res_val(crate::list_sync::new_sync_key()),

    "git_version" => ok_val(crate::setup::git_version()),
    "node_version" => ok_val(crate::setup::node_version()),
    "get_portable_parent" => ok_val(crate::config::get_portable_parent()),
    "inspect_setup_folder" => {
      let args: InspectSetupFolderArgs = parse_args(args)?;
      res_val(crate::setup::inspect_setup_folder(args.path, args.url).await)
    }
    "sync_setup_repo" => {
      let args: SyncSetupRepoArgs = parse_args(args)?;
      res_val(crate::setup::sync_setup_repo(args.id, args.url, args.path, args.lock_id).await)
    }
    "get_bundled_guides_dir" => ok_val(crate::setup::get_bundled_guides_dir()),
    "fetch_published_guides_manifest" => {
      res_val(crate::published_guides::fetch_published_guides_manifest().await)
    }
    "get_bundled_bridge_dir" => ok_val(crate::setup::get_bundled_bridge_dir()),

    // The creator's agent is a program: only the desktop app starts or steers one, never a request from the web build.
    "agent_answer" | "agent_stop" | "agent_end" | "agent_permission_reply" | "agent_tool_reply" | "agent_options"
      if matches!(runtime, RpcRuntime::Headless) =>
    {
      Err(RpcError {
        kind: RpcErrorKind::BadRequest,
        message: "Answering with your agent works in the desktop app only.".into(),
      })
    }
    "agent_answer" => res_val(crate::acp_agent::answer(parse_args(args)?).await),
    "agent_stop" => {
      let args: AgentRunArgs = parse_args(args)?;
      ok_val(serde_json::json!({ "ok": crate::agent_runs::stop(&args.run) }))
    }
    "agent_end" => {
      let args: AgentRunArgs = parse_args(args)?;
      // Closing a session waits for its program.
      let _ = tokio::task::spawn_blocking(move || crate::agent_runs::end(&args.run)).await;
      ok_val(serde_json::json!({ "ok": true }))
    }
    // The creator's pick for a permission the agent asked for.
    "agent_permission_reply" => {
      let args: AgentPermissionReplyArgs = parse_args(args)?;
      res_val(crate::acp_agent::permission_reply(args.id, args.option_id))
    }
    // What one of the app's own tools found for the agent.
    "agent_tool_reply" => {
      let args: AgentToolReplyArgs = parse_args(args)?;
      ok_val(crate::agent_tools::reply(&args.id, args.ok, args.text))
    }
    // Starts the agent too, to read its settings.
    "agent_options" => res_val(crate::acp_agent::options().await),

    "check_app_update" => match runtime {
      RpcRuntime::Desktop => {
        ok_val(crate::app_update::check_app_update(crate::app_update::desktop_can_install()).await)
      }
      RpcRuntime::Headless => ok_val(crate::app_update::check_container_update().await),
    },

    other => Err(RpcError {
      kind: RpcErrorKind::NotFound,
      message: format!("Unknown RPC command: {other}"),
    }),
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use serde_json::json;

  #[test]
  fn set_repo_lock_args_deserializes_camel_case() {
    let args: SetRepoLockArgs = parse_args(json!({
      "repoId": "5etools-src",
      "locked": true,
      "pinCurrent": true,
      "mode": "commit",
      "follow5ePackageJson": true,
      "follow5eDate": false,
      "note": "pinned"
    }))
    .expect("SetRepoLockArgs should deserialize camelCase fields");

    assert_eq!(args.repo_id, "5etools-src");
    assert!(args.locked);
    assert!(args.pin_current);
    assert_eq!(args.mode.as_deref(), Some("commit"));
    assert_eq!(args.follow5e_package_json, Some(true));
    assert_eq!(args.follow5e_date, Some(false));
    assert_eq!(args.note.as_deref(), Some("pinned"));
  }

  #[tokio::test]
  async fn dispatch_git_version_succeeds_with_null_args() {
    let val = dispatch("git_version", Value::Null, RpcRuntime::Headless)
      .await
      .expect("git_version should succeed");
    assert!(val.is_string() || val.is_null());
  }

  #[tokio::test]
  async fn dispatch_unknown_command_returns_not_found() {
    let err = dispatch("does_not_exist", Value::Null, RpcRuntime::Desktop)
      .await
      .expect_err("unknown command should fail");
    assert_eq!(err.kind, RpcErrorKind::NotFound);
    assert!(err.message.contains("does_not_exist"));
  }
}
