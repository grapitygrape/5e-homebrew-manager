//! Publishes conversion guides, reference docs, generated Schema Reference
//! markdown pages, and a `manifest.json` into `<5e>/hbm-guides/`, and checks
//! the live site's published manifest for the Add content prompt.
//!
//! No extra HTTP or crypto crates are added: hashing uses the same 64-bit
//! FNV-1a algorithm as `patch_runner.rs` (shared with TypeScript via fixture)
//! and manifest fetching uses the OS `curl` binary just like `app_update.rs`.

use crate::app_update::current_version;
use crate::config::{read_raw_config, resolve_paths, slash_path};
use crate::pipeline::Logger;
use crate::process::cmd;
use crate::repos::package_version;
use crate::runtime;
use crate::schema_ref::{
  build_all_type_schemas, load_schema_dir, render_schema_index_markdown,
  render_type_schema_markdown,
};
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::ffi::OsStr;
use std::fs;
use std::net::{Ipv4Addr, Ipv6Addr};
use std::path::{Path, PathBuf};

pub const PUBLISHED_GUIDES_DIR: &str = "hbm-guides";
pub const MANIFEST_FILE: &str = "manifest.json";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishedGuidesManifest {
  pub app_version: String,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub schema_version: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub schema_format: Option<String>,
  pub guides_hash: String,
  #[serde(default)]
  pub files: Vec<String>,
  #[serde(default, skip_serializing_if = "Vec::is_empty")]
  pub schema_types: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum ManifestFetchResult {
  Skipped {
    reason: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    url: Option<String>,
  },
  Ok {
    url: String,
    manifest: PublishedGuidesManifest,
  },
  Missing {
    url: String,
    status: u16,
  },
  Error {
    url: String,
    message: String,
  },
}

pub(crate) struct PublishOutcome {
  pub status: String, // "applied" | "ready" | "skipped" | "error"
  pub details: Vec<String>,
}

const FNV_OFFSET: u64 = 0xcbf2_9ce4_8422_2325;
const FNV_PRIME: u64 = 0x0000_0100_0000_01b3;

fn fnv_update(mut h: u64, bytes: &[u8]) -> u64 {
  for &b in bytes {
    h ^= u64::from(b);
    h = h.wrapping_mul(FNV_PRIME);
  }
  h
}

fn fnv_byte(h: u64, byte: u8) -> u64 {
  (h ^ u64::from(byte)).wrapping_mul(FNV_PRIME)
}

/// Deterministic 64-bit FNV-1a hash (16 lowercase hex chars) over all
/// non-hidden files under `dir`, matching `src/lib/engine/audit/published-guides.ts`.
pub fn hash_guides_dir(dir: &Path) -> Result<(String, Vec<String>), String> {
  let mut files: Vec<(String, PathBuf)> = Vec::new();
  collect_non_hidden_files(dir, "", &mut files)?;
  files.sort_by(|a, b| a.0.cmp(&b.0));

  let mut h = FNV_OFFSET;
  let mut rel_paths = Vec::with_capacity(files.len());
  for (rel, abs) in files {
    let raw = fs::read_to_string(&abs)
      .map_err(|e| format!("Couldn't read guide file {}: {e}", abs.display()))?;
    let normalized = raw.replace("\r\n", "\n");
    h = fnv_update(h, rel.as_bytes());
    h = fnv_byte(h, 0);
    h = fnv_update(h, normalized.as_bytes());
    h = fnv_byte(h, 0);
    rel_paths.push(rel);
  }

  Ok((format!("{h:016x}"), rel_paths))
}

fn collect_non_hidden_files(
  dir: &Path,
  prefix: &str,
  out: &mut Vec<(String, PathBuf)>,
) -> Result<(), String> {
  let entries = fs::read_dir(dir)
    .map_err(|e| format!("Couldn't read guides folder {}: {e}", dir.display()))?;
  for entry in entries.flatten() {
    let name = entry.file_name().to_string_lossy().to_string();
    if name.starts_with('.') {
      continue;
    }
    let rel = if prefix.is_empty() {
      name.clone()
    } else {
      format!("{prefix}/{name}")
    };
    let path = entry.path();
    if path.is_dir() {
      collect_non_hidden_files(&path, &rel, out)?;
    } else if path.is_file() {
      out.push((rel, path));
    }
  }
  Ok(())
}

// --- Public URL check (mirrors src/lib/engine/audit/published-guides.ts) ----

const PRIVATE_HOST_SUFFIXES: &[&str] = &[
  ".localhost",
  ".local",
  ".internal",
  ".home.arpa",
  ".lan",
  ".localdomain",
  ".corp",
  ".home",
];

fn is_private_ipv4(ip: Ipv4Addr) -> bool {
  let [a, b, _, _] = ip.octets();
  a == 0
    || a == 10
    || a == 127
    || (a == 169 && b == 254)
    || (a == 172 && (16..=31).contains(&b))
    || (a == 192 && b == 168)
    || (a == 100 && (64..=127).contains(&b))
}

fn is_private_ipv6(ip: Ipv6Addr) -> bool {
  if ip.is_unspecified() || ip.is_loopback() {
    return true;
  }
  if let Some(v4) = ip.to_ipv4_mapped() {
    return is_private_ipv4(v4);
  }
  let first = ip.segments()[0];
  // fc00::/7 (ULA) or fe80::/10 (link-local)
  (first & 0xfe00) == 0xfc00 || (first & 0xffc0) == 0xfe80
}

/// Extract the lowercase hostname from an `http://` or `https://` URL.
fn extract_http_host(url: &str) -> Option<String> {
  let trimmed = url.trim();
  let rest = trimmed
    .strip_prefix("https://")
    .or_else(|| trimmed.strip_prefix("http://"))?;
  // Authority ends at `/`, `?`, or `#`.
  let authority = rest.split(['/', '?', '#']).next()?;
  if authority.is_empty() {
    return None;
  }
  // Drop optional `user:pass@`.
  let host_port = authority.rsplit('@').next()?;
  if host_port.is_empty() {
    return None;
  }
  if let Some(bracketed) = host_port.strip_prefix('[') {
    let end = bracketed.find(']')?;
    let inner = &bracketed[..end];
    // Strip optional zone id (`%eth0` or `%25eth0`).
    let ip_part = inner.split('%').next().unwrap_or(inner);
    return Some(format!("[{}]", ip_part.to_ascii_lowercase()));
  }
  let host = host_port.split(':').next()?;
  if host.is_empty() {
    return None;
  }
  Some(host.trim_end_matches('.').to_ascii_lowercase())
}

/// True when `url` is an `http(s)` URL with a publicly routable host.
pub fn is_public_site_url(url: &str) -> bool {
  let Some(host) = extract_http_host(url) else {
    return false;
  };
  if host.is_empty() || host == "localhost" {
    return false;
  }
  if PRIVATE_HOST_SUFFIXES.iter().any(|s| host.ends_with(s)) {
    return false;
  }
  if let Some(v6_str) = host.strip_prefix('[').and_then(|s| s.strip_suffix(']')) {
    return v6_str.parse::<Ipv6Addr>().is_ok_and(|ip| !is_private_ipv6(ip));
  }
  if let Ok(v4) = host.parse::<Ipv4Addr>() {
    return !is_private_ipv4(v4);
  }
  if !host.contains('.') {
    return false;
  }
  true
}

// --- Config-based source directory resolution -------------------------------

fn configured_source_dir(config: &Map<String, Value>, key: &str, data_dir: &Path) -> Option<PathBuf> {
  let raw = config
    .get(key)
    .and_then(|v| v.get("path"))
    .and_then(Value::as_str)
    .map(str::trim)
    .filter(|s| !s.is_empty())?;
  let p = PathBuf::from(raw);
  if p.is_absolute() || data_dir.as_os_str().is_empty() {
    Some(p)
  } else {
    Some(data_dir.join(p))
  }
}

fn resolve_guides_dir(config: &Map<String, Value>, data_dir: &Path) -> Option<PathBuf> {
  configured_source_dir(config, "guides", data_dir)
    .filter(|p| p.is_dir())
    .or_else(runtime::guides_dir)
}

fn resolve_schema_dir(
  config: &Map<String, Value>,
  data_dir: &Path,
  repo_utils: &Path,
) -> Option<PathBuf> {
  if let Some(p) = configured_source_dir(config, "schema", data_dir).filter(|p| p.is_dir()) {
    return Some(p);
  }
  if !repo_utils.as_os_str().is_empty() {
    let candidate = repo_utils.join("schema").join("brew");
    if candidate.is_dir() {
      return Some(candidate);
    }
  }
  None
}

// --- Publishing into <5e>/<target>/ -----------------------------------------

pub(crate) fn publish_guides_from_config(
  root_dir: &Path,
  target: &str,
  data_dir: &Path,
  dry_run: bool,
  logger: &mut Logger,
) -> Result<PublishOutcome, String> {
  let config = read_raw_config();
  let paths = resolve_paths();
  let guides_dir = resolve_guides_dir(&config, data_dir);
  let schema_dir = resolve_schema_dir(&config, data_dir, &paths.repo_utils);
  let schema_version = if !paths.repo_utils.as_os_str().is_empty() {
    package_version(&paths.repo_utils)
  } else {
    None
  };
  publish_guides_to_site(
    root_dir,
    target,
    guides_dir.as_deref(),
    schema_dir.as_deref(),
    schema_version.as_deref(),
    dry_run,
    logger,
  )
}

pub(crate) fn publish_guides_to_site(
  root_dir: &Path,
  target: &str,
  guides_dir: Option<&Path>,
  schema_dir: Option<&Path>,
  schema_version: Option<&str>,
  dry_run: bool,
  logger: &mut Logger,
) -> Result<PublishOutcome, String> {
  let Some(guides_dir) = guides_dir.filter(|p| p.is_dir()) else {
    let msg = "No guides folder found; skipping published guides.".to_string();
    logger.warn(&msg);
    return Ok(PublishOutcome { status: "skipped".into(), details: vec![msg] });
  };

  let (guides_hash, guide_files) = hash_guides_dir(guides_dir)?;
  let type_schemas = match schema_dir.filter(|p| p.is_dir()) {
    Some(dir) => {
      let schemas = load_schema_dir(dir)?;
      build_all_type_schemas(&schemas)
    }
    None => Vec::new(),
  };

  let mut schema_types: Vec<String> = type_schemas.iter().map(|t| t.array_prop.clone()).collect();
  schema_types.sort();

  if dry_run {
    logger.info(format!(
      "[dry-run] Would publish {} guide file(s) and {} schema reference page(s) to {target}/ (hash {guides_hash})",
      guide_files.len(),
      schema_types.len()
    ));
    return Ok(PublishOutcome {
      status: "ready".into(),
      details: vec![format!("Guides: {}", slash_path(guides_dir))],
    });
  }

  let dest_dir = root_dir.join(target);
  if dest_dir.exists() {
    fs::remove_dir_all(&dest_dir)
      .map_err(|e| format!("Couldn't clean {}: {e}", dest_dir.display()))?;
  }
  fs::create_dir_all(&dest_dir)
    .map_err(|e| format!("Couldn't create {}: {e}", dest_dir.display()))?;

  // 1. Copy every non-hidden guide / reference file preserving subdirectories.
  for rel in &guide_files {
    let src = guides_dir.join(rel);
    let dst = dest_dir.join(rel);
    if let Some(parent) = dst.parent() {
      fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::copy(&src, &dst)
      .map_err(|e| format!("Couldn't copy guide {rel}: {e}"))?;
  }

  // 2. Write generated Schema Reference markdown pages.
  if !type_schemas.is_empty() {
    let schema_out = dest_dir.join("schema");
    fs::create_dir_all(&schema_out).map_err(|e| e.to_string())?;
    let index_md = render_schema_index_markdown(&type_schemas, schema_version);
    fs::write(schema_out.join("index.md"), index_md)
      .map_err(|e| format!("Couldn't write schema/index.md: {e}"))?;
    for ts in &type_schemas {
      let page_md = render_type_schema_markdown(ts, schema_version);
      let file_name = format!("{}.md", ts.array_prop);
      fs::write(schema_out.join(&file_name), page_md)
        .map_err(|e| format!("Couldn't write schema/{file_name}: {e}"))?;
    }
  }

  // 3. Write manifest.json.
  let manifest = PublishedGuidesManifest {
    app_version: current_version().to_string(),
    schema_version: schema_version.map(String::from),
    schema_format: (!schema_types.is_empty()).then(|| "markdown".to_string()),
    guides_hash: guides_hash.clone(),
    files: guide_files.clone(),
    schema_types: schema_types.clone(),
  };
  let manifest_json = serde_json::to_string_pretty(&manifest)
    .map_err(|e| format!("Couldn't serialize manifest.json: {e}"))?;
  fs::write(dest_dir.join(MANIFEST_FILE), format!("{manifest_json}\n"))
    .map_err(|e| format!("Couldn't write {target}/{MANIFEST_FILE}: {e}"))?;

  logger.info(format!(
    "Published {} guide file(s) and {} schema reference page(s) to {target}/ (hash {guides_hash})",
    guide_files.len(),
    schema_types.len()
  ));

  Ok(PublishOutcome {
    status: "applied".into(),
    details: vec![format!("Guides: {}", slash_path(guides_dir))],
  })
}

// --- Live site manifest fetch (backend-side to avoid CORS and SSRF) ---------

fn system_curl() -> PathBuf {
  match std::env::var_os("SystemRoot") {
    Some(root) if cfg!(windows) => PathBuf::from(root).join("System32").join("curl.exe"),
    _ => PathBuf::from("curl"),
  }
}

fn split_http_status(out: &[u8]) -> (&[u8], u16) {
  let cut = out.iter().rposition(|&b| b == b'\n').unwrap_or(0);
  let code = String::from_utf8_lossy(&out[cut..]).trim().parse().unwrap_or(0);
  (&out[..cut], code)
}

/// Fetch `${site_url}/hbm-guides/manifest.json` using the OS `curl` binary.
pub fn fetch_manifest_for_url(site_url: &str) -> ManifestFetchResult {
  let base = site_url.trim().trim_end_matches('/').to_string();
  if base.is_empty() {
    return ManifestFetchResult::Skipped { reason: "no-url".into(), url: None };
  }
  if !is_public_site_url(&base) {
    return ManifestFetchResult::Skipped { reason: "non-public".into(), url: Some(base) };
  }

  let manifest_url = format!("{base}/{PUBLISHED_GUIDES_DIR}/{MANIFEST_FILE}");
  let curl_bin = system_curl();
  let args: [&OsStr; 9] = [
    OsStr::new("-sSL"),
    OsStr::new("--max-time"),
    OsStr::new("4"),
    OsStr::new("-A"),
    OsStr::new("5e-homebrew-manager"),
    OsStr::new("-w"),
    OsStr::new("\n%{http_code}"),
    OsStr::new("--"),
    OsStr::new(&manifest_url),
  ];

  let out = match cmd(&curl_bin).args(args).output() {
    Ok(o) => o,
    Err(e) => {
      return ManifestFetchResult::Error {
        url: base,
        message: format!("Couldn't run curl: {e}"),
      };
    }
  };

  if !out.status.success() {
    let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
    return ManifestFetchResult::Error {
      url: base,
      message: if err.is_empty() { "Request failed".into() } else { err },
    };
  }

  let (body, status) = split_http_status(&out.stdout);
  if status == 404 || status == 410 {
    return ManifestFetchResult::Missing { url: base, status };
  }
  if status != 200 {
    return ManifestFetchResult::Error {
      url: base,
      message: format!("HTTP {status}"),
    };
  }

  match serde_json::from_slice::<PublishedGuidesManifest>(body) {
    Ok(manifest) if !manifest.guides_hash.trim().is_empty() => {
      ManifestFetchResult::Ok { url: base, manifest }
    }
    Ok(_) => ManifestFetchResult::Error {
      url: base,
      message: "Published manifest is missing guidesHash".into(),
    },
    Err(e) => ManifestFetchResult::Error {
      url: base,
      message: format!("Invalid manifest JSON: {e}"),
    },
  }
}

/// Async entry point for Tauri and `hm-backend`: reads `toolsUrl` from config
/// (never accepts an arbitrary URL from callers) and fetches its manifest.
pub async fn fetch_published_guides_manifest() -> Result<ManifestFetchResult, String> {
  tokio::task::spawn_blocking(|| {
    let paths = resolve_paths();
    fetch_manifest_for_url(&paths.site_url)
  })
  .await
  .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::runtime::source_repo_root;
  use crate::test_util::temp_dir;

  #[test]
  fn shared_guides_hash_fixture_matches() {
    let fixture_root =
      source_repo_root().join("src/lib/engine/__tests__/fixtures/published-guides");
    let (hash, files) = hash_guides_dir(&fixture_root.join("guides")).unwrap();
    assert_eq!(files, vec!["alpha.md", "sub/beta.md"]);

    let expected_raw = fs::read_to_string(fixture_root.join("expected.json")).unwrap();
    let expected: Value = serde_json::from_str(&expected_raw).unwrap();
    assert_eq!(hash, expected["guidesHash"].as_str().unwrap());
  }

  #[test]
  fn hash_normalizes_crlf_and_ignores_hidden_files() {
    let dir = temp_dir("guides-hash");
    fs::write(dir.join("a.md"), "line 1\r\nline 2\r\n").unwrap();
    fs::write(dir.join(".hidden"), "ignore me").unwrap();
    fs::create_dir_all(dir.join(".git")).unwrap();
    fs::write(dir.join(".git/config"), "ignore me too").unwrap();
    let (hash_crlf, files_crlf) = hash_guides_dir(&dir).unwrap();

    let dir_lf = temp_dir("guides-hash-lf");
    fs::write(dir_lf.join("a.md"), "line 1\nline 2\n").unwrap();
    let (hash_lf, files_lf) = hash_guides_dir(&dir_lf).unwrap();

    assert_eq!(files_crlf, vec!["a.md"]);
    assert_eq!(files_lf, vec!["a.md"]);
    assert_eq!(hash_crlf, hash_lf);
  }

  #[test]
  fn public_site_url_classification_rejects_local_and_private_hosts() {
    // Public URLs
    assert!(is_public_site_url("https://tools.example.com"));
    assert!(is_public_site_url("https://my-site.pages.dev/5e/"));
    assert!(is_public_site_url("http://1.1.1.1:8080"));
    assert!(is_public_site_url("https://[2606:4700:4700::1111]/site"));

    // Empty / non-HTTP / malformed
    assert!(!is_public_site_url(""));
    assert!(!is_public_site_url("ftp://example.com"));
    assert!(!is_public_site_url("file:///C:/site"));

    // Localhost & LAN hostnames
    assert!(!is_public_site_url("http://localhost:8080"));
    assert!(!is_public_site_url("http://sub.localhost:8080"));
    assert!(!is_public_site_url("http://homelab.local:8080"));
    assert!(!is_public_site_url("http://5e.lan"));
    assert!(!is_public_site_url("http://site.internal"));
    assert!(!is_public_site_url("http://tools.home.arpa"));
    assert!(!is_public_site_url("http://nas:8080"));

    // Private / loopback / link-local / CGNAT IPv4
    assert!(!is_public_site_url("http://127.0.0.1:8080"));
    assert!(!is_public_site_url("http://0.0.0.0:8080"));
    assert!(!is_public_site_url("http://10.0.0.5:8080"));
    assert!(!is_public_site_url("http://172.16.0.1"));
    assert!(!is_public_site_url("http://172.31.255.254"));
    assert!(is_public_site_url("http://172.32.0.1"));
    assert!(!is_public_site_url("http://192.168.1.50:8080"));
    assert!(!is_public_site_url("http://169.254.1.1"));
    assert!(!is_public_site_url("http://100.64.0.1"));
    assert!(!is_public_site_url("http://100.127.255.254"));
    assert!(is_public_site_url("http://100.128.0.1"));

    // Loopback / ULA / link-local / IPv4-mapped IPv6
    assert!(!is_public_site_url("http://[::1]:8080"));
    assert!(!is_public_site_url("http://[::]:8080"));
    assert!(!is_public_site_url("http://[fd12:3456::1]:8080"));
    assert!(!is_public_site_url("http://[fe80::1]:8080"));
    assert!(!is_public_site_url("http://[::ffff:192.168.1.1]:8080"));
  }

  #[test]
  fn publish_guides_writes_files_schema_markdown_and_manifest() {
    let fixture_root =
      source_repo_root().join("src/lib/engine/__tests__/fixtures/published-guides");
    let site = temp_dir("pub-guides-site");
    let mut logger = Logger::new(None);

    // Pre-populate a stale file that should be wiped on publish.
    fs::create_dir_all(site.join("hbm-guides")).unwrap();
    fs::write(site.join("hbm-guides/stale.md"), "old").unwrap();

    let outcome = publish_guides_to_site(
      &site,
      PUBLISHED_GUIDES_DIR,
      Some(&fixture_root.join("guides")),
      Some(&fixture_root.join("schema")),
      Some("0.17.40"),
      false,
      &mut logger,
    )
    .unwrap();

    assert_eq!(outcome.status, "applied");
    assert!(!site.join("hbm-guides/stale.md").exists());
    assert!(site.join("hbm-guides/alpha.md").is_file());
    assert!(site.join("hbm-guides/sub/beta.md").is_file());
    assert!(site.join("hbm-guides/schema/index.md").is_file());
    assert!(site.join("hbm-guides/schema/spell.md").is_file());
    assert!(site.join("hbm-guides/schema/magicvariant.md").is_file());

    let manifest_raw = fs::read_to_string(site.join("hbm-guides/manifest.json")).unwrap();
    let manifest: PublishedGuidesManifest = serde_json::from_str(&manifest_raw).unwrap();
    assert_eq!(manifest.app_version, current_version());
    assert_eq!(manifest.schema_version.as_deref(), Some("0.17.40"));
    assert_eq!(manifest.schema_format.as_deref(), Some("markdown"));
    assert_eq!(manifest.files, vec!["alpha.md", "sub/beta.md"]);
    assert_eq!(manifest.schema_types, vec!["magicvariant", "spell"]);

    let expected: Value =
      serde_json::from_str(&fs::read_to_string(fixture_root.join("expected.json")).unwrap())
        .unwrap();
    assert_eq!(manifest.guides_hash, expected["guidesHash"].as_str().unwrap());
  }

  #[test]
  fn publish_guides_dry_run_does_not_write() {
    let fixture_root =
      source_repo_root().join("src/lib/engine/__tests__/fixtures/published-guides");
    let site = temp_dir("pub-guides-dry");
    let mut logger = Logger::new(None);

    let outcome = publish_guides_to_site(
      &site,
      PUBLISHED_GUIDES_DIR,
      Some(&fixture_root.join("guides")),
      Some(&fixture_root.join("schema")),
      Some("0.17.40"),
      true,
      &mut logger,
    )
    .unwrap();

    assert_eq!(outcome.status, "ready");
    assert!(!site.join("hbm-guides").exists());
  }

  #[test]
  fn fetch_manifest_skips_empty_and_private_urls_without_network() {
    assert_eq!(
      fetch_manifest_for_url(""),
      ManifestFetchResult::Skipped { reason: "no-url".into(), url: None }
    );
    assert_eq!(
      fetch_manifest_for_url("http://localhost:8080/"),
      ManifestFetchResult::Skipped {
        reason: "non-public".into(),
        url: Some("http://localhost:8080".into()),
      }
    );
  }
}
