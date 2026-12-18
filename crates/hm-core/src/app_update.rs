//! Updates for the desktop app from this repo's GitHub releases.
//!
//! A release carries one portable zip (scripts/release.ts). Installed and
//! portable copies both run from an unzipped copy of it, so updating either
//! means swapping that copy's files for the new zip's:
//!
//! 1. `check_app_update` asks GitHub for the latest release. When it's newer
//!    and this copy can install it, it downloads the zip into `.update/` beside
//!    the exe, checks its SHA-256 against the digest GitHub lists, and unzips it.
//! 2. `apply_staged_update` (the card's "Restart to update") moves the current
//!    files into `.update/old/` and the new ones into place, putting everything
//!    back if a move fails. The shell then starts the new exe and exits.
//! 3. `finish_pending_update`, first thing on the next start, deletes
//!    `.update/`. The old exe can't be deleted until the old process has gone,
//!    so waiting for that also waits for it to free its ports.
//!
//! `data/` and the `portable` marker are never touched: they're the user's.
//! Downloads use the curl.exe and tar.exe Windows ships, so there's no HTTP
//! or zip crate. Containers only check; their image is updated outside.

use crate::process::cmd;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

const LATEST_RELEASE_API: &str =
  "https://api.github.com/repos/grapitygrape/5e-homebrew-manager/releases/latest";
const UPDATE_DIR: &str = ".update";
const OLD_DIR: &str = "old";
const READY_FILE: &str = "ready.json";
/// Entries in the zip's top folder that belong to the user, not the app.
const KEEP: &[&str] = &["data", "portable"];

/// Only one check (and download) at a time.
static CHECK_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdateStatus {
  pub current: String,
  pub latest: Option<String>,
  pub release_url: Option<String>,
  /// Supported site version stamped in the GitHub release notes (e.g. `"v2.42.0"`).
  pub supported_tools: Option<String>,
  /// The latest release is newer than this copy.
  pub available: bool,
  /// This copy can install it itself.
  pub can_install: bool,
  /// Downloaded, checked and unzipped; a restart applies it.
  pub ready: bool,
  pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct Release {
  tag_name: String,
  html_url: String,
  #[serde(default)]
  body: Option<String>,
  #[serde(default)]
  assets: Vec<Asset>,
}

#[derive(Debug, Clone, Deserialize)]
struct Asset {
  name: String,
  browser_download_url: String,
  /// `sha256:<hex>`; GitHub lists it for assets uploaded since mid-2025.
  #[serde(default)]
  digest: Option<String>,
  #[serde(default)]
  size: u64,
}

#[derive(Debug, Serialize, Deserialize)]
struct Ready {
  version: String,
}

pub fn current_version() -> &'static str {
  env!("CARGO_PKG_VERSION")
}

/// A release build of the Windows desktop app; a dev build runs from
/// target/ and a container is updated by pulling its image.
pub fn desktop_can_install() -> bool {
  cfg!(windows) && !cfg!(debug_assertions)
}

/// `v1.2.3` or `1.2.3` as numbers; anything else (a pre-release) is None.
fn parse_version(v: &str) -> Option<(u64, u64, u64)> {
  let mut parts = v.trim().trim_start_matches('v').split('.');
  let n = |p: Option<&str>| p.and_then(|s| s.parse::<u64>().ok());
  let version = (n(parts.next())?, n(parts.next())?, n(parts.next())?);
  parts.next().is_none().then_some(version)
}

fn is_newer(latest: &str, current: &str) -> bool {
  matches!((parse_version(latest), parse_version(current)), (Some(l), Some(c)) if l > c)
}

/// Extract the `Supported tools version: vX.Y.Z` stamp written by `scripts/release.ts`.
fn parse_supported_tools(body: Option<&str>) -> Option<String> {
  let body = body?;
  for line in body.lines() {
    let trimmed = line.trim().trim_start_matches(['*', '_', '-', ' ']);
    let Some((label, rest)) = trimmed.split_once(':') else {
      continue;
    };
    if !label.trim().eq_ignore_ascii_case("supported tools version") {
      continue;
    }
    let token = rest
      .trim()
      .trim_start_matches(['*', '_', '`', ' '])
      .split_whitespace()
      .next()
      .unwrap_or("")
      .trim_matches(['*', '_', '`', '.', ',', ';', ')']);
    if !token.is_empty() {
      return Some(token.to_string());
    }
  }
  None
}

