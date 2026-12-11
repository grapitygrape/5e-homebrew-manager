//! Bundled 5etools supported-version manifest (`customizer/upstream.json`).
//!
//! Single source of truth shared between the customizer patch pipeline, Docker,
//! portable Windows builds, and runtime `hm-core` checks. Only the `5e` site
//! checkout is coupled to this version — `5etools-utils` and `5e-homebrew` stay
//! free to track upstream for homebrew validation.

use crate::runtime::resolve_resource_file;
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::fs;
use std::path::Path;

const UPSTREAM_MANIFEST_REL: &str = "customizer/upstream.json";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SupportedSite {
  /// Upstream git tag or `git describe` output (e.g. `"v2.42.0"`).
  pub tag: String,
  /// Normalized semver string without leading `v` (e.g. `"2.42.0"`).
  pub version: String,
  /// Full upstream commit SHA recorded when the Reskin patch was built.
  pub commit: String,
  /// Upstream remote URL.
  pub remote: String,
}

#[derive(Deserialize)]
struct RawUpstreamManifest {
  #[serde(default)]
  remote: String,
  #[serde(default)]
  commit: String,
  #[serde(default)]
  describe: String,
}

/// Strip leading range prefixes (`^`, `~`, `=`, `v`) from a version or tag string.
pub(crate) fn clean_semver(raw: &str) -> String {
  raw
    .trim()
    .trim_start_matches('^')
    .trim_start_matches('~')
    .trim_start_matches('=')
    .trim_start_matches('v')
    .to_string()
}

/// Parse dot-separated numeric version components (ignoring any `-suffix` or `+meta`).
fn semver_parts(raw: &str) -> Option<Vec<u32>> {
  let clean = clean_semver(raw);
  let core = clean.split(['-', '+']).next().unwrap_or("").trim();
  if core.is_empty() {
    return None;
  }
  let parts: Option<Vec<u32>> = core.split('.').map(|p| p.parse::<u32>().ok()).collect();
  parts.filter(|v| !v.is_empty())
}

/// Compare two semver strings numerically (tolerant of `v`, `^`, `~`, `=`, and `-describe` tails).
pub(crate) fn compare_semver(a: &str, b: &str) -> Ordering {
  let va = semver_parts(a).unwrap_or_default();
  let vb = semver_parts(b).unwrap_or_default();
  let len = va.len().max(vb.len());
  for i in 0..len {
    let pa = va.get(i).copied().unwrap_or(0);
    let pb = vb.get(i).copied().unwrap_or(0);
    match pa.cmp(&pb) {
      Ordering::Equal => continue,
      ord => return ord,
    }
  }
  Ordering::Equal
}

/// Parse a `customizer/upstream.json` file into a [`SupportedSite`].
pub fn parse_supported_site(raw: &str) -> Option<SupportedSite> {
  let parsed: RawUpstreamManifest = serde_json::from_str(raw).ok()?;
  let commit = parsed.commit.trim().to_string();
  let tag = parsed.describe.trim().to_string();
  if commit.is_empty() && tag.is_empty() {
    return None;
  }
  let version = clean_semver(tag.split('-').next().unwrap_or(&tag));
  Some(SupportedSite {
    tag,
    version,
    commit,
    remote: parsed.remote.trim().to_string(),
  })
}

/// Read `customizer/upstream.json` from an explicit path.
pub fn load_supported_site_from(path: &Path) -> Option<SupportedSite> {
  let raw = fs::read_to_string(path).ok()?;
  parse_supported_site(&raw)
}

/// Resolve and read the bundled `customizer/upstream.json`.
pub fn load_supported_site() -> Option<SupportedSite> {
  let path = resolve_resource_file(UPSTREAM_MANIFEST_REL)?;
  load_supported_site_from(&path)
}

/// Check whether two commit SHAs match (supporting short prefixes).
pub(crate) fn commits_match(a: &str, b: &str) -> bool {
  let (a, b) = (a.trim(), b.trim());
  if a.is_empty() || b.is_empty() {
    return false;
  }
  let (al, bl) = (a.to_ascii_lowercase(), b.to_ascii_lowercase());
  al == bl || al.starts_with(&bl) || bl.starts_with(&al)
}

/// Assess a local `5e` checkout against the app's bundled supported version.
/// Returns `"supported" | "behind" | "ahead" | "unknown"`.
pub fn assess_site_compatibility(
  current_commit: Option<&str>,
  current_version: Option<&str>,
  supported: Option<&SupportedSite>,
) -> &'static str {
  let Some(sup) = supported else {
    return "unknown";
  };
  if let Some(cur_sha) = current_commit {
    if commits_match(cur_sha, &sup.commit) {
      return "supported";
    }
  }
  match (
    current_version.and_then(semver_parts),
    semver_parts(&sup.version),
  ) {
    (Some(_), Some(_)) => {
      let cur = current_version.unwrap_or_default();
      match compare_semver(cur, &sup.version) {
        Ordering::Equal => "supported",
        Ordering::Less => "behind",
        Ordering::Greater => "ahead",
      }
    }
    _ => "unknown",
  }
}

/// A version (the upstream target, say) against the supported one, by semver only.
pub fn version_compatibility(target: Option<&str>, supported: Option<&SupportedSite>) -> &'static str {
  assess_site_compatibility(None, target, supported)
}

#[cfg(test)]
mod tests {
  use super::*;

  fn sample_supported() -> SupportedSite {
    parse_supported_site(
      r#"{
        "remote": "https://github.com/5etools-mirror-3/5etools-src.git",
        "commit": "01b77a4f43acd1de2822250d1046f1a4d83334ec",
        "describe": "v2.42.0"
      }"#,
    )
    .unwrap()
  }

  #[test]
  fn parses_upstream_manifest() {
    let sup = sample_supported();
    assert_eq!(sup.tag, "v2.42.0");
    assert_eq!(sup.version, "2.42.0");
    assert_eq!(sup.commit, "01b77a4f43acd1de2822250d1046f1a4d83334ec");
  }

  #[test]
  fn parses_describe_with_commit_suffix() {
    let sup = parse_supported_site(r#"{"commit":"abcdef1","describe":"v2.42.1-3-gabcdef1"}"#).unwrap();
    assert_eq!(sup.tag, "v2.42.1-3-gabcdef1");
    assert_eq!(sup.version, "2.42.1");
  }

  #[test]
  fn assesses_compatibility_by_commit_then_semver() {
    let sup = sample_supported();
    // Exact or short commit match wins even without package version
    assert_eq!(
      assess_site_compatibility(Some("01b77a4"), None, Some(&sup)),
      "supported"
    );
    // Semver fallback
    assert_eq!(
      assess_site_compatibility(Some("deadbee"), Some("2.42.0"), Some(&sup)),
      "supported"
    );
    assert_eq!(
      assess_site_compatibility(Some("deadbee"), Some("2.41.5"), Some(&sup)),
      "behind"
    );
    assert_eq!(
      assess_site_compatibility(Some("deadbee"), Some("2.43.0"), Some(&sup)),
      "ahead"
    );
    // Missing manifest or version
    assert_eq!(assess_site_compatibility(Some("deadbee"), None, Some(&sup)), "unknown");
    assert_eq!(assess_site_compatibility(Some("deadbee"), Some("2.42.0"), None), "unknown");
  }
}
