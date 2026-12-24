# Shared Item Text `itemEntry`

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
  "itemEntry": [ ... ]
}
```

---

## What is an item entry?

An **item entry** is a block of description text that several items share. It is written once, as a template, and each item pulls it in by reference. Where the template has a placeholder such as `{{item.resist}}`, the site fills in the value from the item that pulled it in.

It exists for families of items that differ in one detail. The official Ring of Resistance is ten items (acid, cold, fire and so on) that share one item entry: "You have resistance to {{item.resist}} damage while wearing this ring. The ring is set with {{item.detail1}}." Each ring sets its own `resist` and `detail1` and references the entry.

An item uses an entry in two steps:

1. Put the reference in the item's `entries`, as a **whole string on its own**: `"{#itemEntry Name|Source}"`. Note the `#`; this is a reference, not an `{@...}` link.
2. Set **`"hasRefs": true`** on the item. The site only looks for references in items that have this flag; without it the reference is shown as written.

The site replaces the reference string with the template's entries, in place. Text before and after it in the item's `entries` stays where it is.

The schema marks nothing as required, but an entry with no `name` and `source` can't be referenced and one with no `entriesTemplate` adds nothing. Treat all three as required.

Use an item entry when the shared text belongs to a named family of items. When the shared text belongs to a whole category instead, write it on the [item type](itemtype-conversion.md); when it belongs to a keyword, on the [item property](itemproperty-conversion.md).

---

## Property Reference

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The name items reference the entry by. It is never shown. By convention it is the name of the item family ("Ring of Resistance").</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Source identifier — must exactly match a <code>json</code> value in <code>_meta.sources</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entriesTemplate</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      The shared text: strings and entry objects, as in an item's <code>entries</code>. Every string inside may use placeholders in double braces, filled in from the referencing item:
      <ul>
        <li><code>{{item.&lt;property&gt;}}</code> — any property of the item, by path: <code>{{item.resist}}</code>, <code>{{item.detail1}}</code>, <code>{{item.charges}}</code>, <code>{{item.customProperties.hue}}</code>.</li>
        <li><code>{{getFullImmRes item.resist}}</code> — a damage-type array written out as text ("cold", or "lightning, thunder" for two types), capitalised when the reader uses the 2024 style. Plain <code>{{item.resist}}</code> on a two-type array prints "lightning,thunder".</li>
      </ul>
      <code>detail1</code> and <code>detail2</code> are free-text item properties that exist for this purpose: put the wording that varies there (a colour, a school of magic, a creature type).
    </div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Name items reference the entry by.</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value.</td></tr>
    <tr><td><code>entriesTemplate</code></td><td>array</td><td>The shared text, with <code>{{item.…}}</code> placeholders.</td></tr>
  </tbody>
</table>

---

## Using an item entry

- **On an item:** `"entries": ["{#itemEntry Lantern Moth|EmberglassMenagerie}", "…text for this item only…"]` together with `"hasRefs": true`.
- **On a magic variant:** put both inside `inherits`, so every generated item gets them: `"inherits": { "entries": ["{#itemEntry …}"], "hasRefs": true, … }`.
- A reference with no source (`{#itemEntry Ring of Resistance}`) means the 2014 Dungeon Master's Guide. Always give your own source.
- The reference must be the entire string. `"See {#itemEntry Lantern Moth|EmberglassMenagerie} for details"` is not replaced.

---

## Examples

### Example 1: One entry, one item

