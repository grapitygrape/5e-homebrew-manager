//! Prepare's homebrew refresh: brings the listed files up to the homebrew
//! repo's version without ever losing an edit. A file is only replaced when its
//! exact content is in the repo's git history, so it can be read back from there.
//! Manage Homebrew Files shows the same answer as a badge (`brew_statuses`).

use crate::config::{resolve_paths, slash_path, IGNORED_HOMEBREW};
use crate::pipeline::Logger;
use crate::repos::{git_capture, git_has_commit};
use serde::Serialize;
use serde_json::Value;
use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

fn build_source_file_map(source_folder: &Path) -> HashMap<String, PathBuf> {
  let mut map = HashMap::new();
  fn walk(dir: &Path, map: &mut HashMap<String, PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else {
      return;
    };
    for entry in entries.flatten() {
      let path = entry.path();
      let name = entry.file_name().to_string_lossy().to_string();
      if name.starts_with('.') || name.starts_with('_') || name == "node_modules" {
        continue;
      }
      if path.is_dir() {
        walk(&path, map);
      } else if !map.contains_key(&name) {
        map.insert(name, path);
      }
    }
  }
  walk(source_folder, &mut map);
  map
}

/// The remote's branch, or the checkout when there's no remote.
pub(crate) fn published_rev(repo: &Path) -> &'static str {
  if git_has_commit(repo, "origin/HEAD") {
    "origin/HEAD"
  } else {
    "HEAD"
  }
}

/// A git pathspec for a filename in any folder.
pub(crate) fn in_any_folder(name: &str) -> String {
  let mut spec = ":(top,glob)**/".to_string();
  for c in name.chars() {
    if matches!(c, '\\' | '*' | '?' | '[') {
      spec.push('\\');
    }
    spec.push(c);
  }
  spec
}

/// Whether `file` is, byte for byte, a version the homebrew repo has had. False
/// when git can't say, so an unknown file counts as edited.
///
/// Looks on the remote's branch rather than the checkout, which a rollback can
/// leave behind the working file. Searches by filename, not path, since the
/// repo moves files between folders; with no path at all a miss takes a minute.
fn is_repo_version(repo: &Path, repo_file: &Path, file: &Path) -> bool {
  let (Ok(rel), Some(name)) = (repo_file.strip_prefix(repo), repo_file.file_name()) else {
    return false;
  };
  // --path applies the repo's line-ending rules, as a commit would.
  let as_path = format!("--path={}", slash_path(rel));
  let Some(blob) = git_capture(repo, &["hash-object", &as_path, "--", &file.to_string_lossy()]) else {
    return false;
  };
  let spec = in_any_folder(&name.to_string_lossy());
  let rev = published_rev(repo);
  let find = format!("--find-object={blob}");
  git_capture(repo, &["log", rev, "-m", "-1", "--format=%H", &find, "--", &spec]).is_some_and(|found| !found.is_empty())
}

/// Whether the repo's copy differs from the one at `since`. True when unknown.
fn repo_copy_changed(repo: &Path, repo_file: &Path, since: Option<&str>) -> bool {
  let (Some(since), Ok(rel)) = (since, repo_file.strip_prefix(repo)) else {
    return true;
  };
  let spec = format!(":(top,literal){}", slash_path(rel));
  git_capture(repo, &["diff", "--name-only", since, "HEAD", "--", &spec]).is_none_or(|changed| !changed.is_empty())
}

fn same_contents(a: &Path, b: &Path) -> bool {
  matches!((fs::read(a), fs::read(b)), (Ok(a), Ok(b)) if a == b)
}

