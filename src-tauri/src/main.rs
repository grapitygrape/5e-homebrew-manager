#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod fs_cmds;
mod site_browser;

use hm_core::{app_update, config, data_folder, foundry, modules, runtime, server, site_icons};
use serde_json::Value;
use std::path::PathBuf;
use std::sync::Arc;
use tauri::{Emitter, Manager};

#[tauri::command]
async fn rpc_call(cmd: String, args: Option<Value>) -> Result<Value, String> {
  hm_core::rpc::dispatch(
    &cmd,
    args.unwrap_or(Value::Null),
    hm_core::rpc::RpcRuntime::Desktop,
  )
  .await
  .map_err(|e| e.message)
}

#[tauri::command]
fn read_data_font(name: String) -> Result<tauri::ipc::Response, String> {
  data_folder::read_data_font_bytes(&name).map(tauri::ipc::Response::new)
}

#[tauri::command]
fn read_site_icon_file(file: String) -> Result<tauri::ipc::Response, String> {
  site_icons::read_site_icon_file(&file).map(tauri::ipc::Response::new)
}

#[tauri::command]
async fn pick_folder_dialog(initial_dir: Option<String>) -> Result<Option<String>, String> {
  tokio::task::spawn_blocking(move || {
    let mut dialog = rfd::FileDialog::new();
    if let Some(dir) = initial_dir {
      let p = PathBuf::from(dir);
      if p.exists() {
        dialog = dialog.set_directory(p);
      }
    }
    Ok(dialog.pick_folder().map(|p| p.to_string_lossy().replace('\\', "/")))
  })
  .await
  .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn open_external_target(target: String) -> Result<(), String> {
  open::that(&target).map_err(|e| format!("Could not open {target}: {e}"))
}

/// Swap in the downloaded version, start it and quit. The new copy waits for
/// this one to exit before it binds the ports (`finish_pending_update`).
#[tauri::command]
fn restart_to_update(app: tauri::AppHandle) -> Result<(), String> {
  let exe = app_update::apply_staged_update()?;
  let mut command = std::process::Command::new(&exe);
  if let Some(dir) = exe.parent() {
    command.current_dir(dir);
  }
  command
    .spawn()
    .map_err(|e| format!("Updated, but couldn't start {}: {e}", exe.display()))?;
  app.exit(0);
  Ok(())
}

fn main() {
  app_update::finish_pending_update();
  tauri::Builder::default()
    .plugin(site_browser::plugin())
    .setup(|app| {
      if let Ok(res_dir) = app.path().resource_dir() {
        runtime::set_bundled_resource_dir(res_dir);
      }
      let handle = app.handle().clone();
      runtime::set_event_sink(Arc::new(move |event, payload| {
        if event == hm_core::site_browser::BLOCKLIST_EVENT
          || event == hm_core::site_browser::SHOPS_EVENT
          || event == hm_core::intake_agent::REQUEST_EVENT
          || event == hm_core::acp_agent::PERMISSION_EVENT
          || event == hm_core::acp_agent::PERMISSION_GONE_EVENT
          || event == hm_core::agent_runs::PROGRESS_EVENT
          || event == hm_core::agent_tools::TOOL_EVENT
        {
          let _ = handle.emit_to("main", event, payload);
        } else {
          let _ = handle.emit(event, payload);
        }
      }));

      data_folder::prepare();
      // Built here, not by Tauri, so a portable copy can keep its browser
      // data in its own folder. The window's settings stay in tauri.conf.json.
      let window = app.config().app.windows.first().ok_or("tauri.conf.json has no window")?;
      let mut main_window = tauri::WebviewWindowBuilder::from_config(app.handle(), window)?;
      if let Some(dir) = config::webview_data_dir() {
        main_window = main_window.data_directory(dir);
      }
      main_window.build()?;

      server::set_modules_dir(modules::modules_dir());
      tauri::async_runtime::spawn(async {
        server::start_or_restart_local_server(None).await;
      });
      tauri::async_runtime::spawn(foundry::start_bridge_server());
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      rpc_call,
      read_data_font,
      read_site_icon_file,
      pick_folder_dialog,
      open_external_target,
      site_browser::open_site_browser,
      restart_to_update,
      fs_cmds::fs_read_text,
      fs_cmds::fs_read_many_text,
      fs_cmds::fs_write_text,
      fs_cmds::fs_read_dir,
      fs_cmds::fs_walk_files,
      fs_cmds::fs_stat,
      fs_cmds::fs_exists,
      fs_cmds::fs_mkdir,
      fs_cmds::fs_copy_file,
      fs_cmds::fs_rename,
      fs_cmds::fs_real_path,
    ])
    .run(tauri::generate_context!())
    .expect("error while running the Homebrew Manager");
}
