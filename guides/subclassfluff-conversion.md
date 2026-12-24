# Subclass Fluff `subclassFluff`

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
  "subclassFluff": [ ... ]
}
```

---

## What is Subclass Fluff?

**Subclass Fluff** holds the extended lore and images for a subclass, kept separate from its mechanical entry so a stat block or rules block stays compact. A fluff entry is matched to its parent by **<code>name</code> + <code>source</code>**: give the fluff the same name and source as the entity it describes, then put the flavour text in <code>entries</code> and any artwork in <code>images</code>.

Unlike other fluff, subclass fluff also names its class: <code>name</code>, <code>shortName</code>, <code>source</code>, <code>className</code> and <code>classSource</code> are all required. An entry with just those and an <code>images</code> array is valid (image-only fluff).

**The parent must point at it.** The site looks up a <code>subclassFluff</code> entry only when the subclass sets <code>hasFluff</code> (for text) or <code>hasFluffImages</code> (for art) to <code>true</code>. Without a flag the fluff is never shown. Both flags are in [subclass-conversion.md](subclass-conversion.md).

---

## Property Reference

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the parent entity's name (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the parent entity's source (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>shortName</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the subclass's <code>shortName</code> (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>className</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The name of the class the subclass belongs to (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>classSource</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The source of that class (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The lore / descriptive text.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>images</code>
      <span class="prop-type">array | null</span>
    </div>
    <div class="prop-card-val">Image entries, or <code>null</code> for none.</div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Must match the parent entity's <code>name</code> (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Must match the parent entity's <code>source</code> (required).</td></tr>
    <tr><td><code>shortName</code></td><td>string</td><td>Must match the subclass's <code>shortName</code> (required).</td></tr>
    <tr><td><code>className</code></td><td>string</td><td>The name of the class the subclass belongs to (required).</td></tr>
    <tr><td><code>classSource</code></td><td>string</td><td>The source of that class (required).</td></tr>
    <tr><td><code>preserveName</code></td><td>boolean</td><td>Keep the first entry's heading even when it repeats the parent's name; always <code>true</code> when present.</td></tr>
    <tr><td><code>images</code></td><td>array | null</td><td>Image entries (<code>{type:"image", href:{...}}</code>). <code>null</code> explicitly means "no image".</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>The lore / descriptive text (strings and entry objects).</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit fluff from another entry of the same type, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
  </tbody>
</table>

---

## Examples

### Example 1: Text only

The least a subclass fluff entry needs. Unlike other fluff, it is matched on five keys, so it also carries the subclass's `shortName`, `className` and `classSource`.

```json
{
  "name": "Path of the Spellblade",
  "shortName": "Spellblade",
  "source": "MyBrew",
  "className": "Spellblade",
  "classSource": "MyBrew",
  "entries": [
    "Spellblades of this path carve runes into their weapons before a battle and let the blade do the casting."
  ]
}
```

### Example 2: Lore sections and an image

Headed sections as nested `entries` blocks, and one credited image. The subclass sets `"hasFluff": true` and `"hasFluffImages": true`.

```json
{
  "name": "Circle of the Fen",
  "shortName": "Fen",
  "source": "MyBrew",
  "className": "Druid",
  "classSource": "PHB",
  "entries": [
    "Druids of the Circle of the Fen tend the places where land and water trade back and forth. They hold that nothing is lost in a marsh, only kept.",
    {
      "type": "entries",
      "name": "Keepers of the Drowned",
      "entries": [
        "The circle remembers every village the marsh has taken, and can lead a traveler to any of them at low water."
      ]
    },
    {
      "type": "entries",
      "name": "Initiation",
      "entries": [
        "A new member spends a night alone on a reed raft with no light. Those who are still aboard at dawn are welcomed."
      ]
    }
  ],
  "images": [
    {
      "type": "image",
      "href": {
        "type": "external",
        "url": "https://example.com/img/MyHomebrew/Subclasses/Circle-of-the-Fen.webp"
      },
      "credit": "Jane Doe"
    }
  ]
}
```
