//! Lists added to from the site browser.
//!
//! Each list is `{data folder}/content/lists/<slug>.json`, a 5etools sublist
//! with a snapshot of each entry and a `kind` (see src/lib/engine/shop-list.ts,
//! which reads and edits the same files for the Lists page; both clean entries
//! by the fixture in src/lib/engine/__tests__/fixtures/lists). An add from the
//! site is written straight away: there's no unsaved editor to join, unlike
//! blocklist rules, and it should stick whether or not the manager's page is open.

use serde::Serialize;
use serde_json::{json, Map, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// One add at a time, so two quick clicks can't both read the old file.
static WRITING: Mutex<()> = Mutex::new(());

/// Plenty for a long pinned list; a page can't add more at once.
const MAX_ENTRIES: usize = 2000;

/// Under `content/`. Was `shops`; `migrations::migrate_data_folder` moves it.
pub(crate) const LISTS_DIR: &str = "lists";

pub(crate) fn shops_dir(data: &Path) -> PathBuf {
  data.join(crate::data_folder::CONTENT_DIR).join(LISTS_DIR)
}

/// What a list holds. Files from before kinds have none and are items lists.
#[derive(Clone, Copy, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ListKind {
  Items,
  Spells,
  Creatures,
  Table,
}

const SPELLS_PAGE: &str = "spells.html";
const BESTIARY_PAGE: &str = "bestiary.html";
const KNOWN_PAGES: [&str; 2] = [SPELLS_PAGE, BESTIARY_PAGE];

impl ListKind {
  const ALL: [ListKind; 4] = [ListKind::Items, ListKind::Spells, ListKind::Creatures, ListKind::Table];

  fn id(self) -> &'static str {
    match self {
      ListKind::Items => "items",
      ListKind::Spells => "spells",
      ListKind::Creatures => "creatures",
      ListKind::Table => "table",
    }
  }

  /// The site's sublist type; a table is ours, as the site has no such list.
  fn file_type(self) -> &'static str {
    match self {
      ListKind::Items => "items-sublist",
      ListKind::Spells => "spells-sublist",
      ListKind::Creatures => "bestiary-sublist",
      ListKind::Table => "hbm-table",
    }
  }

  fn parse(id: &str) -> Option<Self> {
    Self::ALL.into_iter().find(|k| k.id() == id)
  }

  /// The list's `kind`, else the one its `fileType` names, else items.
  fn of(list: &Map<String, Value>) -> Self {
    let field = |k: &str| list.get(k).and_then(Value::as_str);
    field("kind")
      .and_then(Self::parse)
      .or_else(|| Self::ALL.into_iter().find(|k| field("fileType") == Some(k.file_type())))
      .unwrap_or(ListKind::Items)
  }

  /// The pages it holds; "" is an item. The first is what a missing page means,
  /// as the site's own spells and bestiary lists carry none.
  fn pages(self) -> &'static [&'static str] {
    match self {
      ListKind::Items => &["", SPELLS_PAGE],
      ListKind::Spells => &[SPELLS_PAGE],
      ListKind::Creatures => &[BESTIARY_PAGE],
      ListKind::Table => &["", SPELLS_PAGE, BESTIARY_PAGE],
    }
  }

  fn takes(self) -> &'static str {
    match self {
      ListKind::Items => "items and spells",
      ListKind::Spells => "spells",
      ListKind::Creatures => "creatures",
      ListKind::Table => "anything",
    }
  }
}

#[derive(Debug, Serialize, PartialEq)]
pub struct ShopSummary {
  pub file: String,
  pub name: String,
  pub count: usize,
  pub kind: ListKind,
  /// Locked in the manager: it can be edited, not emptied or deleted.
  pub locked: bool,
}

#[derive(Debug, Serialize, PartialEq)]
pub struct Added {
  pub file: String,
  pub name: String,
  /// Entries sent, after dropping any without a hash.
  pub added: usize,
  /// Distinct entries in the shop now.
  pub count: usize,
}

/// A bare `*.json` name, so a page can't write outside the folder.
fn is_shop_file_name(file: &str) -> bool {
  let lower = file.to_ascii_lowercase();
  lower.ends_with(".json")
    && lower.len() > ".json".len()
    && !file.starts_with('.')
    && !file.chars().any(|c| matches!(c, '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|'))
}

