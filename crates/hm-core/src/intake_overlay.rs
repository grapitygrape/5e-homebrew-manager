//! The LLM intake's overlay at Publish: accepted fixes' native 5etools fields
//! set on the deployed brew copies, as per-file deploy sets them.
//!
//! A port of what `pricedText` in `src/lib/services/homebrew-deploy.ts` does
//! with `applyIntakeOverlay(doc, overlay, { side: false })` and
//! `parseIntakeOverlay` (`src/lib/engine/intake/overlay.ts`), which own the
//! rules. Both run the fixture in
//! `src/lib/engine/__tests__/fixtures/intake-overlay`, so change them together.
//! - The overlay is `{data folder}/content/intake/<brew file name>/overlay.json`
//!   (`intakeFolderName` in `services/intake-service.ts`). It is read, never
//!   written; fields this port doesn't know are ignored.
//! - Only `native` edits apply: side data and `removeSide` are Foundry's.
//!   An edit "apply to file" wrote into the brew (`written`) is skipped, and
//!   one that names the value it replaces (`from`, a deterministic fix) applies
//!   only while the record still holds that value (`nativeApplies`).
//! - A field is a dotted path; a number segment indexes an array
//!   (`entries.2.colLabels.0`), as `getPath` / `setPath` in reply.ts read it.
//! - A record is found as `findRecord` finds it: the first entry of the brew's
//!   `key.prop` array whose key fields match (case-insensitive; a numeric
//!   `level` matches the number; in `adventureData` and `bookData`, a record
//!   with no `name` is named by its `id`, `ID_NAMED`). Traits and other records that live inside
//!   another record are skipped, as are records the brew no longer has.
//! - Records go in file order; a later record with the same id replaces an
//!   earlier one in its place (a JS object's key order).
//! - Prices go first, then the overlay (`item_prices::finish_text`).
//! - The `:5050` preview applies it too as it serves the checkout's brews
//!   (`served_brew`, `server.rs`), whether or not the item-prices module is on.

use serde_json::{Map, Value};
use std::fs;
use std::path::{Path, PathBuf};

/// The overlay file version this reads (`INTAKE_OVERLAY_VERSION`).
const VERSION: f64 = 1.0;

/// Key fields matched against a record (`MATCH_FIELDS` in reading.ts).
const MATCH_FIELDS: &[&str] = &[
  "name",
  "source",
  "className",
  "classSource",
  "level",
  "subclassShortName",
  "subclassSource",
  "raceName",
  "raceSource",
  "monsterName",
  "monsterSource",
  "backgroundName",
  "backgroundSource",
];

/// Records that live inside another record: never set at deploy.
const NESTED_PROPS: &[&str] =
  &["trait", "action", "bonus", "reaction", "legendary", "mythic", "raceFeature", "backgroundFeature"];

/// Brew arrays whose records are named by `id`, not `name` (`ID_NAMED`).
const ID_NAMED: &[&str] = &["adventureData", "bookData"];

/// One accepted record: what deploy needs of it.
#[derive(Debug, Clone)]
struct OverlayRecord {
  id: String,
  key: Map<String, Value>,
  native: Option<Value>,
}

/// A brew's accepted intake results, in the order `applyIntakeOverlay` walks them.
#[derive(Debug, Default, Clone)]
pub(crate) struct IntakeOverlay {
  records: Vec<OverlayRecord>,
}

impl IntakeOverlay {
  pub(crate) fn is_empty(&self) -> bool {
    self.records.is_empty()
  }

