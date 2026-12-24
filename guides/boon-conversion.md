# Supernatural Boons `boon`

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
  "boon": [ ... ]
}
```

---

## What is a boon?

A **boon** entry is a gift a dark patron (a demon lord, an elder evil) hands to its followers: an ability score adjustment, a few favoured spells, and one or more special traits a DM can add to an NPC's stat block. The site lists boons on its "Cults & Supernatural Boons" page, beside the `cult` entries from the same schema. `name`, `source`, `type`, and `entries` are required.

The name is easy to confuse with two other things:

- An **epic boon** or any other gift a player character earns is a `reward` with `"type": "Boon"` (or a feat, in the 2024 rules) — see [reward-conversion.md](reward-conversion.md). This type is for patron gifts to NPCs.
- A **cult** describes the organisation as well as the gift: goals, typical members, spells — see [cult-conversion.md](cult-conversion.md). Write a boon when the source gives only the gift.

The smallest valid entry:

```json
{
  "name": "Boon of the Hollow Bell",
  "source": "MyBrew",
  "type": "Elder Evil",
  "entries": [
    "This creature is immune to thunder damage and can't be {@condition deafened}."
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
    <div class="prop-card-val">The boon's display name. Official ones follow the pattern <code>"Demonic Boon of &lt;Patron&gt;"</code>.</div>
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
      <code>type</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">
      The family of patron that grants the boon. Required on a boon (it is optional on a cult). The only official value is <span class="schema-enum" data-enum="boonTypes"><code>"Demonic"</code></span>; any string validates. The site's Type filter shows it as "Boon, Demonic", and its Subtype filter as "Demonic", so write it capitalised and give every boon of the same family the same string.
      <pre><code class="language-json">"type": "Demonic"</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      A sentence or two on the patron and who receives which trait, then one named block per trait. Items must be unique. The site prints these after the Ability Score Adjustment / Signature Spells lines.
      <pre><code class="language-json">"entries": ["The Bell grants its listeners the Hollow Voice trait.", { "type": "entries", "name": "Hollow Voice", "entries": ["This creature can cast {@spell thunderwave} at will."] }]</code></pre>
    </div>
  </div>
</div>

### Optional

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>abilityEntry</code>
      <span class="prop-type">entry</span>
    </div>
    <div class="prop-card-val">
      The ability score change the boon allows, printed as "Ability Score Adjustment:". A single entry, normally a short phrase rather than a sentence. It is text for the DM, not a structured bonus: nothing is calculated from it.
      <pre><code class="language-json">"abilityEntry": "Up to a +4 bonus to Strength, Wisdom, or both"</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>signatureSpells</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">
      Spells the patron's followers favour, printed as "Signature Spells:". An object with one <code>entry</code>: normally a string listing each spell as a <code>{@spell}</code> tag followed by its level in brackets, lowest level first.
      <pre><code class="language-json">"signatureSpells": { "entry": "{@spell Hunter's mark} (1st level), {@spell beast sense} (2nd level), {@spell slow} (3rd level)" }</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>page</code>
      <span class="prop-type">integer</span>
    </div>
    <div class="prop-card-val">Page number in the source.</div>
  </div>
</div>

---

## Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Boon name (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>type</code></td><td>string</td><td>Family of patron (required), e.g. <code>"Demonic"</code>; open-ended in homebrew.</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>Description and traits (required). Items must be unique.</td></tr>
    <tr><td><code>abilityEntry</code></td><td>entry</td><td>Ability score change, as a single entry — printed as "Ability Score Adjustment:".</td></tr>
    <tr><td><code>signatureSpells</code></td><td>object</td><td><code>{ "entry": … }</code> — printed as "Signature Spells:".</td></tr>
    <tr><td><code>page</code></td><td>integer</td><td>Page number in the source.</td></tr>
    <tr><td><code>otherSources</code></td><td>array</td><td>Other books in which the boon is also printed, as <code>{ "source": "…", "page": 1 }</code> objects.</td></tr>
    <tr><td><code>referenceSources</code></td><td>array</td><td>Other books which reference the boon, as source strings.</td></tr>
    <tr><td><code>reprintedAs</code></td><td>array</td><td>Newer printing(s) that supersede this entry. Each element is either a UID string (<code>"name|source"</code>) or an object with <code>uid</code> (required) plus <code>tag</code> and/or <code>edition</code> (<code>"classic"</code> / <code>"one"</code>).</td></tr>
    <tr><td><code>foundrySystem</code></td><td>object</td><td>Foundry VTT integration field.</td></tr>
    <tr><td><code>foundryActivities</code></td><td>array</td><td>Foundry VTT integration field.</td></tr>
    <tr><td><code>foundryFlags</code></td><td>object</td><td>Foundry VTT integration field.</td></tr>
    <tr><td><code>foundryEffects</code></td><td>array</td><td>Foundry VTT integration field.</td></tr>
    <tr><td><code>foundryImg</code></td><td>string</td><td>Foundry icon path.</td></tr>
    <tr><td><code>foundryAdvice</code></td><td>object</td><td>Advice entry rendered for the Foundry importer.</td></tr>
    <tr><td><code>_foundryMerge</code></td><td>object</td><td>Foundry merge directive.</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit from another boon, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
  </tbody>
</table>

The object is closed (`additionalProperties: false`) — an unrecognised key is a validation error. A boon has no `goal`, `cultists` or `legacy` (those are cult properties), and no fluff.

---

## Examples

### Example 1: Boon with one trait

```json
{
  "name": "Boon of the Hollow Bell",
  "source": "MyBrew",
  "page": 58,
  "type": "Elder Evil",
  "entries": [
    "Those who sleep under a cracked bell sometimes wake changed. The Bell grants them the Hollow Voice trait.",
    {
      "type": "entries",
      "name": "Hollow Voice",
      "entries": [
        "This creature is immune to thunder damage. As an action, it can speak one word that every creature within 300 feet of it hears as if whispered in its ear."
      ]
    }
  ]
}
```

### Example 2: Full boon

```json
{
  "name": "Demonic Boon of the Brine Mother",
  "source": "MyBrew",
  "page": 59,
  "type": "Demonic",
  "abilityEntry": "Up to a +4 bonus to Constitution, and up to a -2 penalty to Charisma",
  "signatureSpells": {
    "entry": "{@spell Fog cloud} (1st level), {@spell misty step} (2nd level), {@spell water breathing} (3rd level)"
  },
  "entries": [
    "The Brine Mother gives her gifts to those who have nearly drowned and were not grateful to be saved. Her rank-and-file followers gain the Salt in the Blood trait, and those who lead them also gain Undertow.",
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

1. **Using `boon` for a player reward.** Epic boons, blessings and charms are `reward` entries. A `boon` is a patron's gift to NPC followers.
2. **Omitting `type`.** It is required on a boon, though optional on a cult.
3. **`signatureSpells` as a bare string or array.** It is an object: `{ "entry": "…" }`.
4. **Expecting `abilityEntry` to change scores.** It is printed, never calculated. Say what the DM may adjust.
5. **Writing the labels into the text.** "Ability Score Adjustment:" and "Signature Spells:" are printed by the site.
6. **Duplicate items in `entries`.** The array is `uniqueItems` — two identical strings fail validation.

---

## Schema References

- **Boon schema:** `5etools-utils/schema/brew/cultsboons.json` (v1.4.0) — `#/$defs/boon`.
- **Cults, from the same schema:** [cult-conversion.md](cult-conversion.md)
- **Rewards (player-facing boons):** [reward-conversion.md](reward-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
