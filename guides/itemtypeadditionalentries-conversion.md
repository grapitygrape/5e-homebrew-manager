# Extra Text for an Item Type `itemTypeAdditionalEntries`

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
  "itemTypeAdditionalEntries": [ ... ]
}
```

---

## What is it?

An **`itemTypeAdditionalEntries`** entry attaches a block of extra text to every item of one [item type](itemtype-conversion.md). The site shows it at the end of each such item, after the item's own description and after any text the type itself adds.

It is for supplementary material about a category that comes from a different place than the category does. The official data uses it twice: an expansion book's notes on gaming sets and on musical instruments (what proficiency lets you do, with a table of sample DCs) are attached to the Player's Handbook types `GS|PHB` and `INS|PHB`, so every gaming set and instrument shows them.

Choose between the two places for a type's text like this:

- **Rules a player needs to use the item** go in the type's own `entries` ([`itemType`](itemtype-conversion.md)).
- **Longer reference text, or text about a type you didn't define** (an official type, or one from another source), goes here.

The schema marks nothing as required, but an entry does nothing without `appliesTo` and `entries`; give it a `name` and `source` as well, like every other entry in a file.

---

## Property Reference

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>appliesTo</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">
      The item type the text is attached to, as <code>"ABBREVIATION|Source"</code> — the same value the items have in their <code>type</code>. A code with no source means the 2014 Player's Handbook.
      <pre><code class="language-json">"appliesTo": "INS|PHB"</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The text to add: strings and entry objects (headed <code>entries</code> blocks, lists, tables). It is fixed text; unlike an item type's <code>entriesTemplate</code>, it takes no <code>{{item.…}}</code> placeholders.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">A label for the entry. It is not shown on the item; if the text needs a heading, put a headed block inside <code>entries</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Source identifier of the text — must exactly match a <code>json</code> value in <code>_meta.sources</code>. This is where the extra text comes from, which need not be the source of the type it applies to.</div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Label for the entry (not shown).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value.</td></tr>
    <tr><td><code>appliesTo</code></td><td>string</td><td>Item type the text attaches to, as <code>"ABBREVIATION|Source"</code>.</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>The text added to every item of that type.</td></tr>
  </tbody>
</table>

The object is closed (`additionalProperties: false`) — an unrecognised key is a validation error.

Each item type takes **one** block of extra text. If two loaded entries have the same `appliesTo`, the first one loaded is used and the other is ignored — including when the official data already has one (`GS|PHB` and `INS|PHB`).

---

## Examples

### Example 1: Notes on an official type

A paragraph added to every 2014 potion.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "ApothecaryAlmanac",
        "abbreviation": "APA",
        "full": "The Apothecary's Almanac",
        "version": "1.0.0",
        "authors": ["Your Name"]
      }
    ],
    "dateAdded": 1768435200,
    "dateLastModified": 1768435200,
    "edition": "classic"
  },
  "itemTypeAdditionalEntries": [
    {
      "name": "Potion Spoilage",
      "source": "ApothecaryAlmanac",
      "appliesTo": "P|PHB",
      "entries": [
        {
          "type": "entries",
          "name": "Spoilage",
          "entries": [
            "A potion left unstoppered for more than 1 hour spoils. A spoiled potion still works, but the creature that drinks it must succeed on a {@dc 10} Constitution saving throw or be {@condition poisoned} for 1 hour."
          ]
        }
      ]
    }
  ]
}
```

### Example 2: A homebrew type, its reference text, and an item

The type "Tincture" carries the one rule every tincture shares. The longer material — how tinctures are identified and what a herbalist can do with them, with a table — is attached with `itemTypeAdditionalEntries`. The item at the end shows both.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "ApothecaryAlmanac",
        "abbreviation": "APA",
        "full": "The Apothecary's Almanac",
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
      "abbreviation": "TNC",
      "source": "ApothecaryAlmanac",
      "name": "Tincture",
      "page": 8,
      "entries": [
        {
          "type": "entries",
          "name": "Tincture",
          "entries": [
            "A tincture is applied to the skin rather than drunk. Applying one to yourself or a willing creature takes an action, and its effect begins at the start of that creature's next turn."
          ]
        }
      ]
    }
  ],
  "itemTypeAdditionalEntries": [
    {
      "name": "Working with Tinctures",
      "source": "ApothecaryAlmanac",
      "appliesTo": "TNC|ApothecaryAlmanac",
      "entries": [
        "A character proficient with a {@item herbalism kit|phb} can do more with a tincture than apply it.",
        {
          "type": "entries",
          "name": "Identifying a Tincture",
          "entries": [
            "Tinctures are sold in unmarked stone jars. Smelling one is enough to tell what it does, with a successful Intelligence ({@skill Nature}) check. Tasting one identifies it without a check, at the cost of the dose."
          ]
        },
        {
          "type": "entries",
          "name": "Splitting a Dose",
          "entries": [
            "With 10 minutes of work, you can divide one tincture into two weaker ones. Each lasts half as long as the original."
          ]
        },
        {
          "type": "table",
          "caption": "Herbalism Kit and Tinctures",
          "colLabels": ["Activity", "DC"],
          "colStyles": ["col-10", "col-2 text-center"],
          "rows": [
            ["Identify a tincture by smell", "10"],
            ["Split a dose without spoiling it", "15"],
            ["Tell a counterfeit from the real thing", "20"]
          ]
        }
      ]
    }
  ],
  "item": [
    {
      "name": "Tincture of Stillness",
      "source": "ApothecaryAlmanac",
      "page": 9,
      "type": "TNC|ApothecaryAlmanac",
      "rarity": "uncommon",
      "entries": [
        "For 1 hour, the creature this tincture is applied to makes no sound when it moves, and it has advantage on Dexterity ({@skill Stealth}) checks that rely on moving silently."
      ]
    }
  ]
}
```

---

## Common Mistakes

1. **`appliesTo` that doesn't match the items' `type`.** Both are `"ABBREVIATION|Source"`. `"TNC"` alone is read as a Player's Handbook type and matches nothing of yours.
2. **Writing the 2014 code for 2024 items, or the reverse.** `P|PHB` and `P|XPHB` are different types. A block attached to one doesn't show on items of the other; write one entry for each if you need both.
3. **A second block for a type that already has one.** Only the first is shown. Merge the text into a single entry.
4. **Expecting `name` to be the heading.** It isn't displayed. Use a headed block inside `entries`.
5. **Core rules here instead of on the type.** If a player can't use the item without the text, it belongs in the type's `entries`.
6. **`{{item.…}}` placeholders.** They aren't filled in here.

---

## Schema References

- **Schema:** `5etools-utils/schema/brew/items-base.json` (`#/properties/itemTypeAdditionalEntries`)
- **Item types:** [itemtype-conversion.md](itemtype-conversion.md)
- **Items:** [item-conversion.md](item-conversion.md), [tool-conversion.md](tool-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