/// The zip's arch, as Node names it in release.ts's `portableZipName`.
fn node_arch() -> &'static str {
  match std::env::consts::ARCH {
    "x86_64" => "x64",
    "aarch64" => "arm64",
    other => other,
  }
}

fn portable_asset<'a>(assets: &'a [Asset], version: &str, arch: &str) -> Option<&'a Asset> {
  let name = format!("5e-Homebrew-Manager_{version}_{arch}-portable.zip");
  assets.iter().find(|a| a.name == name)
}

fn sha256_of_digest(digest: Option<&str>) -> Option<String> {
  digest?.strip_prefix("sha256:").map(str::to_ascii_lowercase)
}

/// The folder the exe runs from: the unzipped copy being updated.
fn app_dir() -> Result<PathBuf, String> {
  let exe = std::env::current_exe().map_err(|e| format!("Can't find the app's exe: {e}"))?;
  exe.parent().map(Path::to_path_buf).ok_or_else(|| "The app's exe has no folder.".into())
}

pub(crate) fn system_tool(name: &str) -> PathBuf {
  // System32's, not Git's: Git's tar can't read a zip.
  match std::env::var_os("SystemRoot") {
    Some(root) if cfg!(windows) => PathBuf::from(root).join("System32").join(name),
    _ => PathBuf::from(name.trim_end_matches(".exe")),
  }
}

fn run(program: &Path, args: &[&std::ffi::OsStr]) -> Result<Vec<u8>, String> {
  let out = cmd(program)
    .args(args)
    .output()
    .map_err(|e| format!("Couldn't run {}: {e}", program.display()))?;
  if !out.status.success() {
    let err = String::from_utf8_lossy(&out.stderr);
    return Err(format!("{} failed: {}", program.display(), err.trim()));
  }
  Ok(out.stdout)
}

fn curl(args: &[&std::ffi::OsStr]) -> Result<Vec<u8>, String> {
  let mut all: Vec<&std::ffi::OsStr> = ["-sSL", "--retry", "2", "-A", "5e-homebrew-manager"]
    .iter()
    .map(std::ffi::OsStr::new)
    .collect();
  all.extend_from_slice(args);
  run(&system_tool("curl.exe"), &all)
}

/// The body and HTTP status, split off the end `-w` writes it to.
pub(crate) fn split_status(out: &[u8]) -> (&[u8], u16) {
  let cut = out.iter().rposition(|&b| b == b'\n').unwrap_or(0);
  let code = String::from_utf8_lossy(&out[cut..]).trim().parse().unwrap_or(0);
  (&out[..cut], code)
}

/// The latest release, or None while the repo has none.
fn fetch_latest() -> Result<Option<Release>, String> {
  let out = curl(&[
    "--max-time".as_ref(),
    "30".as_ref(),
    "-w".as_ref(),
    "\n%{http_code}".as_ref(),
    "-H".as_ref(),
    "Accept: application/vnd.github+json".as_ref(),
    LATEST_RELEASE_API.as_ref(),
  ])
  .map_err(|e| format!("Couldn't check for updates: {e}"))?;
  match split_status(&out) {
    (_, 404) => Ok(None),
    (body, 200) => serde_json::from_slice(body)
      .map(Some)
      .map_err(|e| format!("GitHub sent an unreadable release: {e}")),
    (_, code) => Err(format!("Couldn't check for updates: GitHub answered HTTP {code}.")),
  }
}

fn file_sha256(file: &Path) -> Result<String, String> {
  let out = run(&system_tool("certutil.exe"), &["-hashfile".as_ref(), file.as_os_str(), "SHA256".as_ref()])?;
  // The hash is the second line, spaced into bytes on older Windows.
  String::from_utf8_lossy(&out)
    .lines()
    .nth(1)
    .map(|l| l.split_whitespace().collect::<String>().to_ascii_lowercase())
    .ok_or_else(|| "certutil printed no hash.".into())
}

fn read_ready(update_dir: &Path) -> Option<String> {
  let text = fs::read_to_string(update_dir.join(READY_FILE)).ok()?;
  serde_json::from_str::<Ready>(&text).ok().map(|r| r.version)
}

