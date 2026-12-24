# Item Types `itemType`

```json
{
  "$schema": "https://raw.githubusercontent.com/TheGiddyLimit/5etools-utils/master/schema/brew-fast/homebrew.json",
  "_meta": {
    "sources": [{ "json": "YourSourceId", ... }],
    "edition": "classic",
    "dateAdded": 0,
    "dateLastModified": 0,
    ...
  },
  "itemType": [ ... ]
}
```

---

## What is an item type?

An **item type** is the category an item names in its `type`: melee weapon, potion, ring, artisan's tools. The `itemType` array defines new categories. Each definition gives the category a short code (`abbreviation`), a name shown on the item's type line and in the item list's Type filter, and optionally rules text the site adds under every item of that type.

Write an `itemType` when a source has its own kind of item ("Charm", "Bezoar", "Magic Meal") that none of the official types describe. An item then sets its type as **`"ABBREVIATION|Source"`**:

```json
"type": "KNT|TidewrightsLocker"
```

You don't define the official types; they already exist. The official codes are: <span class="schema-enum" data-enum="itemTypeCodes"><code>"$|DMG"</code> Treasure · <code>"$A|DMG"</code> Treasure (Art Object) · <code>"$A|XDMG"</code> Treasure (Art Object) · <code>"$C"</code> Treasure (Coinage) · <code>"$C|XPHB"</code> Treasure (Coinage) · <code>"$G|DMG"</code> Treasure (Gemstone) · <code>"$G|XDMG"</code> Treasure (Gemstone) · <code>"A"</code> Ammunition · <code>"A|XPHB"</code> Ammunition · <code>"AF|DMG"</code> Ammunition (futuristic) · <code>"AF|XDMG"</code> Ammunition (futuristic) · <code>"AIR|DMG"</code> Vehicle (air) · <code>"AIR|XPHB"</code> Vehicle (air) · <code>"AT"</code> Artisan Tool · <code>"AT|XPHB"</code> Artisan Tool · <code>"EXP|DMG"</code> Explosive · <code>"EXP|XDMG"</code> Explosive · <code>"FD"</code> Food and Drink · <code>"FD|XPHB"</code> Food and Drink · <code>"G"</code> Adventuring Gear · <code>"G|XPHB"</code> Adventuring Gear · <code>"GS"</code> Gaming Set · <code>"GS|XPHB"</code> Gaming Set · <code>"GV|DMG"</code> Generic Variant · <code>"GV|XDMG"</code> Generic Variant · <code>"HA"</code> Heavy Armor · <code>"HA|XPHB"</code> Heavy Armor · <code>"INS"</code> Instrument · <code>"INS|XPHB"</code> Instrument · <code>"LA"</code> Light Armor · <code>"LA|XPHB"</code> Light Armor · <code>"M"</code> Melee Weapon · <code>"M|XPHB"</code> Melee Weapon · <code>"MA"</code> Medium Armor · <code>"MA|XPHB"</code> Medium Armor · <code>"MNT"</code> Mount · <code>"MNT|XPHB"</code> Mount · <code>"OTH"</code> Other · <code>"OTH|XPHB"</code> Other · <code>"P"</code> Potion · <code>"P|XPHB"</code> Potion · <code>"R"</code> Ranged Weapon · <code>"R|XPHB"</code> Ranged Weapon · <code>"RD|DMG"</code> Rod · <code>"RD|XDMG"</code> Rod · <code>"RG|DMG"</code> Ring · <code>"RG|XDMG"</code> Ring · <code>"S"</code> Shield · <code>"S|XPHB"</code> Shield · <code>"SC|DMG"</code> Scroll · <code>"SC|XPHB"</code> Scroll · <code>"SCF"</code> Spellcasting Focus · <code>"SCF|XPHB"</code> Spellcasting Focus · <code>"SHP"</code> Vehicle (water) · <code>"SHP|XPHB"</code> Vehicle (water) · <code>"SPC|AAG"</code> Vehicle (space) · <code>"T"</code> Tool · <code>"T|XPHB"</code> Tool · <code>"TAH"</code> Tack and Harness · <code>"TAH|XPHB"</code> Tack and Harness · <code>"TB|XDMG"</code> Trade Bar · <code>"TG"</code> Trade Good · <code>"TG|XDMG"</code> · <code>"VEH"</code> Vehicle (land) · <code>"VEH|XPHB"</code> Vehicle (land) · <code>"WD|DMG"</code> Wand · <code>"WD|XDMG"</code> Wand</span>. A code with no source means the 2014 Player's Handbook.

