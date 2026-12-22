//! Finishing touches on a deployed copy of the site, after the mirror and the
//! homebrew prices: the service worker's homebrew revisions, and the search
//! box browsers offer for the site.

use crate::patch_runner::fnv1a_64;
use std::collections::BTreeMap;
use std::fs;
use std::ops::Range;
use std::path::Path;

/// The address upstream's open-search.xml sends searches to.
const UPSTREAM_URL: &str = "https://5e.tools";

/// One homebrew file in the built service worker's lists.
struct BrewEntry {
  /// Where its 32-character revision sits in sw.js.
  revision: Range<usize>,
  /// The file name, as the list writes it (spaces may be `%20`).
  name: String,
}

/// Every homebrew file sw.js lists. The build writes an up-front file as
/// `{revision:"…",url:"homebrew/…"}` and a saved-on-use one as `["homebrew/…","…"]`.
fn brew_entries(sw: &str) -> Vec<BrewEntry> {
  const OPEN: &str = "\"homebrew/";
  const BEFORE_URL: &str = "\",url:";
  let is_revision = |r: &Range<usize>| {
    sw.get(r.clone()).is_some_and(|s| s.len() == 32 && s.bytes().all(|b| b.is_ascii_hexdigit()))
  };
  let mut out = Vec::new();
  let mut from = 0;
  while let Some(at) = sw[from..].find(OPEN).map(|i| from + i) {
    let name_start = at + OPEN.len();
    let mut escaped = false;
    let Some(len) = sw[name_start..].find(|c: char| {
      let ends = c == '"' && !escaped;
      escaped = c == '\\' && !escaped;
      ends
    }) else {
      break;
    };
    let name_end = name_start + len;
    from = name_end + 1;
    let revision = if sw[..at].ends_with(BEFORE_URL) {
      let end = at - BEFORE_URL.len();
      end.saturating_sub(32)..end
    } else if sw[name_end..].starts_with("\",\"") {
      name_end + 3..name_end + 35
    } else {
      continue;
    };
    if !is_revision(&revision) {
      continue;
    }
    // The build's `\xE9` isn't JSON; the same character as `\u00E9` is.
    let json = format!("\"{}\"", sw[name_start..name_end].replace("\\x", "\\u00"));
    if let Ok(name) = serde_json::from_str::<String>(&json) {
      out.push(BrewEntry { revision, name });
    }
  }
  out
}

/// The homebrew files a deployed copy's service worker lists, with their revisions.
pub(crate) fn brew_revisions(folder: &Path) -> BTreeMap<String, String> {
  let sw = fs::read_to_string(folder.join("sw.js")).unwrap_or_default();
  brew_entries(&sw).into_iter().map(|e| (e.name.replace("%20", " "), sw[e.revision].to_string())).collect()
}

/// Gives each homebrew file in the deployed sw.js a revision made from the
/// deployed file. The build made them before Publish added prices and intake
/// fields, so without this a visitor's browser never sees those change.
/// Returns how many it changed.
pub(crate) fn refresh_brew_revisions(folder: &Path) -> Result<usize, String> {
  let path = folder.join("sw.js");
  if !path.is_file() {
    return Ok(0);
  }
  let mut sw = fs::read_to_string(&path).map_err(|e| format!("Couldn't read {}: {e}", path.display()))?;
  let brews = folder.join("homebrew");
  let mut changed = 0;
  for entry in brew_entries(&sw) {
    let bytes = fs::read(brews.join(&entry.name)).or_else(|_| fs::read(brews.join(entry.name.replace("%20", " "))));
    let Ok(bytes) = bytes else { continue };
    let revision = format!("{:016x}{:016x}", fnv1a_64(&bytes), bytes.len());
    if sw[entry.revision.clone()] != revision {
      // Same length, so the other entries' positions still hold.
      sw.replace_range(entry.revision, &revision);
      changed += 1;
    }
  }
  if changed > 0 {
    fs::write(&path, sw).map_err(|e| format!("Couldn't write {}: {e}", path.display()))?;
  }
  Ok(changed)
}

