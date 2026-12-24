# Bastion Facilities `facility`

```json
{
  "$schema": "https://raw.githubusercontent.com/TheGiddyLimit/5etools-utils/master/schema/brew-fast/homebrew.json",
  "_meta": {
    "sources": [{ "json": "YourSourceId", ... }],
    "edition": "one",
    "dateAdded": 0,
    "dateLastModified": 0,
    ...
  },
  "facility": [ ... ]
}
```

---

## What is a facility?

A **facility** is one room or building of a bastion, the stronghold a character runs between adventures under the 2024 rules: a bedroom, a smithy, a library. The site lists them on its "Bastions" page. `name`, `source`, `facilityType`, and `entries` are required.

There are two kinds, and they are written differently:

- A **basic** facility is plain living space. It has a `space` and a sentence of text, and nothing else.
- A **special** facility does something. It has a `level` (the character level that unlocks it), often a `prerequisite`, one `space`, `hirelings` who staff it, and `orders` the owner can issue to it. Its `entries` then describe what each order does.

The site builds the block of facts at the top of the entry (Prerequisite, Space, Hirelings, Order) from those properties, so don't repeat them in `entries`.

The smallest valid entry:

```json
{
  "name": "Mud Room",
  "source": "MyBrew",
  "facilityType": "basic",
  "entries": [
    "A basic facility comes with nonmagical furnishings and decor appropriate for that facility."
  ]
}
```

---

## Property Reference

### Required

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The facility's display name, e.g. <code>"Bell Foundry"</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Source identifier — must exactly match a <code>json</code> value in <code>_meta.sources</code> (not its <code>abbreviation</code>).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>facilityType</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">
      The kind of facility: <span class="schema-enum" data-enum="facilityTypes"><code>"basic"</code>, <code>"special"</code></span>. Lowercase. The schema accepts other strings, but the site's Type filter only offers these two, and it treats <code>"basic"</code> specially: a basic facility's Space line also shows the cost and time to build each size, and it gets no Prerequisite line. Anything else is treated as special and shows "Prerequisite: None" when it has no <code>prerequisite</code>.
      <pre><code class="language-json">"facilityType": "special"</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      The facility's text. For a special facility, open with a sentence on what it is, then give each order its own block named <code>"&lt;Order&gt;: &lt;What It Does&gt;"</code>, as the official facilities do.
      <pre><code class="language-json">"entries": ["This foundry casts bells.", { "type": "entries", "name": "Craft: Bell", "entries": ["When you issue the Craft order to this facility, …"] }]</code></pre>
    </div>
  </div>
</div>

### Special facilities

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>level</code>
      <span class="prop-type">integer</span>
    </div>
    <div class="prop-card-val">The character level at which the facility can be added, shown as "Level 9 Bastion Facility" under the name and used by the Level filter. Official facilities use 5, 9, 13 or 17. Leave it out for a basic facility; the list then shows a dash.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>prerequisite</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      What the owner needs, shown on the Prerequisite line. Same structure as feats — see <a href="prerequisite-reference.md">prerequisite reference</a>. The character level goes in <code>level</code> above, not here. Official facilities mostly ask for a kind of spellcasting focus, or membership of a group; use <code>otherSummary</code> for anything the schema can't express.
      <pre><code class="language-json">"prerequisite": [{ "spellcastingFocus": ["arcane"] }]</code></pre>
      <pre><code class="language-json">"prerequisite": [{ "otherSummary": { "entry": "Ability to use an Arcane Focus or a tool as a Spellcasting Focus, and a deed to land on the coast", "entrySummary": "Arcane Focus, coastal land" } }]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>space</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      The size or sizes the facility can be: <span class="schema-enum" data-enum="facilitySpaces"><code>"cramped"</code>, <code>"roomy"</code>, <code>"vast"</code></span>. Lowercase, at least one, no duplicates. The site adds the area itself (Cramped 4 squares, Roomy 16, Vast 36) and joins several with "or". A special facility normally has one size, or two when it can be enlarged; a basic facility lists all the sizes it can be built at.
      <pre><code class="language-json">"space": ["roomy", "vast"]</code></pre>
      Another string validates, but is shown as written with no area.
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>hirelings</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      How many hirelings staff the facility. Each item is one of two shapes:
      <ul>
        <li><code>{ "exact": 2 }</code> — a fixed number.</li>
        <li><code>{ "min": 2 }</code> or <code>{ "min": 2, "max": 4 }</code> — a number that varies. With no <code>max</code> the site prints "2+ (see below)", so the text must explain it.</li>
      </ul>
      Add <code>space</code> to an item when the number depends on the facility's size, and give one item per size:
      <pre><code class="language-json">"hirelings": [{ "exact": 1, "space": "roomy" }, { "exact": 2, "space": "vast" }]</code></pre>
      That prints "1 (Roomy) or 2 (Vast)". Leave the property out when the facility has no hirelings.
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>orders</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      The bastion orders the facility accepts: <span class="schema-enum" data-enum="facilityOrders"><code>"craft"</code>, <code>"empower"</code>, <code>"harvest"</code>, <code>"maintain"</code>, <code>"recruit"</code>, <code>"research"</code>, <code>"trade"</code></span>. Lowercase; the site capitalises them and labels the line "Order" or "Orders". At least one, no duplicates. A new order of your own validates and is shown the same way, but then the text has to define it.
      <pre><code class="language-json">"orders": ["craft", "trade"]</code></pre>
    </div>
  </div>
