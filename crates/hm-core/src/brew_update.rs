//! The homebrew repo version an edited brew started from, so Manage Homebrew
//! Files can tell the repo's changes from the user's (engine/brew-update.ts
//! compares the three copies). Reads only.

use crate::brew_refresh::{in_any_folder, published_rev, repo_copy_of};
use crate::config::resolve_paths;
use crate::repos::{ensure_full_history, git_capture};
use serde::Serialize;
use serde_json::Value;
use std::collections::hash_map::DefaultHasher;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::Path;

/// Versions read at once. Each is a git process and a parse of a file that can be 10 MB.
const READERS: usize = 6;

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum UpdateOutcome {
  /// The repo's copy isn't the version the file started from.
  Waiting,
  /// It started from the repo's copy, or from one newer than the checkout.
  UpToDate,
  /// No version has half its entries: a separate conversion, not an edit.
  TooDifferent,
  /// The repo's history couldn't be read.
  NoHistory,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSource {
  pub outcome: UpdateOutcome,
  /// The version it started from and the repo's copy, only when waiting.
  pub base: Option<String>,
  pub theirs: Option<String>,
}

impl UpdateSource {
  fn only(outcome: UpdateOutcome) -> Self {
    Self { outcome, base: None, theirs: None }
  }
}

/// Hash with object keys in order, so key order isn't a difference.
fn hash_value(v: &Value, h: &mut DefaultHasher) {
  match v {
    Value::Object(map) => {
      let mut keys: Vec<&String> = map.keys().collect();
      keys.sort();
      (0u8, keys.len()).hash(h);
      for k in keys {
        k.hash(h);
        hash_value(&map[k], h);
      }
    }
    Value::Array(list) => {
      (1u8, list.len()).hash(h);
      list.iter().for_each(|x| hash_value(x, h));
    }
    other => (2u8, other.to_string()).hash(h),
  }
}

/// A brew as a bag of its parts: each entry, each `_meta` key, each other
/// value. The `_meta` keys carry the dates, which tell two versions with the
/// same entries apart.
struct Parts {
  all: HashMap<u64, usize>,
  entries: HashMap<u64, usize>,
}

fn parts_of(doc: &Value) -> Parts {
  let mut parts = Parts { all: HashMap::new(), entries: HashMap::new() };
  let Some(map) = doc.as_object() else {
    return parts;
  };
  for (prop, value) in map {
    let hashed = |key: &str, v: &Value| {
      let mut h = DefaultHasher::new();
      (prop, key).hash(&mut h);
      hash_value(v, &mut h);
      h.finish()
    };
    match value {
      Value::Array(list) => {
        for e in list {
          let id = hashed("", e);
          *parts.all.entry(id).or_default() += 1;
          *parts.entries.entry(id).or_default() += 1;
        }
      }
      Value::Object(meta) if prop == "_meta" => {
        for (k, v) in meta {
          *parts.all.entry(hashed(k, v)).or_default() += 1;
        }
      }
      other => *parts.all.entry(hashed("", other)).or_default() += 1,
    }
  }
  parts
}

fn shared(a: &HashMap<u64, usize>, b: &HashMap<u64, usize>) -> usize {
  a.iter().map(|(k, n)| (*n).min(b.get(k).copied().unwrap_or(0))).sum()
}

fn size(a: &HashMap<u64, usize>) -> usize {
  a.values().sum()
}

/// The blobs a file has been on `rev`, newest first.
fn versions(repo: &Path, rev: &str, name: &str) -> Vec<String> {
  let spec = in_any_folder(name);
  let log = git_capture(repo, &["log", rev, "-m", "--raw", "--no-abbrev", "--format=", "--", &spec]).unwrap_or_default();
  let mut seen = HashSet::new();
  log
    .lines()
    // ":<mode> <mode> <old blob> <new blob> <status>\t<path>"; a removal's new blob is zeros.
    .filter_map(|line| line.split_whitespace().nth(3))
    .filter(|blob| !blob.starts_with("0000000"))
    .filter(|blob| seen.insert(blob.to_string()))
    .map(str::to_string)
    .collect()
}

struct Match {
  blob: String,
  text: String,
  /// Parts in one copy and not the other.
  distance: usize,
  shared_entries: usize,
}

/// The version closest to `mine`. On a tie the older one wins: the newer would
/// pass its own changes off as the user's, and a clash would go unseen.
fn closest(repo: &Path, blobs: &[String], mine: &Parts) -> Option<Match> {
  let read = |blob: &String| -> Option<Match> {
    let text = git_capture(repo, &["cat-file", "blob", blob])?;
    let theirs = parts_of(&serde_json::from_str(&text).ok()?);
    Some(Match {
      blob: blob.clone(),
      distance: size(&mine.all) + size(&theirs.all) - 2 * shared(&mine.all, &theirs.all),
      shared_entries: shared(&mine.entries, &theirs.entries),
      text,
    })
  };
  let mut best: Option<Match> = None;
  // Oldest first, a few at a time, keeping only the best one's text.
  let oldest: Vec<&String> = blobs.iter().rev().collect();
  for batch in oldest.chunks(READERS) {
    let found: Vec<Option<Match>> = std::thread::scope(|scope| {
      let readers: Vec<_> = batch.iter().map(|blob| scope.spawn(|| read(blob))).collect();
      readers.into_iter().map(|r| r.join().ok().flatten()).collect()
    });
    for m in found.into_iter().flatten() {
      if best.as_ref().is_none_or(|b| m.distance < b.distance) {
        best = Some(m);
      }
    }
  }
  best
}

pub(crate) fn update_source(file: &Path, repo: &Path) -> Result<UpdateSource, String> {
  let theirs_path = repo_copy_of(file, repo).ok_or("The homebrew repo has no such file")?;
  let theirs = fs::read_to_string(&theirs_path).map_err(|e| e.to_string())?;
  let mine = fs::read_to_string(file).map_err(|e| e.to_string())?;
  let mine = parts_of(&serde_json::from_str(&mine).map_err(|e| format!("Invalid JSON: {e}"))?);
  let name = theirs_path.file_name().unwrap_or_default().to_string_lossy().to_string();

  // Setup clones only the latest commit.
  if ensure_full_history(repo).is_err() {
    return Ok(UpdateSource::only(UpdateOutcome::NoHistory));
  }
  let mut blobs = versions(repo, published_rev(repo), &name);
  let in_checkout = versions(repo, "HEAD", &name);
  for blob in &in_checkout {
    if !blobs.contains(blob) {
      blobs.push(blob.clone());
    }
  }
  let Some(base) = closest(repo, &blobs, &mine) else {
    return Ok(UpdateSource::only(UpdateOutcome::NoHistory));
  };
  if base.shared_entries * 2 < size(&mine.entries) {
    return Ok(UpdateSource::only(UpdateOutcome::TooDifferent));
  }
  if in_checkout.first() == Some(&base.blob) || !in_checkout.contains(&base.blob) {
    return Ok(UpdateSource::only(UpdateOutcome::UpToDate));
  }
  Ok(UpdateSource { outcome: UpdateOutcome::Waiting, base: Some(base.text), theirs: Some(theirs) })
}

/// What a file in the site's homebrew folder needs to be updated from the repo.
pub async fn homebrew_update_source(file: String) -> Result<UpdateSource, String> {
  tokio::task::spawn_blocking(move || {
    if Path::new(&file).file_name().is_none_or(|n| n != file.as_str()) {
      return Err("Invalid homebrew filename".to_string());
    }
    let paths = resolve_paths();
    update_source(&paths.repo_5e.join("homebrew").join(file), &paths.repo_homebrew)
  })
  .await
  .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::repos::git_run;
  use crate::test_util::{temp_dir, TempDir};
  use serde_json::json;

  const NAME: &str = "A; Brew.json";

  fn brew(date: u32, feats: &[&str]) -> String {
    let list: Vec<Value> = feats.iter().map(|f| json!({ "name": f, "source": "X" })).collect();
    json!({ "_meta": { "dateLastModified": date }, "feat": list }).to_string()
  }

  /// A repo with each version committed in turn, and a working copy.
  fn setup(name: &str, versions: &[String], mine: &str) -> (TempDir, std::path::PathBuf, std::path::PathBuf) {
    let root = temp_dir(name);
    let repo = root.join("repo");
    fs::create_dir_all(repo.join("feat")).unwrap();
    git_run(&repo, &["init", "--quiet"]).unwrap();
    for text in versions {
      fs::write(repo.join("feat").join(NAME), text).unwrap();
      git_run(&repo, &["add", "-A"]).unwrap();
      git_run(&repo, &["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-m", "v"]).unwrap();
    }
    let file = root.join(NAME);
    fs::write(&file, mine).unwrap();
    (root, repo, file)
  }

  #[test]
  fn finds_the_version_an_edited_file_started_from() {
    let all = [
      brew(1, &["A", "B", "C"]),
      brew(2, &["A", "B2", "C"]),
      brew(3, &["A", "B2", "C", "D", "E"]),
    ];
    let (_root, repo, file) = setup("update-base", &all, &brew(2, &["A", "B2", "C edited"]));
    let found = update_source(&file, &repo).unwrap();
    assert_eq!(found.outcome, UpdateOutcome::Waiting);
    assert_eq!(found.base.as_deref(), Some(all[1].as_str()));
    assert_eq!(found.theirs.as_deref(), Some(all[2].as_str()));
  }

  #[test]
  fn a_tie_goes_to_the_older_version_so_a_clash_still_shows() {
    let all = [brew(1, &["A", "B", "C"]), brew(2, &["A", "B theirs", "C"])];
    let (_root, repo, file) = setup("update-tie", &all, &brew(9, &["A", "B mine", "C"]));
    assert_eq!(update_source(&file, &repo).unwrap().base.as_deref(), Some(all[0].as_str()));
  }

  #[test]
  fn an_edit_of_the_repos_current_version_has_nothing_waiting() {
    let all = [brew(1, &["A", "B"]), brew(2, &["A", "B", "C"])];
    let (_root, repo, file) = setup("update-current", &all, &brew(2, &["A", "B edited", "C"]));
    assert_eq!(update_source(&file, &repo).unwrap(), UpdateSource::only(UpdateOutcome::UpToDate));
  }

  #[test]
  fn a_separate_conversion_is_too_different() {
    let (_root, repo, file) = setup("update-different", &[brew(1, &["A", "B", "C"])], &brew(1, &["A", "X", "Y"]));
    assert_eq!(update_source(&file, &repo).unwrap(), UpdateSource::only(UpdateOutcome::TooDifferent));
  }

  #[test]
  fn a_repo_with_no_history_says_so() {
    let (root, repo, file) = setup("update-no-history", &[], &brew(1, &["A"]));
    fs::write(repo.join("feat").join(NAME), brew(2, &["A"])).unwrap();
    assert_eq!(update_source(&file, &repo).unwrap(), UpdateSource::only(UpdateOutcome::NoHistory));
    drop(root);
  }
}