`abbreviation` and `source` are required. Give the type `entries`, `entriesTemplate` or neither, never both.

---

## Property Reference

### Required

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>abbreviation</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The short code items put in <code>type</code>. Items look it up by code and source together, ignoring case, so it only needs to be unique within your source.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Source identifier — must exactly match a <code>json</code> value in <code>_meta.sources</code>. It is the second half of the reference an item writes (<code>"KNT|TidewrightsLocker"</code>).</div>
  </div>
</div>

### Name and rules text

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The type's display name. The item's type line shows it in lowercase, as it does the official types. If you leave it out, the site uses the <code>name</code> of the first entry in <code>entries</code> (or <code>entriesTemplate</code>), and shows "Unknown" if that has none either. A type that is only a label needs nothing but <code>abbreviation</code>, <code>source</code> and <code>name</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Rules that apply to every item of the type. The site adds this text to each such item, after the item's own description. Put the shared rules here once (how the items are used, how long they last, what ends them) and keep each item's <code>entries</code> to what is particular to it.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entriesTemplate</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Use instead of <code>entries</code> when the shared text quotes a value from the item. Every string inside may use <code>{{item.&lt;property&gt;}}</code> placeholders (<code>{{item.detail1}}</code>, <code>{{item.charges}}</code>, <code>{{item.customProperties.strands}}</code>), filled in from the item being shown. <code>{{getFullImmRes item.resist}}</code> writes out a damage-type array as text ("cold", or "lightning, thunder").</div>
  </div>
</div>

### Metadata

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>page</code>
      <span class="prop-type">integer | string</span>
    </div>
    <div class="prop-card-val">Page in the source where the type is described.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>reprintedAs</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">References to a newer printing of the same type, as <code>"ABBREVIATION|Source"</code> strings. The 2014 types point at their 2024 versions this way (<code>["A|XPHB"]</code>).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>_copy</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Start from another type and override parts of it. The type to copy is named by <code>abbreviation</code> and <code>source</code> (not <code>name</code>): <code>{ "abbreviation": "SHP", "source": "DMG" }</code>. Also accepts <code>_mod</code>, <code>_preserve</code> and <code>_templates</code>; see the <a href="Spec_Copy.md">Copy spec</a>.</div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>abbreviation</code></td><td>string</td><td>Short code items put in <code>type</code> (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>page</code></td><td>integer | string</td><td>Page number in the source.</td></tr>
    <tr><td><code>reprintedAs</code></td><td>array</td><td>Newer printings, as <code>"ABBREVIATION|Source"</code>.</td></tr>
    <tr><td><code>name</code></td><td>string</td><td>Display name. Defaults to the first entry's <code>name</code>.</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>Rules text added to every item of the type.</td></tr>
    <tr><td><code>entriesTemplate</code></td><td>array</td><td>Rules text with <code>{{item.…}}</code> placeholders. Use instead of <code>entries</code>.</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit from another type, named by <code>abbreviation</code> + <code>source</code>.</td></tr>
  </tbody>
</table>

The object is closed (`additionalProperties: false`) — an unrecognised key is a validation error.

---

## Using a type

- **On an item:** set `"type": "ABBREVIATION|Source"` on an `item`, `baseitem` or `itemGroup`. An item has one `type` (and optionally one `typeAlt`).
- **Longer reference text for a type** — pages of background, tables of sample uses — goes in [`itemTypeAdditionalEntries`](itemtypeadditionalentries-conversion.md), which the site shows after everything else on the item. Keep `entries` here to the rules a player needs when using the item.
- A custom type has none of the built-in behaviour of the official ones. The site treats `"M"` and `"R"` as weapons, the armor codes as armor, and so on; a new code is just a label with text. If the item is a weapon or armor that also belongs to your category, keep the official `type` and use an [item property](itemproperty-conversion.md) for the category instead.

---

## Examples

### Example 1: A type that is only a label

Enough for the item's type line and the Type filter to read "Knotwork".

```json
{
  "_meta": {
    "sources": [
      {
        "json": "TidewrightsLocker",
        "abbreviation": "TWL",
        "full": "The Tidewright's Locker",
        "version": "1.0.0",
        "authors": ["Your Name"]
      }
    ],
    "dateAdded": 1768435200,
    "dateLastModified": 1768435200,
    "edition": "classic"
  },
  "itemType": [
    {
      "abbreviation": "KNT",
      "source": "TidewrightsLocker",
      "name": "Knotwork"
    }
  ]
}
```

