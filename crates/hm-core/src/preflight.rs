//! Fast publish preflight checks shared by `hm-backend check` and `/api/rpc/preflight_publish`.
//!
//! Catches the same site-breaking issues the Deploy Review gate flags before
//! `npm run site:publish` copies files out:
//! 1. Local `5e` checkout is ahead of the bundled supported 5etools version.
//! 2. Any enabled customization module fails a dry-run check.
//! 3. Any active homebrew JSON file (or `homebrew/index.json`) fails to parse.

use crate::config::{read_raw_config, resolve_paths, IGNORED_HOMEBREW};
use crate::modules::{load_modules, modules_dir};
use crate::patch_runner;
use crate::pipeline::Logger;
use crate::repos::{git_capture, package_version};
use crate::supported::{assess_site_compatibility, load_supported_site};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishPreflight {
  pub ok: bool,
  pub errors: Vec<String>,
  pub warnings: Vec<String>,
}

/// Validates `index.json` (if present) and every active top-level `.json` file in `brew_dir`.
/// Files listed in `notUsed` or `IGNORED_HOMEBREW` are skipped.
pub(crate) fn validate_homebrew_dir(brew_dir: &Path) -> Vec<String> {
  if !brew_dir.is_dir() {
    return Vec::new();
  }

  let mut errors = Vec::new();
  let mut not_used: HashSet<String> = HashSet::new();

  let index_path = brew_dir.join("index.json");
  if index_path.is_file() {
    match fs::read_to_string(&index_path)
      .map_err(|e| e.to_string())
      .and_then(|raw| serde_json::from_str::<Value>(&raw).map_err(|e| e.to_string()))
    {
      Ok(val) => {
        if let Some(arr) = val.get("notUsed").and_then(Value::as_array) {
          for item in arr.iter().filter_map(Value::as_str) {
            not_used.insert(item.to_string());
          }
        }
      }
      Err(err) => {
        errors.push(format!("Invalid homebrew/index.json: {err}"));
      }
    }
  }

  let Ok(entries) = fs::read_dir(brew_dir) else {
    return errors;
  };
  let mut files: Vec<_> = entries
    .flatten()
    .map(|e| e.path())
    .filter(|p| p.is_file() && p.extension().and_then(|e| e.to_str()) == Some("json"))
    .collect();
  files.sort();

  for path in files {
    let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
      continue;
    };
    if name == "index.json" || IGNORED_HOMEBREW.contains(&name) || not_used.contains(name) {
      continue;
    }
    match fs::read_to_string(&path)
      .map_err(|e| e.to_string())
      .and_then(|raw| serde_json::from_str::<Value>(&raw).map_err(|e| e.to_string()))
    {
      Ok(_) => {}
      Err(err) => errors.push(format!("Invalid homebrew JSON ({name}): {err}")),
    }
  }

  errors
}

/// Run publish preflight checks against the local `5e` checkout.
pub async fn preflight_publish() -> PublishPreflight {
  tokio::task::spawn_blocking(preflight_publish_blocking)
    .await
    .unwrap_or_else(|e| PublishPreflight {
      ok: false,
      errors: vec![format!("Preflight task failed: {e}")],
      warnings: Vec::new(),
    })
}

fn preflight_publish_blocking() -> PublishPreflight {
  let paths = resolve_paths();
  let mut errors = Vec::new();
  let mut warnings = Vec::new();

  if !paths.repo_5e.is_dir() {
    errors.push(format!("5e site folder not found at {}", paths.repo_5e.display()));
    return PublishPreflight { ok: false, errors, warnings };
  }

  // 1. Supported 5etools version check
  if let Some(supported) = load_supported_site() {
    let head = git_capture(&paths.repo_5e, &["rev-parse", "HEAD"]);
    let current_ver = package_version(&paths.repo_5e);
    let compat = assess_site_compatibility(head.as_deref(), current_ver.as_deref(), Some(&supported));
    let cur_label = current_ver
      .as_deref()
      .map(|v| format!("v{}", v.trim_start_matches('v')))
      .unwrap_or_else(|| "your checkout".to_string());
    if compat == "ahead" {
      errors.push(format!(
        "5etools {cur_label} is newer than the version this app supports ({}). Switch 5e back, update the app, or pass --skip-checks.",
        supported.tag
      ));
    } else if compat == "behind" {
      warnings.push(format!(
        "5etools {cur_label} is older than the supported version ({}).",
        supported.tag
      ));
    }
  }

  // 2. Enabled deploy modules dry-run check
  let config = read_raw_config();
  match load_modules(&modules_dir(), &config) {
    Ok(modules) => {
      let mut logger = Logger::new(None);
      match patch_runner::apply_modules(&paths.repo_5e, &paths.data_dir, &modules, true, &mut logger) {
        Ok(outcome) => {
          for check in outcome.checks {
            if check.status == "error" {
              let detail = if check.details.is_empty() {
                "dry-run check failed".to_string()
              } else {
                check.details.join("; ")
              };
              errors.push(format!("Customization '{}' failed check: {detail}", check.id));
            } else if check.status == "skipped" && !check.details.is_empty() {
              warnings.push(format!(
                "Customization '{}' skipped: {}",
                check.id,
                check.details.join("; ")
              ));
            }
          }
        }
        Err(err) => errors.push(format!("Could not verify customizations: {err}")),
      }
    }
    Err(err) => errors.push(format!("Could not load customization modules: {err}")),
  }

  // 3. Active homebrew JSON parse check
  errors.extend(validate_homebrew_dir(&paths.repo_5e.join("homebrew")));

  PublishPreflight {
    ok: errors.is_empty(),
    errors,
    warnings,
  }
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::test_util::temp_dir;

  #[test]
  fn validate_homebrew_dir_flags_broken_active_files_and_skips_not_used() {
    let dir = temp_dir("preflight-brew");
    fs::write(
      dir.join("index.json"),
      r#"{"toImport":["Good.json","Broken.json"],"notUsed":["IgnoredBroken.json"]}"#,
    )
    .unwrap();
    fs::write(dir.join("Good.json"), r#"{"_meta":{"sources":[]}}"#).unwrap();
    fs::write(dir.join("Broken.json"), r#"{"_meta": [not json}"#).unwrap();
    fs::write(dir.join("IgnoredBroken.json"), r#"{bad}"#).unwrap();

    let errors = validate_homebrew_dir(&dir);
    assert_eq!(errors.len(), 1, "{errors:?}");
    assert!(errors[0].contains("Broken.json"), "{errors:?}");
  }

  #[test]
  fn validate_homebrew_dir_flags_broken_index_json() {
    let dir = temp_dir("preflight-index");
    fs::write(dir.join("index.json"), "{not json").unwrap();
    let errors = validate_homebrew_dir(&dir);
    assert!(errors.iter().any(|e| e.contains("index.json")), "{errors:?}");
  }
}