fn text(raw: &Value, key: &str) -> Option<String> {
  raw.get(key).and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).map(str::to_string)
}

/// Why an entry wasn't kept.
#[derive(Debug, PartialEq)]
enum Skip {
  /// No hash, and not a table's text row.
  Empty,
  /// From a page the list's kind doesn't hold.
  WrongPage,
}

fn whole(raw: &Value, key: &str) -> Option<u64> {
  raw.get(key).and_then(Value::as_u64)
}

/// A table row's weight (whole, at least 1) and range (`[lo, hi]`, whole, lo <= hi).
fn add_odds(out: &mut Map<String, Value>, raw: &Value) {
  if let Some(weight) = whole(raw, "weight").filter(|w| *w >= 1) {
    out.insert("weight".into(), json!(weight));
  }
  if let Some([lo, hi]) = raw.get("range").and_then(Value::as_array).map(Vec::as_slice) {
    if let (Some(lo), Some(hi)) = (lo.as_u64(), hi.as_u64()) {
      if lo <= hi {
        out.insert("range".into(), json!([lo, hi]));
      }
    }
  }
}

/// The fields an entry keeps in a list of `kind`, as the TS `cleanShopEntry`
/// does, except `cost` and `as`: those are the DM's choices in the manager, so
/// an add from the site can't reset them.
fn clean_entry(raw: &Value, kind: ListKind) -> Result<Map<String, Value>, Skip> {
  let Some(h) = text(raw, "h") else {
    let row = if kind == ListKind::Table { text(raw, "text") } else { None };
    let row = row.ok_or(Skip::Empty)?;
    let mut out = Map::new();
    out.insert("text".into(), json!(row));
    add_odds(&mut out, raw);
    return Ok(out);
  };
  // An unknown page reads as missing, as it always has for items.
  let page = raw
    .get("page")
    .and_then(Value::as_str)
    .filter(|p| KNOWN_PAGES.contains(p))
    .unwrap_or(kind.pages()[0]);
  if !kind.pages().contains(&page) {
    return Err(Skip::WrongPage);
  }
  let count = match raw.get("c") {
    Some(Value::Number(n)) => n.as_f64(),
    Some(Value::String(s)) => s.trim().parse::<f64>().ok(),
    _ => None,
  };
  let c = count.filter(|n| n.is_finite() && *n >= 1.0).map(|n| n.floor() as u64).unwrap_or(1);
  let mut out = Map::new();
  out.insert("h".into(), json!(h));
  out.insert("c".into(), json!(c));
  // As TS `customHashId ?? customhashid`: the second only when the first is absent.
  let custom_key = if raw.get("customHashId").is_some_and(|v| !v.is_null()) { "customHashId" } else { "customhashid" };
  if let Some(v) = text(raw, custom_key) {
    out.insert("customHashId".into(), json!(v));
  }
  for key in ["name", "source"] {
    if let Some(v) = text(raw, key) {
      out.insert(key.into(), json!(v));
    }
  }
  if raw.get("value").and_then(Value::as_f64).is_some_and(|v| v.is_finite() && v >= 0.0) {
    out.insert("value".into(), raw["value"].clone());
  }
  if !page.is_empty() {
    out.insert("page".into(), json!(page));
  }
  if page == SPELLS_PAGE {
    if let Some(level) = whole(raw, "level").filter(|l| *l <= 9) {
      out.insert("level".into(), json!(level));
    }
  }
  if page == BESTIARY_PAGE {
    let cr = match raw.get("cr") {
      Some(Value::Number(n)) => Some(n.to_string()),
      _ => text(raw, "cr"),
    };
    if let Some(cr) = cr {
      out.insert("cr".into(), json!(cr));
    }
  }
  if kind == ListKind::Table {
    add_odds(&mut out, raw);
  }
  Ok(out)
}

fn entry_key(entry: &Map<String, Value>) -> (String, String, String) {
  let field = |k: &str| entry.get(k).and_then(Value::as_str).unwrap_or_default().to_string();
  (field("page"), field("h"), field("customHashId"))
}

fn sources(items: &[Value]) -> Vec<String> {
  let mut out: Vec<String> = Vec::new();
  for source in items.iter().filter_map(|e| e.get("source").and_then(Value::as_str)) {
    if !out.iter().any(|s| s == source) {
      out.push(source.to_string());
    }
  }
  out
}

