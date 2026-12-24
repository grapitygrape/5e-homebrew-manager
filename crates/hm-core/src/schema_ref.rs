//! Generates per-type Schema Reference markdown pages from the 5etools-utils
//! brew schema JSON files (`schema/brew/`).
//!
//! Mirrors `src/lib/engine/audit/{schema.ts,type-schema.ts,schema-markdown.ts}`
//! and `src/lib/services/schema-service.ts::listHomebrewTypes`. Both Rust and
//! TypeScript run against the shared fixture in
//! `src/lib/engine/__tests__/fixtures/published-guides/` so generated markdown
//! stays byte-for-byte identical.

use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::fs;
use std::path::Path;

pub type SchemaMap = BTreeMap<String, Value>;

const STRUCTURAL_KEYS: &[&str] = &["$schema", "version", "fileType", "siteVersion"];
const TYPE_EXCLUDE: &[&str] = &["_meta", "_test", "$schema", "blocklist"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct NamedProperty {
  pub name: String,
  pub prop_type: String,
  pub description: String,
  pub required: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TypeSchema {
  pub array_prop: String,
  pub entity_type: String,
  pub label: String,
  pub required: Vec<String>,
  pub properties: Vec<NamedProperty>,
}

/// First-seen `(arrayProp -> (label, entityType))` from `GUIDE_MAP`, plus
/// `ENTITY_TYPE_OVERRIDES` / `LABEL_OVERRIDES` from `type-schema.ts`.
/// `guide_meta_matches_the_shared_fixture` fails when this falls behind.
fn guide_meta_for(array_prop: &str) -> Option<(&'static str, &'static str)> {
  match array_prop {
    "item" => Some(("Item", "item")),
    "baseitem" => Some(("Base Item", "item")),
    "magicvariant" => Some(("Magic Variant", "item")),
    "itemGroup" => Some(("Item Group", "item")),
    "itemProperty" => Some(("Item Property", "itemProperty")),
    "itemType" => Some(("Item Type", "itemType")),
    "itemTypeAdditionalEntries" => Some(("Item Type Extra Text", "itemTypeAdditionalEntries")),
    "itemEntry" => Some(("Shared Item Text", "itemEntry")),
    "itemMastery" => Some(("Weapon Mastery", "itemMastery")),
    "monster" => Some(("Monster", "monster")),
    "legendaryGroup" => Some(("Legendary Group", "legendaryGroup")),
    "vehicle" => Some(("Vehicle", "vehicle")),
    "vehicleUpgrade" => Some(("Vehicle Upgrade", "vehicleUpgrade")),
    "trap" => Some(("Trap", "trap")),
    "hazard" => Some(("Hazard", "hazard")),
    "deity" => Some(("Deity", "deity")),
    "charoption" => Some(("Character Creation Option", "charoption")),
    "charoptionFluff" => Some(("Character Creation Option Fluff", "charoptionFluff")),
    "facility" => Some(("Facility", "facility")),
    "facilityFluff" => Some(("Facility Fluff", "facilityFluff")),
    "cult" => Some(("Cult", "cult")),
    "boon" => Some(("Boon", "boon")),
    "object" => Some(("Object", "object")),
    "objectFluff" => Some(("Object Fluff", "objectFluff")),
    "language" => Some(("Language", "language")),
    "languageFluff" => Some(("Language Fluff", "languageFluff")),
    "table" => Some(("Table", "table")),
    "variantrule" => Some(("Variant Rule", "variantrule")),
    "monsterfeatures" => Some(("Monster Feature", "monsterfeatures")),
    "makebrewCreatureTrait" => Some(("Creature Builder Template", "makebrewCreatureTrait")),
    "itemFluff" => Some(("Item Fluff", "itemFluff")),
    "monsterFluff" => Some(("Monster Fluff", "monsterFluff")),
    "classFluff" => Some(("Class Fluff", "classFluff")),
    "subclassFluff" => Some(("Subclass Fluff", "subclassFluff")),
    "featFluff" => Some(("Feat Fluff", "featFluff")),
    "spellFluff" => Some(("Spell Fluff", "spellFluff")),
    "backgroundFluff" => Some(("Background Fluff", "backgroundFluff")),
    "conditionFluff" => Some(("Condition Fluff", "conditionFluff")),
    "raceFluff" => Some(("Ancestry Fluff", "raceFluff")),
    "optionalfeatureFluff" => Some(("Optional Feature Fluff", "optionalfeatureFluff")),
    "rewardFluff" => Some(("Reward Fluff", "rewardFluff")),
    "trapFluff" => Some(("Trap Fluff", "trapFluff")),
    "hazardFluff" => Some(("Hazard Fluff", "hazardFluff")),
    "vehicleFluff" => Some(("Vehicle Fluff", "vehicleFluff")),
    "feat" => Some(("Feat", "feat")),
    "spell" => Some(("Spell", "spell")),
    "background" => Some(("Background", "background")),
    "race" => Some(("Ancestry", "race")),
    "condition" => Some(("Condition", "condition")),
    "disease" => Some(("Disease", "condition")),
    "status" => Some(("Status", "condition")),
    "diseaseFluff" => Some(("Disease Fluff", "diseaseFluff")),
    "statusFluff" => Some(("Status Fluff", "statusFluff")),
    "skill" => Some(("Skill", "skill")),
    "sense" => Some(("Sense", "sense")),
    "citation" => Some(("Citation", "citation")),
    "encounter" => Some(("Encounter Table", "encounter")),
    "name" => Some(("Name Table", "name")),
    "encounterShape" => Some(("Encounter Shape", "encounterShape")),
    "spellList" => Some(("Spell List", "spellList")),
    "optionalfeature" => Some(("Optional Feature", "optionalfeature")),
    "action" => Some(("Action", "action")),
    "class" => Some(("Class", "class")),
    "subclass" => Some(("Subclass", "class")),
    "classFeature" => Some(("Class Feature", "feat")),
    "subclassFeature" => Some(("Subclass Feature", "feat")),
    "book" => Some(("Book", "book")),
    "bookData" => Some(("Book Data", "bookData")),
    "adventure" => Some(("Adventure", "adventure")),
    "reward" => Some(("Reward", "reward")),
    "deck" => Some(("Deck", "deck")),
    _ => None,
  }
}

pub fn entity_type_for(array_prop: &str) -> String {
  if let Some((_, entity_type)) = guide_meta_for(array_prop) {
    return entity_type.to_string();
  }
  match array_prop {
    "subrace" => "race".to_string(),
    "disease" => "condition".to_string(),
    other => other.to_string(),
  }
}

pub fn type_label_for(array_prop: &str) -> String {
  if let Some((label, _)) = guide_meta_for(array_prop) {
    return label.to_string();
  }
  // Matches `arrayProp.replace(/([a-z])([A-Z])/g, '$1 $2')` then capitalize first char.
  let mut spaced = String::with_capacity(array_prop.len() + 4);
  let mut prev: Option<char> = None;
  for ch in array_prop.chars() {
    if let Some(p) = prev {
      if p.is_ascii_lowercase() && ch.is_ascii_uppercase() {
        spaced.push(' ');
      }
    }
    spaced.push(ch);
    prev = Some(ch);
  }
  let mut chars = spaced.chars();
  match chars.next() {
    Some(first) => format!("{}{}", first.to_uppercase(), chars.as_str()),
    None => String::new(),
  }
}

/// Load every `.json` file under `dir` recursively into a forward-slash relative map.
pub fn load_schema_dir(dir: &Path) -> Result<SchemaMap, String> {
  let mut out = SchemaMap::new();
  walk_schema_dir(dir, "", &mut out)?;
  Ok(out)
}

fn walk_schema_dir(dir: &Path, prefix: &str, out: &mut SchemaMap) -> Result<(), String> {
  let entries = fs::read_dir(dir)
    .map_err(|e| format!("Couldn't read schema folder {}: {e}", dir.display()))?;
  let mut items: Vec<_> = entries.flatten().collect();
  items.sort_by_key(|e| e.file_name());
  for entry in items {
    let name = entry.file_name().to_string_lossy().to_string();
    if name.starts_with('.') {
      continue;
    }
    let rel = if prefix.is_empty() {
      name.clone()
    } else {
      format!("{prefix}/{name}")
    };
    let path = entry.path();
    if path.is_dir() {
      walk_schema_dir(&path, &rel, out)?;
    } else if path.is_file() && name.ends_with(".json") {
      if let Ok(raw) = fs::read_to_string(&path) {
        if let Ok(val) = serde_json::from_str::<Value>(&raw) {
          out.insert(rel, val);
        }
      }
    }
  }
  Ok(())
}

fn percent_decode(input: &str) -> String {
  let bytes = input.as_bytes();
  let mut out = Vec::with_capacity(bytes.len());
  let mut i = 0;
  while i < bytes.len() {
    if bytes[i] == b'%' && i + 2 < bytes.len() {
      if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
        if let Ok(b) = u8::from_str_radix(hex, 16) {
          out.push(b);
          i += 3;
          continue;
        }
      }
    }
    out.push(bytes[i]);
    i += 1;
  }
  String::from_utf8_lossy(&out).into_owned()
}

fn unescape_pointer(seg: &str) -> String {
  seg.replace("~1", "/").replace("~0", "~")
}

fn dirname(p: &str) -> &str {
  match p.rfind('/') {
    Some(i) => &p[..i],
    None => "",
  }
}

fn join_rel(dir: &str, rel: &str) -> String {
  let mut out: Vec<&str> = Vec::new();
  for seg in dir.split('/').chain(rel.split('/')) {
    if seg.is_empty() || seg == "." {
      continue;
    }
    if seg == ".." {
      out.pop();
    } else {
      out.push(seg);
    }
  }
  out.join("/")
}

fn walk_pointer<'a>(root: &'a Value, pointer: &str) -> Option<&'a Value> {
  if pointer.is_empty() {
    return Some(root);
  }
  let trimmed = pointer.strip_prefix('/').unwrap_or(pointer);
  if trimmed.is_empty() {
    return Some(root);
  }
  let mut curr = root;
  for seg in trimmed.split('/') {
    let key = unescape_pointer(seg);
    curr = match curr {
      Value::Object(map) => map.get(&key)?,
      Value::Array(arr) => {
        let idx: usize = key.parse().ok()?;
        arr.get(idx)?
      }
      _ => return None,
    };
  }
  Some(curr)
}

