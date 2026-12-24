# Vehicle Fluff `vehicleFluff`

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
  "vehicleFluff": [ ... ]
}
```

---

## What is Vehicle Fluff?

**Vehicle Fluff** holds the extended lore and images for a vehicle, kept separate from its mechanical entry so a stat block or rules block stays compact. A fluff entry is matched to its parent by **<code>name</code> + <code>source</code>**: give the fluff the same name and source as the vehicle it describes, then put the flavour text in <code>entries</code> and any artwork in <code>images</code>.

Only <code>name</code> and <code>source</code> are required — a fluff entry with just those and an <code>images</code> array is perfectly valid (image-only fluff).

The site looks for a fluff entry only when the vehicle says it has one. Set <code>hasFluff</code> on the vehicle when its fluff has <code>entries</code>, and <code>hasFluffImages</code> when it has <code>images</code>; with neither flag the fluff is never loaded. Both flags are listed in the [vehicle guide](vehicle-conversion.md).

Short lore can instead go inline on the vehicle itself, in its <code>fluff</code> property (<code>{ "entries": [...], "images": [...] }</code>); then no <code>vehicleFluff</code> entry or flag is needed. Use the separate array for anything longer than a paragraph or two.

---

## Property Reference

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the vehicle's name exactly (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the vehicle's source (required).</div>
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
    <div class="prop-card-val">When the first entry is a headed block whose <code>name</code> repeats the vehicle's name, the site drops that heading so the title isn't shown twice. Set <code>preserveName</code> to keep it. Only <code>true</code> is accepted; leave it out otherwise.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>_copy</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Reuse another <code>vehicleFluff</code> entry: <code>{ "name": "...", "source": "..." }</code> names the entry to copy, and any property set beside <code>_copy</code> replaces the copied one, and <code>"images": null</code> drops the copied images. With <code>_copy</code> present, <code>name</code> and <code>source</code> are still needed so the copy matches its own vehicle.</div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Must match the vehicle's <code>name</code> (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Must match the vehicle's <code>source</code> (required).</td></tr>
    <tr><td><code>preserveName</code></td><td>boolean</td><td>Keep a first heading that repeats the vehicle's name; always <code>true</code> when present.</td></tr>
    <tr><td><code>images</code></td><td>array | null</td><td>Image entries (<code>{type:"image", href:{...}}</code>), at least one, no duplicates. <code>null</code> explicitly means "no image".</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>The lore / descriptive text (strings and entry objects).</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit fluff from another entry of the same type, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
  </tbody>
</table>

---

## Examples

Each example is a whole file: the vehicle and its fluff together, so the names, sources and flags can be seen side by side. The fluff can also live in a different file from the vehicle, as long as both files are loaded.

### Example 1: A description for one vehicle

A simple object vehicle and a paragraph about it. The vehicle sets `hasFluff` because the fluff has `entries`.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "HollowpineHaulers",
        "abbreviation": "HPH",
        "full": "Hollowpine Haulers",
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
  "vehicle": [
    {
      "name": "Log Sledge",
      "source": "HollowpineHaulers",
      "page": 2,
      "vehicleType": "OBJECT",
      "size": [
        "L"
      ],
      "terrain": [
        "land"
      ],
      "capCargo": 1,
      "entries": [
        "A log sledge is drawn by two draft animals and moves at their speed. It can't be drawn over bare rock."
      ],
      "hasFluff": true
    }
  ],
  "vehicleFluff": [
    {
      "name": "Log Sledge",
      "source": "HollowpineHaulers",
      "entries": [
        "Every hauling crew in the Hollowpine builds its own sledge and burns it at the end of the season. A sledge that lasts two winters is considered bad luck."
      ]
    }
  ]
}
```

### Example 2: A full write-up with deck plans