/// Add entries; one already there adds to its count and takes the new snapshot.
/// A table's text row is always added.
fn merge(items: &mut Vec<Value>, entries: Vec<Map<String, Value>>) {
  for entry in entries {
    if !entry.contains_key("h") {
      items.push(Value::Object(entry));
      continue;
    }
    let key = entry_key(&entry);
    let have = items.iter_mut().find(|e| e.as_object().map(entry_key).as_ref() == Some(&key));
    match have.and_then(Value::as_object_mut) {
      Some(have) => {
        let total = have.get("c").and_then(Value::as_u64).unwrap_or(1) + entry["c"].as_u64().unwrap_or(1);
        have.extend(entry);
        have.insert("c".into(), json!(total));
      }
      None => items.push(Value::Object(entry)),
    }
  }
}

fn article(word: &str) -> &'static str {
  if word.starts_with(['a', 'e', 'i', 'o', 'u']) { "an" } else { "a" }
}

fn slug(name: &str) -> String {
  let mut out = String::new();
  for c in name.to_lowercase().chars() {
    if c.is_ascii_alphanumeric() {
      out.push(c);
    } else if !out.ends_with('-') {
      out.push('-');
    }
  }
  let trimmed = out.trim_matches('-');
  if trimmed.is_empty() { "shop".into() } else { trimmed.into() }
}

fn shop_files(dir: &Path) -> Vec<String> {
  let Ok(read) = fs::read_dir(dir) else { return Vec::new() };
  read
    .filter_map(Result::ok)
    .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
    .filter_map(|e| e.file_name().into_string().ok())
    .filter(|name| is_shop_file_name(name))
    .collect()
}

/// A file name for a new shop, past any already taken (case-insensitive, as Windows is).
fn new_file_name(name: &str, taken: &[String]) -> String {
  let base = slug(name);
  let used = |f: &str| taken.iter().any(|t| t.eq_ignore_ascii_case(f));
  let mut file = format!("{base}.json");
  let mut n = 2;
  while used(&file) {
    file = format!("{base}-{n}.json");
    n += 1;
  }
  file
}

fn read_shop(path: &Path) -> Result<Map<String, Value>, String> {
  let raw = fs::read_to_string(path).map_err(|e| format!("Could not read {}: {e}", path.display()))?;
  match serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}')) {
    Ok(Value::Object(map)) => Ok(map),
    Ok(_) => Err(format!("{} is not a shop list.", path.display())),
    Err(e) => Err(format!("{} is not valid JSON: {e}", path.display())),
  }
}

/// The DM locked it on the Lists page: it can be edited, but not emptied or deleted.
fn is_locked(list: &Map<String, Value>) -> bool {
  list.get("locked").and_then(Value::as_bool).unwrap_or(false)
}

fn display_name(shop: &Map<String, Value>, file: &str) -> String {
  text(&Value::Object(shop.clone()), "name").unwrap_or_else(|| file.trim_end_matches(".json").to_string())
}

/// Every readable shop, by name. One that won't parse is left out of the picker.
pub(crate) fn list_shops(dir: &Path) -> Vec<ShopSummary> {
  let mut out: Vec<ShopSummary> = shop_files(dir)
    .into_iter()
    .filter_map(|file| {
      let shop = read_shop(&dir.join(&file)).ok()?;
      let count = shop.get("items").and_then(Value::as_array).map_or(0, Vec::len);
      Some(ShopSummary { name: display_name(&shop, &file), file, count, kind: ListKind::of(&shop), locked: is_locked(&shop) })
    })
    .collect();
  out.sort_by_key(|s| s.name.to_lowercase());
  out
}