</div>

### Optional

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>page</code>
      <span class="prop-type">integer</span>
    </div>
    <div class="prop-card-val">Page number in the source.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>alias</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Other names the site's search should find the facility by.
      <pre><code class="language-json">"alias": ["Bellworks"]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>fluff</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">
      Lore and pictures written inside the entry, as <code>entries</code> and/or <code>images</code>. Homebrew only. The site shows them on the entry's Info and Images tabs. When <code>fluff</code> is present the site uses it and does not look for a separate <code>facilityFluff</code> entry.
      <pre><code class="language-json">"fluff": { "images": [{ "type": "image", "href": { "type": "external", "url": "https://example.com/img/bell-foundry.webp" } }] }</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>hasFluff</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">Set to <code>true</code> when a matching <code>facilityFluff</code> entry has text. The site only looks for separate fluff when this or <code>hasFluffImages</code> is set. Not needed with inline <code>fluff</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>hasFluffImages</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">Set to <code>true</code> when the matching <code>facilityFluff</code> entry has images.</div>
  </div>
</div>

---

## Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Facility name (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>facilityType</code></td><td>string</td><td><code>"basic"</code> or <code>"special"</code> (required).</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>Rules text (required). One named block per order.</td></tr>
    <tr><td><code>level</code></td><td>integer</td><td>Character level that unlocks a special facility.</td></tr>
    <tr><td><code>prerequisite</code></td><td>array</td><td>What the owner needs — see <a href="prerequisite-reference.md">prerequisite reference</a>.</td></tr>
    <tr><td><code>space</code></td><td>array</td><td>Sizes the facility can be: <code>"cramped"</code>, <code>"roomy"</code>, <code>"vast"</code>.</td></tr>
    <tr><td><code>hirelings</code></td><td>array</td><td>Staff numbers, as <code>{ "exact": n }</code> or <code>{ "min": n, "max": n }</code> objects, each with an optional <code>space</code>.</td></tr>
    <tr><td><code>orders</code></td><td>array</td><td>Bastion orders the facility accepts, lowercase.</td></tr>
    <tr><td><code>page</code></td><td>integer</td><td>Page number in the source.</td></tr>
    <tr><td><code>alias</code></td><td>array</td><td>Alternate names for search.</td></tr>
    <tr><td><code>otherSources</code></td><td>array</td><td>Other books in which the facility is also printed, as <code>{ "source": "…", "page": 1 }</code> objects.</td></tr>
    <tr><td><code>referenceSources</code></td><td>array</td><td>Other books which reference the facility, as source strings.</td></tr>
    <tr><td><code>reprintedAs</code></td><td>array</td><td>Newer printing(s) that supersede this entry. Each element is either a UID string (<code>"name|source"</code>) or an object with <code>uid</code> (required) plus <code>tag</code> and/or <code>edition</code> (<code>"classic"</code> / <code>"one"</code>).</td></tr>
    <tr><td><code>fluff</code></td><td>object</td><td>Inline lore (<code>entries</code>) and pictures (<code>images</code>). Homebrew only.</td></tr>
    <tr><td><code>hasFluff</code></td><td>boolean</td><td>Presence flag for text in a matching <code>facilityFluff</code> entry.</td></tr>
    <tr><td><code>hasFluffImages</code></td><td>boolean</td><td>Presence flag for images in a matching <code>facilityFluff</code> entry.</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit from another facility, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
  </tbody>
</table>

The object is closed (`additionalProperties: false`) — an unrecognised key is a validation error. A facility has no Foundry properties.

---

## Examples

### Example 1: Basic facility

A basic facility lists every size it can be built at. The site adds the cost and build time for each.

```json
{
  "name": "Mud Room",
  "source": "MyBrew",
  "page": 12,
  "facilityType": "basic",
  "space": ["cramped", "roomy"],
  "entries": [
    "A basic facility comes with nonmagical furnishings and decor appropriate for that facility. A Mud Room has pegs, a boot scraper, and a drain in the floor."
  ]
}
```

### Example 2: Special facility with one order

