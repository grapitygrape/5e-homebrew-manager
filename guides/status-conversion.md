# Statuses `status`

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
  "status": [ ... ]
}
```

---

## What is a status?

A **status** is a named state of a creature that the rules refer to but that isn't one of the game's conditions. The official ones are Concentration, Surprised and Bloodied. Statuses share the Conditions & Diseases page with `condition` and `disease` entries, where each one is listed with the type "Other". Other entries link to a status with <code>{@status Name|Source}</code>.

A status has exactly the same properties as a condition (see [condition-conversion.md](condition-conversion.md)). <code>name</code>, <code>source</code> and <code>entries</code> are required.

Choosing between the two:

| Array       | Use for                                                                                                    | Examples                           |
| ----------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `condition` | A state the source calls a condition, which effects impose and remove                                      | Blinded, Dazed, Prone              |
| `status`    | A state the source names and gives rules for, but doesn't call a condition                                 | Concentration, Bloodied, Surprised |
| `disease`   | An illness or contagion that is caught and recovered from ([disease-conversion.md](disease-conversion.md)) | Sewer Plague                       |

When the source says "the X condition", use `condition`. A homebrew system's own tracked states (Marked, Attuned to the Storm, Winded) are usually statuses.

---

## Property Reference

### Required

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The status's name.</div>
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
    <div class="prop-card-val">The status's rules (strings and entry objects).</div>
  </div>
</div>

### Optional

<div class="prop-cards">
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
    <div class="prop-card-val">Other names the status is known by, for search.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>otherSources</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Other sources that print this same status.
      <pre><code class="language-json">"otherSources": [{ "source": "MyOtherBrew", "page": 62 }]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>referenceSources</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Sources that mention this status without reprinting it. The source filter then also finds it under those sources.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>reprintedAs</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Newer printings that replace this one, as UIDs. <pre><code class="language-json">"reprintedAs": ["Winded|MyNewBrew"]</code></pre>
      An entry may be an object instead, with <code>uid</code> (required) plus <code>tag</code> (the tag to link through, when the reprint is another kind of entry, e.g. <code>"condition"</code>) or <code>edition</code> (<code>"classic"</code> or <code>"one"</code>). With only a <code>uid</code>, use the bare string.
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>color</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">
      Hex colour, 3 or 6 digits, without the <code>#</code>. The schema keeps it for DM Screen display. The site's initiative tracker has its own fixed colour list and doesn't read this today, so it is safe to leave out.
      <pre><code class="language-json">"color": "c0392b"</code></pre>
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
      Lore and images written inside the entry. The site shows <code>entries</code> on the Info tab and <code>images</code> on the Images tab. No flags are needed.
      <pre><code class="language-json">"fluff": {
  "entries": ["Lore text..."]
}</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>hasFluff</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">Set to <code>true</code> when a matching <code>statusFluff</code> entry has <code>entries</code>. The site only looks up the separate fluff entry when this or <code>hasFluffImages</code> is set. See <a href="statusfluff-conversion.md">statusfluff-conversion.md</a>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>hasFluffImages</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">Set to <code>true</code> when a matching <code>statusFluff</code> entry has <code>images</code>.</div>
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
    <tr><td><code>name</code></td><td>string</td><td>The status's name (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>The status's rules (required).</td></tr>
    <tr><td><code>page</code></td><td>integer | string</td><td>Page number in the source.</td></tr>
    <tr><td><code>alias</code></td><td>array</td><td>Other names, for search.</td></tr>
    <tr><td><code>otherSources</code></td><td>array</td><td>Other sources that print this status (<code>{source, page}</code>).</td></tr>
    <tr><td><code>referenceSources</code></td><td>array</td><td>Sources that mention this status.</td></tr>
    <tr><td><code>reprintedAs</code></td><td>array</td><td>Newer printings that replace this one.</td></tr>
    <tr><td><code>color</code></td><td>string</td><td>Hex colour for the DM Screen, without <code>#</code>.</td></tr>
    <tr><td><code>fluff</code></td><td>object</td><td>Lore <code>entries</code> and <code>images</code> written inside the entry.</td></tr>
    <tr><td><code>hasFluff</code></td><td>boolean</td><td>A <code>statusFluff</code> entry with text exists.</td></tr>
    <tr><td><code>hasFluffImages</code></td><td>boolean</td><td>A <code>statusFluff</code> entry with images exists.</td></tr>
    <tr><td><code>foundryImg</code></td><td>string</td><td>Image path for Foundry VTT.</td></tr>
    <tr><td><code>foundrySystem</code></td><td>object</td><td>Foundry system data overrides.</td></tr>
    <tr><td><code>foundryFlags</code></td><td>object</td><td>Foundry module flags.</td></tr>
    <tr><td><code>foundryEffects</code></td><td>array</td><td>Foundry active effects.</td></tr>
    <tr><td><code>foundryActivities</code></td><td>array</td><td>Foundry activities.</td></tr>
    <tr><td><code>foundryAdvice</code></td><td>object</td><td>Advice entry for the Foundry importer.</td></tr>
    <tr><td><code>_foundryMerge</code></td><td>object</td><td>Merge rather than replace Foundry system/flags.</td></tr>
  </tbody>
</table>

The status object is closed (`additionalProperties: false`): an unknown key is a validation error. There is no `type` property (that belongs to `disease`) and no `_copy`.

---

## Examples

### Example 1: Minimal status

Only the three required properties.

```json
{
  "name": "Winded",
  "source": "MySource",
  "entries": [
    "A creature becomes winded when it takes the {@action Dash} action on three turns in a row. While winded, it can't take the {@action Dash} action.",
    "The status ends when the creature spends a turn without moving."
  ]
}
```

### Example 2: Full status

A tracked state from a homebrew subsystem, with an alias for search, a named-parts layout and inline lore.

```json
{
  "name": "Stormbound",
  "source": "MySource",
  "page": 47,
  "alias": ["Bound to the Storm"],
  "color": "3b6ea5",
  "entries": [
    "Several features in this book make a creature stormbound. While you are stormbound, you experience the following effects.",
    {
      "type": "entries",
      "entries": [
        {
          "type": "entries",
          "name": "Charged",
          "entries": [
            "You have resistance to lightning damage, and the first melee attack that hits you each round deals 2 ({@damage 1d4}) lightning damage to the attacker."
          ]
        },
        {
          "type": "entries",
          "name": "Grounding",
          "entries": [
            "The status ends early if you are {@condition prone} at the start of your turn, or if you lose {@status concentration} on a spell."
          ]
        }
      ]
    }
  ],
  "fluff": {
    "entries": [
      "Sailors of the Thunder Coast say a stormbound hand should never be shaken. Most learn why only once."
    ]
  }
}
```

---

## Common Mistakes

1. **Using `status` for a real condition.** If the source says "the Dazed condition", it belongs in `condition`, and other entries will link to it with <code>{@condition …}</code>.
2. **Linking with the wrong tag.** A status is linked with <code>{@status Name|Source}</code>. <code>{@condition Winded|MySource}</code> won't find an entry in the `status` array.
3. **Leaving the source off a link.** <code>{@status Winded}</code> looks in the 2014 Player's Handbook. Homebrew needs <code>{@status Winded|MySource}</code>.
4. **Adding `type`.** Only `disease` has it. The site always labels a status "Other".
5. **Confusing this with `_meta.status`.** That key marks a whole file as ready or work in progress (see [meta.md](meta.md)) and has nothing to do with the `status` array.
6. **A `statusFluff` entry with no flag.** Set `hasFluff` or `hasFluffImages` on the status, or use the inline `fluff` object instead.

---

## Schema References

- **Status schema:** `5etools-utils/schema/brew/conditionsdiseases.json` — `#/$defs/status` (the same definition as `condition`)
- **Status fluff:** [statusfluff-conversion.md](statusfluff-conversion.md)
- **Conditions and diseases:** [condition-conversion.md](condition-conversion.md), [disease-conversion.md](disease-conversion.md)
- **Entry types:** `5etools-utils/schema/brew/entry.json`
- **`_meta` block:** [meta.md](meta.md)