/// Add to the list in `file`, or to a new list called `new_name` of `new_kind`
/// (an items list when not given).
pub(crate) fn add_to_shop(
  dir: &Path,
  file: Option<&str>,
  new_name: Option<&str>,
  new_kind: Option<&str>,
  entries: &[Value],
) -> Result<Added, String> {
  if entries.len() > MAX_ENTRIES {
    return Err(format!("Too many items at once ({}).", entries.len()));
  }
  let new_kind = match new_kind {
    Some(id) => ListKind::parse(id).ok_or_else(|| format!("Not a kind of list: {id}"))?,
    None => ListKind::Items,
  };
  let _guard = WRITING.lock().unwrap_or_else(|e| e.into_inner());

  let (file, mut shop) = match (file, new_name.map(str::trim).filter(|n| !n.is_empty())) {
    (Some(file), _) => {
      if !is_shop_file_name(file) {
        return Err(format!("Not a shop file name: {file}"));
      }
      (file.to_string(), read_shop(&dir.join(file))?)
    }
    (None, Some(name)) => {
      let mut shop = Map::new();
      shop.insert("name".into(), json!(name));
      shop.insert("kind".into(), json!(new_kind.id()));
      (new_file_name(name, &shop_files(dir)), shop)
    }
    (None, None) => return Err("Choose a shop, or name a new one.".into()),
  };

  let kind = ListKind::of(&shop);
  let mut cleaned = Vec::new();
  for entry in entries {
    match clean_entry(entry, kind) {
      Ok(entry) => cleaned.push(entry),
      Err(Skip::Empty) => {}
      Err(Skip::WrongPage) => {
        let name = display_name(&shop, &file);
        return Err(format!("“{name}” is {} {} list, so it only takes {}.", article(kind.id()), kind.id(), kind.takes()));
      }
    }
  }
  if cleaned.is_empty() {
    return Err("Nothing to add.".into());
  }

  let mut items = shop.get("items").and_then(Value::as_array).cloned().unwrap_or_default();
  let added = cleaned.len();
  merge(&mut items, cleaned);
  shop.insert("sources".into(), json!(sources(&items)));
  shop.insert("fileType".into(), json!(kind.file_type()));
  shop.insert("kind".into(), json!(kind.id()));
  let count = items.len();
  shop.insert("items".into(), Value::Array(items));

  fs::create_dir_all(dir).map_err(|e| format!("Could not create {}: {e}", dir.display()))?;
  let path = dir.join(&file);
  if path.exists() {
    let _ = fs::copy(&path, dir.join(format!("{file}.bak")));
  }
  let body = serde_json::to_string_pretty(&Value::Object(shop.clone())).map_err(|e| e.to_string())? + "\n";
  fs::write(&path, body).map_err(|e| format!("Could not write {}: {e}", path.display()))?;
  Ok(Added { name: display_name(&shop, &file), file, added, count })
}

// --- sync with the site's saved lists ----------------------------------------------

/// A list's revision: a hash of the file as read (FNV-1a), so a sync can tell
/// whether the file changed since it read it.
fn revision(raw: &str) -> String {
  let mut h: u64 = 0xcbf2_9ce4_8422_2325;
  for b in raw.bytes() {
    h ^= u64::from(b);
    h = h.wrapping_mul(0x0100_0000_01b3);
  }
  format!("{h:016x}")
}

/// `clean_entry`, keeping the DM's `cost` and `as`, which a sync carries back as they were.
fn clean_synced(raw: &Value, kind: ListKind) -> Result<Map<String, Value>, Skip> {
  let mut out = clean_entry(raw, kind)?;
  if kind == ListKind::Items {
    if let Some(cost) = raw.get("cost").filter(|v| v.as_f64().is_some_and(|c| c.is_finite() && c >= 0.0)) {
      out.insert("cost".into(), cost.clone());
    }
    let is_spell = out.get("page").and_then(Value::as_str) == Some(SPELLS_PAGE);
    if let Some(a) = raw.get("as").and_then(Value::as_str).filter(|a| is_spell && matches!(*a, "scroll" | "spell")) {
      out.insert("as".into(), json!(a));
    }
  }
  Ok(out)
}

/// Every list of `kind`, whole, with its revision. Tables have no site page.
pub(crate) fn lists_for_sync(dir: &Path, kind: &str) -> Result<Vec<Value>, String> {
  let kind = ListKind::parse(kind).filter(|k| *k != ListKind::Table).ok_or_else(|| format!("The site has no {kind} lists."))?;
  let mut out = Vec::new();
  for file in shop_files(dir) {
    let Ok(raw) = fs::read_to_string(dir.join(&file)) else { continue };
    let Ok(Value::Object(list)) = serde_json::from_str::<Value>(raw.trim_start_matches('\u{feff}')) else { continue };
    if ListKind::of(&list) != kind {
      continue;
    }
    out.push(json!({
      "file": file,
      "name": display_name(&list, &file),
      "kind": kind.id(),
      "items": list.get("items").cloned().unwrap_or_else(|| json!([])),
      "site": list.get("site").cloned().unwrap_or(Value::Null),
      "locked": is_locked(&list),
      "rev": revision(&raw),
    }));
  }
  Ok(out)
}

