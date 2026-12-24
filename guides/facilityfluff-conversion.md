# Facility Fluff `facilityFluff`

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
  "facilityFluff": [ ... ]
}
```

---

## What is Facility Fluff?

**Facility Fluff** holds the lore and pictures for a bastion facility, kept apart from its rules entry. The site shows the text on the entry's Info tab and the pictures on its Images tab. A fluff entry is matched to its parent by **<code>name</code> + <code>source</code>**: give the fluff the same name and source as the `facility` entry it describes, then put the text in <code>entries</code> and any artwork in <code>images</code>.

Only <code>name</code> and <code>source</code> are required, so a fluff entry with just those and an <code>images</code> array is valid (image-only fluff). That is how most official bastion facility fluff is written.

Two things to know before writing one:

- **The parent must point at it.** Set <code>hasFluff</code> on the facility when the fluff has <code>entries</code>, and <code>hasFluffImages</code> when it has <code>images</code>. Without a flag the site never looks for the fluff entry.
- **Inline fluff is simpler.** In homebrew, a `facility` entry can carry the same text and pictures in its own <code>fluff</code> property — see [facility-conversion.md](facility-conversion.md). When it does, the site uses that and ignores this array. Use a separate `facilityFluff` entry when the source file already keeps them apart, or when several entries share fluff through <code>_copy</code>.

The smallest valid entry:

```json
{
  "name": "Bell Foundry",
  "source": "MyBrew",
  "entries": [
    "The foundry floor is black sand, raked smooth each morning."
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
    <div class="prop-card-val">Must match the parent bastion facility's name exactly (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Must match the parent bastion facility's source (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The lore text: strings and entry objects, shown on the Info tab. If the first entry is a block whose <code>name</code> repeats the bastion facility's name, the site drops that heading so the title isn't shown twice.</div>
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
    <div class="prop-card-val">When present it must be <code>true</code>. Keeps the heading of the first entry even when it repeats the bastion facility's name (see <code>entries</code>).</div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Must match the parent bastion facility's <code>name</code> (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Must match the parent bastion facility's <code>source</code> (required).</td></tr>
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
  "name": "Bell Foundry",
  "source": "MyBrew",
  "images": [
    {
      "type": "image",
      "href": {
        "type": "external",
        "url": "https://example.com/img/bell-foundry.webp"
      },
      "title": "A pour at the Greywater foundry",
      "credit": "A. N. Artist"
    }
  ]
}
```

### Example 2: Text and images, with the parent that points at it

A file excerpt: the `facility` entry carries both flags, and the fluff entry repeats its <code>name</code> and <code>source</code>.

```json
{
  "facility": [
    {
      "name": "Bell Foundry",
      "source": "MyBrew",
      "facilityType": "special",
      "level": 9,
      "space": [
        "roomy"
      ],
      "hirelings": [
        {
          "exact": 2
        }
      ],
      "orders": [
        "craft"
      ],
      "entries": [
        "This foundry casts bells whose voices carry for miles."
      ],
      "hasFluff": true,
      "hasFluffImages": true
    }
  ],
  "facilityFluff": [
    {
      "name": "Bell Foundry",
      "source": "MyBrew",
      "entries": [
        "The founders of Greywater cast one bell for every ship lost on the bar, and hung them along the sea wall.",
        {
          "type": "entries",
          "name": "The Pit",
          "entries": [
            "Moulds are buried in a pit under the main hall. A pour is done at night, so the colour of the metal can be judged by eye."
          ]
        }
      ],
      "images": [
        {
          "type": "image",
          "href": {
            "type": "external",
            "url": "https://example.com/img/bell-foundry.webp"
          },
          "title": "A pour at the Greywater foundry",
          "credit": "A. N. Artist"
        }
      ]
    }
  ]
}
```

### Example 3: Sharing fluff with `_copy`

A second entry reuses the first one's fluff and adds a paragraph. Both are in the same file, so <code>_meta.internalCopies</code> must list `facilityFluff` — see [meta.md](meta.md).

```json
{
  "facilityFluff": [
    {
      "name": "Bell Foundry",
      "source": "MyBrew",
      "entries": [
        "The foundry floor is black sand, raked smooth each morning."
      ]
    },
    {
      "name": "Bell Foundry (Ruined)",
      "source": "MyBrew",
      "_copy": {
        "name": "Bell Foundry",
        "source": "MyBrew",
        "_mod": {
          "entries": {
            "mode": "appendArr",
            "items": "The roof fell in years ago, and the pit is full of rainwater."
          }
        }
      }
    }
  ]
}
```

---

## Common Mistakes

1. **No flag on the parent.** A `facilityFluff` entry is only read when the `facility` entry sets <code>hasFluff</code> or <code>hasFluffImages</code>.
2. **A name that doesn't match.** The match is on <code>name</code> and <code>source</code> together; a different spelling means the fluff is never found.
3. **Both inline and separate fluff.** When the `facility` entry has its own <code>fluff</code>, this array is ignored for it. Pick one.
4. **An empty <code>images</code> array.** It needs at least one image. Leave the property out instead.
5. **Rules text in fluff.** Anything a player needs at the table belongs in the `facility` entry; the Info tab is easy to miss.

---

## Schema References

- **Bastion facility fluff schema:** `5etools-utils/schema/brew/fluff-bastions.json` — entries are `util.json#/$defs/genericFluffArray` items.
- **Parent type:** [facility-conversion.md](facility-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