/// The unzipped copy for `version`: the folder holding its exe.
fn staged_root(update_dir: &Path, version: &str) -> Option<PathBuf> {
  let unzipped = update_dir.join(version);
  let has_exe = |dir: &Path| {
    fs::read_dir(dir).ok().is_some_and(|mut it| {
      it.any(|e| e.ok().is_some_and(|e| e.path().extension().is_some_and(|x| x == "exe")))
    })
  };
  // The zip wraps everything in one top folder.
  fs::read_dir(&unzipped)
    .ok()?
    .filter_map(|e| e.ok().map(|e| e.path()))
    .find(|p| p.is_dir() && has_exe(p))
}

/// Download, check and unzip `asset` into `update_dir/<version>`.
fn stage(update_dir: &Path, version: &str, asset: &Asset) -> Result<(), String> {
  // Anything half-done or for another version goes first.
  let _ = fs::remove_dir_all(update_dir);
  fs::create_dir_all(update_dir)
    .map_err(|e| format!("Can't write to {}: {e}", update_dir.display()))?;
  let zip = update_dir.join(&asset.name);
  curl(&["-f".as_ref(), "--max-time".as_ref(), "900".as_ref(), "-o".as_ref(), zip.as_os_str(), asset.browser_download_url.as_ref()])
    .map_err(|e| format!("Couldn't download {}: {e}", asset.name))?;

  let size = fs::metadata(&zip).map(|m| m.len()).unwrap_or(0);
  if asset.size > 0 && size != asset.size {
    return Err(format!("{} downloaded {size} of {} bytes.", asset.name, asset.size));
  }
  if let Some(want) = sha256_of_digest(asset.digest.as_deref()) {
    let got = file_sha256(&zip)?;
    if got != want {
      return Err(format!("{} doesn't match its SHA-256 on GitHub.", asset.name));
    }
  }

  let dest = update_dir.join(version);
  fs::create_dir_all(&dest).map_err(|e| e.to_string())?;
  run(&system_tool("tar.exe"), &["-xf".as_ref(), zip.as_os_str(), "-C".as_ref(), dest.as_os_str()])
    .map_err(|e| format!("Couldn't unzip {}: {e}", asset.name))?;
  if staged_root(update_dir, version).is_none() {
    return Err(format!("{} has no exe in it.", asset.name));
  }
  let _ = fs::remove_file(&zip);
  let ready = serde_json::to_string(&Ready { version: version.to_string() }).unwrap_or_default();
  fs::write(update_dir.join(READY_FILE), ready).map_err(|e| e.to_string())
}

/// Ask GitHub for the latest release and, when `can_install`, have it
/// downloaded and ready for a restart. A failure is reported in `error`.
pub async fn check_app_update(can_install: bool) -> AppUpdateStatus {
  let _guard = CHECK_LOCK.lock().await;
  tokio::task::spawn_blocking(move || check_blocking(can_install))
    .await
    .unwrap_or_else(|e| AppUpdateStatus {
      current: current_version().into(),
      error: Some(e.to_string()),
      ..Default::default()
    })
}

fn check_blocking(can_install: bool) -> AppUpdateStatus {
  let current = current_version();
  let mut status = AppUpdateStatus { current: current.into(), can_install, ..Default::default() };
  let release = match fetch_latest() {
    Ok(Some(r)) => r,
    Ok(None) => return status,
    Err(e) => {
      status.error = Some(e);
      return status;
    }
  };
  let latest = release.tag_name.trim_start_matches('v').to_string();
  status.available = is_newer(&latest, current);
  status.latest = Some(latest.clone());
  status.release_url = Some(release.html_url.clone());
  status.supported_tools = parse_supported_tools(release.body.as_deref());
  if !status.available || !can_install {
    return status;
  }

  let result = app_dir().and_then(|dir| {
    let update_dir = dir.join(UPDATE_DIR);
    if read_ready(&update_dir).as_deref() == Some(latest.as_str())
      && staged_root(&update_dir, &latest).is_some()
    {
      return Ok(());
    }
    let asset = portable_asset(&release.assets, &latest, node_arch())
      .ok_or_else(|| format!("v{latest} has no portable zip for {}.", node_arch()))?;
    stage(&update_dir, &latest, asset)
  });
  match result {
    Ok(()) => status.ready = true,
    Err(e) => status.error = Some(e),
  }
  status
}

const IMAGE_REPO: &str = "grapitygrape/5e-homebrew-manager";