  /// An overlay from its file's text, as `parseIntakeOverlay` reads it:
  /// anything else than a version 1 overlay is empty, unreadable records are dropped.
  pub(crate) fn parse(text: &str) -> IntakeOverlay {
    let Ok(raw) = serde_json::from_str::<Value>(text.trim_start_matches('\u{feff}')) else {
      return IntakeOverlay::default();
    };
    if raw.get("version").and_then(Value::as_f64) != Some(VERSION) || !raw.is_object() {
      return IntakeOverlay::default();
    }
    let mut records: Vec<OverlayRecord> = Vec::new();
    for r in raw.get("records").and_then(Value::as_array).into_iter().flatten() {
      let Some(key) = r.get("key").and_then(Value::as_object) else { continue };
      if !r.is_object() || !key.get("prop").is_some_and(Value::is_string) || !key.get("name").is_some_and(Value::is_string) {
        continue;
      }
      let rec = OverlayRecord { id: record_key_id(key), key: key.clone(), native: r.get("native").cloned() };
      match records.iter_mut().find(|x| x.id == rec.id) {
        Some(prior) => *prior = rec,
        None => records.push(rec),
      }
    }
    // Object.values lists array-index keys first, in numeric order.
    records.sort_by_key(|r| array_index(&r.id).map_or((1, 0), |n| (0, n)));
    IntakeOverlay { records }
  }

  /// The overlay saved for a brew, or None when there is none (or it holds nothing).
  pub(crate) fn load_for(data_dir: &Path, brew_file: &str) -> Option<IntakeOverlay> {
    let path = overlay_path(data_dir, brew_file)?;
    let text = fs::read_to_string(path).ok()?;
    Some(IntakeOverlay::parse(&text)).filter(|o| !o.is_empty())
  }

  /// Set the native fields on the records `doc` has. Returns how many were set
  /// (`report.native`).
  pub(crate) fn apply_native(&self, doc: &mut Value) -> usize {
    let mut count = 0;
    for r in &self.records {
      let prop = r.key.get("prop").and_then(Value::as_str).unwrap_or("");
      if NESTED_PROPS.contains(&prop) {
        continue;
      }
      let Some(native) = r.native.as_ref().and_then(Value::as_array).filter(|n| !n.is_empty()) else { continue };
      let Some(rec) = find_record(doc, prop, &r.key) else { continue };
      for edit in native {
        let Some(field) = edit.get("field").and_then(Value::as_str) else { continue };
        if !native_applies(rec, edit, field) {
          continue;
        }
        set_path(rec, field, edit.get("value").cloned());
        count += 1;
      }
    }
    count
  }
}

/// The brew file name a served site path names (`homebrew/<file>.json`, not
/// the folder's bookkeeping files), or None for any other file.
pub(crate) fn served_brew(rel: &str) -> Option<&str> {
  let name = rel.strip_prefix("homebrew/")?;
  (name.ends_with(".json") && !name.contains('/') && !crate::config::IGNORED_HOMEBREW.contains(&name)).then_some(name)
}

/// `{data}/content/intake/<folder>/overlay.json` for a brew file.
pub(crate) fn overlay_path(data_dir: &Path, brew_file: &str) -> Option<PathBuf> {
  if data_dir.as_os_str().is_empty() {
    return None;
  }
  Some(data_dir.join("content").join("intake").join(folder_name(brew_file)?).join("overlay.json"))
}

/// A brew's intake folder name (`intakeFolderName`): its file name without
/// `.json`, with characters a Windows file name can't hold made `_`.
pub(crate) fn folder_name(brew_file: &str) -> Option<String> {
  let trimmed = brew_file.trim();
  let base = trimmed.rsplit(['/', '\\']).next().unwrap_or("");
  let base = match base.len().checked_sub(5) {
    Some(cut) if base.is_char_boundary(cut) && base[cut..].eq_ignore_ascii_case(".json") => &base[..cut],
    _ => base,
  };
  let safe: String =
    base.chars().map(|c| if matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || c < ' ' { '_' } else { c }).collect();
  let safe = safe.trim_end_matches(['.', ' ']);
  (!safe.is_empty() && safe != "." && safe != "..").then(|| safe.to_string())
}

/// A JS array index ("0", "17"), which an object lists before its other keys.
fn array_index(s: &str) -> Option<u64> {
  if s.is_empty() || (s.len() > 1 && s.starts_with('0')) || !s.bytes().all(|b| b.is_ascii_digit()) {
    return None;
  }
  s.parse::<u64>().ok().filter(|n| *n < u32::MAX as u64)
}

