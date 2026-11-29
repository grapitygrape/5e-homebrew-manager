//! Point the site's images at the local folders or at GitHub, per the
//! Download checkbox on each image repo in Settings.
//!
//! - Site images not downloaded: `DEPLOYED_IMG_ROOT` in js/utils.js becomes the
//!   repo's raw GitHub root, which 5etools already supports.
//! - Homebrew images downloaded: links in brew files to the homebrew-img repo on
//!   GitHub are rewritten in `Renderer.utils.getEntryMediaUrl` to the local
//!   `homebrew-img/` folder.
//!
//! Both edits rewrite their own line on every run, so changing the setting and
//! running again switches back without a fresh checkout.

use crate::config::{ImageRepoSource, ResolvedPaths};
use crate::pipeline::Logger;
use std::fs;
use std::path::Path;

const UTILS_JS: &str = "js/utils.js";
const RENDER_JS: &str = "js/render.js";
const IMG_ROOT_PREFIX: &str = "globalThis.DEPLOYED_IMG_ROOT = ";
/// The line in `getEntryMediaUrl` that ends an external URL's branch.
const EXTERNAL_URL_ANCHOR: &str = ": encodeURI(entry[prop].url);";
const REWRITE_MARKER: &str = "// HBM: homebrew images load from the local homebrew-img/ folder";

/// `owner` and `repo` from a GitHub clone URL (https or ssh, `.git` optional).
pub(crate) fn github_owner_repo(url: &str) -> Option<(String, String)> {
  let url = url.trim();
  let rest = url
    .strip_prefix("https://github.com/")
    .or_else(|| url.strip_prefix("http://github.com/"))
    .or_else(|| url.strip_prefix("git@github.com:"))?;
  let mut parts = rest.trim_end_matches('/').splitn(3, '/');
  let owner = parts.next()?.trim();
  let repo = parts.next()?.trim();
  let repo = repo.strip_suffix(".git").unwrap_or(repo);
  let ok = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c));
  (ok(owner) && ok(repo)).then(|| (owner.to_string(), repo.to_string()))
}

/// The raw-file root GitHub serves a repo's default branch from.
pub(crate) fn github_raw_root(url: &str) -> Option<String> {
  let (owner, repo) = github_owner_repo(url)?;
  Some(format!("https://raw.githubusercontent.com/{owner}/{repo}/HEAD/"))
}

/// Escape a GitHub name for a JS regex. Names only hold `[A-Za-z0-9._-]`.
fn js_regex_escape(s: &str) -> String {
  s.replace('.', "\\.")
}

/// The JS line mapping a GitHub homebrew-img link, on any branch, to `homebrew-img/`.
fn rewrite_line(indent: &str, owner: &str, repo: &str) -> String {
  format!(
    "{indent}href = href.replace(/^https?:\\/\\/raw\\.githubusercontent\\.com\\/{}\\/{}\\/(?:refs\\/heads\\/)?[^/]+\\//i, \"homebrew-img/\"); {REWRITE_MARKER}",
    js_regex_escape(owner),
    js_regex_escape(repo),
  )
}

/// js/utils.js with `DEPLOYED_IMG_ROOT` set to `root` (or `undefined`).
fn set_img_root(src: &str, root: Option<&str>) -> Option<String> {
  let value = match root {
    Some(r) => format!("\"{r}\"; // HBM: site images load from GitHub"),
    None => "undefined;".to_string(),
  };
  let mut found = false;
  let out: Vec<String> = src
    .split('\n')
    .map(|line| {
      if !found && line.starts_with(IMG_ROOT_PREFIX) {
        found = true;
        format!("{IMG_ROOT_PREFIX}{value}")
      } else {
        line.to_string()
      }
    })
    .collect();
  found.then(|| out.join("\n"))
}

/// js/render.js with the homebrew-img rewrite added (`Some`) or removed (`None`).
fn set_homebrew_rewrite(src: &str, owner_repo: Option<(&str, &str)>) -> Option<String> {
  let lines: Vec<&str> = src.split('\n').filter(|l| !l.contains(REWRITE_MARKER)).collect();
  let Some((owner, repo)) = owner_repo else {
    return Some(lines.join("\n"));
  };
  let at = lines.iter().position(|l| l.trim_end().ends_with(EXTERNAL_URL_ANCHOR))?;
  // The anchor continues a ternary one tab deeper than the statement it ends.
  let indent: String = lines[at].chars().take_while(|c| c.is_whitespace()).collect();
  let indent = indent.strip_suffix('\t').unwrap_or(&indent);
  let mut out: Vec<String> = lines.iter().map(|l| l.to_string()).collect();
  out.insert(at + 1, rewrite_line(indent, owner, repo));
  Some(out.join("\n"))
}

fn has_content(path: &Path) -> bool {
  fs::read_dir(path).is_ok_and(|mut entries| entries.next().is_some())
}

/// Edit `file` under the site with `edit`, writing only when it changes.
fn edit_site_file(
  repo_5e: &Path,
  file: &str,
  dry_run: bool,
  edit: impl FnOnce(&str) -> Option<String>,
) -> Result<bool, String> {
  let path = repo_5e.join(file);
  let src = fs::read_to_string(&path).map_err(|e| format!("Couldn't read {file}: {e}"))?;
  let Some(out) = edit(&src) else {
    return Err(format!("{file} has changed upstream: its image line wasn't found"));
  };
  let changed = out != src;
  if changed && !dry_run {
    fs::write(&path, out).map_err(|e| format!("Couldn't write {file}: {e}"))?;
  }
  Ok(changed)
}

