# Disease Fluff `diseaseFluff`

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
  "disease": [ ... ],
  "diseaseFluff": [ ... ]
}
```

---

## What is Disease Fluff?

**Disease Fluff** holds the lore and images for a disease, kept apart from its rules so the rules block stays short. A fluff entry is matched to its parent by **<code>name</code> + <code>source</code>**: give it the same name and source as the disease in the <code>disease</code> array, put the lore in <code>entries</code> and any artwork in <code>images</code>. On the Conditions & Diseases page the text appears on the disease's Info tab and the art on its Images tab.

Only <code>name</code> and <code>source</code> are required, so a fluff entry with just those and an <code>images</code> array is valid (image-only fluff).

**The parent must point at it.** The site looks up a <code>diseaseFluff</code> entry only when the disease sets <code>hasFluff</code> (for text) or <code>hasFluffImages</code> (for art) to <code>true</code>. Without the flag the fluff is never shown.

For a short piece of lore, the disease's own inline <code>fluff</code> object does the same job with no second array and no flags (see [disease-conversion.md](disease-conversion.md)). Use <code>diseaseFluff</code> when the lore is long, has art, or is shared between entries with <code>_copy</code>.

---

## Property Reference

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the disease's <code>name</code> exactly (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the disease's <code>source</code> (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The lore text (strings and entry objects), shown on the Info tab.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>images</code>
      <span class="prop-type">array | null</span>
    </div>
    <div class="prop-card-val">
      Image entries, shown on the Images tab. At least one, no duplicates; or <code>null</code> to say there is no image (useful when overriding a copied entry).
      <pre><code class="language-json">"images": [
  {
    "type": "image",
    "href": { "type": "external", "url": "https://example.com/art.webp" },
    "title": "Caption text",
    "credit": "Artist Name"
  }
]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>preserveName</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">When the first entry is a headed block whose <code>name</code> repeats the disease's name, the site drops that heading so the title isn't shown twice. Set <code>preserveName</code> to keep it. Only <code>true</code> is accepted; leave it out otherwise.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>_copy</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Take the fluff of another <code>diseaseFluff</code> entry, then change it. With <code>_copy</code>, <code>name</code> and <code>source</code> are still needed so the entry matches its own parent. See the <a href="Spec_Copy.md">Copy spec</a>.</div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Must match the parent disease's <code>name</code> (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Must match the parent disease's <code>source</code> (required).</td></tr>
    <tr><td><code>preserveName</code></td><td>boolean</td><td>Keep the first entry's heading even when it repeats the parent's name; always <code>true</code> when present.</td></tr>
    <tr><td><code>images</code></td><td>array | null</td><td>Image entries (<code>{type:"image", href:{...}}</code>). <code>null</code> explicitly means "no image".</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>The lore / descriptive text (strings and entry objects).</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit fluff from another entry of the same type, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
  </tbody>
</table>

---

## Examples

### Example 1: Minimal fluff (image only)

The smallest useful entry: a name, a source and one image. The disease sets <code>hasFluffImages</code>.

```json
{
  "disease": [
    {
      "name": "Marsh Ague",
      "source": "MySource",
      "hasFluffImages": true,
      "entries": [
        "A creature bitten by fen midges must succeed on a {@dc 11} Constitution saving throw or become infected. While infected, it has disadvantage on Strength checks."
      ]
    }
  ],
  "diseaseFluff": [
    {
      "name": "Marsh Ague",
      "source": "MySource",
      "images": [
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/img/marsh-ague.webp"
          }
        }
      ]
    }
  ]
}
```

### Example 2: Full fluff with text, art and a copy

The first fluff entry has lore and a credited image. The second belongs to a variant disease and copies the first, then adds a paragraph. Because a <code>diseaseFluff</code> entry copies another one in the same file, <code>_meta.internalCopies</code> must list <code>"diseaseFluff"</code> (see [meta.md](meta.md)).

```json
{
  "disease": [
    {
      "name": "Rustblood",
      "source": "MySource",
      "page": 114,
      "hasFluff": true,
      "hasFluffImages": true,
      "entries": [
        "A creature wounded by a corroded weapon must succeed on a {@dc 13} Constitution saving throw or contract rustblood. While infected, the creature regains only half the usual hit points from spending Hit Dice."
      ]
    },
    {
      "name": "Greater Rustblood",
      "source": "MySource",
      "page": 115,
      "hasFluff": true,
      "hasFluffImages": true,
      "entries": [
        "As rustblood, but the saving throw is {@dc 17}, and the infected creature also has vulnerability to lightning damage."
      ]
    }
  ],
  "diseaseFluff": [
    {
      "name": "Rustblood",
      "source": "MySource",
      "entries": [
        "Old soldiers call it the quartermaster's revenge: a sickness that comes from blades nobody bothered to oil.",
        {
          "type": "entries",
          "name": "In the Field",
          "entries": [
            "Company surgeons mark the infected with a daub of red ochre on the collar, so that no one shares a waterskin with them."
          ]
        }
      ],
      "images": [
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/img/rustblood.webp"
          },
          "title": "A veteran showing the first orange veins",
          "credit": "Example Artist"
        }
      ]
    },
    {
      "name": "Greater Rustblood",
      "source": "MySource",
      "_copy": {
        "name": "Rustblood",
        "source": "MySource",
        "_mod": {
          "entries": {
            "mode": "appendArr",
            "items": "The greater strain was first recorded after the siege of Hollow Anvil, where the defenders poured brine on their own walls."
          }
        }
      }
    }
  ]
}
```

---

## Common Mistakes

1. **No flag on the parent.** Without <code>hasFluff</code> or <code>hasFluffImages</code> on the disease, the site never loads the fluff entry.
2. **A name that doesn't match.** The pairing is by exact <code>name</code> and <code>source</code>. A fluff entry for "Marsh-Ague" won't attach to "Marsh Ague".
3. **Rules text in fluff.** Anything a player needs to run the disease belongs in the disease's own <code>entries</code>. Fluff is for history, description and art.
4. **An empty <code>images</code> array.** It needs at least one image. Leave the key out, or use <code>null</code> when overriding a copy.
5. **Using both the inline <code>fluff</code> object and a <code>diseaseFluff</code> entry.** When the disease has an inline <code>fluff</code> object the site uses that and doesn't look up the separate entry.
6. **Putting it in <code>conditionFluff</code>.** Each array has its own fluff array: <code>condition</code> → <code>conditionFluff</code>, <code>disease</code> → <code>diseaseFluff</code>, <code>status</code> → <code>statusFluff</code>.

---

## Schema References

- **Disease fluff schema:** `5etools-utils/schema/brew/fluff-conditionsdiseases.json` — `#/properties/diseaseFluff`, which is `util.json#/$defs/genericFluffArray`
- **The parent type:** [disease-conversion.md](disease-conversion.md)
- **Image entries:** `5etools-utils/schema/brew/entry.json` — `#/$defs/entryImage`
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
- **`_meta` block:** [meta.md](meta.md)