/// Whether GHCR has the image for `version` yet: Ok(false) only on a 404.
fn image_published(version: &str) -> Result<bool, String> {
  let token_url = format!("https://ghcr.io/token?scope=repository:{IMAGE_REPO}:pull");
  let out = curl(&["-f".as_ref(), "--max-time".as_ref(), "15".as_ref(), token_url.as_ref()])?;
  #[derive(Deserialize)]
  struct Token {
    token: String,
  }
  let token: Token = serde_json::from_slice(&out).map_err(|e| e.to_string())?;
  let auth = format!("Authorization: Bearer {}", token.token);
  let manifest = format!("https://ghcr.io/v2/{IMAGE_REPO}/manifests/{version}");
  let out = curl(&[
    "-I".as_ref(),
    "--max-time".as_ref(),
    "15".as_ref(),
    "-w".as_ref(),
    "\n%{http_code}".as_ref(),
    "-H".as_ref(),
    auth.as_ref(),
    "-H".as_ref(),
    "Accept: application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json".as_ref(),
    manifest.as_ref(),
  ])?;
  match split_status(&out).1 {
    200 => Ok(true),
    404 => Ok(false),
    code => Err(format!("GHCR answered HTTP {code}.")),
  }
}

/// The GitHub release goes up minutes before its image is pushed, so a
/// container only offers a version it can actually pull. If GHCR can't be
/// asked, the release alone decides.
fn hold_until_image(
  mut status: AppUpdateStatus,
  published: impl Fn(&str) -> Result<bool, String>,
) -> AppUpdateStatus {
  if let (true, Some(latest)) = (status.available, status.latest.as_deref()) {
    if let Ok(false) = published(latest) {
      status.available = false;
    }
  }
  status
}

/// For a container: is a newer image out? It can't install it itself.
pub async fn check_container_update() -> AppUpdateStatus {
  let _guard = CHECK_LOCK.lock().await;
  tokio::task::spawn_blocking(|| hold_until_image(check_blocking(false), image_published))
    .await
    .unwrap_or_else(|e| AppUpdateStatus {
      current: current_version().into(),
      error: Some(e.to_string()),
      ..Default::default()
    })
}

/// One entry of the swap, so a failed one can be undone.
struct Moved {
  target: PathBuf,
  staged: PathBuf,
  /// Where the old entry went, if there was one.
  backup: Option<PathBuf>,
  /// The new entry reached `target`.
  placed: bool,
}

/// Move each entry of the new copy (`staged`) over the one in `app`, keeping
/// the old ones in `backup`. The new exe replaces `exe`, whatever its name.
/// On a failed move everything moved so far goes back. Returns the new exe.
fn swap_in(staged: &Path, app: &Path, exe: &Path, backup: &Path) -> Result<PathBuf, String> {
  swap_with(staged, app, exe, backup, &mut |from, to| fs::rename(from, to))
}

type Mover<'a> = dyn FnMut(&Path, &Path) -> std::io::Result<()> + 'a;

fn swap_with(staged: &Path, app: &Path, exe: &Path, backup: &Path, mv: &mut Mover) -> Result<PathBuf, String> {
  let _ = fs::remove_dir_all(backup);
  fs::create_dir_all(backup).map_err(|e| e.to_string())?;
  let mut entries: Vec<PathBuf> = fs::read_dir(staged)
    .map_err(|e| e.to_string())?
    .filter_map(|e| e.ok().map(|e| e.path()))
    .filter(|p| p.file_name().and_then(|n| n.to_str()).is_some_and(|n| !KEEP.contains(&n)))
    .collect();
  entries.sort();

  let mut done: Vec<Moved> = Vec::new();
  let mut new_exe = None;
  let mut failure = None;
  for entry in &entries {
    let name = entry.file_name().unwrap_or_default();
    let is_exe = entry.extension().is_some_and(|x| x == "exe");
    let target = if is_exe { exe.to_path_buf() } else { app.join(name) };
    let backup_path = backup.join(if is_exe { exe.file_name().unwrap_or(name) } else { name });
    let had = target.exists();
    if had {
      if let Err(e) = mv(&target, &backup_path) {
        failure = Some(format!("Couldn't move {} aside: {e}", target.display()));
        break;
      }
    }
    let mut m = Moved { target, staged: entry.clone(), backup: had.then_some(backup_path), placed: false };
    match mv(entry, &m.target) {
      Ok(()) => m.placed = true,
      Err(e) => failure = Some(format!("Couldn't move the new {} into place: {e}", name.to_string_lossy())),
    }
    if m.placed && is_exe {
      new_exe = Some(m.target.clone());
    }
    done.push(m);
    if failure.is_some() {
      break;
    }
  }

  if let Some(e) = failure {
    for m in done.iter().rev() {
      if m.placed {
        let _ = fs::rename(&m.target, &m.staged);
      }
      if let Some(b) = &m.backup {
        let _ = fs::rename(b, &m.target);
      }
    }
    return Err(e);
  }
  new_exe.ok_or_else(|| "The new copy has no exe.".into())
}

