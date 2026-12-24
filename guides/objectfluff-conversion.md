# Object Fluff `objectFluff`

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
  "objectFluff": [ ... ]
}
```

---

## What is Object Fluff?

**Object Fluff** holds the lore and pictures for an object, kept apart from its rules entry. The site shows the text on the entry's Info tab and the pictures on its Images tab. A fluff entry is matched to its parent by **<code>name</code> + <code>source</code>**: give the fluff the same name and source as the `object` entry it describes, then put the text in <code>entries</code> and any artwork in <code>images</code>.

Only <code>name</code> and <code>source</code> are required, so a fluff entry with just those and an <code>images</code> array is valid (image-only fluff). That is how most official object fluff is written.

Two things to know before writing one:

- **The parent must point at it.** Set <code>hasFluff</code> on the object when the fluff has <code>entries</code>, and <code>hasFluffImages</code> when it has <code>images</code>. On an object each flag must be <code>true</code> when present; leave it out otherwise. Without a flag the site never looks for the fluff entry.
- **Inline fluff is simpler.** In homebrew, an `object` entry can carry the same text and pictures in its own <code>fluff</code> property — see [object-conversion.md](object-conversion.md). When it does, the site uses that and ignores this array. Use a separate `objectFluff` entry when the source file already keeps them apart, or when several entries share fluff through <code>_copy</code>.

The smallest valid entry:

```json
{
  "name": "Chain Thrower",
  "source": "MyBrew",
  "entries": [
    "Harbor crews call the chain thrower \"the mast-cutter\" and paint an eye on each one."
  ]
}
```

---

## Property Reference

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the parent object's name exactly (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the parent object's source (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The lore text: strings and entry objects, shown on the Info tab. If the first entry is a block whose <code>name</code> repeats the object's name, the site drops that heading so the title isn't shown twice.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>images</code>
      <span class="prop-type">array | null</span>
    </div>
    <div class="prop-card-val">
      Image entries, shown on the Images tab. At least one, no duplicates. Homebrew images use an external <code>href</code>; <code>title</code> is the caption and <code>credit</code> the artist.
      <pre><code class="language-json">"images": [{ "type": "image", "href": { "type": "external", "url": "https://example.com/img/picture.webp" }, "credit": "A. N. Artist" }]</code></pre>
      <code>null</code> means "no images". It is used on an entry that copies another with <code>_copy</code>, to drop the pictures it would inherit.
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>preserveName</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">When present it must be <code>true</code>. Keeps the heading of the first entry even when it repeats the object's name (see <code>entries</code>).</div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Must match the parent object's <code>name</code> (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Must match the parent object's <code>source</code> (required).</td></tr>
    <tr><td><code>preserveName</code></td><td>boolean</td><td>Keep the first entry's heading even when it repeats the parent's name; always <code>true</code> when present.</td></tr>
    <tr><td><code>images</code></td><td>array | null</td><td>Image entries (<code>{type:"image", href:{...}}</code>), at least one. <code>null</code> explicitly means "no image".</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>The lore / descriptive text (strings and entry objects).</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit fluff from another entry of the same type, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
  </tbody>
</table>

The object is closed (`additionalProperties: false`): a fluff entry takes no rules properties, only the six above.

---

## Examples

### Example 1: Image-only fluff

```json
{
  "name": "Chain Thrower",
  "source": "MyBrew",
  "images": [
    {
      "type": "image",
      "href": {
        "type": "external",
        "url": "https://example.com/img/chain-thrower.webp"
      },
      "title": "A chain thrower on the Greywater sea wall",
      "credit": "A. N. Artist"
    }
  ]
}
```

### Example 2: Text and images, with the parent that points at it

A file excerpt: the `object` entry carries both flags, and the fluff entry repeats its <code>name</code> and <code>source</code>.

```json
{
  "object": [
    {
      "name": "Chain Thrower",
      "source": "MyBrew",
      "size": [
        "L"
      ],
      "objectType": "SW",
      "ac": 15,
      "hp": 60,
      "hasFluff": true,
      "hasFluffImages": true
    }
  ],
  "objectFluff": [
    {
      "name": "Chain Thrower",
      "source": "MyBrew",
      "entries": [
        "The chain thrower was built to stop ships, not sink them. Greywater mounts a pair at each end of the harbor boom.",
        {
          "type": "entries",
          "name": "Crew",
          "entries": [
            "A crew of three is usual: one to wind, one to lay the chain in its trough, and a captain to call the shot."
          ]
        }
      ],
      "images": [
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/img/chain-thrower.webp"
          },
          "title": "A chain thrower on the Greywater sea wall",
          "credit": "A. N. Artist"
        }
      ]
    }
  ]
}
```

### Example 3: Sharing fluff with `_copy`

A second entry reuses the first one's fluff and adds a paragraph. Both are in the same file, so <code>_meta.internalCopies</code> must list `objectFluff` — see [meta.md](meta.md).

```json
{
  "objectFluff": [
    {
      "name": "Chain Thrower",
      "source": "MyBrew",
      "entries": [
        "Harbor crews call the chain thrower \"the mast-cutter\" and paint an eye on each one."
      ]
    },
    {
      "name": "Chain Thrower, Ship-Mounted",
      "source": "MyBrew",
      "_copy": {
        "name": "Chain Thrower",
        "source": "MyBrew",
        "_mod": {
          "entries": {
            "mode": "appendArr",
            "items": "Aboard ship the thrower sits on a turntable at the bow."
          }
        }
      }
    }
  ]
}
```

---

## Common Mistakes

1. **No flag on the parent.** A `objectFluff` entry is only read when the `object` entry sets <code>hasFluff</code> or <code>hasFluffImages</code>.
2. **A name that doesn't match.** The match is on <code>name</code> and <code>source</code> together; a different spelling means the fluff is never found.
3. **Both inline and separate fluff.** When the `object` entry has its own <code>fluff</code>, this array is ignored for it. Pick one.
4. **An empty <code>images</code> array.** It needs at least one image. Leave the property out instead.
5. **Rules text in fluff.** Anything a player needs at the table belongs in the `object` entry; the Info tab is easy to miss.

---

## Schema References

- **Object fluff schema:** `5etools-utils/schema/brew/fluff-objects.json` — entries are `util.json#/$defs/genericFluffArray` items.
- **Parent type:** [object-conversion.md](object-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