/// `recordKeyId`: the key fields there are, lower-cased, joined with `|`.
fn record_key_id(key: &Map<String, Value>) -> String {
  const KEY_FIELDS: &[&str] = &[
    "prop",
    "name",
    "source",
    "className",
    "classSource",
    "level",
    "subclassShortName",
    "subclassSource",
    "raceName",
    "raceSource",
    "monsterName",
    "monsterSource",
    "backgroundName",
    "backgroundSource",
    "fix",
  ];
  KEY_FIELDS
    .iter()
    .filter_map(|f| key.get(*f).filter(|v| v.as_str() != Some("")))
    .map(|v| if v.is_null() { "null".to_string() } else { js_string(v).to_lowercase() })
    .collect::<Vec<_>>()
    .join("|")
}

/// `String(v)` as JavaScript writes a JSON value (null as "", as `lower` has it).
fn js_string(v: &Value) -> String {
  match v {
    Value::Null => String::new(),
    Value::Bool(b) => b.to_string(),
    Value::Number(n) => js_number_string(n),
    Value::String(s) => s.clone(),
    Value::Array(list) => list.iter().map(js_string).collect::<Vec<_>>().join(","),
    Value::Object(_) => "[object Object]".to_string(),
  }
}

fn js_number_string(n: &serde_json::Number) -> String {
  if n.is_i64() || n.is_u64() {
    return n.to_string();
  }
  let f = n.as_f64().unwrap_or(f64::NAN);
  if f.fract() == 0.0 && f.abs() < 1e21 {
    format!("{f:.0}")
  } else {
    f.to_string()
  }
}

/// `Number(v)` as JavaScript reads a JSON value; NaN for what isn't one.
fn js_number(v: Option<&Value>) -> f64 {
  match v {
    None => f64::NAN,
    Some(Value::Null) => 0.0,
    Some(Value::Bool(b)) => f64::from(u8::from(*b)),
    Some(Value::Number(n)) => n.as_f64().unwrap_or(f64::NAN),
    Some(Value::String(s)) => js_parse_number(s),
    Some(Value::Array(list)) => match list.as_slice() {
      [] => 0.0,
      [one] => js_parse_number(&js_string(one)),
      _ => f64::NAN,
    },
    Some(Value::Object(_)) => f64::NAN,
  }
}

fn js_parse_number(s: &str) -> f64 {
  let t = s.trim();
  if t.is_empty() {
    return 0.0;
  }
  match t.trim_start_matches(['+', '-']) {
    "Infinity" => return if t.starts_with('-') { f64::NEG_INFINITY } else { f64::INFINITY },
    // Rust also reads "inf" and "nan", which JavaScript doesn't.
    rest if rest.bytes().any(|b| b.is_ascii_alphabetic() && !matches!(b, b'e' | b'E')) => return f64::NAN,
    _ => {}
  }
  t.parse().unwrap_or(f64::NAN)
}

/// Whether a brew record is the one `key` names (`sameRecord`).
fn same_record(key: &Map<String, Value>, prop: &str, rec: &Map<String, Value>) -> bool {
  let id_named = ID_NAMED.contains(&prop) && !rec.contains_key("name");
  let field = |f: &str| if id_named && f == "name" { rec.get("id") } else { rec.get(f) };
  MATCH_FIELDS.iter().all(|f| match key.get(*f) {
    None => true,
    Some(Value::String(s)) if s.is_empty() => true,
    Some(Value::Number(n)) => js_number(field(f)) == n.as_f64().unwrap_or(f64::NAN),
    Some(v) => field(f).map(js_string).unwrap_or_default().to_lowercase() == js_string(v).to_lowercase(),
  })
}

/// The first record of `doc[prop]` that `key` names (`findRecord`).
fn find_record<'a>(doc: &'a mut Value, prop: &str, key: &Map<String, Value>) -> Option<&'a mut Map<String, Value>> {
  doc.get_mut(prop)?.as_array_mut()?.iter_mut().filter_map(Value::as_object_mut).find(|r| same_record(key, prop, r))
}

/// `nativeApplies`: not once written into the file, and with `from` only
/// while the field still holds it (a missing field counts as null).
fn native_applies(rec: &Map<String, Value>, edit: &Value, field: &str) -> bool {
  if edit.get("written").is_some_and(js_truthy) {
    return false;
  }
  match edit.get("from") {
    None => true,
    Some(from) => canonical(get_path(rec, field).unwrap_or(&Value::Null)) == canonical(from),
  }
}

