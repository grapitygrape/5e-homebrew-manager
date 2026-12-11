//! What Prepare does to each repo. Prepare and the repos overview both read
//! this, so the page can't say something Prepare won't do.

use crate::config::{
  RepoLockEntry, ResolvedPaths, SITE_MODE_LATEST, SITE_MODE_PINNED, SITE_MODE_SUPPORTED,
};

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
}
