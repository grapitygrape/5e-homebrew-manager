//! The list sync key: three words the DM types into the site's Settings so a
//! browser away from the Site Browser can sync its saved pinned lists with
//! this manager (docs/LISTS-PLAN.md, Y4). The app makes it and keeps it in its
//! config as `app.listSyncKey` (Jeff's call, 2026-12-09); it only unlocks the
//! two list sync routes, and "New key" replaces it.

use crate::config::{read_raw_config, save_config};
use serde_json::{json, Map, Value};
use std::sync::Mutex;
use std::time::{Duration, Instant};

const CONFIG_KEY: &str = "listSyncKey";

/// 512 words, so three make about 27 bits; the guess limit below does the rest.
const WORDS: [&str; 512] = [
  "abbey", "acorn", "acre", "agate", "alder", "almond", "amber", "anchor", "antler", "anvil",
  "apple", "apron", "arbor", "arch", "arrow", "ash", "aspen", "atlas", "attic", "autumn", "axe",
  "badge", "bagel", "baker", "bale", "ballad", "bamboo", "banjo", "banner", "barn", "barrel",
  "basil", "basin", "basket", "beacon", "bead", "beak", "beam", "bean", "bear", "beard", "beaver",
  "bee", "beetle", "bell", "belt", "bench", "berry", "birch", "bird", "biscuit", "bishop", "blade",
  "blanket", "blaze", "bloom", "boat", "bolt", "bone", "bonnet", "book", "boot", "bottle",
  "boulder", "bow", "bowl", "box", "branch", "brass", "bread", "brick", "bridge", "brook", "broom",
  "bubble", "bucket", "buckle", "bugle", "bull", "bunny", "butter", "button", "cabin", "cable",
  "cactus", "cake", "camel", "camp", "candle", "canoe", "canyon", "cape", "captain", "card",
  "cargo", "carpet", "carrot", "cart", "castle", "cat", "cave", "cedar", "chain", "chair", "chalk",
  "cherry", "chess", "chest", "chime", "chisel", "cider", "circle", "clam", "cliff", "cloak",
  "clock", "cloud", "clover", "coal", "coast", "coat", "cobalt", "cocoa", "coin", "comet",
  "compass", "copper", "coral", "cord", "cork", "corn", "cotton", "cougar", "county", "cove",
  "crab", "cradle", "crane", "crater", "crayon", "creek", "crest", "cricket", "crow", "crown",
  "crystal", "cup", "curtain", "cushion", "daisy", "dancer", "dawn", "deer", "desert", "dial",
  "diamond", "dice", "dingo", "dock", "dolphin", "donkey", "door", "dove", "dragon", "drum",
  "duck", "dune", "eagle", "ember", "emerald", "engine", "falcon", "feast", "feather", "fern",
  "ferry", "fiddle", "field", "fig", "finch", "fire", "flag", "flame", "flint", "flute", "foam",
  "forest", "forge", "fossil", "fountain", "fox", "frost", "garden", "garnet", "gate", "gecko",
  "gem", "geyser", "ghost", "giant", "ginger", "glacier", "glass", "glove", "goat", "goblet",
  "gold", "goose", "gourd", "granite", "grape", "grass", "gravel", "griffin", "grove", "guitar",
  "gull", "hammer", "harbor", "harp", "hawk", "hazel", "heart", "hearth", "hedge", "helmet",
  "heron", "hill", "hive", "honey", "hook", "horn", "horse", "hound", "hut", "ice", "igloo",
  "inkwell", "iris", "iron", "island", "ivory", "ivy", "jacket", "jade", "jaguar", "jar", "jasper",
  "jelly", "jewel", "jungle", "kayak", "kettle", "key", "kiln", "king", "kite", "kitten", "knight",
  "knot", "koala", "ladder", "ladle", "lake", "lamb", "lamp", "lance", "lantern", "larch", "lark",
  "latch", "laurel", "lava", "leaf", "ledge", "lemon", "lens", "lily", "lime", "linen", "lion",
  "lizard", "llama", "lobster", "locket", "lodge", "loom", "lotus", "lute", "lynx", "magnet",
  "mango", "manor", "maple", "marble", "market", "marsh", "mask", "meadow", "melon", "mermaid",
  "mesa", "meteor", "mill", "mint", "mirror", "mitten", "moat", "mole", "monk", "moon", "moose",
  "moss", "moth", "mountain", "mouse", "mule", "museum", "nectar", "needle", "nest", "nickel",
  "night", "noodle", "north", "nutmeg", "oak", "oar", "oasis", "ocean", "olive", "onion", "opal",
  "orange", "orbit", "orchard", "otter", "owl", "oyster", "paddle", "pagoda", "palace", "palm",
  "panda", "panther", "paper", "parrot", "pasta", "peach", "peacock", "pearl", "pebble", "pecan",
  "pelican", "pepper", "piano", "pickle", "pigeon", "pillow", "pine", "pirate", "pistol",
  "pitcher", "planet", "plum", "pocket", "pony", "poppy", "portal", "potato", "pottery", "prairie",
  "prism", "puffin", "pumpkin", "puppet", "quail", "quarry", "queen", "quill", "quilt", "rabbit",
  "raft", "rain", "raisin", "ranch", "raven", "reef", "ribbon", "ridge", "ring", "river", "robin",
  "rocket", "rose", "ruby", "saddle", "saffron", "sage", "sail", "salmon", "sand", "sapphire",
  "satchel", "scarf", "scepter", "scroll", "seal", "shadow", "shark", "sheep", "shell", "shield",
  "ship", "shore", "shovel", "shrine", "silver", "siren", "skull", "sled", "sloth", "smoke",
  "snail", "snow", "socket", "sparrow", "spear", "spice", "spider", "spindle", "spire", "sponge",
  "spoon", "spring", "spruce", "squid", "stable", "staff", "star", "statue", "steam", "stone",
  "stool", "storm", "stream", "sugar", "summit", "sun", "swan", "sword", "table", "tablet",
  "tailor", "talon", "tavern", "teapot", "tent", "thistle", "thorn", "thread", "throne", "thunder",
  "tiger", "timber", "toad", "torch", "tortoise", "tower", "trail", "tree", "trident", "trout",
  "trumpet", "tulip", "tundra", "tunnel", "turnip", "turtle", "twig", "valley", "vase", "velvet",
  "violet", "violin", "viper", "wagon", "walnut", "walrus", "wand", "wasp", "water", "wave",
  "weasel", "whale", "wheat", "wheel", "whistle", "willow", "window", "winter", "wizard", "wolf",
  "wombat", "wool", "wren", "yak", "yarn", "yew", "zebra", "zephyr", "zinc",
];

