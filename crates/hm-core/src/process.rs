//! Subprocess helpers shared across modules.

use std::ffi::OsStr;
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

/// A `Command` configured not to flash a console window on Windows.
pub(crate) fn cmd(program: impl AsRef<OsStr>) -> Command {
  let mut c = Command::new(program);
  #[cfg(target_os = "windows")]
  c.creation_flags(CREATE_NO_WINDOW);
  c
}

/// End a program we started and, on Windows, whatever it started (npx runs an agent through cmd).
pub(crate) fn kill_tree(pid: u32) {
  #[cfg(target_os = "windows")]
  let _ = cmd(crate::app_update::system_tool("taskkill.exe")).args(["/PID", &pid.to_string(), "/T", "/F"]).output();
  #[cfg(not(target_os = "windows"))]
  let _ = cmd("kill").arg(pid.to_string()).output();
}
