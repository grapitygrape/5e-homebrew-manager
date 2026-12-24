# Name Tables `name`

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
  "name": [ ... ]
}
```

The array key really is `name`. Each item in it is a group of name tables for one people or culture, and that item has its own `name` property.

---

## What is a name entry?

A **name** entry is a set of random name tables for one people, culture or kind of thing: "Dwarf", "Thayan", "Ship". It appears on the site's Names page as a heading (the entry's name and source) with one rollable table listed under it for each item in <code>tables</code>. The tables are the options the source gives, such as "Female", "Male", "Clan", "Family" or "Nickname".

Each table is a dice expression and a list of rows; each row covers a range of rolls and gives one name. The site titles a table "<i>name</i> Names – <i>option</i>" ("Dwarf Names – Clan") and shows it with a dice column (click the header to roll) and a "Name" column.

`name` or `table`? Use `name` when every result is a single name to pick at random. Use a plain `table` ([table-conversion.md](table-conversion.md)) when the rows have more than one column (a name and its meaning), or when names are built from parts rolled on several columns.

<code>name</code>, <code>source</code> and <code>tables</code> are required.

---

## Property Reference

### The name entry

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The people or culture the names belong to, in the singular and without the word "Names" (required): <code>"Dwarf"</code>, not <code>"Dwarf Names"</code> or <code>"Dwarves"</code>. The site adds "Names" when it builds each table's title.</div>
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
  <div class="prop-card">
    <div class="prop-card-key">
      <code>legacy</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">Marks the entry as legacy content. Only <code>true</code> is allowed. No official name table sets it and the Names page doesn't read it, so leave it out.</div>
  </div>
</div>

### A table (an item of `tables`)

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>option</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Which names this table holds (required): <code>"Female"</code>, <code>"Male"</code>, <code>"Family"</code>, <code>"Clan"</code>, <code>"Child"</code>, <code>"Nickname"</code>, or whatever the source's heading says. It is the last part of the table's title, and it tells the tables of one entry apart, so each option must be different.</div>
  </div>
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
      What to roll: <code>"d100"</code>, <code>"d20"</code>, <code>"d12"</code>. The schema doesn't require it, but the site builds the dice column's header from it, so always set it. With exactly <code>"d100"</code>, row numbers are shown with two digits (<code>01-02</code>). If the source lists names without numbers, number them yourself with the smallest die that fits.
    </div>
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
    <div class="prop-card-val">Highest roll for this row (required). For a single number, set it equal to <code>min</code>. On a d100 table, a top roll printed as "00" is written <code>0</code>: <code>{ "min": 99, "max": 0 }</code> shows as "99-00".</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>result</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The name (required). A plain string only; unlike an encounter row it can't be an entry object. A pronunciation or translation can follow in brackets: <code>"Desz (\"Dess\")"</code>.</div>
  </div>
</div>

---

## Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>The people or culture, singular, without "Names" (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>tables</code></td><td>array</td><td>The group's tables, one per option (required).</td></tr>
    <tr><td><code>page</code></td><td>integer | string</td><td>Page number in the source.</td></tr>
    <tr><td><code>legacy</code></td><td>boolean</td><td>Marks legacy content; only <code>true</code>. Not read by the Names page.</td></tr>
  </tbody>
</table>

All three objects (entry, table, row) are closed: an unknown key is a validation error. There is no `_copy`, and a table has no caption, level band or footnotes.

---

## Examples

### Example 1: Minimal name entry

One option, numbered 1 to 6. Its title on the site is "Reedfolk Names – Given".

```json
{
  "name": "Reedfolk",
  "source": "MySource",
  "tables": [
    {
      "option": "Given",
      "diceExpression": "d6",
      "table": [
        { "min": 1, "max": 1, "result": "Asha" },
        { "min": 2, "max": 2, "result": "Brill" },
        { "min": 3, "max": 3, "result": "Cotter" },
        { "min": 4, "max": 4, "result": "Fenn" },
        { "min": 5, "max": 5, "result": "Marrow" },
        { "min": 6, "max": 6, "result": "Sedge" }
      ]
    }
  ]
}
```

### Example 2: Full entry with several options

Three tables under one heading: a d100 table with ranges ending on "00", a d10 table with its own page, and a d8 table of nicknames.

```json
{
  "name": "Stonekin",
  "source": "MySource",
  "page": 52,
  "tables": [
    {
      "option": "Given",
      "diceExpression": "d100",
      "table": [
        { "min": 1, "max": 10, "result": "Adrak" },
        { "min": 11, "max": 20, "result": "Bersa" },
        { "min": 21, "max": 30, "result": "Dolgrin" },
        { "min": 31, "max": 40, "result": "Embra" },
        { "min": 41, "max": 50, "result": "Gundle" },
        { "min": 51, "max": 60, "result": "Harka" },
        { "min": 61, "max": 70, "result": "Morv" },
        { "min": 71, "max": 80, "result": "Oskel" },
        { "min": 81, "max": 90, "result": "Thessa" },
        { "min": 91, "max": 0, "result": "Vund" }
      ]
    },
    {
      "option": "Hold",
      "page": 53,
      "diceExpression": "d10",
      "table": [
        { "min": 1, "max": 2, "result": "Ashenvault" },
        { "min": 3, "max": 4, "result": "Deepchime" },
        { "min": 5, "max": 6, "result": "Irongate" },
        { "min": 7, "max": 8, "result": "Lowhammer" },
        { "min": 9, "max": 10, "result": "Quartzmere" }
      ]
    },
    {
      "option": "Nickname",
      "page": 53,
      "diceExpression": "d8",
      "table": [
        { "min": 1, "max": 1, "result": "Anvil-Ear" },
        { "min": 2, "max": 2, "result": "Coalhand" },
        { "min": 3, "max": 3, "result": "the Unbent" },
        { "min": 4, "max": 4, "result": "Lantern" },
        { "min": 5, "max": 5, "result": "Nine-Toes" },
        { "min": 6, "max": 6, "result": "Slow Tam (\"Tahm\")" },
        { "min": 7, "max": 7, "result": "Tunnelwise" },
        { "min": 8, "max": 8, "result": "Whetstone" }
      ]
    }
  ]
}
```

---

## Common Mistakes

1. **"Names" in the name.** `"name": "Stonekin Names"` is titled "Stonekin Names Names – Given".
2. **One table per entry.** Female, male and family names for the same people go in one entry as three `tables`, not three entries with the same name.
3. **Leaving out `diceExpression`.** The schema allows it, but the site then shows a broken dice header.
4. **Ranges as strings.** A row is `{ "min": 3, "max": 4 }`, not `"3-4"`.
5. **A result that isn't a string.** Lists, objects and several names in an array are rejected. One row, one name.
6. **Two tables with the same `option`.** The title and the link to each table are built from the entry's name and the option, so repeats collide.
7. **Names for one ancestry put on the ancestry entry instead.** That works too, as prose or a table in its fluff, but only a `name` entry puts the names on the Names page where they can be rolled.

---

## Schema References

- **Name schema:** `5etools-utils/schema/brew/names.json` — `#/$defs/name`, with `#/$defs/nameTable` for a table and `#/$defs/nameTableRow` for a row
- **Plain tables:** [table-conversion.md](table-conversion.md)
- **Encounter tables (the same row format):** [encounter-conversion.md](encounter-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