/// One list written by a sync: `file` with the `rev` it was read at, or a new list.
#[derive(Debug, Default, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncWrite {
  pub file: Option<String>,
  pub rev: Option<String>,
  pub name: Option<String>,
  pub kind: Option<String>,
  /// The whole list's entries; absent only links the list.
  pub items: Option<Vec<Value>>,
  pub save_id: String,
}

/// Write what a sync decided, refusing a file changed since it was read.
/// Returns the file and its new revision.
pub(crate) fn write_synced(dir: &Path, w: &SyncWrite) -> Result<Value, String> {
  let save_id = w.save_id.trim();
  if save_id.is_empty() {
    return Err("A synced list needs the site's save id.".into());
  }
  if w.items.as_ref().is_some_and(|items| items.len() > MAX_ENTRIES) {
    return Err("Too many entries at once.".into());
  }
  let _guard = WRITING.lock().unwrap_or_else(|e| e.into_inner());

  let (file, mut list) = match &w.file {
    Some(file) => {
      if !is_shop_file_name(file) {
        return Err(format!("Not a list file name: {file}"));
      }
      let raw = fs::read_to_string(dir.join(file)).map_err(|e| format!("Could not read {file}: {e}"))?;
      if w.rev.as_deref() != Some(revision(&raw).as_str()) {
        return Err(format!("{file} changed in the manager during the sync. It syncs again next time."));
      }
      (file.clone(), read_shop(&dir.join(file))?)
    }
    None => {
      let name = w.name.as_deref().map(str::trim).filter(|n| !n.is_empty()).ok_or("A new list needs a name.")?;
      let kind = w.kind.as_deref().and_then(ListKind::parse).ok_or("A new list needs a kind.")?;
      let mut list = Map::new();
      list.insert("kind".into(), json!(kind.id()));
      (new_file_name(name, &shop_files(dir)), list)
    }
  };

  let kind = ListKind::of(&list);
  if let Some(name) = w.name.as_deref().map(str::trim).filter(|n| !n.is_empty()) {
    list.insert("name".into(), json!(name));
  }
  if let Some(items) = &w.items {
    let cleaned: Vec<Value> = items.iter().filter_map(|e| clean_synced(e, kind).ok()).map(Value::Object).collect();
    if cleaned.is_empty() && is_locked(&list) {
      return Err(format!("“{}” is locked in the manager, so it can't be emptied.", display_name(&list, &file)));
    }
    list.insert("sources".into(), json!(sources(&cleaned)));
    list.insert("items".into(), Value::Array(cleaned));
  }
  let mut site = list.get("site").and_then(Value::as_object).cloned().unwrap_or_default();
  site.insert("saveId".into(), json!(save_id));
  list.insert("site".into(), Value::Object(site));
  list.insert("fileType".into(), json!(kind.file_type()));
  list.insert("kind".into(), json!(kind.id()));

  fs::create_dir_all(dir).map_err(|e| format!("Could not create {}: {e}", dir.display()))?;
  let path = dir.join(&file);
  if path.exists() {
    let _ = fs::copy(&path, dir.join(format!("{file}.bak")));
  }
  let body = serde_json::to_string_pretty(&Value::Object(list)).map_err(|e| e.to_string())? + "\n";
  fs::write(&path, &body).map_err(|e| format!("Could not write {}: {e}", path.display()))?;
  Ok(json!({ "file": file, "rev": revision(&body) }))
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::test_util::temp_dir;

  fn read(dir: &Path, file: &str) -> Value {
    serde_json::from_str(&fs::read_to_string(dir.join(file)).unwrap()).unwrap()
  }

  #[test]
  fn a_new_shop_is_named_and_written_as_an_items_sublist() {
    let root = temp_dir("shops-new");
    let dir = root.join("shops");
    let entries = [json!({ "h": "rope_phb", "c": 2, "name": "Rope", "source": "PHB", "value": 100, "extra": 1 })];
    let added = add_to_shop(&dir, None, Some(" Trollskull Alley Goods "), None, &entries).unwrap();
    assert_eq!(
      added,
      Added { file: "trollskull-alley-goods.json".into(), name: "Trollskull Alley Goods".into(), added: 1, count: 1 }
    );
    assert_eq!(
      read(&dir, &added.file),
      json!({
        "fileType": "items-sublist",
        "kind": "items",
        "name": "Trollskull Alley Goods",
        "items": [{ "h": "rope_phb", "c": 2, "name": "Rope", "source": "PHB", "value": 100 }],
        "sources": ["PHB"],
      })
    );
  }

  #[test]
  fn adding_an_item_already_stocked_adds_to_its_count_and_keeps_a_backup() {
    let dir = temp_dir("shops-merge");
    fs::write(
      dir.join("goods.json"),
      json!({ "name": "Goods", "keeper": "Bob", "items": [{ "h": "rope_phb", "c": 2 }] }).to_string(),
    )
    .unwrap();
    let entries = [json!({ "h": "rope_phb", "c": 3, "name": "Rope" }), json!({ "h": "torch_phb" }), json!({ "c": 1 })];
    let added = add_to_shop(&dir, Some("goods.json"), None, None, &entries).unwrap();
    assert_eq!((added.added, added.count), (2, 2));
    let shop = read(&dir, "goods.json");
    assert_eq!(shop["items"], json!([{ "h": "rope_phb", "c": 5, "name": "Rope" }, { "h": "torch_phb", "c": 1 }]));
    assert_eq!(shop["keeper"], "Bob");
    assert_eq!(read(&dir, "goods.json.bak")["items"][0]["c"], 2);
  }

  #[test]
  fn the_same_hash_with_another_custom_hash_id_is_its_own_entry() {
    let dir = temp_dir("shops-custom");
    let entries = [json!({ "h": "horse_mm" }), json!({ "h": "horse_mm", "customHashId": "scaled:5" })];
    assert_eq!(add_to_shop(&dir, None, Some("Stable"), None, &entries).unwrap().count, 2);
  }

  #[test]
  fn a_spell_keeps_its_page_and_level_and_a_re_add_keeps_the_dms_choices() {
    let dir = temp_dir("shops-spell");
    fs::write(
      dir.join("magic.json"),
      json!({ "name": "Magic", "items": [
        { "h": "light_phb", "c": 1, "page": "spells.html", "as": "spell", "cost": 10 },
        { "h": "light_phb", "c": 1 },
      ] })
      .to_string(),
    )
    .unwrap();
    let spell = json!({ "h": "light_phb", "page": "spells.html", "level": 0, "as": "scroll", "cost": 1 });
    add_to_shop(&dir, Some("magic.json"), None, None, &[spell]).unwrap();
    let items = read(&dir, "magic.json")["items"].clone();
    // The spell gained one and kept "spell" and its cost; the item with the same hash didn't change.
    assert_eq!(items[0], json!({ "h": "light_phb", "c": 2, "page": "spells.html", "level": 0, "as": "spell", "cost": 10 }));
    assert_eq!(items[1], json!({ "h": "light_phb", "c": 1 }));
  }

  #[test]
  fn a_new_shop_steps_past_a_file_name_in_use() {
    let dir = temp_dir("shops-taken");
    fs::write(dir.join("goods.json"), "{}").unwrap();
    let added = add_to_shop(&dir, None, Some("Goods"), None, &[json!({ "h": "rope_phb" })]).unwrap();
    assert_eq!(added.file, "goods-2.json");
  }

  #[test]
  fn an_add_needs_a_safe_file_name_or_a_new_name_and_something_to_add() {
    let dir = temp_dir("shops-bad");
    let rope = [json!({ "h": "rope_phb" })];
    assert!(add_to_shop(&dir, Some("../escape.json"), None, None, &rope).is_err());
    assert!(add_to_shop(&dir, None, Some("  "), None, &rope).is_err());
    assert!(add_to_shop(&dir, None, Some("Goods"), None, &[json!({ "c": 1 })]).is_err());
    assert!(add_to_shop(&dir, Some("missing.json"), None, None, &rope).is_err());
    assert!(!dir.join("escape.json").exists());
  }

  #[test]
  fn the_listing_reads_names_and_counts_and_skips_backups_and_broken_files() {
    let dir = temp_dir("shops-list");
    fs::write(
      dir.join("b.json"),
      json!({ "name": "Zed's", "kind": "creatures", "items": [{ "h": "a" }, { "h": "b" }] }).to_string(),
    )
    .unwrap();
    fs::write(dir.join("a.json"), json!({ "items": [] }).to_string()).unwrap();
    fs::write(dir.join("a.json.bak"), "{}").unwrap();
    fs::write(dir.join("broken.json"), "{").unwrap();
    assert_eq!(
      list_shops(&dir),
      vec![
        ShopSummary { file: "a.json".into(), name: "a".into(), count: 0, kind: ListKind::Items, locked: false },
        ShopSummary { file: "b.json".into(), name: "Zed's".into(), count: 2, kind: ListKind::Creatures, locked: false },
      ]
    );
    assert_eq!(json!(list_shops(&dir)[1])["kind"], "creatures");
    assert!(list_shops(&dir.join("absent")).is_empty());
  }

  #[test]
  fn only_bare_json_names_are_shop_files() {
    assert!(is_shop_file_name("goods.json"));
    assert!(is_shop_file_name("Goods.JSON"));
    assert!(!is_shop_file_name("a/goods.json"));
    assert!(!is_shop_file_name("..\\goods.json"));
    assert!(!is_shop_file_name("goods.json.bak"));
    assert!(!is_shop_file_name(".json"));
  }

  const CASES: &str = include_str!("../../../src/lib/engine/__tests__/fixtures/lists/cases.json");

  fn cases() -> Value {
    serde_json::from_str(CASES).unwrap()
  }

  /// The fixture's entries as the TS side cleans them, less the DM's choices, which Rust never takes.
  fn without_choices(entries: &Value) -> Value {
    let mut out = entries.clone();
    for entry in out.as_array_mut().unwrap() {
      let entry = entry.as_object_mut().unwrap();
      entry.remove("cost");
      entry.remove("as");
    }
    out
  }

  #[test]
  fn cleans_each_kind_as_the_shared_fixture_says() {
    let cases = cases();
    for (id, expected) in cases["cleaned"].as_object().unwrap() {
      let kind = ListKind::parse(id).unwrap();
      let out: Vec<Value> =
        cases["entries"].as_array().unwrap().iter().filter_map(|raw| clean_entry(raw, kind).ok()).map(Value::Object).collect();
      assert_eq!(Value::Array(out), without_choices(expected), "{id} list");
    }
  }

  #[test]
  fn merges_as_the_shared_fixture_says() {
    for case in cases()["merges"].as_array().unwrap() {
      let kind = ListKind::parse(case["kind"].as_str().unwrap()).unwrap();
      let mut items = case["existing"].as_array().unwrap().clone();
      let added = case["added"].as_array().unwrap().iter().filter_map(|raw| clean_entry(raw, kind).ok()).collect();
      merge(&mut items, added);
      assert_eq!(Value::Array(items.clone()), case["expected"]["items"], "{kind:?} list");
      assert_eq!(json!(sources(&items)), case["expected"]["sources"], "{kind:?} list");
    }
  }

  #[test]
  fn a_list_refuses_what_its_kind_doesnt_take_and_writes_nothing() {
    let dir = temp_dir("shops-kind");
    let list = json!({ "fileType": "spells-sublist", "kind": "spells", "name": "Evocation", "items": [] });
    fs::write(dir.join("evocation.json"), list.to_string()).unwrap();
    let goblin = json!({ "h": "goblin_xmm", "page": "bestiary.html" });
    let fireball = json!({ "h": "fireball_xphb", "page": "spells.html" });
    let err = add_to_shop(&dir, Some("evocation.json"), None, None, &[fireball, goblin]).unwrap_err();
    assert_eq!(err, "“Evocation” is a spells list, so it only takes spells.");
    assert_eq!(read(&dir, "evocation.json"), list);
    assert!(!dir.join("evocation.json.bak").exists());
  }

  #[test]
  fn an_add_keeps_the_lists_kind_and_its_file_type() {
    let dir = temp_dir("shops-keep-kind");
    fs::write(dir.join("evocation.json"), json!({ "fileType": "spells-sublist", "name": "Evocation" }).to_string()).unwrap();
    add_to_shop(&dir, Some("evocation.json"), None, None, &[json!({ "h": "fireball_xphb", "level": 3 })]).unwrap();
    let list = read(&dir, "evocation.json");
    assert_eq!((&list["fileType"], &list["kind"]), (&json!("spells-sublist"), &json!("spells")));
    assert_eq!(list["items"], json!([{ "h": "fireball_xphb", "c": 1, "page": "spells.html", "level": 3 }]));
  }

  #[test]
  fn a_new_list_takes_the_kind_it_was_made_as() {
    let dir = temp_dir("shops-new-kind");
    let goblin = json!({ "h": "goblin_xmm", "page": "bestiary.html", "cr": "1/4" });
    let added = add_to_shop(&dir, None, Some("Pack"), Some("creatures"), &[goblin.clone()]).unwrap();
    let list = read(&dir, &added.file);
    assert_eq!((&list["fileType"], &list["kind"]), (&json!("bestiary-sublist"), &json!("creatures")));
    assert_eq!(list["items"], json!([{ "h": "goblin_xmm", "c": 1, "page": "bestiary.html", "cr": "1/4" }]));

    let err = add_to_shop(&dir, None, Some("Goods"), Some("items"), &[goblin.clone()]).unwrap_err();
    assert_eq!(err, "“Goods” is an items list, so it only takes items and spells.");
    assert!(!dir.join("goods.json").exists());
    assert!(add_to_shop(&dir, None, Some("Odd"), Some("weapons"), &[goblin]).is_err());
  }

  #[test]
  fn a_list_reads_its_kind_from_kind_then_file_type() {
    let of = |v: Value| ListKind::of(v.as_object().unwrap());
    assert_eq!(of(json!({})), ListKind::Items);
    assert_eq!(of(json!({ "kind": "creatures" })), ListKind::Creatures);
    assert_eq!(of(json!({ "fileType": "hbm-table" })), ListKind::Table);
    assert_eq!(of(json!({ "kind": "bogus", "fileType": "spells-sublist" })), ListKind::Spells);
  }

  #[test]
  fn a_sync_write_keeps_the_dms_choices_and_refuses_a_file_changed_since_it_was_read() {
    let dir = temp_dir("shops-sync");
    fs::write(dir.join("goods.json"), json!({ "name": "Goods", "keeper": "Bob", "items": [] }).to_string()).unwrap();
    let rev = lists_for_sync(&dir, "items").unwrap()[0]["rev"].as_str().unwrap().to_string();
    let items = vec![
      json!({ "h": "rope_phb", "c": 2, "cost": 1 }),
      json!({ "h": "light_phb", "page": "spells.html", "as": "scroll" }),
    ];
    let write = |rev: &str| SyncWrite {
      file: Some("goods.json".into()),
      rev: Some(rev.into()),
      items: Some(items.clone()),
      save_id: "abc".into(),
      ..Default::default()
    };
    let new_rev = write_synced(&dir, &write(&rev)).unwrap()["rev"].as_str().unwrap().to_string();
    let list = read(&dir, "goods.json");
    assert_eq!(list["items"][0]["cost"], 1);
    assert_eq!(list["items"][1]["as"], "scroll");
    assert_eq!((list["site"]["saveId"].as_str(), list["keeper"].as_str()), (Some("abc"), Some("Bob")));
    assert_eq!(lists_for_sync(&dir, "items").unwrap()[0]["rev"], new_rev.as_str());
    assert!(write_synced(&dir, &write(&rev)).unwrap_err().contains("changed in the manager"));
  }

  #[test]
  fn a_locked_list_takes_a_sync_edit_but_not_a_wipe() {
    let dir = temp_dir("shops-locked");
    let list = json!({ "name": "Goods", "locked": true, "items": [{ "h": "rope_phb", "c": 1 }] });
    fs::write(dir.join("goods.json"), list.to_string()).unwrap();
    let write = |items: Vec<Value>| SyncWrite {
      file: Some("goods.json".into()),
      rev: Some(lists_for_sync(&dir, "items").unwrap()[0]["rev"].as_str().unwrap().to_string()),
      items: Some(items),
      save_id: "abc".into(),
      ..Default::default()
    };
    assert!(write_synced(&dir, &write(vec![])).unwrap_err().contains("can't be emptied"));
    assert_eq!(read(&dir, "goods.json")["items"], list["items"]);
    write_synced(&dir, &write(vec![json!({ "h": "torch_phb", "c": 2 })])).unwrap();
    assert_eq!(read(&dir, "goods.json")["items"], json!([{ "h": "torch_phb", "c": 2 }]));
  }
}