/// JavaScript truthiness of a JSON value.
fn js_truthy(v: &Value) -> bool {
  match v {
    Value::Null => false,
    Value::Bool(b) => *b,
    Value::Number(n) => n.as_f64().is_some_and(|f| f != 0.0 && !f.is_nan()),
    Value::String(s) => !s.is_empty(),
    Value::Array(_) | Value::Object(_) => true,
  }
}

/// `canonical` in state.ts (what `valueHash` hashes): JSON with sorted keys,
/// so two values compare equal whatever their key order.
fn canonical(v: &Value) -> String {
  match v {
    Value::Array(list) => format!("[{}]", list.iter().map(canonical).collect::<Vec<_>>().join(",")),
    Value::Object(map) => {
      let mut pairs: Vec<(&String, &Value)> = map.iter().collect();
      // JavaScript sorts by UTF-16 code units.
      pairs.sort_by(|a, b| a.0.encode_utf16().cmp(b.0.encode_utf16()));
      let parts: Vec<String> =
        pairs.into_iter().map(|(k, v)| format!("{}:{}", Value::from(k.as_str()), canonical(v))).collect();
      format!("{{{}}}", parts.join(","))
    }
    Value::Number(n) => js_number_string(n),
    other => other.to_string(),
  }
}

/// `getPath`: a dotted path's value; a number segment indexes an array.
fn get_path<'a>(rec: &'a Map<String, Value>, field: &str) -> Option<&'a Value> {
  let mut parts = field.split('.');
  let mut at = rec.get(parts.next()?)?;
  for k in parts {
    at = match at {
      Value::Object(map) => map.get(k)?,
      Value::Array(list) => list.get(array_index(k)? as usize)?,
      _ => return None,
    };
  }
  Some(at)
}

/// `setPath`: a dotted field, making objects on the way (replacing what is
/// neither an object nor an array); a number segment indexes an array, which
/// grows with nulls as a JavaScript array's holes are written. No value
/// (JavaScript's undefined) leaves the field out. A name segment on an array
/// sets nothing JSON keeps.
fn set_path(rec: &mut Map<String, Value>, field: &str, value: Option<Value>) {
  let parts: Vec<&str> = field.split('.').collect();
  let (last, path) = parts.split_last().expect("split gives at least one part");
  let mut at = Slot::Object(rec);
  for k in path {
    let Some(next) = at.child(k) else { return };
    if !next.is_object() && !next.is_array() {
      *next = Value::Object(Map::new());
    }
    at = match next {
      Value::Object(map) => Slot::Object(map),
      Value::Array(list) => Slot::Array(list),
      _ => unreachable!("made an object above"),
    };
  }
  match (at, value) {
    (Slot::Object(map), Some(v)) => {
      map.insert(last.to_string(), v);
    }
    (Slot::Object(map), None) => {
      map.remove(*last);
    }
    (Slot::Array(list), v) => {
      if let Some(slot) = array_slot(list, last) {
        // An undefined array element is written as null.
        *slot = v.unwrap_or(Value::Null);
      }
    }
  }
}

/// Where `setPath` is walking: a record's object or an array in it.
enum Slot<'a> {
  Object(&'a mut Map<String, Value>),
  Array(&'a mut Vec<Value>),
}

impl<'a> Slot<'a> {
  /// The child `k` names, made (as null) when it isn't there yet.
  fn child(self, k: &str) -> Option<&'a mut Value> {
    match self {
      Slot::Object(map) => Some(map.entry(k.to_string()).or_insert(Value::Null)),
      Slot::Array(list) => array_slot(list, k),
    }
  }
}