#[derive(Clone, Copy)]
struct RefInfo<'a> {
  schema: &'a Value,
  file: &'a str,
}

fn resolve_ref<'a>(
  ref_str: &str,
  current_file: &str,
  schemas: &'a SchemaMap,
) -> Option<RefInfo<'a>> {
  if ref_str.is_empty() || ref_str.starts_with("http://") || ref_str.starts_with("https://") {
    return None;
  }
  let (raw_file, raw_pointer) = match ref_str.find('#') {
    Some(i) => (&ref_str[..i], &ref_str[i + 1..]),
    None => (ref_str, ""),
  };
  let file = if raw_file.is_empty() {
    current_file.to_string()
  } else {
    join_rel(dirname(current_file), &percent_decode(raw_file))
  };
  let pointer = if raw_pointer.is_empty() {
    String::new()
  } else {
    percent_decode(raw_pointer)
  };

  let (file_key, target_schema) = if let Some((k, v)) = schemas.get_key_value(&file) {
    (k.as_str(), v)
  } else if !raw_file.is_empty() {
    let (k, v) = schemas.get_key_value(raw_file)?;
    (k.as_str(), v)
  } else {
    return None;
  };

  let curr = walk_pointer(target_schema, &pointer)?;
  Some(RefInfo { schema: curr, file: file_key })
}