/// open-search.xml for the site at `site_url`. Upstream's sends the words
/// without the `q=` its search page reads.
fn search_description(xml: &str, site_url: &str) -> String {
  let url = site_url.replace('&', "&amp;").replace('<', "&lt;").replace('"', "&quot;");
  xml.replace("search.html?{searchTerms}", "search.html?q={searchTerms}").replace(UPSTREAM_URL, &url)
}

/// Points the deployed copy's browser search at the live site. With no site
/// address to use, the file goes, so browsers offer no search at all rather
/// than upstream's. Returns whether the search now points at the site.
pub(crate) fn point_search_at_site(source: &Path, folder: &Path, site_url: &str) -> Result<bool, String> {
  const FILE: &str = "open-search.xml";
  let Ok(xml) = fs::read_to_string(source.join(FILE)) else { return Ok(false) };
  let target = folder.join(FILE);
  let url = site_url.trim().trim_end_matches('/');
  if url.starts_with("https://") || url.starts_with("http://") {
    fs::write(&target, search_description(&xml, url)).map_err(|e| format!("Couldn't write {}: {e}", target.display()))?;
    return Ok(true);
  }
  if target.is_file() {
    fs::remove_file(&target).map_err(|e| format!("Couldn't remove {}: {e}", target.display()))?;
  }
  Ok(false)
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::test_util::temp_dir;

  const REV: &str = "0123456789abcdef0123456789abcdef";

  /// A worker listing one up-front brew, two saved-on-use ones and other files.
  fn worker() -> String {
    format!(
      "a([{{revision:\"{REV}\",url:\"index.html\"}},{{revision:\"{REV}\",url:\"homebrew/A; Bob's Book.json\"}}]);\
       new Map([[\"homebrew/B;%20Caf\\xE9\\u2019s.json\",\"{REV}\"],[\"homebrew/Gone.json\",\"{REV}\"],[\"img/a.png\",\"{REV}\"]]);\
       if(x===\"homebrew/\")y()"
    )
  }

  #[test]
  fn brew_revisions_follow_the_deployed_files() {
    let dir = temp_dir("deployed-sw");
    let brews = dir.join("homebrew");
    fs::create_dir_all(&brews).unwrap();
    fs::write(dir.join("sw.js"), worker()).unwrap();
    fs::write(brews.join("A; Bob's Book.json"), "{}").unwrap();
    fs::write(brews.join("B; Caf\u{e9}\u{2019}s.json"), "{}").unwrap();

    assert_eq!(refresh_brew_revisions(&dir).unwrap(), 2);
    let first = brew_revisions(&dir);
    assert_eq!(first.len(), 3);
    assert_eq!(first["Gone.json"], REV);
    assert_ne!(first["A; Bob's Book.json"], REV);
    let sw = fs::read_to_string(dir.join("sw.js")).unwrap();
    // Everything but the two revisions stays as built.
    assert_eq!(sw.len(), worker().len());
    assert_eq!(sw.matches(REV).count(), 3);

    // The same files give the same revisions; a new price changes only its brew's.
    assert_eq!(refresh_brew_revisions(&dir).unwrap(), 0);
    fs::write(brews.join("A; Bob's Book.json"), "{\"value\":1}").unwrap();
    assert_eq!(refresh_brew_revisions(&dir).unwrap(), 1);
    let second = brew_revisions(&dir);
    assert_ne!(first["A; Bob's Book.json"], second["A; Bob's Book.json"]);
    assert_eq!(first["B; Caf\u{e9}\u{2019}s.json"], second["B; Caf\u{e9}\u{2019}s.json"]);
  }

  #[test]
  fn the_browser_search_points_at_the_site_or_goes() {
    let source = temp_dir("search-source");
    let folder = temp_dir("search-target");
    let xml = "<Url template=\"https://5e.tools/search.html?{searchTerms}\"/>";
    fs::write(source.join("open-search.xml"), xml).unwrap();

    assert!(point_search_at_site(&source, &folder, "https://rules.example.com/5e/").unwrap());
    let out = fs::read_to_string(folder.join("open-search.xml")).unwrap();
    assert_eq!(out, "<Url template=\"https://rules.example.com/5e/search.html?q={searchTerms}\"/>");

    assert!(!point_search_at_site(&source, &folder, " ").unwrap());
    assert!(!folder.join("open-search.xml").exists());
  }
}
