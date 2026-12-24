# Legendary Groups `legendaryGroup`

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
  "legendaryGroup": [ ... ]
}
```

---

## What is a legendary group?

A **legendary group** holds the shared _out-of-stat-block_ material a legendary creature uses: its **lair actions**, **regional effects**, and (for mythic monsters) its **mythic encounter** text. A `monster` links to one via its `legendaryGroup` field (matched on name + source), so several related creatures can reference the same lair/regional block without repeating it.

Only `name` and `source` are required. Each of the effect fields is an array of standard entry objects/strings (the same `entries` format used elsewhere, with `{@…}` inline tags).

---

## Property Reference

### Required

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The group's name — a <code>monster</code>'s <code>legendaryGroup.name</code> must match this.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Source identifier — must exactly match a <code>json</code> value in <code>_meta.sources</code> (not its <code>abbreviation</code>).</div>
  </div>
</div>

### Content

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>lairActions</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Entry objects describing the creature's lair actions (usually a <code>list</code> of options plus intro text).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>regionalEffects</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Entry objects describing effects on the region around the lair.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>mythicEncounter</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Entry objects for the creature's mythic-encounter feature, if it has one.</div>
  </div>
</div>

---

## Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Group name (required); link target for a monster's <code>legendaryGroup</code>.</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>page</code></td><td>integer</td><td>Page number in the source.</td></tr>
    <tr><td><code>additionalSources</code></td><td>array</td><td>Additional sources the group appears in.</td></tr>
    <tr><td><code>lairActions</code></td><td>array</td><td>Lair-action entries.</td></tr>
    <tr><td><code>regionalEffects</code></td><td>array</td><td>Regional-effect entries.</td></tr>
    <tr><td><code>mythicEncounter</code></td><td>array</td><td>Mythic-encounter entries.</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit from another legendary group, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
    <tr><td><code>_versions</code></td><td>array</td><td>Generates multiple legendary-group variants from a single template. Rarely used in homebrew; see the source schema for the full spec.</td></tr>
  </tbody>
</table>

---

## Examples

### Example 1: Lair actions only

The smallest useful group: an intro line and a `list` of options. The creature points at it with `"legendaryGroup": { "name": "Marsh Queen", "source": "MyHomebrew" }`.

```json
{
  "name": "Marsh Queen",
  "source": "MyHomebrew",
  "lairActions": [
    "On initiative count 20 (losing initiative ties), the marsh queen takes a lair action to cause one of the following effects. She can't use the same effect two rounds in a row:",
    {
      "type": "list",
      "items": [
        "Reeds whip at one creature the marsh queen can see within 60 feet of her. The target must succeed on a {@dc 15} Strength saving throw or be {@condition restrained} until initiative count 20 on the next round.",
        "Fog rises in a 20-foot-radius sphere centered on a point within 120 feet of the marsh queen. The area is heavily obscured until initiative count 20 on the next round."
      ]
    }
  ]
}
```

### Example 2: Lair actions, regional effects and a mythic encounter

All three sections. Each is an array of entries, and the closing line of the regional effects is a plain string after the list.

```json
{
  "name": "The Drowned Regent",
  "source": "MyHomebrew",
  "page": 204,
  "lairActions": [
    "On initiative count 20 (losing initiative ties), the Drowned Regent takes a lair action to cause one of the following effects. The Regent can't use the same effect two rounds in a row:",
    {
      "type": "list",
      "items": [
        "Water surges through the hall. Each creature on the ground must succeed on a {@dc 17} Strength saving throw or be pushed 15 feet in a direction the Regent chooses and knocked {@condition prone}.",
        "Up to three drowned courtiers rise as {@creature zombie||zombies} in unoccupied spaces within 30 feet of the throne. They act on initiative count 10 and collapse after 1 minute.",
        "The tide bells toll. Each creature of the Regent's choice within 60 feet must succeed on a {@dc 17} Wisdom saving throw or be {@condition deafened} and unable to cast spells with a verbal component until initiative count 20 on the next round."
      ]
    }
  ],
  "regionalEffects": [
    "The region within 3 miles of the Drowned Regent's palace is altered by its presence, which creates the following effects:",
    {
      "type": "list",
      "items": [
        "Wells and cisterns turn brackish. Fresh water carried into the region spoils within a day.",
        "The tide comes in twice as high as it should. Low roads flood for an hour at dusk.",
        "Bells ring underwater at night, and a creature that sleeps within earshot dreams of the palace as it once stood."
      ]
    },
    "If the Drowned Regent is destroyed, these effects fade over {@dice 1d10} days."
  ],
  "mythicEncounter": [
    "Fighting the Drowned Regent as a mythic encounter is equivalent to taking on two creatures of its challenge rating in one battle. Award a party 36,000 XP for defeating the Regent after it uses its Second Tide trait.",
    "While Second Tide is active, the Regent's lair actions affect every creature in the hall, with no limit of range."
  ]
}
```
