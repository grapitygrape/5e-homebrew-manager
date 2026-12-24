# Reward Fluff `rewardFluff`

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
  "rewardFluff": [ ... ]
}
```

---

## What is Reward Fluff?

**Reward Fluff** holds the extended lore and images for a reward (a blessing, boon, charm or curse), kept separate from its mechanical entry so a stat block or rules block stays compact. A fluff entry is matched to its parent by **<code>name</code> + <code>source</code>**: give the fluff the same name and source as the reward it describes, then put the flavour text in <code>entries</code> and any artwork in <code>images</code>.

Only <code>name</code> and <code>source</code> are required — a fluff entry with just those and an <code>images</code> array is perfectly valid (image-only fluff).

The site looks for a fluff entry only when the reward says it has one. Set <code>hasFluff</code> on the reward when its fluff has <code>entries</code>, and <code>hasFluffImages</code> when it has <code>images</code>; with neither flag the fluff is never loaded. Both flags are listed in the [reward guide](reward-conversion.md).

Unlike most types, a reward has no inline <code>fluff</code> property, so the <code>rewardFluff</code> array is the only place its lore and images can go.

---

## Property Reference

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the reward's name exactly (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the reward's source (required).</div>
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
    <div class="prop-card-val">When the first entry is a headed block whose <code>name</code> repeats the reward's name, the site drops that heading so the title isn't shown twice. Set <code>preserveName</code> to keep it. Only <code>true</code> is accepted; leave it out otherwise.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>_copy</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Reuse another <code>rewardFluff</code> entry: <code>{ "name": "...", "source": "..." }</code> names the entry to copy, and any property set beside <code>_copy</code> replaces the copied one, and <code>"images": null</code> drops the copied images. With <code>_copy</code> present, <code>name</code> and <code>source</code> are still needed so the copy matches its own reward.</div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Must match the reward's <code>name</code> (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Must match the reward's <code>source</code> (required).</td></tr>
    <tr><td><code>preserveName</code></td><td>boolean</td><td>Keep a first heading that repeats the reward's name; always <code>true</code> when present.</td></tr>
    <tr><td><code>images</code></td><td>array | null</td><td>Image entries (<code>{type:"image", href:{...}}</code>), at least one, no duplicates. <code>null</code> explicitly means "no image".</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>The lore / descriptive text (strings and entry objects).</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit fluff from another entry of the same type, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
  </tbody>
</table>

---

## Examples

Each example is a whole file: the reward and its fluff together, so the names, sources and flags can be seen side by side. The fluff can also live in a different file from the reward, as long as both files are loaded.

### Example 1: A quote for a curse

A curse and one line of flavour. The reward sets `hasFluff` because the fluff has `entries`.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "SaltwakeOmens",
        "abbreviation": "SWO",
        "full": "Omens of the Saltwake",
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
  "reward": [
    {
      "name": "Curse of the Unpaid Ferryman",
      "source": "SaltwakeOmens",
      "page": 12,
      "type": "Curse",
      "entries": [
        "You can't willingly board a boat or ship unless you first drop a coin of any value into the water."
      ],
      "hasFluff": true
    }
  ],
  "rewardFluff": [
    {
      "name": "Curse of the Unpaid Ferryman",
      "source": "SaltwakeOmens",
      "entries": [
        {
          "type": "quote",
          "entries": [
            "He rowed me across and I laughed at the price. I have been paying it since."
          ],
          "by": "A sailor at Brinemouth"
        }
      ]
    }
  ]
}
```

### Example 2: Lore, a picture, and a second reward that shares them

A blessing with headed lore and an image, so the reward sets both flags. The charm reuses the same lore with `_copy` and has no picture of its own (`"images": null`), so it sets only `hasFluff`.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "SaltwakeOmens",
        "abbreviation": "SWO",
        "full": "Omens of the Saltwake",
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
  "reward": [
    {
      "name": "Blessing of the Tide Mother",
      "source": "SaltwakeOmens",
      "page": 14,
      "type": "Blessing",
      "entries": [
        "You can breathe water, and you have a swimming speed equal to your walking speed."
      ],
      "hasFluff": true,
      "hasFluffImages": true
    },
    {
      "name": "Charm of the Tide Mother",
      "source": "SaltwakeOmens",
      "page": 14,
      "type": "Charm",
      "entries": [
        "This charm has 3 charges. As an action, you can expend 1 charge to breathe water for 1 hour. Once all its charges have been expended, the charm vanishes from you."
      ],
      "hasFluff": true
    }
  ],
  "rewardFluff": [
    {
      "name": "Blessing of the Tide Mother",
      "source": "SaltwakeOmens",
      "entries": [
        {
          "type": "entries",
          "name": "The Shrine at Low Water",
          "entries": [
            "The Tide Mother's shrine can be reached on foot twice a month, when the spring tide draws back past the third marker stone. Those who wait there through the turn of the tide sometimes walk home changed."
          ]
        },
        {
          "type": "entries",
          "name": "Signs of Her Favor",
          "entries": [
            "The blessed leave wet footprints for a day afterward, even on dry stone."
          ]
        }
      ],
      "images": [
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/saltwake/tide-mother-shrine.webp"
          },
          "title": "The shrine at low water",
          "credit": "Your Artist",
          "width": 1000,
          "height": 700
        }
      ]
    },
    {
      "name": "Charm of the Tide Mother",
      "source": "SaltwakeOmens",
      "_copy": {
        "name": "Blessing of the Tide Mother",
        "source": "SaltwakeOmens"
      },
      "images": null
    }
  ]
}
```

---

## Common Mistakes

1. **No flag on the reward.** Without <code>hasFluff</code> or <code>hasFluffImages</code> on the <code>reward</code> entry, the site never looks for the fluff.
2. **A flag with nothing behind it.** <code>hasFluff</code> promises lore and <code>hasFluffImages</code> promises pictures. Set each only when the fluff entry has the matching <code>entries</code> or <code>images</code>.
3. **Name or source that doesn't match.** The match is on the exact <code>name</code> and <code>source</code>; a different spelling or a fluff entry under another source is never found.
4. **Rules text in the fluff.** Anything a player needs at the table belongs in the reward's own <code>entries</code>. Fluff is for history, description and art.
5. **An empty <code>images</code> array.** Give at least one image, use <code>null</code>, or leave the property out.
6. **An image link the schema rejects.** An external <code>url</code> must start with <code>http://</code> or <code>https://</code>, and can't point at the site itself or at Imgur.

---

## Schema References

- **Reward Fluff:** `5etools-utils/schema/brew/fluff-rewards.json` (`#/properties/rewardFluff/items`)
- **Image entries:** `5etools-utils/schema/brew/entry.json` (`#/$defs/entryImage`)
- **The reward itself:** [reward-conversion.md](reward-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
