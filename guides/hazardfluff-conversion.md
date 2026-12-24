# Hazard Fluff `hazardFluff`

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
  "hazardFluff": [ ... ]
}
```

---

## What is Hazard Fluff?

**Hazard Fluff** holds the extended lore and images for a hazard, kept separate from its mechanical entry so a stat block or rules block stays compact. A fluff entry is matched to its parent by **<code>name</code> + <code>source</code>**: give the fluff the same name and source as the hazard it describes, then put the flavour text in <code>entries</code> and any artwork in <code>images</code>.

Only <code>name</code> and <code>source</code> are required — a fluff entry with just those and an <code>images</code> array is perfectly valid (image-only fluff).

The site looks for a fluff entry only when the hazard says it has one. Set <code>hasFluff</code> on the hazard when its fluff has <code>entries</code>, and <code>hasFluffImages</code> when it has <code>images</code>; with neither flag the fluff is never loaded. Both flags are listed in the [hazard guide](hazard-conversion.md).

Short lore can instead go inline on the hazard itself, in its <code>fluff</code> property (<code>{ "entries": [...], "images": [...] }</code>); then no <code>hazardFluff</code> entry or flag is needed. Use the separate array for anything longer than a paragraph or two.

---

## Property Reference

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the hazard's name exactly (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the hazard's source (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The lore / descriptive text: strings and entry objects (<code>entries</code> blocks with a <code>name</code> for headings, <code>quote</code>, <code>list</code>, <code>inset</code>, <code>table</code>).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>images</code>
      <span class="prop-type">array | null</span>
    </div>
    <div class="prop-card-val">
      Image entries (at least one, no duplicates), or <code>null</code> for none. Each needs <code>type: "image"</code> and an <code>href</code>; a homebrew image is <code>{ "type": "external", "url": "https://..." }</code>. Optional: <code>title</code> (caption), <code>credit</code> (artist), <code>altText</code>, <code>width</code> and <code>height</code> in pixels.
      <pre><code class="language-json">"images": [
  {
    "type": "image",
    "href": { "type": "external", "url": "https://example.com/art/picture.webp" },
    "title": "Caption shown under the picture",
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
    <div class="prop-card-val">When the first entry is a headed block whose <code>name</code> repeats the hazard's name, the site drops that heading so the title isn't shown twice. Set <code>preserveName</code> to keep it. Only <code>true</code> is accepted; leave it out otherwise.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>_copy</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Reuse another <code>hazardFluff</code> entry: <code>{ "name": "...", "source": "..." }</code> names the entry to copy, and any property set beside <code>_copy</code> replaces the copied one, and <code>"images": null</code> drops the copied images. With <code>_copy</code> present, <code>name</code> and <code>source</code> are still needed so the copy matches its own hazard.</div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Must match the hazard's <code>name</code> (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Must match the hazard's <code>source</code> (required).</td></tr>
    <tr><td><code>preserveName</code></td><td>boolean</td><td>Keep a first heading that repeats the hazard's name; always <code>true</code> when present.</td></tr>
    <tr><td><code>images</code></td><td>array | null</td><td>Image entries (<code>{type:"image", href:{...}}</code>), at least one, no duplicates. <code>null</code> explicitly means "no image".</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>The lore / descriptive text (strings and entry objects).</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit fluff from another entry of the same type, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
  </tbody>
</table>

---

## Examples

Each example is a whole file: the hazard and its fluff together, so the names, sources and flags can be seen side by side. The fluff can also live in a different file from the hazard, as long as both files are loaded.

### Example 1: A picture for one hazard

Hazard fluff is most often a single picture. The hazard sets `hasFluffImages` because the fluff has `images`.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "MarrowfenFieldGuide",
        "abbreviation": "MFG",
        "full": "A Field Guide to the Marrowfen",
        "version": "1.0.0",
        "authors": [
          "Your Name"
        ]
      }
    ],
    "dateAdded": 1768435200,
    "dateLastModified": 1768435200,
    "edition": "classic"
  },
  "hazard": [
    {
      "name": "Candle Moss",
      "source": "MarrowfenFieldGuide",
      "page": 3,
      "trapHazType": "ENV",
      "entries": [
        "Candle moss glows as brightly as a candle. A creature that touches it must succeed on a {@dc 11} Constitution saving throw or be {@condition poisoned} for 1 hour."
      ],
      "hasFluffImages": true
    }
  ],
  "hazardFluff": [
    {
      "name": "Candle Moss",
      "source": "MarrowfenFieldGuide",
      "images": [
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/marrowfen/candle-moss.webp"
          },
          "title": "Candle moss on a drowned oak"
        }
      ]
    }
  ]
}
```