fn json_type_str(val: Option<&Value>) -> Option<String> {
  match val? {
    Value::String(s) if !s.is_empty() => Some(s.clone()),
    Value::Array(arr) => {
      let parts: Vec<String> = arr
        .iter()
        .filter_map(|v| v.as_str().map(String::from))
        .collect();
      (!parts.is_empty()).then(|| parts.join(","))
    }
    _ => None,
  }
}

fn collapse_ws(text: &str) -> String {
  text.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn describe_property(prop_schema: &Value, schemas: &SchemaMap, file: &str) -> (String, String) {
  let Some(obj) = prop_schema.as_object() else {
    return ("unknown".to_string(), String::new());
  };

  let mut prop_type = json_type_str(obj.get("type")).unwrap_or_else(|| "unknown".to_string());
  let mut description = obj
    .get("description")
    .and_then(Value::as_str)
    .unwrap_or("")
    .to_string();

  if let Some(ref_str) = obj.get("$ref").and_then(Value::as_str) {
    if let Some(resolved) = resolve_ref(ref_str, file, schemas) {
      if let Some(r_obj) = resolved.schema.as_object() {
        if description.is_empty() {
          if let Some(d) = r_obj.get("description").and_then(Value::as_str) {
            description = d.to_string();
          }
        }
        if prop_type == "unknown" {
          if let Some(t) = json_type_str(r_obj.get("type")) {
            prop_type = t;
          }
        }
      }
    }
  }

  if prop_type == "array" {
    if let Some(items) = obj.get("items").and_then(Value::as_object) {
      let mut item_type = json_type_str(items.get("type")).unwrap_or_else(|| "unknown".to_string());
      if let Some(item_ref) = items.get("$ref").and_then(Value::as_str) {
        if let Some(resolved) = resolve_ref(item_ref, file, schemas) {
          if let Some(t) = json_type_str(resolved.schema.get("type")) {
            item_type = t;
          }
        }
      }
      prop_type = format!("array of {item_type}s");
    }
  }

  if prop_type == "unknown" {
    for comb in ["anyOf", "oneOf", "allOf"] {
      if let Some(arr) = obj.get(comb).and_then(Value::as_array) {
        let mut types: Vec<String> = Vec::new();
        for branch in arr {
          if let Some(t) = json_type_str(branch.get("type")) {
            if !types.contains(&t) {
              types.push(t);
            }
          }
        }
        if !types.is_empty() {
          prop_type = types.join(" | ");
          break;
        }
      }
    }
  }

  (prop_type, collapse_ws(&description))
}

fn is_copy_only_branch(branch: &Value) -> bool {
  let Some(req) = branch.get("required").and_then(Value::as_array) else {
    return false;
  };
  !req.is_empty()
    && req.iter().all(|v| {
      v.as_str()
        .map(|s| s.starts_with('_'))
        .unwrap_or(false)
    })
}

fn visit_props<'a>(
  info: Option<RefInfo<'a>>,
  schemas: &'a SchemaMap,
  visited: &mut HashSet<usize>,
  properties: &mut BTreeMap<String, (String, String)>,
) {
  let Some(info) = info else { return };
  let Some(obj) = info.schema.as_object() else { return };
  let ptr = info.schema as *const Value as usize;
  if !visited.insert(ptr) {
    return;
  }

  if let Some(ref_str) = obj.get("$ref").and_then(Value::as_str) {
    visit_props(resolve_ref(ref_str, info.file, schemas), schemas, visited, properties);
  }

  if let Some(props) = obj.get("properties").and_then(Value::as_object) {
    for (key, value) in props {
      if STRUCTURAL_KEYS.contains(&key.as_str()) {
        continue;
      }
      let desc = describe_property(value, schemas, info.file);
      let replace = match properties.get(key) {
        None => true,
        Some((existing_type, _)) => existing_type == "unknown",
      };
      if replace {
        properties.insert(key.clone(), desc);
      }
    }
  }

  for comb in ["allOf", "anyOf", "oneOf"] {
    if let Some(arr) = obj.get(comb).and_then(Value::as_array) {
      for branch in arr {
        visit_props(
          Some(RefInfo { schema: branch, file: info.file }),
          schemas,
          visited,
          properties,
        );
      }
    }
  }
}