/// An array's element at index `k`, growing it with nulls to reach it.
fn array_slot<'a>(list: &'a mut Vec<Value>, k: &str) -> Option<&'a mut Value> {
  let i = array_index(k)? as usize;
  if i >= list.len() {
    list.resize(i + 1, Value::Null);
  }
  list.get_mut(i)
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::item_prices::{finish_homebrew_dir, finish_text, serve_finished, PriceTable};
  use crate::test_util::temp_dir;
  use serde_json::json;

  const BREW: &str = include_str!("../../../src/lib/engine/__tests__/fixtures/intake-overlay/Fixture Folio.json");
  const PRICES: &str = include_str!("../../../src/lib/engine/__tests__/fixtures/intake-overlay/prices.json");
  const OVERLAY: &str = include_str!("../../../src/lib/engine/__tests__/fixtures/intake-overlay/overlay.json");
  const EXPECTED: &str = include_str!("../../../src/lib/engine/__tests__/fixtures/intake-overlay/expected.json");

  fn table() -> PriceTable {
    PriceTable::from_json(&serde_json::from_str(PRICES).unwrap())
  }

  #[test]
  fn matches_the_shared_fixture() {
    let expected: Value = serde_json::from_str(EXPECTED).unwrap();
    let (out, priced, native) = finish_text(BREW, Some(&table()), Some(&IntakeOverlay::parse(OVERLAY))).unwrap().unwrap();
    assert_eq!(serde_json::from_str::<Value>(&out).unwrap(), expected["doc"]);
    assert_eq!(priced as u64, expected["priced"].as_u64().unwrap());
    assert_eq!(native as u64, expected["native"].as_u64().unwrap());
  }

  #[test]
  fn publishing_twice_gives_the_same_brew() {
    let expected: Value = serde_json::from_str(EXPECTED).unwrap();
    let overlay = IntakeOverlay::parse(OVERLAY);
    let (once, _, _) = finish_text(BREW, Some(&table()), Some(&overlay)).unwrap().unwrap();
    let (twice, _, _) = finish_text(&once, Some(&table()), Some(&overlay)).unwrap().unwrap();
    assert_eq!(serde_json::from_str::<Value>(&twice).unwrap(), expected["doc"]);
  }

  #[test]
  fn the_overlay_applies_without_a_price_list() {
    let (out, priced, native) = finish_text(BREW, None, Some(&IntakeOverlay::parse(OVERLAY))).unwrap().unwrap();
    let doc: Value = serde_json::from_str(&out).unwrap();
    assert_eq!((priced, native), (0, 11));
    assert_eq!(doc["item"][0]["value"], json!(1234));
    assert!(doc["item"][0].get("hbmPrice").is_none());
    assert_eq!(doc["race"][0]["darkvision"], json!(60));
  }

  #[test]
  fn other_versions_and_bad_files_are_empty() {
    assert!(IntakeOverlay::parse("{nope").is_empty());
    assert!(IntakeOverlay::parse(r#"{"version": 2, "records": [{"key": {"prop": "race", "name": "A"}}]}"#).is_empty());
    assert!(IntakeOverlay::parse(r#"{"version": 1, "records": {}}"#).is_empty());
    assert!(!IntakeOverlay::parse("\u{feff}{\"version\": 1, \"records\": [{\"key\": {\"prop\": \"race\", \"name\": \"A\"}}]}").is_empty());
  }

  #[test]
  fn folder_names_match_the_intake_service() {
    assert_eq!(folder_name(" Fixture Folio.JSON ").as_deref(), Some("Fixture Folio"));
    assert_eq!(folder_name("A: B?.json").as_deref(), Some("A_ B_"));
    assert_eq!(folder_name("Trailing. .json").as_deref(), Some("Trailing"));
    assert_eq!(folder_name("dir/Brew.json").as_deref(), Some("Brew"));
    assert_eq!(folder_name(".json"), None);
    assert_eq!(folder_name("...json"), None);
  }

  #[test]
  fn numbers_compare_as_javascript_does() {
    assert_eq!(js_number(Some(&json!(" 3 "))), 3.0);
    assert_eq!(js_number(Some(&json!(""))), 0.0);
    assert!(js_number(Some(&json!("inf"))).is_nan());
    assert!(js_number(None).is_nan());
    assert_eq!(js_number(Some(&json!(["4"]))), 4.0);
    assert_eq!(js_string(&json!(3.0)), "3");
    assert_eq!(js_string(&json!([1, null, "a"])), "1,,a");
    assert_eq!(canonical(&json!({"b": 1.0, "a": [2]})), canonical(&json!({"a": [2], "b": 1})));
  }

  #[test]
  fn paths_index_arrays_and_make_objects() {
    let mut rec = json!({"entries": ["a", {"colLabels": ["Roll (d6)"]}], "n": 3}).as_object().unwrap().clone();
    assert_eq!(get_path(&rec, "entries.1.colLabels.0"), Some(&json!("Roll (d6)")));
    assert_eq!(get_path(&rec, "entries.x"), None);
    set_path(&mut rec, "entries.1.colLabels.0", Some(json!("d6")));
    set_path(&mut rec, "n.deep", Some(json!(true)));
    set_path(&mut rec, "entries.3", Some(json!("d")));
    set_path(&mut rec, "entries.name", Some(json!("lost")));
    assert_eq!(
      Value::Object(rec),
      json!({"entries": ["a", {"colLabels": ["d6"]}, null, "d"], "n": {"deep": true}})
    );
  }

  #[test]
  fn the_preview_serves_brews_with_the_overlay_and_leaves_the_files_alone() {
    assert_eq!(served_brew("homebrew/Fixture Folio.json"), Some("Fixture Folio.json"));
    assert_eq!((served_brew("homebrew/index.json"), served_brew("homebrew/a/b.json")), (None, None));
    assert_eq!(served_brew("data/items.json"), None);

    let root = temp_dir("intake-overlay-serve");
    fs::create_dir_all(root.join("homebrew")).unwrap();
    fs::write(root.join("homebrew/Fixture Folio.json"), BREW).unwrap();
    let list = root.join("item-prices.json");
    fs::write(&list, PRICES).unwrap();
    let overlay = IntakeOverlay::parse(OVERLAY);
    let rel = "homebrew/Fixture Folio.json";

    let expected: Value = serde_json::from_str(EXPECTED).unwrap();
    let both: Value = serde_json::from_str(&serve_finished(&root, rel, Some(&list), Some(&overlay)).unwrap()).unwrap();
    assert_eq!(both, expected["doc"]);
    // Prices off: the overlay still shows.
    let fixes: Value = serde_json::from_str(&serve_finished(&root, rel, None, Some(&overlay)).unwrap()).unwrap();
    assert_eq!((fixes["item"][0]["value"].clone(), fixes["race"][0]["darkvision"].clone()), (json!(1234), json!(60)));
    assert!(fixes["item"][0].get("hbmPrice").is_none());
    assert_eq!(serve_finished(&root, rel, None, None), None);
    assert_eq!(fs::read_to_string(root.join(rel)).unwrap(), BREW);
  }

  #[test]
  fn publish_reads_each_brews_overlay_from_the_data_folder() {
    let data = temp_dir("intake-overlay-data");
    let dir = temp_dir("intake-overlay-homebrew");
    fs::create_dir_all(data.join("content/intake/Fixture Folio")).unwrap();
    fs::write(data.join("content/intake/Fixture Folio/overlay.json"), OVERLAY).unwrap();
    fs::write(dir.join("Fixture Folio.json"), BREW).unwrap();
    let other = r#"{"race": [{"name": "Glimmerkin", "source": "FixFolio"}]}"#;
    fs::write(dir.join("Other.json"), other).unwrap();
    fs::write(dir.join("index.json"), BREW).unwrap();

    let report = finish_homebrew_dir(&dir, Some(&table()), Some(&data));
    assert_eq!((report.files, report.items, report.native, report.errors.len()), (1, 1, 11, 0));
    let expected: Value = serde_json::from_str(EXPECTED).unwrap();
    let out: Value = serde_json::from_str(&fs::read_to_string(dir.join("Fixture Folio.json")).unwrap()).unwrap();
    assert_eq!(out, expected["doc"]);
    // No overlay of its own and nothing to price: left byte for byte.
    assert_eq!(fs::read_to_string(dir.join("Other.json")).unwrap(), other);
    assert_eq!(fs::read_to_string(dir.join("index.json")).unwrap(), BREW);
  }
}