### Example 2: A field-guide entry with a picture

A hazard with a naturalist's notes under two headings and an image. The hazard sets both flags.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "MarrowfenFieldGuide",
        "abbreviation": "MFG",
        "full": "A Field Guide to the Marrowfen",
        "version": "1.0.0",
        "authors": [
          "Your Name"
        ]
      }
    ],
    "dateAdded": 1768435200,
    "dateLastModified": 1768435200,
    "edition": "classic"
  },
  "hazard": [
    {
      "name": "Sinkpeat",
      "source": "MarrowfenFieldGuide",
      "page": 5,
      "trapHazType": "WLD",
      "entries": [
        "A patch of sinkpeat covers a 10-foot square. A creature that enters the area sinks {@dice 1d4 + 1} feet and is {@condition restrained}. As an action, a creature can pull itself or another creature within its reach free with a successful {@dc 12} Strength ({@skill Athletics}) check."
      ],
      "hasFluff": true,
      "hasFluffImages": true
    }
  ],
  "hazardFluff": [
    {
      "name": "Sinkpeat",
      "source": "MarrowfenFieldGuide",
      "entries": [
        {
          "type": "entries",
          "name": "Where It Forms",
          "entries": [
            "Sinkpeat forms where a fen stream has gone underground. The surface looks like any other stretch of moss, but it is a hand's depth of mat over cold slurry."
          ]
        },
        {
          "type": "entries",
          "name": "What the Fenfolk Say",
          "entries": [
            "Fenfolk mark sinkpeat with a white rag on a reed. They take the rags down when strangers have been rude.",
            {
              "type": "quote",
              "entries": [
                "If the frogs go quiet when you step, step back."
              ],
              "by": "Marrowfen saying"
            }
          ]
        }
      ],
      "images": [
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/marrowfen/sinkpeat.webp"
          },
          "title": "A marked patch of sinkpeat",
          "credit": "Your Artist",
          "altText": "A white rag tied to a reed beside a flat stretch of moss.",
          "width": 900,
          "height": 600
        }
      ]
    }
  ]
}
```

---

## Common Mistakes

1. **No flag on the hazard.** Without <code>hasFluff</code> or <code>hasFluffImages</code> on the <code>hazard</code> entry, the site never looks for the fluff.
2. **A flag with nothing behind it.** <code>hasFluff</code> promises lore and <code>hasFluffImages</code> promises pictures. Set each only when the fluff entry has the matching <code>entries</code> or <code>images</code>.
3. **Name or source that doesn't match.** The match is on the exact <code>name</code> and <code>source</code>; a different spelling or a fluff entry under another source is never found.
4. **Rules text in the fluff.** Anything a player needs at the table belongs in the hazard's own <code>entries</code>. Fluff is for history, description and art.
5. **An empty <code>images</code> array.** Give at least one image, use <code>null</code>, or leave the property out.
6. **An image link the schema rejects.** An external <code>url</code> must start with <code>http://</code> or <code>https://</code>, and can't point at the site itself or at Imgur.

---

## Schema References

- **Hazard Fluff:** `5etools-utils/schema/brew/fluff-trapshazards.json` → `util.json` (`#/$defs/genericFluffArray`)
- **Image entries:** `5etools-utils/schema/brew/entry.json` (`#/$defs/entryImage`)
- **The hazard itself:** [hazard-conversion.md](hazard-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