/// A local image folder that's set to download but is still empty. Silent when
/// the repo has no URL: then images were never asked for.
fn warn_if_missing(label: &str, source: &ImageRepoSource, dir: &Path, logger: &mut Logger) {
  if source.download && !source.url.is_empty() && !has_content(dir) {
    logger.warn(format!(
      "{label} are set to download, but {} is empty, so they won't show. Download them, or untick Download in Settings to load them from GitHub.",
      dir.display()
    ));
  }
}

/// Point the site's images where Settings says. Problems are warnings: a
/// missing image is no reason to stop a Prepare.
pub(crate) fn apply_image_sources(paths: &ResolvedPaths, dry_run: bool, logger: &mut Logger) {
  logger.step("Pointing Images at Their Source");
  let site = &paths.site_images_source;
  let brew = &paths.homebrew_images_source;
  let would = if dry_run { "[dry-run] Would load" } else { "Loading" };

  warn_if_missing("Site images", site, &paths.repo_img, logger);
  warn_if_missing("Homebrew images", brew, &paths.repo_images, logger);

  let root = if site.download {
    None
  } else {
    let root = github_raw_root(&site.url);
    if root.is_none() {
      logger.warn(format!(
        "Site images are set to load from GitHub, but \"{}\" isn't a GitHub repo URL, so they stay local.",
        site.url
      ));
    }
    root
  };
  match edit_site_file(&paths.repo_5e, UTILS_JS, dry_run, |src| set_img_root(src, root.as_deref())) {
    Ok(_) => match &root {
      Some(r) => logger.info(format!("{would} site images from {r}")),
      None => logger.info(format!("{would} site images from img/")),
    },
    Err(e) => logger.warn(e),
  }

  let owner_repo = if brew.download { github_owner_repo(&brew.url) } else { None };
  if brew.download && owner_repo.is_none() && !brew.url.is_empty() {
    logger.warn(format!(
      "\"{}\" isn't a GitHub repo URL, so brew image links can't be pointed at homebrew-img/.",
      brew.url
    ));
  }
  let pair = owner_repo.as_ref().map(|(o, r)| (o.as_str(), r.as_str()));
  match edit_site_file(&paths.repo_5e, RENDER_JS, dry_run, |src| set_homebrew_rewrite(src, pair)) {
    Ok(_) => match &owner_repo {
      Some((o, r)) => logger.info(format!("{would} {o}/{r} brew images from homebrew-img/")),
      None => logger.info(format!("{would} brew images from the links in each brew file")),
    },
    Err(e) => logger.warn(e),
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  const RENDER: &str = "\t\t} else if (entry[prop].type === \"external\") {\n\t\t\tconst isPreEncoded = decodeURI(entry[prop].url) !== entry[prop].url;\n\t\t\thref = (isPreEncoded || !isUrlEncode)\n\t\t\t\t? entry[prop].url\n\t\t\t\t: encodeURI(entry[prop].url);\n\t\t}\n\t\treturn href;";

  #[test]
  fn github_urls_give_owner_repo_and_raw_root() {
    for url in [
      "https://github.com/5etools-mirror-3/5etools-img.git",
      "https://github.com/5etools-mirror-3/5etools-img/",
      "git@github.com:5etools-mirror-3/5etools-img.git",
    ] {
      assert_eq!(
        github_raw_root(url).as_deref(),
        Some("https://raw.githubusercontent.com/5etools-mirror-3/5etools-img/HEAD/"),
        "{url}"
      );
    }
    assert_eq!(github_owner_repo("https://gitlab.com/o/r"), None);
    assert_eq!(github_owner_repo("https://github.com/o"), None);
    assert_eq!(github_owner_repo(""), None);
  }

  #[test]
  fn img_root_is_set_and_put_back() {
    let src = "a\nglobalThis.DEPLOYED_IMG_ROOT = undefined;\nb";
    let github = set_img_root(src, Some("https://raw.githubusercontent.com/o/r/HEAD/")).unwrap();
    assert!(github.contains("globalThis.DEPLOYED_IMG_ROOT = \"https://raw.githubusercontent.com/o/r/HEAD/\";"));
    assert_eq!(set_img_root(&github, None).unwrap(), src);
    assert_eq!(set_img_root("no root here", None), None);
  }

  #[test]
  fn homebrew_rewrite_goes_in_once_and_comes_out() {
    let once = set_homebrew_rewrite(RENDER, Some(("TheGiddyLimit", "homebrew-img"))).unwrap();
    let twice = set_homebrew_rewrite(&once, Some(("TheGiddyLimit", "homebrew-img"))).unwrap();
    assert_eq!(once, twice);
    assert_eq!(once.matches(REWRITE_MARKER).count(), 1);
    let line = once.lines().find(|l| l.contains(REWRITE_MARKER)).unwrap();
    assert!(line.starts_with("\t\t\thref = href.replace("), "{line:?}");
    assert!(line.contains("TheGiddyLimit\\/homebrew-img\\/"), "{line:?}");
    assert_eq!(set_homebrew_rewrite(&once, None).unwrap(), RENDER);
    assert_eq!(set_homebrew_rewrite("nothing", Some(("o", "r"))), None);
  }

  #[test]
  fn the_rewrite_is_the_js_checked_in_node() {
    // Run in Node against .../homebrew-img/main/... and .../refs/heads/main/... links.
    assert_eq!(
      rewrite_line("", "TheGiddyLimit", "homebrew-img"),
      format!(
        r#"href = href.replace(/^https?:\/\/raw\.githubusercontent\.com\/TheGiddyLimit\/homebrew-img\/(?:refs\/heads\/)?[^/]+\//i, "homebrew-img/"); {REWRITE_MARKER}"#
      )
    );
  }

  #[test]
  fn dots_in_repo_names_are_escaped() {
    assert!(rewrite_line("", "o", "my.repo").contains("my\\.repo"));
  }
}
