# Diseases `disease`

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
  "disease": [ ... ]
}
```

---

## What is a disease?

A **disease** entry is an illness, contagion, curse-like affliction or parasite: something a creature catches, suffers from over time, and can be cured of. Diseases share the Conditions & Diseases page with `condition` and `status` entries, where each one is listed with the type "Disease". Other entries link to a disease with <code>{@disease Name|Source}</code>.

A disease has the same properties as a condition (see [condition-conversion.md](condition-conversion.md)) plus one of its own, <code>type</code>. <code>name</code>, <code>source</code> and <code>entries</code> are required.

Use `disease` when the source calls the thing a disease, plague, contagion, sickness or infection, or when it has the usual disease shape: how it is caught, an incubation period, symptoms, and a way to recover. A state with fixed rules that effects switch on and off (Dazed, Bleeding) is a `condition`.

---

## Property Reference

### Required

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The disease's name.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Source identifier — must exactly match a <code>json</code> value in <code>_meta.sources</code> (not its <code>abbreviation</code>).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The disease's text: how it spreads, its symptoms, and how it ends (strings and entry objects).</div>
  </div>
</div>

### Optional

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>type</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">
      A kind of disease, in the source's own words. It is free text; the 2024 rules use <code>"Magical Contagion"</code>. The site shows it in italics under the name, and in the list's Type column in place of "Disease". It also becomes its own option in the Type filter, and the entry is then found under that option rather than under "Disease". Leave it out for an ordinary disease.
      <pre><code class="language-json">"type": "Magical Contagion"</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>page</code>
      <span class="prop-type">integer | string</span>
    </div>
    <div class="prop-card-val">Page number in the source book. A string is allowed only when it isn't a plain number (e.g. <code>"iv"</code>).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>alias</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Other names the disease is known by, for search.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>otherSources</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Other sources that print this same disease.
      <pre><code class="language-json">"otherSources": [{ "source": "MyOtherBrew", "page": 62 }]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>referenceSources</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Sources that mention this disease without reprinting it. The source filter then also finds it under those sources.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>reprintedAs</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Newer printings that replace this one, as UIDs. <pre><code class="language-json">"reprintedAs": ["Marsh Ague|MyNewBrew"]</code></pre>
      An entry may be an object instead, with <code>uid</code> (required) plus <code>tag</code> (the tag to link through, when the reprint is another kind of entry) or <code>edition</code> (<code>"classic"</code> or <code>"one"</code>). With only a <code>uid</code>, use the bare string.
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>color</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">
      Hex colour, 3 or 6 digits, without the <code>#</code>. The schema keeps it for DM Screen display. The site's initiative tracker has its own fixed colour list and doesn't read this today, so it is safe to leave out.
      <pre><code class="language-json">"color": "6b8e23"</code></pre>
    </div>
  </div>
</div>

### Fluff

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>fluff</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">
      Lore and images written inside the entry. The site shows <code>entries</code> on the Info tab and <code>images</code> on the Images tab. This is the simple way to add fluff; no flags are needed.
      <pre><code class="language-json">"fluff": {
  "entries": ["Lore text..."],
  "images": [{ "type": "image", "href": { "type": "external", "url": "https://example.com/art.webp" } }]
}</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>hasFluff</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">Set to <code>true</code> when a matching <code>diseaseFluff</code> entry has <code>entries</code>. The site only looks up the separate fluff entry when this or <code>hasFluffImages</code> is set. See <a href="diseasefluff-conversion.md">diseasefluff-conversion.md</a>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>hasFluffImages</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">Set to <code>true</code> when a matching <code>diseaseFluff</code> entry has <code>images</code>.</div>
  </div>
</div>

### Foundry VTT

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>foundryImg</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Image path for Foundry VTT.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>foundrySystem</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Override system parameters for Foundry VTT.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>foundryFlags</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Module flag overrides for Foundry VTT.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>foundryEffects</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Active effects applied in Foundry VTT.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>foundryActivities</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Foundry activity configurations.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>foundryAdvice</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">An entry of advice shown to the person importing into Foundry VTT.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>_foundryMerge</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Merge the Foundry system/flags objects with the generated values instead of replacing them, e.g. <code>{ "system": true }</code>.</div>
  </div>
</div>

---

## Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>The disease's name (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>The disease's text (required).</td></tr>
    <tr><td><code>type</code></td><td>string</td><td>Kind of disease, free text, e.g. <code>"Magical Contagion"</code>. Replaces "Disease" in the list and filter.</td></tr>
    <tr><td><code>page</code></td><td>integer | string</td><td>Page number in the source.</td></tr>
    <tr><td><code>alias</code></td><td>array</td><td>Other names, for search.</td></tr>
    <tr><td><code>otherSources</code></td><td>array</td><td>Other sources that print this disease (<code>{source, page}</code>).</td></tr>
    <tr><td><code>referenceSources</code></td><td>array</td><td>Sources that mention this disease.</td></tr>
    <tr><td><code>reprintedAs</code></td><td>array</td><td>Newer printings that replace this one.</td></tr>
    <tr><td><code>color</code></td><td>string</td><td>Hex colour for the DM Screen, without <code>#</code>.</td></tr>
    <tr><td><code>fluff</code></td><td>object</td><td>Lore <code>entries</code> and <code>images</code> written inside the entry.</td></tr>
    <tr><td><code>hasFluff</code></td><td>boolean</td><td>A <code>diseaseFluff</code> entry with text exists.</td></tr>
    <tr><td><code>hasFluffImages</code></td><td>boolean</td><td>A <code>diseaseFluff</code> entry with images exists.</td></tr>
    <tr><td><code>foundryImg</code></td><td>string</td><td>Image path for Foundry VTT.</td></tr>
    <tr><td><code>foundrySystem</code></td><td>object</td><td>Foundry system data overrides.</td></tr>
    <tr><td><code>foundryFlags</code></td><td>object</td><td>Foundry module flags.</td></tr>
    <tr><td><code>foundryEffects</code></td><td>array</td><td>Foundry active effects.</td></tr>
    <tr><td><code>foundryActivities</code></td><td>array</td><td>Foundry activities.</td></tr>
    <tr><td><code>foundryAdvice</code></td><td>object</td><td>Advice entry for the Foundry importer.</td></tr>
    <tr><td><code>_foundryMerge</code></td><td>object</td><td>Merge rather than replace Foundry system/flags.</td></tr>
  </tbody>
</table>

The disease object is closed (`additionalProperties: false`): an unknown key is a validation error. There is no `_copy` for diseases.

---

## Writing the entries

Official diseases follow two layouts. Either is fine; keep whichever is closer to the source.

- **Prose (2014 style).** A few paragraphs: what the disease is and how it is caught, then symptoms and saving throws, then recovery.
- **Named parts (2024 style).** An opening paragraph, a `list` with `"style": "list-hang-notitle"` whose `item`s name each effect, then nested `entries` blocks such as "Fighting the Contagion" and "Spreading the Contagion".

Tag what the text refers to: <code>{@dc 13}</code> for save DCs, <code>{@dice 1d4}</code> for rolled durations, <code>{@damage 1d10}</code> for damage, <code>{@condition poisoned}</code> for conditions, <code>{@spell lesser restoration}</code> for cures.

---

## Examples

### Example 1: Minimal disease

Only the three required properties.

```json
{
  "name": "Marsh Ague",
  "source": "MySource",
  "entries": [
    "Marsh ague spreads through the bites of fen midges. A creature bitten by a swarm of them must succeed on a {@dc 11} Constitution saving throw or become infected.",
    "Symptoms appear {@dice 1d4} days later: chills, aching joints and a rattling cough. The infected creature has disadvantage on Strength checks and Strength saving throws.",
    "At the end of each long rest, the creature repeats the saving throw. After two successes, it recovers."
  ]
}
```

### Example 2: Full disease with a type, named effects and fluff

A contagion in the 2024 layout. `type` replaces "Disease" in the site's list, `alias` makes it findable by its common name, and `fluff` adds an Info tab.

```json
{
  "name": "Glasslung",
  "source": "MySource",
  "page": 112,
  "alias": ["Glazier's Cough"],
  "type": "Magical Contagion",
  "color": "7fb7c9",
  "entries": [
    "Glasslung drifts out of shattered arcane lenses as a fine, glittering dust. A creature that breathes the dust suffers the following effects {@dice 1d6} hours after infection:",
    {
      "type": "list",
      "style": "list-hang-notitle",
      "items": [
        {
          "type": "item",
          "name": "Brittle Breath",
          "entry": "The creature can hold its breath for only half the normal time, and it has disadvantage on Constitution saving throws made to maintain {@status concentration}."
        },
        {
          "type": "item",
          "name": "Chiming Cough",
          "entry": "Whenever the creature takes the {@action Dash} action, it must succeed on a {@dc 12} Constitution saving throw or take 3 ({@damage 1d6}) slashing damage and be unable to speak until the start of its next turn."
        }
      ]
    },
    {
      "type": "entries",
      "entries": [
        {
          "type": "entries",
          "name": "Fighting the Contagion",
          "entries": [
            "At the end of each long rest, an infected creature makes a {@dc 12} Constitution saving throw. After the creature succeeds on three of these saves, the contagion ends on it, and the creature is immune to Glasslung for 1 year."
          ]
        },
        {
          "type": "entries",
          "name": "Spreading the Contagion",
          "entries": [
            "When the infected creature fails the save against Chiming Cough, each creature within 5 feet of it must succeed on a {@dc 10} Constitution saving throw or also become infected."
          ]
        }
      ]
    }
  ],
  "fluff": {
    "entries": [
      "Lens grinders in the Vitrine Quarter were the first to carry glasslung home. The guild now burns its sweepings at dusk, and no apprentice works without a wet scarf over the mouth."
    ]
  }
}
```

### Example 3: Disease with separate fluff

When lore or art lives in the `diseaseFluff` array, flag it on the disease. Without the flag the site never looks for the fluff entry.

```json
{
  "disease": [
    {
      "name": "Rustblood",
      "source": "MySource",
      "page": 114,
      "hasFluff": true,
      "entries": [
        "A creature wounded by a corroded weapon must succeed on a {@dc 13} Constitution saving throw or contract rustblood. While infected, the creature regains only half the usual hit points from spending Hit Dice.",
        "The disease ends when the creature receives a {@spell lesser restoration} spell or finishes three long rests in a row without taking damage."
      ]
    }
  ],
  "diseaseFluff": [
    {
      "name": "Rustblood",
      "source": "MySource",
      "entries": [
        "Old soldiers call it the quartermaster's revenge: a sickness that comes from blades nobody bothered to oil."
      ]
    }
  ]
}
```

---

## Common Mistakes

1. **Filing a disease under `condition`.** They share a page and a schema file, but the array decides the type shown and which tag links to it (<code>{@disease …}</code>, not <code>{@condition …}</code>).
2. **Leaving the source off a link.** <code>{@disease Marsh Ague}</code> looks in the 2014 Dungeon Master's Guide. Homebrew needs <code>{@disease Marsh Ague|MySource}</code>.
3. **Setting `type` to `"Disease"`.** It is already the default label. `type` is only for a more specific kind.
4. **A `diseaseFluff` entry with no flag.** Set `hasFluff` or `hasFluffImages` on the disease, or use the inline `fluff` object instead.
5. **`#` in `color`.** The pattern allows only 3 or 6 hex digits.
6. **Adding `_copy`.** Diseases don't support it; the key is rejected.

---

## Schema References

- **Disease schema:** `5etools-utils/schema/brew/conditionsdiseases.json` — `#/$defs/disease`
- **Disease fluff:** [diseasefluff-conversion.md](diseasefluff-conversion.md)
- **Conditions and statuses:** [condition-conversion.md](condition-conversion.md), [status-conversion.md](status-conversion.md)
- **Entry types:** `5etools-utils/schema/brew/entry.json`
- **`_meta` block:** [meta.md](meta.md)