/// Wrong keys allowed per minute, from anyone, before every try is refused.
const MAX_MISSES: u32 = 10;
const MISS_WINDOW: Duration = Duration::from_secs(60);

static MISSES: Mutex<Option<(Instant, u32)>> = Mutex::new(None);

fn new_key() -> String {
  let bytes = *uuid::Uuid::new_v4().as_bytes();
  // 65536 is a multiple of 512, so each word is equally likely.
  (0..3)
    .map(|i| WORDS[usize::from(u16::from_le_bytes([bytes[i * 2], bytes[i * 2 + 1]])) % WORDS.len()])
    .collect::<Vec<_>>()
    .join("-")
}

fn stored_key() -> Option<String> {
  read_raw_config()
    .get("app")
    .and_then(|app| app.get(CONFIG_KEY))
    .and_then(Value::as_str)
    .map(str::to_string)
    .filter(|k| !k.is_empty())
}

fn store_key(key: &str) -> Result<(), String> {
  let mut patch = Map::new();
  patch.insert("app".into(), json!({ CONFIG_KEY: key }));
  save_config(patch).map(|_| ())
}

/// What the site's Settings need: the key (made on first ask) and this manager's address.
pub fn sync_key() -> Result<Value, String> {
  let key = match stored_key() {
    Some(key) => key,
    None => {
      let key = new_key();
      store_key(&key)?;
      key
    }
  };
  Ok(json!({ "key": key, "address": crate::site_browser::local_url() }))
}

/// Replace the key, so browsers holding the old one stop syncing.
pub fn new_sync_key() -> Result<Value, String> {
  store_key(&new_key())?;
  sync_key()
}

/// Words in any case, split by spaces, hyphens or dots.
fn normalize(key: &str) -> String {
  key
    .split(|c: char| c.is_whitespace() || c == '-' || c == '.' || c == '_')
    .filter(|w| !w.is_empty())
    .map(str::to_lowercase)
    .collect::<Vec<_>>()
    .join("-")
}

/// Compares every byte, so timing doesn't tell how much of a guess was right.
fn same(a: &str, b: &str) -> bool {
  a.len() == b.len() && a.bytes().zip(b.bytes()).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

#[derive(Debug, PartialEq)]
pub enum KeyCheck {
  Ok,
  Wrong,
  /// Too many wrong keys this minute.
  Throttled,
}

fn check_against(given: &str, key: Option<&str>, misses: &mut Option<(Instant, u32)>, now: Instant) -> KeyCheck {
  if let Some((start, _)) = *misses {
    if now.duration_since(start) >= MISS_WINDOW {
      *misses = None;
    }
  }
  if misses.is_some_and(|(_, n)| n >= MAX_MISSES) {
    return KeyCheck::Throttled;
  }
  if key.is_some_and(|key| same(&normalize(given), &normalize(key))) {
    return KeyCheck::Ok;
  }
  let (start, n) = misses.unwrap_or((now, 0));
  *misses = Some((start, n + 1));
  KeyCheck::Wrong
}

/// Check a key a page sent, counting the misses.
pub fn check_key(given: &str) -> KeyCheck {
  let mut misses = MISSES.lock().unwrap_or_else(|e| e.into_inner());
  check_against(given, stored_key().as_deref(), &mut misses, Instant::now())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn the_words_are_distinct_and_a_key_is_three_of_them() {
    let mut sorted = WORDS.to_vec();
    sorted.sort_unstable();
    sorted.dedup();
    assert_eq!(sorted.len(), WORDS.len());
    let key = new_key();
    assert_eq!(key.split('-').filter(|w| WORDS.contains(w)).count(), 3);
  }

  #[test]
  fn a_key_matches_however_it_is_typed_and_ten_misses_shut_the_door_for_a_minute() {
    let now = Instant::now();
    let mut misses = None;
    let key = Some("amber-fox-river");
    assert_eq!(check_against(" Amber fox  RIVER ", key, &mut misses, now), KeyCheck::Ok);
    for _ in 0..MAX_MISSES {
      assert_eq!(check_against("amber-fox-rivet", key, &mut misses, now), KeyCheck::Wrong);
    }
    assert_eq!(check_against("amber-fox-river", key, &mut misses, now), KeyCheck::Throttled);
    assert_eq!(check_against("amber-fox-river", key, &mut misses, now + MISS_WINDOW), KeyCheck::Ok);
    assert_eq!(check_against("amber-fox-river", None, &mut None, now), KeyCheck::Wrong);
  }
}