/// Put the downloaded version in place of this one. The caller starts the
/// returned exe and exits; the old files stay in `.update/old/` until then.
pub fn apply_staged_update() -> Result<PathBuf, String> {
  let exe = std::env::current_exe().map_err(|e| e.to_string())?;
  let app = app_dir()?;
  let update_dir = app.join(UPDATE_DIR);
  let version = read_ready(&update_dir).ok_or("No update has been downloaded.")?;
  if !is_newer(&version, current_version()) {
    return Err(format!("v{version} isn't newer than this copy."));
  }
  let staged = staged_root(&update_dir, &version).ok_or("The downloaded update is incomplete.")?;
  swap_in(&staged, &app, &exe, &update_dir.join(OLD_DIR))
}

/// After an update, wait for the old process to exit, then delete `.update/`.
/// A download for a newer version than this one is kept.
pub fn finish_pending_update() {
  let Ok(app) = app_dir() else { return };
  finish_in(&app.join(UPDATE_DIR), Duration::from_secs(15));
}

fn finish_in(update_dir: &Path, wait: Duration) {
  let old = update_dir.join(OLD_DIR);
  if old.exists() {
    // Windows won't delete a running exe, so this also waits for the old
    // process to free its ports before this one binds them.
    let start = Instant::now();
    while fs::remove_dir_all(&old).is_err() && start.elapsed() < wait {
      std::thread::sleep(Duration::from_millis(200));
    }
  }
  let pending = read_ready(update_dir).filter(|v| is_newer(v, current_version()));
  if pending.is_none() && update_dir.exists() && !old.exists() {
    let _ = fs::remove_dir_all(update_dir);
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::test_util::temp_dir;

  fn write(path: &Path, text: &str) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, text).unwrap();
  }

  #[test]
  fn only_a_higher_release_version_is_newer() {
    assert!(is_newer("v0.9.0", "0.8.0"));
    assert!(is_newer("0.8.10", "0.8.9"));
    assert!(is_newer("1.0.0", "0.99.99"));
    assert!(!is_newer("v0.8.0", "0.8.0"));
    assert!(!is_newer("0.7.9", "0.8.0"));
    assert!(!is_newer("0.9.0-beta.1", "0.8.0"));
    assert!(!is_newer("junk", "0.8.0"));
  }

  #[test]
  fn a_container_waits_for_the_image_before_offering_a_release() {
    let out = || AppUpdateStatus {
      current: "0.10.3".into(),
      latest: Some("0.10.4".into()),
      available: true,
      ..Default::default()
    };
    assert!(!hold_until_image(out(), |v| Ok(v != "0.10.4")).available);
    assert!(hold_until_image(out(), |_| Ok(true)).available);
    // GHCR unreachable: the release alone decides.
    assert!(hold_until_image(out(), |_| Err("offline".into())).available);
  }

  #[test]
  fn reads_supported_tools_version_from_release_body() {
    assert_eq!(
      parse_supported_tools(Some("- New feature\n\n**Supported tools version:** v2.42.0\n\n**Portable**")).as_deref(),
      Some("v2.42.0")
    );
    assert_eq!(
      parse_supported_tools(Some("Supported tools version: `v2.43.1`")).as_deref(),
      Some("v2.43.1")
    );
    assert_eq!(parse_supported_tools(Some("Just some release notes")), None);
    assert_eq!(parse_supported_tools(None), None);
  }

  #[test]
  fn picks_the_portable_zip_for_this_version_and_arch() {
    let asset = |name: &str| Asset {
      name: name.into(),
      browser_download_url: format!("https://example.test/{name}"),
      digest: None,
      size: 0,
    };
    let assets = vec![
      asset("foundry-homebrew-bridge.zip"),
      asset("5e-Homebrew-Manager_0.9.0_arm64-portable.zip"),
      asset("5e-Homebrew-Manager_0.9.0_x64-portable.zip"),
    ];
    let found = portable_asset(&assets, "0.9.0", "x64").unwrap();
    assert_eq!(found.name, "5e-Homebrew-Manager_0.9.0_x64-portable.zip");
    assert!(portable_asset(&assets, "0.9.1", "x64").is_none());
  }

  #[test]
  fn splits_the_status_curl_appends() {
    assert_eq!(split_status(b"{\"a\":1}\n200"), (&b"{\"a\":1}"[..], 200));
    assert_eq!(split_status(b"{\n}\n404"), (&b"{\n}"[..], 404));
    assert_eq!(split_status(b""), (&b""[..], 0));
  }

  #[test]
  fn reads_only_sha256_digests() {
    assert_eq!(sha256_of_digest(Some("sha256:ABC123")).as_deref(), Some("abc123"));
    assert_eq!(sha256_of_digest(Some("md5:abc")), None);
    assert_eq!(sha256_of_digest(None), None);
  }

  #[test]
  fn swap_replaces_app_files_and_keeps_user_data() {
    let root = temp_dir("update-swap");
    let app = root.join("app");
    write(&app.join("my-renamed.exe"), "old exe");
    write(&app.join("guides/old-guide.md"), "old");
    write(&app.join("data/hbm-config.json"), "user config");
    write(&app.join("portable"), "");
    let staged = root.join("staged");
    write(&staged.join("homebrew-manager.exe"), "new exe");
    write(&staged.join("guides/new-guide.md"), "new");
    write(&staged.join("customizer/patch-deploy/reskin.patch"), "patch");
    write(&staged.join("data/README.md"), "zip readme");
    write(&staged.join("portable"), "");

    let exe = app.join("my-renamed.exe");
    let new_exe = swap_in(&staged, &app, &exe, &root.join("old")).unwrap();

    assert_eq!(new_exe, exe);
    assert_eq!(fs::read_to_string(&exe).unwrap(), "new exe");
    assert!(app.join("guides/new-guide.md").exists());
    assert!(!app.join("guides/old-guide.md").exists(), "a new copy's folder replaces the old one");
    assert!(app.join("customizer/patch-deploy/reskin.patch").exists());
    assert_eq!(fs::read_to_string(app.join("data/hbm-config.json")).unwrap(), "user config");
    assert!(!app.join("data/README.md").exists(), "data/ is left alone");
    assert_eq!(fs::read_to_string(root.join("old/my-renamed.exe")).unwrap(), "old exe");
  }

  #[test]
  fn a_failed_move_puts_everything_back() {
    let root = temp_dir("update-rollback");
    let app = root.join("app");
    write(&app.join("app.exe"), "old exe");
    write(&app.join("guides/old-guide.md"), "old");
    let staged = root.join("staged");
    write(&staged.join("app.exe"), "new exe");
    write(&staged.join("guides/new-guide.md"), "new");

    // Moves: old exe aside, new exe in, old guides aside, new guides in (fails).
    let mut calls = 0;
    let mut mv = |from: &Path, to: &Path| {
      calls += 1;
      if calls == 4 {
        return Err(std::io::Error::other("forced"));
      }
      fs::rename(from, to)
    };
    let exe = app.join("app.exe");
    let err = swap_with(&staged, &app, &exe, &root.join("old"), &mut mv).unwrap_err();

    assert!(err.contains("forced"), "{err}");
    assert_eq!(fs::read_to_string(&exe).unwrap(), "old exe");
    assert!(app.join("guides/old-guide.md").exists());
    assert!(!app.join("guides/new-guide.md").exists());
    assert_eq!(fs::read_to_string(staged.join("app.exe")).unwrap(), "new exe");
  }

  #[test]
  fn finishing_clears_the_update_folder_but_keeps_a_newer_download() {
    let done = temp_dir("update-finish-done");
    write(&done.join("old/app.exe"), "old exe");
    write(&done.join(READY_FILE), &format!(r#"{{"version":"{}"}}"#, current_version()));
    finish_in(&done, Duration::from_secs(1));
    assert!(!done.exists());

    let pending = temp_dir("update-finish-pending");
    write(&pending.join(READY_FILE), r#"{"version":"999.0.0"}"#);
    finish_in(&pending, Duration::from_secs(1));
    assert!(pending.join(READY_FILE).exists());
  }
}
