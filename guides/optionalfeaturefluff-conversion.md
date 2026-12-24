# Optional Feature Fluff `optionalfeatureFluff`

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
  "optionalfeatureFluff": [ ... ]
}
```

---

## What is Optional Feature Fluff?

**Optional Feature Fluff** holds the extended lore and images for an optional feature (an invocation, fighting style, maneuver, infusion and so on), kept separate from its mechanical entry so a stat block or rules block stays compact. A fluff entry is matched to its parent by **<code>name</code> + <code>source</code>**: give the fluff the same name and source as the optional feature it describes, then put the flavour text in <code>entries</code> and any artwork in <code>images</code>.

Only <code>name</code> and <code>source</code> are required — a fluff entry with just those and an <code>images</code> array is perfectly valid (image-only fluff).

The site looks for a fluff entry only when the optional feature says it has one. Set <code>hasFluff</code> on the optional feature when its fluff has <code>entries</code>, and <code>hasFluffImages</code> when it has <code>images</code>; with neither flag the fluff is never loaded. Both flags are listed in the [optional feature guide](optionalfeature-conversion.md).

Short lore can instead go inline on the optional feature itself, in its <code>fluff</code> property (<code>{ "entries": [...], "images": [...] }</code>); then no <code>optionalfeatureFluff</code> entry or flag is needed. Use the separate array for anything longer than a paragraph or two.

---

## Property Reference

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the optional feature's name exactly (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the optional feature's source (required).</div>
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
    <div class="prop-card-val">When the first entry is a headed block whose <code>name</code> repeats the optional feature's name, the site drops that heading so the title isn't shown twice. Set <code>preserveName</code> to keep it. Only <code>true</code> is accepted; leave it out otherwise.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>_copy</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Reuse another <code>optionalfeatureFluff</code> entry: <code>{ "name": "...", "source": "..." }</code> names the entry to copy, and any property set beside <code>_copy</code> replaces the copied one, and <code>"images": null</code> drops the copied images. With <code>_copy</code> present, <code>name</code> and <code>source</code> are still needed so the copy matches its own optional feature.</div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Must match the optional feature's <code>name</code> (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Must match the optional feature's <code>source</code> (required).</td></tr>
    <tr><td><code>preserveName</code></td><td>boolean</td><td>Keep a first heading that repeats the optional feature's name; always <code>true</code> when present.</td></tr>
    <tr><td><code>images</code></td><td>array | null</td><td>Image entries (<code>{type:"image", href:{...}}</code>), at least one, no duplicates. <code>null</code> explicitly means "no image".</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>The lore / descriptive text (strings and entry objects).</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit fluff from another entry of the same type, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
  </tbody>
</table>

---

## Examples

Each example is a whole file: the optional feature and its fluff together, so the names, sources and flags can be seen side by side. The fluff can also live in a different file from the optional feature, as long as both files are loaded.

### Example 1: Lore for one feature

A fighting style and a short note on where it comes from. The feature sets `hasFluff` because the fluff has `entries`.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "CinderRoadDuelists",
        "abbreviation": "CRD",
        "full": "Duelists of the Cinder Road",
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
  "optionalfeature": [
    {
      "name": "Ashfoot Stance",
      "source": "CinderRoadDuelists",
      "page": 4,
      "featureType": [
        "FS:F"
      ],
      "entries": [
        "While you are wielding no shield and you move at least 10 feet on your turn, you gain a +1 bonus to AC until the start of your next turn."
      ],
      "hasFluff": true
    }
  ],
  "optionalfeatureFluff": [
    {
      "name": "Ashfoot Stance",
      "source": "CinderRoadDuelists",
      "entries": [
        "Couriers on the Cinder Road learned to fight while walking, because stopping on the hot stone meant losing a boot. The stance they worked out is still taught in the road wardens' yard at Kettle Gate."
      ]
    }
  ]
}
```

