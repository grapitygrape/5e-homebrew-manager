# Status Fluff `statusFluff`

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
  "status": [ ... ],
  "statusFluff": [ ... ]
}
```

---

## What is Status Fluff?

**Status Fluff** holds the lore and images for a status, kept apart from its rules so the rules block stays short. A fluff entry is matched to its parent by **<code>name</code> + <code>source</code>**: give it the same name and source as the status in the <code>status</code> array, put the lore in <code>entries</code> and any artwork in <code>images</code>. On the Conditions & Diseases page the text appears on the status's Info tab and the art on its Images tab.

Only <code>name</code> and <code>source</code> are required, so a fluff entry with just those and an <code>images</code> array is valid (image-only fluff).

**The parent must point at it.** The site looks up a <code>statusFluff</code> entry only when the status sets <code>hasFluff</code> (for text) or <code>hasFluffImages</code> (for art) to <code>true</code>. Without the flag the fluff is never shown.

For a short piece of lore, the status's own inline <code>fluff</code> object does the same job with no second array and no flags (see [status-conversion.md](status-conversion.md)). Use <code>statusFluff</code> when the lore is long, has art, or is shared between entries with <code>_copy</code>.

---

## Property Reference

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the status's <code>name</code> exactly (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the status's <code>source</code> (required).</div>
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
    <div class="prop-card-val">When the first entry is a headed block whose <code>name</code> repeats the status's name, the site drops that heading so the title isn't shown twice. Set <code>preserveName</code> to keep it. Only <code>true</code> is accepted; leave it out otherwise.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>_copy</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Take the fluff of another <code>statusFluff</code> entry, then change it. With <code>_copy</code>, <code>name</code> and <code>source</code> are still needed so the entry matches its own parent. See the <a href="Spec_Copy.md">Copy spec</a>.</div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Must match the parent status's <code>name</code> (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Must match the parent status's <code>source</code> (required).</td></tr>
    <tr><td><code>preserveName</code></td><td>boolean</td><td>Keep the first entry's heading even when it repeats the parent's name; always <code>true</code> when present.</td></tr>
    <tr><td><code>images</code></td><td>array | null</td><td>Image entries (<code>{type:"image", href:{...}}</code>). <code>null</code> explicitly means "no image".</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>The lore / descriptive text (strings and entry objects).</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit fluff from another entry of the same type, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
  </tbody>
</table>

---

## Examples

### Example 1: Minimal fluff (image only)

The smallest useful entry: a name, a source and one image. The status sets <code>hasFluffImages</code>.

```json
{
  "status": [
    {
      "name": "Winded",
      "source": "MySource",
      "hasFluffImages": true,
      "entries": [
        "While winded, a creature can't take the {@action Dash} action. The status ends when the creature spends a turn without moving."
      ]
    }
  ],
  "statusFluff": [
    {
      "name": "Winded",
      "source": "MySource",
      "images": [
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/img/winded.webp"
          }
        }
      ]
    }
  ]
}
```

### Example 2: Full fluff with text, art and a copy

The first fluff entry has lore and a credited image. The second belongs to a variant status and copies the first, then adds a paragraph. Because a <code>statusFluff</code> entry copies another one in the same file, <code>_meta.internalCopies</code> must list <code>"statusFluff"</code> (see [meta.md](meta.md)).

```json
{
  "status": [
    {
      "name": "Stormbound",
      "source": "MySource",
      "page": 47,
      "hasFluff": true,
      "hasFluffImages": true,
      "entries": [
        "While you are stormbound, you have resistance to lightning damage. The status ends early if you are {@condition prone} at the start of your turn."
      ]
    },
    {
      "name": "Tidebound",
      "source": "MySource",
      "page": 48,
      "hasFluff": true,
      "hasFluffImages": true,
      "entries": [
        "While you are tidebound, you have a swimming speed equal to your walking speed. The status ends early if you spend 1 minute out of sight of open water."
      ]
    }
  ],
  "statusFluff": [
    {
      "name": "Stormbound",
      "source": "MySource",
      "entries": [
        "Sailors of the Thunder Coast say a stormbound hand should never be shaken. Most learn why only once.",
        {
          "type": "entries",
          "name": "Signs",
          "entries": [
            "Hair lifts from the scalp, metal buttons hum, and small sparks jump between the fingers."
          ]
        }
      ],
      "images": [
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/img/stormbound.webp"
          },
          "title": "A stormbound deckhand at the rail",
          "credit": "Example Artist"
        }
      ]
    },
    {
      "name": "Tidebound",
      "source": "MySource",
      "_copy": {
        "name": "Stormbound",
        "source": "MySource",
        "_mod": {
          "entries": {
            "mode": "appendArr",
            "items": "The tidebound are their quieter cousins, and are welcome on any ship that has ever run aground."
          }
        }
      }
    }
  ]
}
```

---

## Common Mistakes

1. **No flag on the parent.** Without <code>hasFluff</code> or <code>hasFluffImages</code> on the status, the site never loads the fluff entry.
2. **A name that doesn't match.** The pairing is by exact <code>name</code> and <code>source</code>. A fluff entry for "Storm Bound" won't attach to "Stormbound".
3. **Rules text in fluff.** Anything a player needs to run the status belongs in the status's own <code>entries</code>. Fluff is for history, description and art.
4. **An empty <code>images</code> array.** It needs at least one image. Leave the key out, or use <code>null</code> when overriding a copy.
5. **Using both the inline <code>fluff</code> object and a <code>statusFluff</code> entry.** When the status has an inline <code>fluff</code> object the site uses that and doesn't look up the separate entry.
6. **Putting it in <code>conditionFluff</code>.** Each array has its own fluff array: <code>condition</code> → <code>conditionFluff</code>, <code>disease</code> → <code>diseaseFluff</code>, <code>status</code> → <code>statusFluff</code>.

---

## Schema References

- **Status fluff schema:** `5etools-utils/schema/brew/fluff-conditionsdiseases.json` — `#/properties/statusFluff`, which is `util.json#/$defs/genericFluffArray`
- **The parent type:** [status-conversion.md](status-conversion.md)
- **Image entries:** `5etools-utils/schema/brew/entry.json` — `#/$defs/entryImage`
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
- **`_meta` block:** [meta.md](meta.md)
