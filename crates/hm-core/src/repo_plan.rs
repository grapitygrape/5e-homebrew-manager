//! What Prepare does to each repo. Prepare and the repos overview both read
//! this, so the page can't say something Prepare won't do.

use crate::config::{
  RepoLockEntry, ResolvedPaths, SITE_MODE_LATEST, SITE_MODE_PINNED, SITE_MODE_SUPPORTED,
};
use crate::repos::{commit_timestamp_and_date, RepoStatus};
use crate::supported::{clean_semver, commits_match, SupportedSite};
use crate::upstream::{package_json_at, wanted_utils_at};
use serde::{Deserialize, Serialize};
use std::path::Path;

/// Mode for `5etools-utils` and `5e-homebrew`: track the site being built.
pub const REPO_MODE_FOLLOW: &str = "follow";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RepoPlan {
  Supported,
  Pinned(Option<String>),
  Latest,
  FollowSiteVersion,
  FollowSiteDate,
  NotDownloaded,
}

impl RepoPlan {
  pub fn kind(&self) -> &'static str {
    match self {
      RepoPlan::Supported => "supported",
      RepoPlan::Pinned(_) => "pinned",
      RepoPlan::Latest => "latest",
      RepoPlan::FollowSiteVersion => "followSiteVersion",
      RepoPlan::FollowSiteDate => "followSiteDate",
      RepoPlan::NotDownloaded => "notDownloaded",
    }
  }
}

/// Precedence matches Prepare: follow flags beat the lock, and Download off
/// beats the lock on image repos.
pub fn repo_plan(repo_id: &str, lock: &RepoLockEntry, download: bool) -> RepoPlan {
  let pinned_or_latest = || {
    if lock.locked {
      RepoPlan::Pinned(lock.pinned_commit.clone())
    } else {
      RepoPlan::Latest
    }
  };
  match repo_id {
    "5e" => match lock.effective_mode("5e") {
      SITE_MODE_PINNED => RepoPlan::Pinned(lock.pinned_commit.clone()),
      SITE_MODE_LATEST => RepoPlan::Latest,
      _ => RepoPlan::Supported,
    },
    "5etools-utils" if lock.follow_5e_package_json => RepoPlan::FollowSiteVersion,
    "5e-homebrew" if lock.follow_5e_date => RepoPlan::FollowSiteDate,
    "5e-img" | "homebrew-img" if !download => RepoPlan::NotDownloaded,
    _ => pinned_or_latest(),
  }
}

pub(crate) fn plan_for(paths: &ResolvedPaths, repo_id: &str) -> RepoPlan {
  let lock = paths.repos.get(repo_id).cloned().unwrap_or_default();
  let download = match repo_id {
    "5e-img" => paths.site_images_source.download,
    "homebrew-img" => paths.homebrew_images_source.download,
    _ => true,
  };
  repo_plan(repo_id, &lock, download)
}

/// Map a page mode onto the stored lock fields (the config format is unchanged).
pub(crate) fn apply_mode(repo_id: &str, entry: &mut RepoLockEntry, mode: &str) -> Result<(), String> {
  if repo_id == "5e" {
    match mode {
      SITE_MODE_SUPPORTED | SITE_MODE_LATEST => {
        entry.mode = Some(mode.to_string());
        entry.locked = false;
      }
      SITE_MODE_PINNED => {
        entry.mode = Some(SITE_MODE_PINNED.to_string());
        entry.locked = true;
      }
      REPO_MODE_FOLLOW => return Err("5e can't follow the site".to_string()),
      _ => return Err(format!("Unknown mode: {mode}")),
    }
    return Ok(());
  }
  let follows = matches!(repo_id, "5etools-utils" | "5e-homebrew");
  let set_follow = |entry: &mut RepoLockEntry, on: bool| {
    if repo_id == "5etools-utils" {
      entry.follow_5e_package_json = on;
    } else if repo_id == "5e-homebrew" {
      entry.follow_5e_date = on;
    }
  };
  match mode {
    REPO_MODE_FOLLOW if follows => set_follow(entry, true),
    SITE_MODE_PINNED => {
      set_follow(entry, false);
      entry.locked = true;
    }
    SITE_MODE_LATEST => {
      set_follow(entry, false);
      entry.locked = false;
    }
    REPO_MODE_FOLLOW | SITE_MODE_SUPPORTED => return Err(format!("{repo_id} can't use mode {mode}")),
    _ => return Err(format!("Unknown mode: {mode}")),
  }
  Ok(())
}

/// What the next Prepare does to one repo, for the page to put into words.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NextPrepare {
  pub kind: String,
  pub target_commit: Option<String>,
  pub target_version: Option<String>,
  pub target_timestamp: Option<i64>,
  pub newer_count: u32,
  pub at_target: bool,
}

fn commit_time(dir: &Path, rev: &str) -> Option<i64> {
  commit_timestamp_and_date(dir, rev)?.0.parse().ok()
}

fn version_at(dir: &Path, rev: &str) -> Option<String> {
  package_json_at(dir, rev)?.get("version")?.as_str().map(String::from)
}