fn compute_required<'a>(
  info: Option<RefInfo<'a>>,
  schemas: &'a SchemaMap,
  seen: &mut HashSet<usize>,
) -> BTreeSet<String> {
  let mut out = BTreeSet::new();
  let Some(info) = info else { return out };
  let Some(obj) = info.schema.as_object() else { return out };
  let ptr = info.schema as *const Value as usize;
  if !seen.insert(ptr) {
    return out;
  }

  if let Some(ref_str) = obj.get("$ref").and_then(Value::as_str) {
    if let Some(r) = resolve_ref(ref_str, info.file, schemas) {
      out.extend(compute_required(Some(r), schemas, seen));
    }
  }

  if let Some(req) = obj.get("required").and_then(Value::as_array) {
    for r in req {
      if let Some(s) = r.as_str() {
        if !STRUCTURAL_KEYS.contains(&s) && !s.starts_with('_') {
          out.insert(s.to_string());
        }
      }
    }
  }

  if let Some(all_of) = obj.get("allOf").and_then(Value::as_array) {
    for branch in all_of {
      out.extend(compute_required(
        Some(RefInfo { schema: branch, file: info.file }),
        schemas,
        seen,
      ));
    }
  }

  for comb in ["anyOf", "oneOf"] {
    if let Some(branches) = obj.get(comb).and_then(Value::as_array) {
      if !branches.is_empty() {
        let real: Vec<&Value> = branches
          .iter()
          .filter(|b| !is_copy_only_branch(b))
          .collect();
        let chosen: Vec<&Value> = if real.is_empty() {
          branches.iter().collect()
        } else {
          real
        };
        let mut inter: Option<BTreeSet<String>> = None;
        for b in chosen {
          let mut branch_seen = seen.clone();
          let s = compute_required(
            Some(RefInfo { schema: b, file: info.file }),
            schemas,
            &mut branch_seen,
          );
          inter = match inter {
            None => Some(s),
            Some(prev) => Some(prev.intersection(&s).cloned().collect()),
          };
        }
        if let Some(inter) = inter {
          out.extend(inter);
        }
      }
    }
  }

  out
}

