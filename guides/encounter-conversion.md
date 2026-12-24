# Random Encounter Tables `encounter`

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
  "encounter": [ ... ]
}
```

---

## What is an encounter entry?

An **encounter** entry is a set of random encounter tables for one place or environment: "Arctic", "The Glass Marsh", "City Streets". It appears on the site's Encounter Generator page as a heading (the entry's name and source) with one rollable table listed under it for each item in <code>tables</code>. A typical entry has one table per level band (levels 1–4, 5–10, …), or one per district or region.

Each table is a dice expression and a list of rows; each row covers a range of rolls and names what the party meets. The site builds the table for display: a dice column (click the header to roll), an "Encounter" column, and an "Attitude" column when the table asks for one.

`encounter` or `table`? Use `encounter` when the rows are things the party runs into and the table belongs with others for the same place. Use a plain `table` ([table-conversion.md](table-conversion.md)) for anything with more than one result column, for tables that aren't encounters, and for a table that must stay inside the text of an adventure chapter.

<code>name</code>, <code>source</code> and <code>tables</code> are required.

---

## Property Reference

### The encounter entry

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The place or environment (required). It is the group heading on the page and the base of every table's title: a table with no caption of its own is titled "<i>name</i> Encounters". Don't add the word "Encounters" yourself unless the source's name has it; the site leaves it off when the name already contains it.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Source identifier — must exactly match a <code>json</code> value in <code>_meta.sources</code> (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>tables</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The tables in this group (required). Each item is a table object, described below.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>page</code>
      <span class="prop-type">integer | string</span>
    </div>
    <div class="prop-card-val">Page the tables start on. A table can give its own <code>page</code> instead.</div>
  </div>
</div>

### A table (an item of `tables`)

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>table</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The rows (required). Each item is a row object, described below.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>diceExpression</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">
      What to roll, written as the source's column header has it: <code>"d100"</code>, <code>"d20"</code>, <code>"d12 + d8"</code>. The schema doesn't require it, but the site builds the dice column's header from it, so always set it. With exactly <code>"d100"</code>, row numbers are shown with two digits (<code>01</code>, <code>07–12</code>).
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>minlvl</code>
      <span class="prop-type">integer</span>
    </div>
    <div class="prop-card-val">Lowest character level the table is meant for. When both <code>minlvl</code> and <code>maxlvl</code> are set, the title ends with "(Levels 1—4)". Set both or neither.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>maxlvl</code>
      <span class="prop-type">integer</span>
    </div>
    <div class="prop-card-val">Highest character level the table is meant for.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>caption</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">A full title for this table, used in place of the one built from the entry's name. Use it when the tables in a group have their own names (<code>"Harbor District Encounters"</code>). It can't be combined with <code>captionPrefix</code> or <code>captionSuffix</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>captionPrefix</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Text put before the entry's name in the title. With the name "Planar Encounters", <code>"captionPrefix": "Chaotic"</code> gives "Chaotic Planar Encounters".</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>captionSuffix</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Text put after the entry's name in the title. With the name "Glass Marsh", <code>"captionSuffix": "Night"</code> gives "Glass Marsh Night Encounters". The site builds a table's link from the entry's name and source, the level band and the <code>caption</code>; a prefix or suffix is not part of it. Two tables in one entry that differ only by prefix or suffix therefore share a link, and a link to the second opens the first. Give such tables a <code>caption</code> each, or different level bands.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>rollAttitude</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">Adds a third column, "Attitude", filled from each row's <code>resultAttitude</code>. For tables where the source gives a starting attitude, or a roll for one, beside each encounter.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>footnotes</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Entries shown under the table, for notes that explain marks used in the rows (<code>*</code>, <code>†</code>).</div>
  </div>
</div>

A table's own <code>page</code> overrides the entry's.

### A row (an item of `table`)

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>min</code>
      <span class="prop-type">integer</span>
    </div>
    <div class="prop-card-val">Lowest roll for this row (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>max</code>
      <span class="prop-type">integer</span>
    </div>
    <div class="prop-card-val">Highest roll for this row (required). For a single number, set it equal to <code>min</code>. On a d100 table, a top roll printed as "00" is written <code>0</code>: <code>{ "min": 96, "max": 0 }</code> shows as "96-00". <code>100</code> is also accepted and shows as "96-100".</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>result</code>
      <span class="prop-type">entry</span>
    </div>
    <div class="prop-card-val">What the party meets (required). Nearly always one string. Tag creatures and roll the numbers: <code>"{@dice 2d4} {@creature wolf||wolves}"</code>. The third part of a <code>{@creature}</code> tag is the text to show, which is how a plural is written.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>resultAttitude</code>
      <span class="prop-type">entry</span>
    </div>
    <div class="prop-card-val">The row's cell in the Attitude column, e.g. <code>"{@dice 1d12}"</code> or <code>"Hostile"</code>. Only shown when the table sets <code>rollAttitude</code>; a row without it shows a dash.</div>
  </div>
</div>

---

## Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>The place or environment; group heading and base of each table's title (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>tables</code></td><td>array</td><td>The group's tables (required).</td></tr>
    <tr><td><code>page</code></td><td>integer | string</td><td>Page number in the source.</td></tr>
  </tbody>
</table>

All three objects (entry, table, row) are closed: an unknown key is a validation error. There is no `_copy`, and a table has no `name`, `colLabels` or `intro`.

### How a table's title is built

| The table has                 | Title                                               |
| ----------------------------- | --------------------------------------------------- |
| `caption`                     | The caption                                         |
| nothing                       | <i>name</i> + "Encounters"                          |
| `captionPrefix`               | prefix + <i>name</i> + "Encounters"                 |
| `captionSuffix`               | <i>name</i> + suffix + "Encounters"                 |
| `minlvl` and `maxlvl` as well | any of the above + "(Levels <i>min</i>—<i>max</i>)" |

"Encounters" is left off when the entry's name already contains "encounter" or "encounters".

---

## Examples

### Example 1: Minimal encounter entry

One table, one die, no level band. Its title on the site is "Saltwind Coast Encounters".

```json
{
  "name": "Saltwind Coast",
  "source": "MySource",
  "tables": [
    {
      "diceExpression": "d6",
      "table": [
        {
          "min": 1,
          "max": 2,
          "result": "{@dice 1d6} {@creature giant crab||giant crabs} picking over a wreck"
        },
        {
          "min": 3,
          "max": 3,
          "result": "A {@creature merfolk} scout watching from the shallows"
        },
        {
          "min": 4,
          "max": 5,
          "result": "{@dice 2d4} {@creature bandit||bandits} salvaging driftwood"
        },
        {
          "min": 6,
          "max": 6,
          "result": "A beached rowing boat with a locked sea chest under the thwart"
        }
      ]
    }
  ]
}
```

### Example 2: Full entry with level bands, a d100 table and attitudes

Three tables under one heading. The first two are level bands and take their titles from the name: "Glass Marsh Encounters (Levels 1—4)" and "Glass Marsh Encounters (Levels 5—10)". The third has its own caption, an Attitude column and a footnote.

```json
{
  "name": "Glass Marsh",
  "source": "MySource",
  "page": 140,
  "tables": [
    {
      "minlvl": 1,
      "maxlvl": 4,
      "diceExpression": "d12",
      "table": [
        {
          "min": 1,
          "max": 3,
          "result": "{@dice 2d6} {@creature giant frog||giant frogs}"
        },
        {
          "min": 4,
          "max": 5,
          "result": "{@dice 1d4} {@creature lizardfolk} hunters, wary but willing to trade"
        },
        {
          "min": 6,
          "max": 8,
          "result": "A patch of knee-deep mud ({@dc 12} Strength check to pull free)"
        },
        {
          "min": 9,
          "max": 10,
          "result": "1 {@creature giant constrictor snake} coiled in a drowned tree"
        },
        {
          "min": 11,
          "max": 12,
          "result": "{@dice 1d3} {@creature will-o'-wisp||will-o'-wisps}"
        }
      ]
    },
    {
      "page": 141,
      "minlvl": 5,
      "maxlvl": 10,
      "diceExpression": "d100",
      "table": [
        {
          "min": 1,
          "max": 20,
          "result": "{@dice 2d4} {@creature lizardfolk} led by 1 {@creature lizardfolk shaman}"
        },
        {
          "min": 21,
          "max": 45,
          "result": "{@dice 1d4 + 1} {@creature troll||trolls}"
        },
        { "min": 46, "max": 70, "result": "1 {@creature shambling mound}" },
        {
          "min": 71,
          "max": 95,
          "result": "{@dice 1d3} {@creature giant crocodile||giant crocodiles}"
        },
        { "min": 96, "max": 0, "result": "1 {@creature young black dragon}" }
      ]
    },
    {
      "caption": "Glass Marsh Travelers",
      "page": 142,
      "diceExpression": "d8",
      "rollAttitude": true,
      "table": [
        {
          "min": 1,
          "max": 2,
          "result": "A reed-cutter poling a flat boat*",
          "resultAttitude": "Friendly"
        },
        {
          "min": 3,
          "max": 4,
          "result": "{@dice 1d4} {@creature scout||scouts} mapping the channels",
          "resultAttitude": "{@dice 1d6 + 6}"
        },
        {
          "min": 5,
          "max": 7,
          "result": "A {@creature priest} looking for a drowned shrine*",
          "resultAttitude": "{@dice 1d12}"
        },
        {
          "min": 8,
          "max": 8,
          "result": "No one, but fresh footprints lead off the path"
        }
      ],
      "footnotes": [
        "Travelers marked with an asterisk (*) know a safe path and will share it if their attitude is 7 or higher."
      ]
    }
  ]
}
```

### Example 3: Tables with their own captions

Two tables for the same place and no level bands. Each has a `caption`, so each gets its own title and its own link.

```json
{
  "name": "Hollow Road",
  "source": "MySource",
  "tables": [
    {
      "caption": "Hollow Road by Day",
      "diceExpression": "d4",
      "table": [
        {
          "min": 1,
          "max": 2,
          "result": "A merchant's cart with a broken axle"
        },
        {
          "min": 3,
          "max": 4,
          "result": "{@dice 1d6} {@creature guard||guards} collecting a toll"
        }
      ]
    },
    {
      "caption": "Hollow Road by Night",
      "diceExpression": "d4",
      "table": [
        {
          "min": 1,
          "max": 3,
          "result": "{@dice 2d4} {@creature wolf||wolves}"
        },
        {
          "min": 4,
          "max": 4,
          "result": "1 {@creature ghost} walking the verge"
        }
      ]
    }
  ]
}
```

---

## Common Mistakes

1. **Leaving out `diceExpression`.** The schema allows it, but the site then shows a broken dice header.
2. **Ranges as strings.** A row is `{ "min": 7, "max": 12 }`, not `"7-12"` and not `"min": "07"`.
3. **Writing 100 as `0` on a die that isn't a d100.** Only d100 tables use the "00" convention.
4. **`caption` together with `captionPrefix` or `captionSuffix`.** The schema accepts one way of titling a table or the other.
5. **Tables told apart only by a prefix or suffix.** They share one link on the site. Use `caption`, or give them different level bands.
6. **"Encounters" twice.** A name of "Glass Marsh" already becomes "Glass Marsh Encounters". Keep the word in the name only if the source's heading has it.
7. **Only one of `minlvl` / `maxlvl`.** The level band is shown only when both are set.
8. **`resultAttitude` without `rollAttitude`.** The column appears only when the table sets `rollAttitude` to `true`.
9. **Untagged creatures.** A bare "2d4 wolves" can't be rolled or hovered. Write <code>{@dice 2d4} {@creature wolf||wolves}</code>, with the source for homebrew creatures: <code>{@creature marsh hag|MySource}</code>.
10. **Putting an encounter-building template here.** Shapes for the Encounter Builder ("a boss and minions") are `encounterShape` entries: see [encountershape-conversion.md](encountershape-conversion.md).

---

## Schema References

- **Encounter schema:** `5etools-utils/schema/brew/encounters.json` — `#/$defs/encounter`, with `#/$defs/encounterTable` for a table and `#/$defs/encounterTableRow` for a row
- **Plain tables:** [table-conversion.md](table-conversion.md)
- **Name tables (the same row format):** [name-conversion.md](name-conversion.md)
- **Entry types:** `5etools-utils/schema/brew/entry.json`
- **`_meta` block:** [meta.md](meta.md)