### Example 2: Types with shared rules, and the items that use them

Two types and three items. "Knotwork" carries the rules every knot shares, so each knot's own `entries` only says what that knot does. "Tide Glass" uses `entriesTemplate` to quote each item's `detail1`.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "TidewrightsLocker",
        "abbreviation": "TWL",
        "full": "The Tidewright's Locker",
        "version": "1.0.0",
        "authors": ["Your Name"]
      }
    ],
    "dateAdded": 1768435200,
    "dateLastModified": 1768435200,
    "edition": "classic"
  },
  "itemType": [
    {
      "abbreviation": "KNT",
      "source": "TidewrightsLocker",
      "name": "Knotwork",
      "page": 3,
      "entries": [
        {
          "type": "entries",
          "name": "Knotwork",
          "entries": [
            "A knotwork is a length of cord tied by a tidewright, holding a single working. As an action, you can pull the knot loose to release its effect. Once loosed, the cord is ordinary cord.",
            "A knotwork that is cut rather than untied releases nothing. A creature can carry any number of knotworks, but loosing a second one before the first has ended ends the first."
          ]
        }
      ]
    },
    {
      "abbreviation": "TGL",
      "source": "TidewrightsLocker",
      "name": "Tide Glass",
      "page": 5,
      "entriesTemplate": [
        {
          "type": "entries",
          "name": "Tide Glass",
          "entries": [
            "Tide glass is sea glass that a tidewright has left below the waterline for a year and a day. This piece is {{item.detail1}}. Its magic works only within a mile of salt water."
          ]
        }
      ]
    }
  ],
  "item": [
    {
      "name": "Becalming Knot",
      "source": "TidewrightsLocker",
      "page": 4,
      "type": "KNT|TidewrightsLocker",
      "rarity": "uncommon",
      "entries": [
        "When you loose this knot, wind within 300 feet of you drops to a dead calm for 10 minutes. Nonmagical flames in the area don't flicker, and ranged weapon attacks made there ignore penalties from wind."
      ]
    },
    {
      "name": "Knot of the Following Sea",
      "source": "TidewrightsLocker",
      "page": 4,
      "type": "KNT|TidewrightsLocker",
      "rarity": "rare",
      "entries": [
        "When you loose this knot aboard a vessel, the vessel's speed increases by 10 feet for 8 hours."
      ]
    },
    {
      "name": "Tide Glass of Soundings",
      "source": "TidewrightsLocker",
      "page": 6,
      "type": "TGL|TidewrightsLocker",
      "rarity": "common",
      "detail1": "bottle green, with a white thread through it",
      "entries": [
        "While you hold this glass under water, you know the depth of the water beneath you, to the nearest foot."
      ]
    }
  ]
}
```

---

## Common Mistakes

1. **Defining an official type again.** Potion, Ring, Wand and the rest already exist. Reference them by code.
2. **Setting the item's `type` without the source.** A bare code such as `"KNT"` is read as a 2014 Player's Handbook type. It only resolves through a fallback for old files, which the site has marked for removal. Write `"KNT|TidewrightsLocker"`.
3. **An item whose type no loaded file defines.** The site reports "Item type … not found!". Check the code and source against the definition.
4. **Both `entries` and `entriesTemplate`.** The schema allows one or the other.
5. **Repeating the shared rules in every item.** The type's text is already added to each item; a copy in the item's own `entries` shows twice.
6. **A new type for a weapon or armor.** The item loses its weapon or armor handling. Keep the official type and add a property.
7. **Two definitions with the same code and source, both with text.** Only the first one loaded is used.

---

## Schema References

- **Item type schema:** `5etools-utils/schema/brew/items-base.json` (`#/$defs/itemType`)
- **An item's `type` value:** `5etools-utils/schema/brew/items-shared.json` (`#/$defs/itemType`)
- **Items:** [item-conversion.md](item-conversion.md), [baseitem-conversion.md](baseitem-conversion.md), [itemgroup-conversion.md](itemgroup-conversion.md)
- **Related lookups:** [itemtypeadditionalentries-conversion.md](itemtypeadditionalentries-conversion.md), [itemproperty-conversion.md](itemproperty-conversion.md), [itementry-conversion.md](itementry-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