fn homebrew_entry<'a>(schemas: &'a SchemaMap) -> Option<(&'a str, &'a Value)> {
  schemas
    .iter()
    .find(|(k, _)| k.as_str() == "homebrew.json" || k.ends_with("/homebrew.json"))
    .map(|(k, v)| (k.as_str(), v))
}

fn resolve_type_item_schema<'a>(schemas: &'a SchemaMap, array_prop: &str) -> Option<RefInfo<'a>> {
  let mut array_info: Option<RefInfo<'a>> = None;
  if let Some((hb_file, hb_val)) = homebrew_entry(schemas) {
    if let Some(prop) = hb_val.get("properties").and_then(|p| p.get(array_prop)) {
      array_info = match prop.get("$ref").and_then(Value::as_str) {
        Some(r) => resolve_ref(r, hb_file, schemas),
        None => Some(RefInfo { schema: prop, file: hb_file }),
      };
    }
  }
  if array_info.is_none() {
    for (file, val) in schemas {
      if let Some(prop) = val.get("properties").and_then(|p| p.get(array_prop)) {
        array_info = match prop.get("$ref").and_then(Value::as_str) {
          Some(r) => resolve_ref(r, file, schemas),
          None => Some(RefInfo { schema: prop, file }),
        };
        break;
      }
    }
  }
  let arr = array_info?;
  let items = arr.schema.get("items")?;
  match items.get("$ref").and_then(Value::as_str) {
    Some(r) => resolve_ref(r, arr.file, schemas),
    None => Some(RefInfo { schema: items, file: arr.file }),
  }
}

