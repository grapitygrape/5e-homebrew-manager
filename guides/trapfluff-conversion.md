# Trap Fluff `trapFluff`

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
  "trapFluff": [ ... ]
}
```

---

## What is Trap Fluff?

**Trap Fluff** holds the extended lore and images for a trap, kept separate from its mechanical entry so a stat block or rules block stays compact. A fluff entry is matched to its parent by **<code>name</code> + <code>source</code>**: give the fluff the same name and source as the trap it describes, then put the flavour text in <code>entries</code> and any artwork in <code>images</code>.

Only <code>name</code> and <code>source</code> are required — a fluff entry with just those and an <code>images</code> array is perfectly valid (image-only fluff).

The site looks for a fluff entry only when the trap says it has one. Set <code>hasFluff</code> on the trap when its fluff has <code>entries</code>, and <code>hasFluffImages</code> when it has <code>images</code>; with neither flag the fluff is never loaded. Both flags are listed in the [trap guide](trap-conversion.md).

Short lore can instead go inline on the trap itself, in its <code>fluff</code> property (<code>{ "entries": [...], "images": [...] }</code>); then no <code>trapFluff</code> entry or flag is needed. Use the separate array for anything longer than a paragraph or two.

---

## Property Reference

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the trap's name exactly (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the trap's source (required).</div>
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
    <div class="prop-card-val">When the first entry is a headed block whose <code>name</code> repeats the trap's name, the site drops that heading so the title isn't shown twice. Set <code>preserveName</code> to keep it. Only <code>true</code> is accepted; leave it out otherwise.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>_copy</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Reuse another <code>trapFluff</code> entry: <code>{ "name": "...", "source": "..." }</code> names the entry to copy, and any property set beside <code>_copy</code> replaces the copied one, and <code>"images": null</code> drops the copied images. With <code>_copy</code> present, <code>name</code> and <code>source</code> are still needed so the copy matches its own trap.</div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Must match the trap's <code>name</code> (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Must match the trap's <code>source</code> (required).</td></tr>
    <tr><td><code>preserveName</code></td><td>boolean</td><td>Keep a first heading that repeats the trap's name; always <code>true</code> when present.</td></tr>
    <tr><td><code>images</code></td><td>array | null</td><td>Image entries (<code>{type:"image", href:{...}}</code>), at least one, no duplicates. <code>null</code> explicitly means "no image".</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>The lore / descriptive text (strings and entry objects).</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit fluff from another entry of the same type, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
  </tbody>
</table>

---

## Examples

Each example is a whole file: the trap and its fluff together, so the names, sources and flags can be seen side by side. The fluff can also live in a different file from the trap, as long as both files are loaded.

### Example 1: A diagram for one trap

Trap fluff is most often a single picture: a diagram or handout. The trap sets `hasFluffImages` because the fluff has `images`.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "GlassworksVault",
        "abbreviation": "GWV",
        "full": "The Glassworks Vault",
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
  "trap": [
    {
      "name": "Annealing Chute",
      "source": "GlassworksVault",
      "page": 7,
      "trapHazType": "MECH",
      "entries": [
        "A pressure plate in the floor opens a chute of cooling glass beads overhead. Each creature in the 10-foot-square area must make a {@dc 13} Dexterity saving throw, taking 7 ({@damage 2d6}) fire damage on a failed save, or half as much damage on a successful one."
      ],
      "hasFluffImages": true
    }
  ],
  "trapFluff": [
    {
      "name": "Annealing Chute",
      "source": "GlassworksVault",
      "images": [
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/glassworks/annealing-chute.webp"
          },
          "title": "Diagram 2: The annealing chute"
        }
      ]
    }
  ]
}
```

### Example 2: History and two pictures

A trap with a short history and two images: a diagram and a player handout. The trap sets both flags.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "GlassworksVault",
        "abbreviation": "GWV",
        "full": "The Glassworks Vault",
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
  "trap": [
    {
      "name": "Hall of Singing Panes",
      "source": "GlassworksVault",
      "page": 11,
      "trapHazType": "MAG",
      "entries": [
        "Forty thin panes hang in this hall. A creature that speaks above a whisper here sets them ringing. Each creature in the hall must succeed on a {@dc 14} Constitution saving throw or take 10 ({@damage 3d6}) thunder damage and be {@condition deafened} for 1 minute."
      ],
      "hasFluff": true,
      "hasFluffImages": true
    }
  ],
  "trapFluff": [
    {
      "name": "Hall of Singing Panes",
      "source": "GlassworksVault",
      "entries": [
        {
          "type": "entries",
          "name": "The Founder's Test",
          "entries": [
            "The first master of the glassworks hung the panes as a test for apprentices: cross the hall carrying a full crucible without a word. The enchantment came later, after the third apprentice swore at a burn.",
            "The panes are tuned. A character who studies them for a minute can tell that each one answers a different pitch."
          ]
        }
      ],
      "images": [
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/glassworks/singing-panes-plan.webp"
          },
          "title": "Diagram 3: Hall of Singing Panes",
          "credit": "Your Cartographer",
          "width": 1100,
          "height": 850
        },
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/glassworks/singing-panes-handout.webp"
          },
          "title": "Handout: the apprentice's warning",
          "altText": "A scorched note that reads: not one word past the door."
        }
      ]
    }
  ]
}
```

---

## Common Mistakes

1. **No flag on the trap.** Without <code>hasFluff</code> or <code>hasFluffImages</code> on the <code>trap</code> entry, the site never looks for the fluff.
2. **A flag with nothing behind it.** <code>hasFluff</code> promises lore and <code>hasFluffImages</code> promises pictures. Set each only when the fluff entry has the matching <code>entries</code> or <code>images</code>.
3. **Name or source that doesn't match.** The match is on the exact <code>name</code> and <code>source</code>; a different spelling or a fluff entry under another source is never found.
4. **Rules text in the fluff.** Anything a player needs at the table belongs in the trap's own <code>entries</code>. Fluff is for history, description and art.
5. **An empty <code>images</code> array.** Give at least one image, use <code>null</code>, or leave the property out.
6. **An image link the schema rejects.** An external <code>url</code> must start with <code>http://</code> or <code>https://</code>, and can't point at the site itself or at Imgur.

---

## Schema References

- **Trap Fluff:** `5etools-utils/schema/brew/fluff-trapshazards.json` → `util.json` (`#/$defs/genericFluffArray`)
- **Image entries:** `5etools-utils/schema/brew/entry.json` (`#/$defs/entryImage`)
- **The trap itself:** [trap-conversion.md](trap-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
