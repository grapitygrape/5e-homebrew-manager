# Cults `cult`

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
  "cult": [ ... ]
}
```

---

## What is a cult?

A **cult** entry describes a group of NPCs devoted to one patron (an archdevil, a demon lord, an elder evil) and what that patron gives them: who joins, what they want, the spells their casters favour, and the special traits their members gain. It is a tool for the DM to dress up NPC stat blocks, not something a player chooses. The site lists cults on its "Cults & Supernatural Boons" page, beside the `boon` entries from the same schema. `name`, `source`, and `entries` are required.

Cult or boon?

- Write a **cult** when the source describes the organisation: its goals, its typical members, its spells.
- Write a **boon** when the source describes only the gift a patron hands out, with no organisation around it — see [boon-conversion.md](boon-conversion.md).
- A god with worshipers, domains and a holy symbol is a `deity` — see [deity-conversion.md](deity-conversion.md).

The smallest valid entry:

```json
{
  "name": "Cult of the Hollow Bell",
  "source": "MyBrew",
  "entries": [
    "The cult gathers wherever a bell has cracked, believing the silence afterward is a voice."
  ]
}
```

---

## Property Reference

### Required

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The cult's display name, e.g. <code>"Cult of the Hollow Bell"</code>.</div>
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
    <div class="prop-card-val">
      The cult's description, then one named block for each trait its members gain. The site prints these after the Goals / Typical Cultists / Signature Spells lines.
      <pre><code class="language-json">"entries": ["The cult gathers wherever a bell has cracked.", { "type": "entries", "name": "Deafening Devotion", "entries": ["This creature has advantage on saving throws against being {@condition deafened}."] }]</code></pre>
    </div>
  </div>
</div>

### The summary lines

Each of these is an object with a single <code>entry</code> string. The site prints them as a short labelled list above the description. All three are optional; leave out the ones the source doesn't give.

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>goal</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">
      What the cult wants, printed as "Goals:". Written as a phrase, not a sentence.
      <pre><code class="language-json">"goal": { "entry": "Silence, in every town that has ever rung an alarm" }</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>cultists</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">
      Who joins, printed as "Typical Cultists:". Tags are allowed in the string.
      <pre><code class="language-json">"cultists": { "entry": "Bell-ringers, night watchmen, and {@creature cult fanatic||cult fanatics}" }</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>signatureSpells</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">
      Spells the cult's casters favour, printed as "Signature Spells:". One string listing each spell as a <code>{@spell}</code> tag followed by its level in brackets, lowest level first.
      <pre><code class="language-json">"signatureSpells": { "entry": "{@spell Thunderclap|XGE} (cantrip), {@spell silence} (2nd level), {@spell hypnotic pattern} (3rd level)" }</code></pre>
      On a cult <code>entry</code> must be a plain string. (A boon's <code>signatureSpells.entry</code> may be any entry.)
    </div>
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
      The family of patron the cult serves, used by the page's "Subtype" filter. The official ones are <span class="schema-enum" data-enum="cultTypes"><code>"Demonic"</code>, <code>"Diabolical"</code>, <code>"Elder Evil"</code>, <code>"Elemental"</code></span>. Any string validates; use one of your own when none fits, and give every cult of the same family the same string.
      <pre><code class="language-json">"type": "Elder Evil"</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>page</code>
      <span class="prop-type">integer</span>
    </div>
    <div class="prop-card-val">Page number in the source.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>legacy</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">When present it must be <code>true</code>. Marks pre-errata/legacy content.</div>
  </div>
</div>

---

## Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Cult name (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>Description and member traits (required).</td></tr>
    <tr><td><code>type</code></td><td>string</td><td>Family of patron, e.g. <code>"Demonic"</code>; open-ended in homebrew.</td></tr>
    <tr><td><code>goal</code></td><td>object</td><td><code>{ "entry": "…" }</code> — printed as "Goals:".</td></tr>
    <tr><td><code>cultists</code></td><td>object</td><td><code>{ "entry": "…" }</code> — printed as "Typical Cultists:".</td></tr>
    <tr><td><code>signatureSpells</code></td><td>object</td><td><code>{ "entry": "…" }</code> — printed as "Signature Spells:".</td></tr>
    <tr><td><code>page</code></td><td>integer</td><td>Page number in the source.</td></tr>
    <tr><td><code>otherSources</code></td><td>array</td><td>Other books in which the cult is also printed, as <code>{ "source": "…", "page": 1 }</code> objects.</td></tr>
    <tr><td><code>referenceSources</code></td><td>array</td><td>Other books which reference the cult, as source strings.</td></tr>
    <tr><td><code>reprintedAs</code></td><td>array</td><td>Newer printing(s) that supersede this entry. Each element is either a UID string (<code>"name|source"</code>) or an object with <code>uid</code> (required) plus <code>tag</code> and/or <code>edition</code> (<code>"classic"</code> / <code>"one"</code>).</td></tr>
    <tr><td><code>legacy</code></td><td>boolean</td><td>Marks pre-errata/legacy content.</td></tr>
    <tr><td><code>foundrySystem</code></td><td>object</td><td>Foundry VTT integration field.</td></tr>
    <tr><td><code>foundryActivities</code></td><td>array</td><td>Foundry VTT integration field.</td></tr>
    <tr><td><code>foundryFlags</code></td><td>object</td><td>Foundry VTT integration field.</td></tr>
    <tr><td><code>foundryEffects</code></td><td>array</td><td>Foundry VTT integration field.</td></tr>
    <tr><td><code>foundryImg</code></td><td>string</td><td>Foundry icon path.</td></tr>
    <tr><td><code>foundryAdvice</code></td><td>object</td><td>Advice entry rendered for the Foundry importer.</td></tr>
    <tr><td><code>_foundryMerge</code></td><td>object</td><td>Foundry merge directive.</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit from another cult, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
  </tbody>
</table>

The object is closed (`additionalProperties: false`) — an unrecognised key is a validation error. A cult has no fluff properties and no fluff array; lore goes in `entries`.

---

## Examples

### Example 1: Cult with a single trait

```json
{
  "name": "Cult of the Hollow Bell",
  "source": "MyBrew",
  "page": 52,
  "type": "Elder Evil",
  "entries": [
    "The cult gathers wherever a bell has cracked, believing the silence afterward is a voice. Its leaders gain the Deafening Devotion trait.",
    {
      "type": "entries",
      "name": "Deafening Devotion",
      "entries": [
        "This creature is immune to thunder damage and has advantage on saving throws against being {@condition deafened}."
      ]
    }
  ]
}
```

### Example 2: Full cult

```json
{
  "name": "Cult of the Brine Mother",
  "source": "MyBrew",
  "page": 54,
  "type": "Abyssal Tide",
  "goal": {
    "entry": "The drowning of every harbor, so that the sea can take back what was built on it"
  },
  "cultists": {
    "entry": "Wreckers, ruined fishers, and {@creature sahuagin} who have turned from their own priests"
  },
  "signatureSpells": {
    "entry": "{@spell Shape water|XGE} (cantrip), {@spell fog cloud} (1st level), {@spell misty step} (2nd level), {@spell tidal wave|XGE} (3rd level)"
  },
  "entries": [
    "The Brine Mother promises her followers that the sea forgets nothing and forgives no one. Her cults form in ports that have lost a fleet, and they work slowly: a harbor chain left to rust, a lighthouse keeper paid to sleep.",
    "Rank-and-file members gain the Salt in the Blood trait. A cult's leader also gains Undertow.",
    {
      "type": "entries",
      "name": "Salt in the Blood",
      "entries": [
        "This creature can breathe air and water, and it has a swimming speed equal to its walking speed."
      ]
    },
    {
      "type": "entries",
      "name": "Undertow (Recharges after a Short or Long Rest)",
      "entries": [
        "As a bonus action, this creature chooses one creature it can see within 30 feet of it that is standing in water. The target must succeed on a DC 13 Strength saving throw or be pulled up to 20 feet toward this creature and knocked {@condition prone}."
      ]
    }
  ]
}
```

---

## Common Mistakes

1. **A summary line as a bare string.** `"goal": "Silence"` fails. Each of `goal`, `cultists` and `signatureSpells` is an object: `{ "entry": "Silence" }`.
2. **An array or entry object in `entry`.** On a cult the three `entry` values are plain strings. A list of spells is one comma-separated string.
3. **Writing "Goals:" into the text.** The site prints the labels. Text that begins "Goals: …" shows them twice.
4. **Signature spells as plain names.** Tag them (`{@spell silence}`) so they link, and add the source for anything outside the core rulebook (`{@spell tidal wave|XGE}`).
5. **A different `type` for each cult.** `type` groups cults under one filter value. `"Demonic"` for every demon cult, not `"Cult of Orcus"`.
6. **Adding `fluff` or `abilityEntry`.** Neither is allowed on a cult. `abilityEntry` belongs to `boon`.

---

## Schema References

- **Cult schema:** `5etools-utils/schema/brew/cultsboons.json` (v1.4.0) — `#/$defs/cult`.
- **Boons, from the same schema:** [boon-conversion.md](boon-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