/// Build the top-level schema summary for one homebrew array property.
pub fn build_type_schema(schemas: &SchemaMap, array_prop: &str) -> Option<TypeSchema> {
  let item_info = resolve_type_item_schema(schemas, array_prop)?;
  let mut visited = HashSet::new();
  let mut props_map = BTreeMap::new();
  visit_props(Some(item_info), schemas, &mut visited, &mut props_map);

  let mut req_seen = HashSet::new();
  let req_set = compute_required(Some(item_info), schemas, &mut req_seen);

  let mut properties: Vec<NamedProperty> = props_map
    .into_iter()
    .map(|(name, (prop_type, description))| {
      let required = req_set.contains(&name);
      NamedProperty { name, prop_type, description, required }
    })
    .collect();

  properties.sort_by(|a, b| {
    b.required
      .cmp(&a.required)
      .then_with(|| a.name.cmp(&b.name))
  });

  let required = properties
    .iter()
    .filter(|p| p.required)
    .map(|p| p.name.clone())
    .collect();

  Some(TypeSchema {
    array_prop: array_prop.to_string(),
    entity_type: entity_type_for(array_prop),
    label: type_label_for(array_prop),
    required,
    properties,
  })
}

/// List every homebrew array type declared in `homebrew.json` (matching
/// `src/lib/services/schema-service.ts::listHomebrewTypes`).
pub fn list_homebrew_types(schemas: &SchemaMap) -> Vec<String> {
  let Some((_, hb_val)) = homebrew_entry(schemas) else {
    return Vec::new();
  };
  let Some(props) = hb_val.get("properties").and_then(Value::as_object) else {
    return Vec::new();
  };
  let mut types: Vec<String> = props
    .keys()
    .filter(|k| {
      !TYPE_EXCLUDE.contains(&k.as_str())
        && !k.ends_with("Fluff")
        && !k.starts_with("foundry")
    })
    .cloned()
    .collect();
  types.sort();
  types
}

/// Build `TypeSchema` for every listed homebrew type in `homebrew.json`.
pub fn build_all_type_schemas(schemas: &SchemaMap) -> Vec<TypeSchema> {
  list_homebrew_types(schemas)
    .into_iter()
    .filter_map(|t| build_type_schema(schemas, &t))
    .collect()
}

fn escape_cell(text: &str) -> String {
  let collapsed = collapse_ws(text);
  if collapsed.is_empty() {
    "—".to_string()
  } else {
    collapsed.replace('|', "\\|")
  }
}

fn format_code_list(items: &[String]) -> String {
  if items.is_empty() {
    "none".to_string()
  } else {
    items
      .iter()
      .map(|s| format!("`{s}`"))
      .collect::<Vec<_>>()
      .join(", ")
  }
}

fn clean_version(v: Option<&str>) -> Option<&str> {
  v.map(|s| s.trim().trim_start_matches(['v', 'V']))
    .filter(|s| !s.is_empty())
}

/// Render one homebrew array type's Schema Reference markdown page.
/// Matches `src/lib/engine/audit/schema-markdown.ts::renderTypeSchemaMarkdown`.
pub fn render_type_schema_markdown(schema: &TypeSchema, schema_version: Option<&str>) -> String {
  let mut props = schema.properties.clone();
  props.sort_by(|a, b| {
    b.required
      .cmp(&a.required)
      .then_with(|| a.name.cmp(&b.name))
  });
  let required: Vec<String> = props
    .iter()
    .filter(|p| p.required)
    .map(|p| p.name.clone())
    .collect();

  let mut lines = vec![
    format!("# {} (`{}`)", schema.label, schema.array_prop),
    String::new(),
    format!("- **Array property:** `{}`", schema.array_prop),
    format!("- **Renders as:** `{}`", schema.entity_type),
  ];
  if let Some(ver) = clean_version(schema_version) {
    lines.push(format!("- **Schema version:** 5etools-utils v{ver}"));
  }
  lines.push(format!("- **Required fields:** {}", format_code_list(&required)));
  lines.push(format!("- **Total properties:** {}", props.len()));
  lines.push(String::new());
  lines.push("## Properties".to_string());
  lines.push(String::new());
  lines.push("| Property | Type | Required | Description |".to_string());
  lines.push("| --- | --- | --- | --- |".to_string());

  for prop in &props {
    lines.push(format!(
      "| `{}` | `{}` | {} | {} |",
      prop.name,
      prop.prop_type.replace('|', "\\|"),
      if prop.required { "yes" } else { "no" },
      escape_cell(&prop.description),
    ));
  }

  let mut out = lines.join("\n");
  out.push('\n');
  out
}