/// Refresh every listed file from the homebrew repo. `last_prepare` is the
/// repo's commit at the last Prepare: a kept file only warns when the repo's
/// copy changed since, or the same files would warn on every run.
pub(crate) fn refresh_listed_brews(
  brew_dir: &Path,
  repo_homebrew: &Path,
  to_import: &HashSet<String>,
  last_prepare: Option<&str>,
  dry_run: bool,
  logger: &mut Logger,
) {
  let source_map = build_source_file_map(repo_homebrew);
  let mut listed: Vec<&String> = to_import.iter().collect();
  listed.sort();
  let (mut updated, mut kept) = (0usize, 0usize);
  for file_name in listed {
    let target_path = brew_dir.join(file_name);
    let Some(src_path) = source_map.get(file_name) else {
      continue;
    };
    if !target_path.exists() || same_contents(src_path, &target_path) {
      continue;
    }
    if !is_repo_version(repo_homebrew, src_path, &target_path) {
      kept += 1;
      if repo_copy_changed(repo_homebrew, src_path, last_prepare) {
        logger.warn(format!(
          "Kept your edited {file_name}. The homebrew repo's copy has changed too, and yours doesn't have those changes."
        ));
      } else {
        logger.info(format!("Kept your edited {file_name}"));
      }
      continue;
    }
    if dry_run {
      logger.info(format!("[dry-run] Would update homebrew from 5e-homebrew: {file_name}"));
    } else if let Err(e) = fs::copy(src_path, &target_path) {
      logger.warn(format!("Couldn't update {file_name} from 5e-homebrew: {e}"));
      continue;
    } else {
      logger.info(format!("Updated homebrew from 5e-homebrew: {file_name}"));
    }
    updated += 1;
  }
  logger.info(format!(
    "Checked {} toImport file(s); {updated} {}, {kept} edited and kept.",
    to_import.len(),
    if dry_run { "would update" } else { "updated" }
  ));
}

/// How a working file stands against the homebrew repo's checkout.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum BrewState {
  /// The repo has no such file.
  Local,
  /// Differs, and isn't a version the repo has had: Prepare keeps it.
  Edited,
  /// An older version from the repo: Prepare updates it, if the names match.
  Outdated,
  Same,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BrewStatus {
  pub state: BrewState,
  /// The repo's copy, as `folder/file.json`. None when local.
  pub repo_file: Option<String>,
}

fn read_json(path: &Path) -> Option<Value> {
  serde_json::from_str(&fs::read_to_string(path).ok()?).ok()
}

/// The repo's copy of one working file, by name or else by source id.
pub(crate) fn repo_copy_of(file: &Path, repo: &Path) -> Option<PathBuf> {
  let name = file.file_name()?.to_string_lossy().to_string();
  build_source_file_map(repo).remove(&name).or_else(|| {
    let by_source = read_json(&repo.join("_generated/index-sources.json"));
    renamed_from(file, repo, by_source.as_ref())
  })
}

/// The repo's copy of a file whose name isn't in the repo, by its first source
/// id. The later ids are often other people's sources that it borrows from.
fn renamed_from(file: &Path, repo: &Path, by_source: Option<&Value>) -> Option<PathBuf> {
  let doc = read_json(file)?;
  let id = doc.pointer("/_meta/sources/0/json")?.as_str()?;
  let path = repo.join(by_source?.get(id)?.as_str()?);
  path.is_file().then_some(path)
}

/// Every brew in the working folder against the homebrew repo.
pub(crate) fn brew_statuses(brew_dir: &Path, repo_homebrew: &Path) -> BTreeMap<String, BrewStatus> {
  let source_map = build_source_file_map(repo_homebrew);
  let by_source = read_json(&repo_homebrew.join("_generated/index-sources.json"));
  let mut out = BTreeMap::new();
  let Ok(entries) = fs::read_dir(brew_dir) else {
    return out;
  };
  for entry in entries.flatten() {
    let file = entry.path();
    let name = entry.file_name().to_string_lossy().to_string();
    if !file.is_file() || !name.ends_with(".json") || IGNORED_HOMEBREW.contains(&name.to_lowercase().as_str()) {
      continue;
    }
    let repo_file = source_map
      .get(&name)
      .cloned()
      .or_else(|| renamed_from(&file, repo_homebrew, by_source.as_ref()));
    let state = match &repo_file {
      None => BrewState::Local,
      Some(theirs) if same_contents(theirs, &file) => BrewState::Same,
      Some(theirs) if is_repo_version(repo_homebrew, theirs, &file) => BrewState::Outdated,
      Some(_) => BrewState::Edited,
    };
    let repo_file = repo_file.and_then(|p| p.strip_prefix(repo_homebrew).ok().map(slash_path));
    out.insert(name, BrewStatus { state, repo_file });
  }
  out
}