/// `target_5e` is the 5e commit Prepare builds (`target_5e_rev`), which the
/// follow plans track.
pub(crate) fn next_prepare(
  plan: &RepoPlan,
  status: &RepoStatus,
  dir: &Path,
  repo_5e: &Path,
  target_5e: &str,
  supported: Option<&SupportedSite>,
) -> NextPrepare {
  let mut next = NextPrepare { kind: plan.kind().to_string(), ..Default::default() };
  match plan {
    RepoPlan::Supported => match supported {
      Some(sup) => {
        next.target_commit = Some(sup.commit.clone());
        next.target_version = Some(sup.version.clone());
        next.at_target = commits_match(&status.full_commit, &sup.commit);
      }
      None => {
        next.target_version = status.package_version.clone();
        next.at_target = true;
      }
    },
    RepoPlan::Pinned(Some(pin)) => {
      next.target_commit = Some(pin.clone());
      next.target_version = version_at(dir, pin);
      next.target_timestamp = commit_time(dir, pin);
      next.at_target = status.at_pinned_commit;
    }
    RepoPlan::Pinned(None) | RepoPlan::NotDownloaded => next.at_target = true,
    RepoPlan::Latest => {
      next.newer_count = status.behind_count;
      next.at_target = status.behind_count == 0;
      next.target_version = version_at(dir, "@{u}");
    }
    RepoPlan::FollowSiteVersion => {
      next.target_version = wanted_utils_at(repo_5e, target_5e).map(|v| clean_semver(&v));
      next.at_target = match (&next.target_version, &status.package_version) {
        (Some(want), Some(have)) => *want == clean_semver(have),
        _ => false,
      };
    }
    RepoPlan::FollowSiteDate => next.target_timestamp = commit_time(repo_5e, target_5e),
  }
  next
}

#[cfg(test)]
mod tests {
  use super::*;

  fn lock(f: impl FnOnce(&mut RepoLockEntry)) -> RepoLockEntry {
    let mut e = RepoLockEntry::default();
    f(&mut e);
    e
  }

  #[test]
  fn site_follows_effective_mode() {
    assert_eq!(repo_plan("5e", &RepoLockEntry::default(), true), RepoPlan::Supported);
    let pinned = lock(|e| {
      e.locked = true;
      e.pinned_commit = Some("abc".into());
    });
    assert_eq!(repo_plan("5e", &pinned, true), RepoPlan::Pinned(Some("abc".into())));
    let latest = lock(|e| e.mode = Some("latest".into()));
    assert_eq!(repo_plan("5e", &latest, true), RepoPlan::Latest);
  }

  #[test]
  fn follow_flag_beats_the_lock() {
    let brew = lock(|e| {
      e.follow_5e_date = true;
      e.locked = true;
    });
    assert_eq!(repo_plan("5e-homebrew", &brew, true), RepoPlan::FollowSiteDate);
    let utils = lock(|e| {
      e.follow_5e_package_json = true;
      e.locked = true;
    });
    assert_eq!(repo_plan("5etools-utils", &utils, true), RepoPlan::FollowSiteVersion);
  }

  #[test]
  fn download_off_beats_the_lock() {
    let locked = lock(|e| e.locked = true);
    assert_eq!(repo_plan("homebrew-img", &locked, false), RepoPlan::NotDownloaded);
    assert_eq!(repo_plan("homebrew-img", &locked, true), RepoPlan::Pinned(None));
    assert_eq!(repo_plan("homebrew-img", &RepoLockEntry::default(), true), RepoPlan::Latest);
  }

  #[test]
  fn apply_mode_latest_clears_follow_and_lock() {
    let mut e = lock(|e| {
      e.follow_5e_date = true;
      e.locked = true;
    });
    apply_mode("5e-homebrew", &mut e, "latest").unwrap();
    assert!(!e.follow_5e_date && !e.locked);
  }

  #[test]
  fn apply_mode_follow_sets_only_the_repos_flag() {
    let mut e = RepoLockEntry::default();
    apply_mode("5etools-utils", &mut e, REPO_MODE_FOLLOW).unwrap();
    assert!(e.follow_5e_package_json && !e.follow_5e_date);
    assert_eq!(e.mode, None);
  }

  #[test]
  fn apply_mode_rejects_modes_a_repo_lacks() {
    let mut e = RepoLockEntry::default();
    assert!(apply_mode("5e", &mut e, "follow").is_err());
    assert!(apply_mode("5e-img", &mut e, "follow").is_err());
    assert!(apply_mode("5e-homebrew", &mut e, "supported").is_err());
  }

  #[test]
  fn follow_site_version_reads_what_5e_asks_for() {
    use crate::repos::git_run;
    let tmp = crate::test_util::temp_dir("next-prepare-follow");
    std::fs::write(tmp.join("package.json"), r#"{"devDependencies":{"5etools-utils":"^1.9.3"}}"#).unwrap();
    git_run(&tmp, &["init", "--quiet"]).unwrap();
    git_run(&tmp, &["add", "-A"]).unwrap();
    git_run(&tmp, &["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "one"]).unwrap();
    let status = RepoStatus { package_version: Some("1.9.2".into()), ..Default::default() };
    let next = next_prepare(&RepoPlan::FollowSiteVersion, &status, Path::new("missing"), &tmp, "HEAD", None);
    assert_eq!(next.target_version.as_deref(), Some("1.9.3"));
    assert!(!next.at_target);
  }

  #[test]
  fn supported_matches_by_commit() {
    let sup = SupportedSite {
      tag: "v2.12.3".into(),
      version: "2.12.3".into(),
      commit: "01b77a4".into(),
      remote: String::new(),
    };
    let status = RepoStatus { full_commit: "01b77a4ffff".into(), ..Default::default() };
    let next = next_prepare(&RepoPlan::Supported, &status, Path::new("missing"), Path::new("missing"), "HEAD", Some(&sup));
    assert!(next.at_target);
    assert_eq!(next.target_version.as_deref(), Some("2.12.3"));
  }
}
