# Spell Lists `spellList`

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
  "spellList": [ ... ]
}
```

---

## What is a spell list?

A **spell list** is a named collection of spells that isn't any one class's list: "Storm Magic", "Rituals of the Deep", a tradition, a theme, a spell "source" that several classes draw on. It exists only in homebrew.

On the site, each spell named in a list is given that list as a **group**:

- The Spells page gains the list's name under its "Group" filter, so a reader can show just those spells.
- Each listed spell shows a "Groups" line naming the list, beside its classes and subclasses.
- A homebrew class or subclass can add the whole group to its own spell list in one line, with a <code>{ "groupName": …, "groupSource": … }</code> item in its <code>classSpells</code> or <code>subclassSpells</code> (see [class-conversion.md](class-conversion.md) and [subclass-conversion.md](subclass-conversion.md)).

A spell list can name official spells, spells from the same file, and spells from other homebrew. It adds nothing to the spells themselves and has no text of its own.

When not to use it: to put spells on **one** homebrew class's or subclass's list, name the spells directly in that class's <code>classSpells</code> or subclass's <code>subclassSpells</code>. A `spellList` is for a set that has its own name, or that more than one class shares.

<code>name</code>, <code>source</code>, <code>spellListType</code> and <code>spells</code> are required.

---

## Property Reference

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The list's name (required). It is the label in the Group filter and on each spell's "Groups" line, and it is what a class writes as <code>groupName</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Source identifier — must exactly match a <code>json</code> value in <code>_meta.sources</code> (required). A class writes it as <code>groupSource</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>spellListType</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">
      Which of the two shapes the entry is (required):
      <ul>
        <li><code>"groups"</code> — a named group of spells. This is the one to use.</li>
        <li><code>"variantClass"</code> — an alternative spell list for an existing class. It also requires <code>className</code> and <code>classSource</code>.</li>
      </ul>
      The site treats both the same way today: it reads <code>name</code>, <code>source</code> and <code>spells</code> and makes a group. It does not attach a <code>"variantClass"</code> list to the class it names.
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>spells</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      The spells on the list (required). At least one, no duplicates. Write each as a spell UID string, lowercase: the name alone for a spell from the 2014 Player's Handbook, otherwise <code>"name|source"</code>.
      <pre><code class="language-json">"spells": ["thunderwave", "gust|xge", "tidal wave|xge", "static veil|MySource"]</code></pre>
      The schema also allows objects that point at another list (see below), but the site stops with an error when a spell list contains one. Use strings only.
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>className</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Only with <code>"spellListType": "variantClass"</code>, where it is required: the name of the class the list is a variant for. Not allowed on a <code>"groups"</code> list.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>classSource</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Only with <code>"spellListType": "variantClass"</code>, where it is required: the source of that class, e.g. <code>"PHB"</code>.</div>
  </div>
</div>

---

## Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>The list's name; the group name on the site (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>spellListType</code></td><td>string</td><td><code>"groups"</code> or <code>"variantClass"</code> (required).</td></tr>
    <tr><td><code>spells</code></td><td>array</td><td>Spell UID strings (required).</td></tr>
    <tr><td><code>className</code></td><td>string</td><td>The class a <code>"variantClass"</code> list belongs to (required for that type only).</td></tr>
    <tr><td><code>classSource</code></td><td>string</td><td>That class's source (required for that type only).</td></tr>
  </tbody>
</table>

The object is closed (`additionalProperties: false`): an unknown key is a validation error. There is no `page`, `entries` or `_copy`.

### Object items in `spells`

The schema lets an item of `spells` be an object that stands for a whole existing list. These are the same references a class uses in `classSpells`, where they do work. In a `spellList` the site does not support them yet and fails to load the file's spell groups, so they are listed here only so that you can recognise them.

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>groupName</code></td><td>string</td><td>Another spell list's <code>name</code>. With <code>groupSource</code>, stands for every spell in that group.</td></tr>
    <tr><td><code>groupSource</code></td><td>string</td><td>That spell list's <code>source</code>.</td></tr>
    <tr><td><code>spellSchools</code></td><td>array</td><td>With a group: only its spells of these schools, as school codes (<code>"A"</code>, <code>"V"</code>, …).</td></tr>
    <tr><td><code>className</code></td><td>string</td><td>With <code>classSource</code>, stands for a class's whole spell list.</td></tr>
    <tr><td><code>classSource</code></td><td>string</td><td>That class's source.</td></tr>
    <tr><td><code>subclassName</code></td><td>string</td><td>With the class keys, <code>subclassShortName</code> and <code>subclassSource</code>: a subclass's spell list.</td></tr>
    <tr><td><code>subclassShortName</code></td><td>string</td><td>The subclass's short name.</td></tr>
    <tr><td><code>subclassSource</code></td><td>string</td><td>The subclass's source.</td></tr>
    <tr><td><code>subSubclassName</code></td><td>string</td><td>With all the subclass keys and <code>subSubclassSource</code>: a list within a subclass (such as one land of a Circle of the Land).</td></tr>
    <tr><td><code>subSubclassSource</code></td><td>string</td><td>That list's source.</td></tr>
  </tbody>
</table>

---

## Examples

### Example 1: Minimal spell list

A group of official spells.

```json
{
  "name": "Storm Magic",
  "source": "MySource",
  "spellListType": "groups",
  "spells": ["thunderwave", "gust of wind", "call lightning"]
}
```

### Example 2: Full spell list, with the class that uses it

A file fragment. The list mixes 2014 Player's Handbook spells (no source needed), spells from another official book, and a spell from this file. The class then takes the whole group with one `classSpells` item, and adds one more spell by name.

```json
{
  "spellList": [
    {
      "name": "Tidecalling",
      "source": "MySource",
      "spellListType": "groups",
      "spells": [
        "create or destroy water",
        "fog cloud",
        "shape water|xge",
        "water breathing",
        "control water",
        "maelstrom|xge",
        "undertow|MySource"
      ]
    }
  ],
  "class": [
    {
      "name": "Tidecaller",
      "source": "MySource",
      "hd": { "number": 1, "faces": 8 },
      "proficiency": ["wis", "con"],
      "classFeatures": [],
      "classSpells": [
        { "groupName": "Tidecalling", "groupSource": "MySource" },
        "guidance"
      ]
    }
  ]
}
```

### Example 3: Variant class list

The second shape, with its two extra required keys. It validates, but the site shows it as a group named "Wizard (Hedge Tradition)" and does not change the wizard's own list.

```json
{
  "name": "Wizard (Hedge Tradition)",
  "source": "MySource",
  "spellListType": "variantClass",
  "className": "Wizard",
  "classSource": "PHB",
  "spells": [
    "druidcraft",
    "goodberry",
    "speak with animals",
    "locate animals or plants"
  ]
}
```

---

## Common Mistakes

1. **Leaving out `spellListType`.** It is required, and it decides which keys are allowed.
2. **`className` on a `"groups"` list.** Those keys belong to `"variantClass"` only and are rejected otherwise.
3. **Objects in `spells`.** A `{ "groupName": … }` or `{ "className": … }` item passes validation and then breaks the site's spell loading. List the spells themselves.
4. **No source on a spell that isn't from the 2014 Player's Handbook.** `"shape water"` looks for a PHB spell and finds none; write `"shape water|xge"`. Homebrew and 2024 spells always need their source.
5. **Expecting the list to reach a class by itself.** The group shows on the Spells page, but a class only gets the spells when its `classSpells` (or a subclass's `subclassSpells`) names the group.
6. **Using a spell list to grant spells.** A list only says which spells belong together. Spells a feature gives a character go in that feature's `additionalSpells` ([additionalspells-reference.md](additionalspells-reference.md)).
7. **Tags instead of UIDs.** Items are plain `"name|source"` strings, not `{@spell …}` tags.

---

## Schema References

- **Spell list schema:** `5etools-utils/schema/brew/homebrew.json` — `#/$defs/_spellListItem`
- **Spell and list references:** `5etools-utils/schema/brew/util.json` — `#/$defs/spellListSpellRef`
- **Classes and subclasses that use a group:** [class-conversion.md](class-conversion.md), [subclass-conversion.md](subclass-conversion.md)
- **Spells:** [spell-conversion.md](spell-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