/// Render `schema/index.md` listing every homebrew type and its reference page.
/// Matches `src/lib/engine/audit/schema-markdown.ts::renderSchemaIndexMarkdown`.
pub fn render_schema_index_markdown(
  types: &[TypeSchema],
  schema_version: Option<&str>,
) -> String {
  let mut sorted: Vec<&TypeSchema> = types.iter().collect();
  sorted.sort_by(|a, b| {
    a.label
      .to_lowercase()
      .cmp(&b.label.to_lowercase())
      .then_with(|| a.array_prop.cmp(&b.array_prop))
  });

  let mut lines = vec!["# Homebrew Schema Reference".to_string(), String::new()];
  if let Some(ver) = clean_version(schema_version) {
    lines.push(format!("Schema version: 5etools-utils v{ver}"));
    lines.push(String::new());
  }
  lines.push(
    "Each homebrew array property has a reference page in this folder listing its top-level properties and required fields."
      .to_string(),
  );
  lines.push(String::new());
  lines.push("| Type | Array property | Required | Properties | Reference |".to_string());
  lines.push("| --- | --- | --- | --- | --- |".to_string());

  for t in sorted {
    let mut required = t.required.clone();
    required.sort();
    lines.push(format!(
      "| {} | `{}` | {} | {} | [`{}.md`](./{}.md) |",
      escape_cell(&t.label),
      t.array_prop,
      format_code_list(&required),
      t.properties.len(),
      t.array_prop,
      t.array_prop,
    ));
  }

  let mut out = lines.join("\n");
  out.push('\n');
  out
}

#[cfg(test)]
mod tests {
  use super::*;
  use crate::runtime::source_repo_root;

  #[test]
  fn shared_schema_fixture_renders_expected_markdown() {
    let fixture_root =
      source_repo_root().join("src/lib/engine/__tests__/fixtures/published-guides");
    let schemas = load_schema_dir(&fixture_root.join("schema")).unwrap();
    let all = build_all_type_schemas(&schemas);
    let names: Vec<&str> = all.iter().map(|t| t.array_prop.as_str()).collect();
    assert_eq!(names, vec!["magicvariant", "spell"]);

    let expected_raw = fs::read_to_string(fixture_root.join("expected.json")).unwrap();
    let expected: Value = serde_json::from_str(&expected_raw).unwrap();

    let version = expected["schemaVersion"].as_str();
    let index_md = render_schema_index_markdown(&all, version);
    assert_eq!(index_md, expected["schemaIndexMd"].as_str().unwrap());

    let spell = all.iter().find(|t| t.array_prop == "spell").unwrap();
    assert_eq!(
      render_type_schema_markdown(spell, version),
      expected["spellMd"].as_str().unwrap()
    );

    let mv = all.iter().find(|t| t.array_prop == "magicvariant").unwrap();
    assert_eq!(
      render_type_schema_markdown(mv, version),
      expected["magicvariantMd"].as_str().unwrap()
    );
  }

  // The fixture is written from GUIDE_MAP by published-guides.test.ts, so a
  // guide added there and not here fails this.
  #[test]
  fn guide_meta_matches_the_shared_fixture() {
    let raw = fs::read_to_string(
      source_repo_root()
        .join("src/lib/engine/__tests__/fixtures/published-guides/guide-meta.json"),
    )
    .unwrap();
    let table: BTreeMap<String, Value> = serde_json::from_str(&raw).unwrap();
    assert!(!table.is_empty());
    let ours: BTreeMap<&str, (String, String)> = table
      .keys()
      .map(|k| (k.as_str(), (type_label_for(k), entity_type_for(k))))
      .collect();
    let theirs: BTreeMap<&str, (String, String)> = table
      .iter()
      .map(|(k, v)| {
        let field = |name: &str| v[name].as_str().unwrap().to_string();
        (k.as_str(), (field("label"), field("entityType")))
      })
      .collect();
    assert_eq!(ours, theirs);
  }
}