/// The statuses for the site's homebrew folder, the one Prepare refreshes.
/// None without a homebrew repo to compare with.
pub async fn homebrew_repo_status() -> Result<Option<BTreeMap<String, BrewStatus>>, String> {
  tokio::task::spawn_blocking(|| {
    let paths = resolve_paths();
    paths
      .repo_homebrew
      .is_dir()
      .then(|| brew_statuses(&paths.repo_5e.join("homebrew"), &paths.repo_homebrew))
  })
  .await
  .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::repos::git_run;
  use crate::test_util::{temp_dir, TempDir};
  use std::time::{Duration, SystemTime};

  const BREW: &str = "A; Brew's [2024].json";

  fn commit_all(root: &Path, msg: &str) -> String {
    git_run(root, &["add", "-A"]).unwrap();
    git_run(root, &["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-m", msg]).unwrap();
    git_capture(root, &["rev-parse", "HEAD"]).unwrap()
  }

  /// A homebrew repo beside a working folder, with `BREW` committed once per version.
  struct Folders {
    _root: TempDir,
    repo: PathBuf,
    brews: PathBuf,
    commits: Vec<String>,
  }

  fn folders(name: &str, versions: &[&str]) -> Folders {
    let root = temp_dir(name);
    let (repo, brews) = (root.join("repo"), root.join("brews"));
    fs::create_dir_all(repo.join("class")).unwrap();
    fs::create_dir_all(&brews).unwrap();
    git_run(&repo, &["init", "--quiet"]).unwrap();
    let commits = versions
      .iter()
      .map(|text| {
        fs::write(repo.join("class").join(BREW), text).unwrap();
        commit_all(&repo, text)
      })
      .collect();
    Folders { _root: root, repo, brews, commits }
  }

  impl Folders {
    /// Write the working copy, `age` seconds older (or, negative, newer) than now.
    fn working(&self, text: &str, age: i64) {
      let path = self.brews.join(BREW);
      fs::write(&path, text).unwrap();
      let shift = Duration::from_secs(age.unsigned_abs());
      let now = SystemTime::now();
      let when = if age >= 0 { now - shift } else { now + shift };
      fs::File::options().write(true).open(&path).unwrap().set_modified(when).unwrap();
    }

    fn refresh(&self, last_prepare: Option<&str>, dry_run: bool) -> Logger {
      let mut logger = Logger::new(None);
      let listed = HashSet::from([BREW.to_string()]);
      refresh_listed_brews(&self.brews, &self.repo, &listed, last_prepare, dry_run, &mut logger);
      logger
    }

    fn text(&self) -> String {
      fs::read_to_string(self.brews.join(BREW)).unwrap().replace("\r\n", "\n")
    }
  }

  fn logged(logger: &Logger, part: &str) -> bool {
    logger.logs.iter().any(|l| l.message.contains(part) && l.message.contains(BREW))
  }

  #[test]
  fn an_edited_file_is_kept_when_the_repo_copy_is_newer() {
    let f = folders("brew-edited", &["one\n", "two\n"]);
    f.working("one, edited\n", 3600);
    let logger = f.refresh(None, false);
    assert_eq!(f.text(), "one, edited\n");
    assert!(logged(&logger, "Kept your edited"));
  }

  #[test]
  fn an_unedited_older_version_updates_whatever_its_modified_time() {
    let f = folders("brew-old", &["one\n", "two\n"]);
    f.working("one\n", -3600);
    let logger = f.refresh(None, false);
    assert_eq!(f.text(), "two\n");
    assert!(logged(&logger, "Updated"));
    assert!(logger.warnings.is_empty());
  }

  #[test]
  fn an_unedited_file_the_repo_moved_to_another_folder_updates() {
    let mut f = folders("brew-moved", &["one\n"]);
    fs::create_dir_all(f.repo.join("collection")).unwrap();
    fs::rename(f.repo.join("class").join(BREW), f.repo.join("collection").join(BREW)).unwrap();
    fs::write(f.repo.join("collection").join(BREW), "two\n").unwrap();
    f.commits.push(commit_all(&f.repo, "move"));
    f.working("one\n", -3600);
    f.refresh(None, false);
    assert_eq!(f.text(), "two\n");
  }

  #[test]
  fn a_rolled_back_repo_rolls_back_an_unedited_file() {
    let mut f = folders("brew-rollback", &["one\n", "two\n"]);
    let clone = f.repo.with_file_name("clone");
    git_run(&f.brews, &["clone", "--quiet", f.repo.to_str().unwrap(), clone.to_str().unwrap()]).unwrap();
    git_run(&clone, &["checkout", "--quiet", &f.commits[0]]).unwrap();
    f.repo = clone;
    f.working("two\n", -3600);
    f.refresh(None, false);
    assert_eq!(f.text(), "one\n");
  }

  #[test]
  fn without_git_history_a_differing_file_is_kept() {
    let f = folders("brew-no-git", &[]);
    fs::write(f.repo.join("class").join(BREW), "two\n").unwrap();
    f.working("one\n", 3600);
    let logger = f.refresh(None, false);
    assert_eq!(f.text(), "one\n");
    assert!(logged(&logger, "Kept your edited"));
  }

  #[test]
  fn a_kept_file_warns_only_when_the_repo_copy_changed_since_the_last_prepare() {
    let f = folders("brew-warn", &["one\n", "two\n"]);
    f.working("one, edited\n", 3600);
    let same = f.refresh(Some(&f.commits[1]), false);
    assert!(logged(&same, "Kept your edited"));
    assert!(same.warnings.is_empty());
    let changed = f.refresh(Some(&f.commits[0]), false);
    assert_eq!(changed.warnings.len(), 1);
  }

  #[test]
  fn a_dry_run_reports_the_update_and_changes_nothing() {
    let f = folders("brew-dry", &["one\n", "two\n"]);
    f.working("one\n", -3600);
    let logger = f.refresh(None, true);
    assert_eq!(f.text(), "one\n");
    assert!(logged(&logger, "Would update"));
  }

  #[test]
  fn a_copy_that_fails_warns_and_is_not_counted_as_updated() {
    let f = folders("brew-locked", &["one\n", "two\n"]);
    f.working("one\n", 3600);
    let path = f.brews.join(BREW);
    let writable = fs::metadata(&path).unwrap().permissions();
    let mut locked = writable.clone();
    locked.set_readonly(true);
    fs::set_permissions(&path, locked).unwrap();
    let logger = f.refresh(None, false);
    fs::set_permissions(&path, writable).unwrap();
    assert_eq!(logger.warnings.len(), 1);
    assert!(!logged(&logger, "Updated"));
  }

  #[test]
  fn statuses_tell_edited_outdated_and_matching_files_apart() {
    let f = folders("status-states", &["one\n", "two\n"]);
    let state = |text: &str| {
      f.working(text, 0);
      brew_statuses(&f.brews, &f.repo)[BREW].clone()
    };
    assert_eq!(state("one\n").state, BrewState::Outdated);
    assert_eq!(state("one, edited\n").state, BrewState::Edited);
    let same = state(&fs::read_to_string(f.repo.join("class").join(BREW)).unwrap());
    assert_eq!(same, BrewStatus { state: BrewState::Same, repo_file: Some(format!("class/{BREW}")) });
  }

  #[test]
  fn a_renamed_file_is_found_by_its_first_source_id_only() {
    let brew = |ids: &[&str]| {
      let sources: Vec<Value> = ids.iter().map(|id| serde_json::json!({ "json": id })).collect();
      serde_json::json!({ "_meta": { "sources": sources } }).to_string()
    };
    let f = folders("status-renamed", &[&brew(&["Theirs"]), "{}"]);
    fs::create_dir_all(f.repo.join("_generated")).unwrap();
    let index = serde_json::json!({ "Theirs": format!("class/{BREW}") }).to_string();
    fs::write(f.repo.join("_generated/index-sources.json"), index).unwrap();
    fs::write(f.brews.join("Renamed.json"), brew(&["Theirs"])).unwrap();
    fs::write(f.brews.join("Borrows.json"), brew(&["Mine", "Theirs"])).unwrap();

    let all = brew_statuses(&f.brews, &f.repo);
    assert_eq!(
      all["Renamed.json"],
      BrewStatus { state: BrewState::Outdated, repo_file: Some(format!("class/{BREW}")) }
    );
    assert_eq!(all["Borrows.json"], BrewStatus { state: BrewState::Local, repo_file: None });
  }
}