### Example 2: Headed lore, a quote and a picture

An invocation with longer lore under headings, a quote and one image. The feature sets both flags. The second fluff entry reuses the first with `_copy` and swaps in its own picture.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "CinderRoadDuelists",
        "abbreviation": "CRD",
        "full": "Duelists of the Cinder Road",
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
  "optionalfeature": [
    {
      "name": "Lantern of the Drowned Bell",
      "source": "CinderRoadDuelists",
      "page": 9,
      "featureType": [
        "EI"
      ],
      "entries": [
        "You can see normally in darkness, both magical and nonmagical, to a distance of 30 feet while you are underwater."
      ],
      "hasFluff": true,
      "hasFluffImages": true
    },
    {
      "name": "Lantern of the Drowned Bell, Greater",
      "source": "CinderRoadDuelists",
      "page": 9,
      "featureType": [
        "EI"
      ],
      "entries": [
        "You can see normally in darkness, both magical and nonmagical, to a distance of 120 feet while you are underwater."
      ],
      "hasFluff": true,
      "hasFluffImages": true
    }
  ],
  "optionalfeatureFluff": [
    {
      "name": "Lantern of the Drowned Bell",
      "source": "CinderRoadDuelists",
      "entries": [
        {
          "type": "entries",
          "name": "The Bell at Sallow Reach",
          "entries": [
            "The bell of Sallow Reach went into the harbor with its tower. Divers say it still rings on the turn of the tide, and that the sound carries a light with it.",
            {
              "type": "quote",
              "entries": [
                "I did not see the wreck. I heard it, and then I could see everything."
              ],
              "by": "Ondra Vell, salvage diver"
            }
          ]
        },
        {
          "type": "entries",
          "name": "Taking the Pact",
          "entries": [
            "A warlock who takes this invocation is usually asked for one thing in return: something of theirs, dropped into deep water and never looked for again."
          ]
        }
      ],
      "images": [
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/cinder-road/drowned-bell.webp"
          },
          "title": "The bell under Sallow Reach",
          "credit": "Your Artist",
          "altText": "A cracked bronze bell on the sea floor, lit from inside.",
          "width": 1200,
          "height": 800
        }
      ]
    },
    {
      "name": "Lantern of the Drowned Bell, Greater",
      "source": "CinderRoadDuelists",
      "_copy": {
        "name": "Lantern of the Drowned Bell",
        "source": "CinderRoadDuelists"
      },
      "images": [
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/cinder-road/drowned-bell-greater.webp"
          }
        }
      ]
    }
  ]
}
```

---

## Common Mistakes

1. **No flag on the optional feature.** Without <code>hasFluff</code> or <code>hasFluffImages</code> on the <code>optionalfeature</code> entry, the site never looks for the fluff.
2. **A flag with nothing behind it.** <code>hasFluff</code> promises lore and <code>hasFluffImages</code> promises pictures. Set each only when the fluff entry has the matching <code>entries</code> or <code>images</code>.
3. **Name or source that doesn't match.** The match is on the exact <code>name</code> and <code>source</code>; a different spelling or a fluff entry under another source is never found.
4. **Rules text in the fluff.** Anything a player needs at the table belongs in the optional feature's own <code>entries</code>. Fluff is for history, description and art.
5. **An empty <code>images</code> array.** Give at least one image, use <code>null</code>, or leave the property out.
6. **An image link the schema rejects.** An external <code>url</code> must start with <code>http://</code> or <code>https://</code>, and can't point at the site itself or at Imgur.

---

## Schema References

- **Optional Feature Fluff:** `5etools-utils/schema/brew/fluff-optionalfeatures.json` → `util.json` (`#/$defs/genericFluffArray`)
- **Image entries:** `5etools-utils/schema/brew/entry.json` (`#/$defs/entryImage`)
- **The optional feature itself:** [optionalfeature-conversion.md](optionalfeature-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