```json
{
  "name": "Bell Foundry",
  "source": "MyBrew",
  "page": 14,
  "facilityType": "special",
  "level": 9,
  "prerequisite": [{ "spellcastingFocus": ["arcane"] }],
  "space": ["roomy"],
  "hirelings": [{ "exact": 2 }],
  "orders": ["craft"],
  "entries": [
    "This foundry holds a casting pit, a crane, and racks of tuning hammers.",
    {
      "type": "entries",
      "name": "Craft: Warding Bell",
      "entries": [
        "When you issue the {@book Craft|XDMG|7|Craft} order to this facility, you commission the facility's hirelings to cast a warding bell. The work takes 14 days and costs 300 GP.",
        "While the bell hangs in your Bastion, it rings by itself when a Fiend or an Undead comes within 300 feet of it."
      ]
    }
  ]
}
```

### Example 3: Full facility that can be enlarged

Two sizes, a hireling count for each, two orders, an alias, and inline fluff.

```json
{
  "name": "Tide Garden",
  "alias": ["Kelp Beds"],
  "source": "MyBrew",
  "page": 16,
  "facilityType": "special",
  "level": 13,
  "prerequisite": [
    {
      "otherSummary": {
        "entry": "A Bastion built on a coast or a tidal river",
        "entrySummary": "Coastal Bastion"
      }
    }
  ],
  "space": ["roomy", "vast"],
  "hirelings": [
    { "exact": 1, "space": "roomy" },
    { "exact": 3, "space": "vast" }
  ],
  "orders": ["harvest", "trade"],
  "entries": [
    "Walled pools fill and drain with the tide, each planted with kelp, glasswort, and beds of pearl mussels.",
    {
      "type": "entries",
      "name": "Harvest: Tide Crop",
      "entries": [
        "When you issue the {@book Harvest|XDMG|7|Harvest} order to this facility, you commission its hirelings to gather one crop from the Tide Crops table. The work takes 7 days and costs no money.",
        {
          "type": "table",
          "caption": "Tide Crops",
          "colLabels": ["Crop", "Harvest"],
          "colStyles": ["col-3", "col-9"],
          "rows": [
            ["Kelp", "Kelp that can be used to create five {@item Potion of Water Breathing|XDMG|Potions of Water Breathing}"],
            ["Mussels", "{@dice 1d4} pearls (worth 100 GP each)"],
            ["Glasswort", "50 days' worth of {@item Rations|XPHB}"]
          ]
        }
      ]
    },
    {
      "type": "entries",
      "name": "Trade: Salt Market",
      "entries": [
        "When you issue the {@book Trade|XDMG|7|Trade} order to this facility, its hirelings sell salt and dried kelp for the next 7 days. At the end of that time you gain {@dice 2d6 × 10} GP."
      ]
    },
    {
      "type": "entries",
      "name": "Enlarging the Facility",
      "entries": [
        "You can enlarge your Tide Garden to a Vast facility by spending 2,000 GP. If you do, the facility gains two additional hirelings, and each Harvest order yields two crops instead of one."
      ]
    }
  ],
  "fluff": {
    "entries": [
      "The first tide gardens were dug by the kelp-wives of Greywater, who measured wealth in pools rather than coin."
    ]
  }
}
```

---

## Linking to a facility

- In text, use the facility tag: `{@facility Bell Foundry|MyBrew}`.
- A `reward` can point at facilities with `seeAlsoFacility` — see [reward-conversion.md](reward-conversion.md).

---

## Fluff

Lore and pictures can go inside the entry (`fluff`, as in Example 3) or in a separate `facilityFluff` array, matched by `name` + `source` — see [facilityfluff-conversion.md](facilityfluff-conversion.md). With the separate array, set `hasFluff` and/or `hasFluffImages` on the facility, or the site never looks for it.

---

## Common Mistakes

1. **Repeating the facts in `entries`.** Prerequisite, Space, Hirelings and Order are printed from their properties. Text that starts "Prerequisite: …" shows them twice.
2. **Character level inside `prerequisite`.** It goes in `level`, which the site prints under the name and filters on.
3. **Capitalised values.** `facilityType`, `space` and `orders` are lowercase (`"roomy"`, not `"Roomy"`); the site capitalises them, and only recognises the lowercase forms.
4. **A count as a bare number.** `"hirelings": 2` fails. Write `[{ "exact": 2 }]`.
5. **`min` with no explanation.** `{ "min": 2 }` prints "2+ (see below)". Say in the text how the number is decided.
6. **Two sizes but one hireling item.** When the count changes with size, give one item per size, each with its `space`.
7. **`level`, `hirelings` or `orders` on a basic facility.** Basic facilities are just space; leave these out.
8. **A classic file.** Bastions are 2024 rules. Use `"edition": "one"` in `_meta` so tags such as `{@item Rations|XPHB}` are allowed — see [meta.md](meta.md).

---

## Schema References

- **Facility schema:** `5etools-utils/schema/brew/bastions.json` (v1.0.4) — `#/$defs/facility`.
- **Fluff:** `5etools-utils/schema/brew/fluff-bastions.json` — [facilityfluff-conversion.md](facilityfluff-conversion.md)
- **Prerequisites:** [prerequisite-reference.md](prerequisite-reference.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
