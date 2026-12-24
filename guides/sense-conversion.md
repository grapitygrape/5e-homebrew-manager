# Senses `sense`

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
  "sense": [ ... ]
}
```

---

## What is a sense?

A **sense** entry is the rules text for a special sense, the kind listed on a creature's Senses line: Blindsight, Darkvision, Tremorsense and Truesight are the official ones. Add an entry when a source defines a new sense (Thermalsight, Lifesense, Scent) or rewrites an existing one.

Senses have no list page on the site. An entry is the text of the popup that opens when a reader hovers over a link to it. The site makes those links in two ways:

- **A <code>{@sense Name|Source}</code> tag** written in any entry.
- **Automatically, on a creature's Senses line.** When a homebrew sense is loaded, the site looks for its name (as a whole word, any capitalisation) in every creature's `senses` strings and links it. A creature with `"senses": ["thermalsight 60 ft."]` gets the link without a tag.

A sense entry is description only. A creature, ancestry or item gets the sense by naming it on its own entry: in a creature's `senses` array, or in the text of a trait.

<code>name</code>, <code>source</code> and <code>entries</code> are required (or <code>_copy</code> alone, see below).

---

## Property Reference

### Required

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The sense's name, exactly as it appears on Senses lines. This is the text the site matches when it links creature senses, so use the single word or phrase the source uses (<code>"Thermalsight"</code>, not <code>"Thermalsight (Sense)"</code>).</div>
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
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">What the sense perceives, its limits, and what blocks it (strings and entry objects). Leave the range out: each creature gives its own.</div>
  </div>
</div>

### Optional

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>page</code>
      <span class="prop-type">integer | string</span>
    </div>
    <div class="prop-card-val">Page number in the source book.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>reprintedAs</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Newer printings that replace this one, as UIDs. <pre><code class="language-json">"reprintedAs": ["Thermalsight|MyNewBrew"]</code></pre>
      An entry may be an object instead, with <code>uid</code> (required) plus <code>tag</code> or <code>edition</code> (<code>"classic"</code> or <code>"one"</code>). With only a <code>uid</code>, use the bare string.
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>_copy</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Start from another sense and change parts of it. An entry with <code>_copy</code> needs nothing else; anything it does set replaces the copied value. See the <a href="Spec_Copy.md">Copy spec</a>.</div>
  </div>
</div>

---

## Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>The sense's name, as written on Senses lines (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>What the sense does (required).</td></tr>
    <tr><td><code>page</code></td><td>integer | string</td><td>Page number in the source.</td></tr>
    <tr><td><code>reprintedAs</code></td><td>array</td><td>Newer printings that replace this one.</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit from another sense, then override. See the <a href="Spec_Copy.md">Copy spec</a>.</td></tr>
  </tbody>
</table>

The sense object is closed (`additionalProperties: false`): an unknown key is a validation error. There is no `alias`, no range property and no fluff.

---

## Examples

### Example 1: Minimal sense

```json
{
  "name": "Lifesense",
  "source": "MySource",
  "entries": [
    "A creature with lifesense is aware of the presence and location of living creatures within a specific radius, even through walls. It learns nothing else about them. Constructs and undead are not detected."
  ]
}
```

### Example 2: Full sense

A sense with a page number and a list of limits. A creature in the same file that has `"senses": ["heatsight 60 ft."]` is linked to this entry automatically; elsewhere, write <code>{@sense Heatsight|MySource}</code>.

```json
{
  "name": "Heatsight",
  "source": "MySource",
  "page": 208,
  "entries": [
    "A creature with heatsight sees the warmth of bodies and objects within a specific radius. Within that radius it can see creatures and objects that are warmer or colder than their surroundings, even in darkness, smoke or fog.",
    {
      "type": "list",
      "items": [
        "Heatsight shows shapes, not detail. The creature can't read or tell colours apart with it.",
        "A creature at the same temperature as its surroundings, such as most undead and constructs, is {@condition invisible} to heatsight.",
        "A sheet of glass, a wall of fire or 1 foot of water blocks the sense."
      ]
    }
  ]
}
```

### Example 3: Copying an official sense

Reprints the 2014 Tremorsense text under the homebrew source and adds a setting rule. The file's <code>_meta</code> must declare where the copied sense comes from: <code>"dependencies": { "sense": ["MM"] }</code> (see [Spec_Copy.md](Spec_Copy.md)).

```json
{
  "name": "Tremorsense",
  "source": "MySource",
  "_copy": {
    "name": "Tremorsense",
    "source": "MM",
    "_mod": {
      "entries": {
        "mode": "appendArr",
        "items": "On the glass plains of this setting, tremorsense reaches twice its normal range."
      }
    }
  }
}
```

---

## Common Mistakes

1. **Putting a range in the entry.** The range belongs to each creature (`"heatsight 60 ft."`), not to the sense.
2. **A name that doesn't match the Senses line.** The automatic link is a whole-word match on `name`. If creatures say "heatsight" and the entry is named "Heat Sight", nothing links.
3. **Leaving the source off a tag.** <code>{@sense Heatsight}</code> looks in the 2014 Player's Handbook. Homebrew needs <code>{@sense Heatsight|MySource}</code>.
4. **Reusing an official name by accident.** A homebrew sense named "Darkvision" doesn't take over creature Senses lines: the site links the first sense it knows with that name, and the official ones come first.
5. **Adding an entry for an official sense you only mention.** <code>{@sense darkvision}</code> already links to the official text.

---

## Schema References

- **Sense schema:** `5etools-utils/schema/brew/senses.json` — `#/$defs/sense`
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
- **Entry types:** `5etools-utils/schema/brew/entry.json`
- **`_meta` block:** [meta.md](meta.md)