A vehicle with headed lore and two images, one of them a deck plan. The vehicle sets both flags. The second vehicle reuses the same fluff with `_copy`.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "HollowpineHaulers",
        "abbreviation": "HPH",
        "full": "Hollowpine Haulers",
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
  "vehicle": [
    {
      "name": "River Drogher",
      "source": "HollowpineHaulers",
      "page": 6,
      "vehicleType": "OBJECT",
      "size": [
        "G"
      ],
      "dimensions": [
        "60 ft.",
        "18 ft."
      ],
      "terrain": [
        "sea"
      ],
      "capCargo": 20,
      "speed": {
        "swim": 20
      },
      "entries": [
        "A drogher drifts with the current and is steered with two long sweeps. It needs a crew of four to steer, and it can't travel upstream without being towed."
      ],
      "hasFluff": true,
      "hasFluffImages": true
    },
    {
      "name": "River Drogher, Armored",
      "source": "HollowpineHaulers",
      "page": 7,
      "vehicleType": "OBJECT",
      "size": [
        "G"
      ],
      "dimensions": [
        "60 ft.",
        "18 ft."
      ],
      "terrain": [
        "sea"
      ],
      "capCargo": 12,
      "speed": {
        "swim": 15
      },
      "entries": [
        "This drogher has timber walls along both sides. Creatures on deck have half cover against attacks from outside the vessel."
      ],
      "hasFluff": true,
      "hasFluffImages": true
    }
  ],
  "vehicleFluff": [
    {
      "name": "River Drogher",
      "source": "HollowpineHaulers",
      "entries": [
        {
          "type": "entries",
          "name": "Built to Be Sold",
          "entries": [
            "A drogher is a raft with ambitions. It is built upriver from the timber it is meant to deliver, floated down with a deck cargo of bark and resin, and broken up for lumber at the river mouth."
          ]
        },
        {
          "type": "entries",
          "name": "Life Aboard",
          "entries": [
            "The crew sleeps in a lean-to at the stern. The cookfire sits on a bed of river clay amidships, and keeping it lit through the rapids is the youngest hand's job.",
            {
              "type": "list",
              "items": [
                "The steersman is paid double and blamed for everything.",
                "A drogher is never named. Naming one invites it to stay whole."
              ]
            }
          ]
        }
      ],
      "images": [
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/hollowpine/river-drogher.webp"
          },
          "title": "A drogher below the Sawtooth Rapids",
          "credit": "Your Artist",
          "width": 1400,
          "height": 900
        },
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/hollowpine/river-drogher-deck.webp"
          },
          "title": "Deck plan",
          "credit": "Your Cartographer",
          "altText": "A top-down plan of a long raft with a lean-to at the stern."
        }
      ]
    },
    {
      "name": "River Drogher, Armored",
      "source": "HollowpineHaulers",
      "_copy": {
        "name": "River Drogher",
        "source": "HollowpineHaulers"
      }
    }
  ]
}
```

---

## Common Mistakes

1. **No flag on the vehicle.** Without <code>hasFluff</code> or <code>hasFluffImages</code> on the <code>vehicle</code> entry, the site never looks for the fluff.
2. **A flag with nothing behind it.** <code>hasFluff</code> promises lore and <code>hasFluffImages</code> promises pictures. Set each only when the fluff entry has the matching <code>entries</code> or <code>images</code>.
3. **Name or source that doesn't match.** The match is on the exact <code>name</code> and <code>source</code>; a different spelling or a fluff entry under another source is never found.
4. **Rules text in the fluff.** Anything a player needs at the table belongs in the vehicle's own <code>entries</code>. Fluff is for history, description and art.
5. **An empty <code>images</code> array.** Give at least one image, use <code>null</code>, or leave the property out.
6. **An image link the schema rejects.** An external <code>url</code> must start with <code>http://</code> or <code>https://</code>, and can't point at the site itself or at Imgur.

---

## Schema References

- **Vehicle Fluff:** `5etools-utils/schema/brew/fluff-vehicles.json` → `util.json` (`#/$defs/genericFluffArray`)
- **Image entries:** `5etools-utils/schema/brew/entry.json` (`#/$defs/entryImage`)
- **The vehicle itself:** [vehicle-conversion.md](vehicle-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