The smallest working pair. The template has no placeholders; it is simply text kept in one place.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "EmberglassMenagerie",
        "abbreviation": "EGM",
        "full": "The Emberglass Menagerie",
        "version": "1.0.0",
        "authors": ["Your Name"]
      }
    ],
    "dateAdded": 1768435200,
    "dateLastModified": 1768435200,
    "edition": "classic"
  },
  "itemEntry": [
    {
      "name": "Emberglass Figurine",
      "source": "EmberglassMenagerie",
      "entriesTemplate": [
        "This palm-sized animal is blown from emberglass and is warm to the touch. If it is ever chilled below freezing, it cracks and loses its magic."
      ]
    }
  ],
  "item": [
    {
      "name": "Emberglass Wren",
      "source": "EmberglassMenagerie",
      "page": 3,
      "rarity": "common",
      "wondrous": true,
      "hasRefs": true,
      "entries": [
        "{#itemEntry Emberglass Figurine|EmberglassMenagerie}",
        "As an action, you can set the wren down and have it sing. It repeats the last tune it heard for 1 minute."
      ]
    }
  ]
}
```

### Example 2: A family of items sharing one template

Three lantern moths that differ in colour and damage type. The template reads `detail1` for the colour and `resist` for the damage type, and holds the family's two shared features under headings. Each moth sets those two properties, references the entry, and adds nothing else except its rarity.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "EmberglassMenagerie",
        "abbreviation": "EGM",
        "full": "The Emberglass Menagerie",
        "version": "1.0.0",
        "authors": ["Your Name"]
      }
    ],
    "dateAdded": 1768435200,
    "dateLastModified": 1768435200,
    "edition": "classic"
  },
  "itemEntry": [
    {
      "name": "Lantern Moth",
      "source": "EmberglassMenagerie",
      "entriesTemplate": [
        "This emberglass moth has wings of {{item.detail1}} glass. While it is pinned to your clothing, it sheds dim light in a 10-foot radius.",
        {
          "type": "entries",
          "name": "Warding Wings",
          "entries": [
            "While you wear the moth, you have resistance to {{getFullImmRes item.resist}} damage."
          ]
        },
        {
          "type": "entries",
          "name": "Take Flight",
          "entries": [
            "When you take {{getFullImmRes item.resist}} damage, you can use your reaction to release the moth. It flies at the source of the damage and bursts: that creature must make a {@dc 13} Dexterity saving throw, taking {@damage 3d6} {{getFullImmRes item.resist}} damage on a failed save, or half as much damage on a successful one. The moth is destroyed."
          ]
        }
      ]
    }
  ],
  "item": [
    {
      "name": "Lantern Moth, Frost",
      "source": "EmberglassMenagerie",
      "page": 5,
      "rarity": "uncommon",
      "wondrous": true,
      "reqAttune": true,
      "detail1": "pale blue",
      "resist": ["cold"],
      "hasRefs": true,
      "entries": ["{#itemEntry Lantern Moth|EmberglassMenagerie}"]
    },
    {
      "name": "Lantern Moth, Kiln",
      "source": "EmberglassMenagerie",
      "page": 5,
      "rarity": "uncommon",
      "wondrous": true,
      "reqAttune": true,
      "detail1": "deep orange",
      "resist": ["fire"],
      "hasRefs": true,
      "entries": ["{#itemEntry Lantern Moth|EmberglassMenagerie}"]
    },
    {
      "name": "Lantern Moth, Storm",
      "source": "EmberglassMenagerie",
      "page": 5,
      "rarity": "rare",
      "wondrous": true,
      "reqAttune": true,
      "detail1": "smoke-grey",
      "resist": ["lightning"],
      "hasRefs": true,
      "entries": [
        "{#itemEntry Lantern Moth|EmberglassMenagerie}",
        "The storm moth's light flickers when a thunderstorm is within 10 miles."
      ]
    }
  ]
}
```

---

## Common Mistakes

1. **Leaving `hasRefs` off the item.** The site skips the item when resolving references, and `{#itemEntry …}` appears as literal text.
2. **`{@itemEntry …}` instead of `{#itemEntry …}`.** References use `#`.
3. **A reference inside a longer string.** Only a string that is nothing but the reference is replaced.
4. **A reference with no source.** It is looked up in the Dungeon Master's Guide, not your file.
5. **A placeholder for a value the item doesn't set.** `{{item.detail1}}` on an item with no `detail1` prints "undefined". Every item that references the entry needs every value the template reads.
6. **`entries` instead of `entriesTemplate`.** The site reads only `entriesTemplate` from an item entry; the text goes there, placeholders or not.
7. **Using an item entry for one item.** If only one item will ever reference it, write the text in that item.

---

## Schema References

- **Item entry schema:** `5etools-utils/schema/brew/items-base.json` (`#/properties/itemEntry`)
- **The `hasRefs` flag, `detail1`, `detail2`:** [item-conversion.md](item-conversion.md)
- **Magic variants (`inherits`):** [magicvariant-conversion.md](magicvariant-conversion.md)
- **Related lookups:** [itemtype-conversion.md](itemtype-conversion.md), [itemproperty-conversion.md](itemproperty-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
