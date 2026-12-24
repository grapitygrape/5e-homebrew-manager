# Weapon Masteries `itemMastery`

```json
{
  "$schema": "https://raw.githubusercontent.com/TheGiddyLimit/5etools-utils/master/schema/brew-fast/homebrew.json",
  "_meta": {
    "sources": [{ "json": "YourSourceId", ... }],
    "edition": "one",
    "dateAdded": 0,
    "dateLastModified": 0,
    ...
  },
  "itemMastery": [ ... ]
}
```

---

## What is a weapon mastery?

A **weapon mastery** is a 2024-rules mastery property: Cleave, Graze, Nick, Push, Sap, Slow, Topple and Vex are the official ones. The `itemMastery` array defines new ones. A weapon then names its mastery in its `mastery` list as **`"Name|Source"`**, and the site adds a "Mastery: Name" block with the rules text under that weapon.

```json
"mastery": ["Hobble|GearwrightFieldManual"]
```

Unlike an [item property](itemproperty-conversion.md) or [item type](itemtype-conversion.md), a mastery has no abbreviation: it is found by `name` and `source`. `name`, `source` and `entries` are required.

Masteries belong to the 2024 rules, so a file that defines them normally has `"edition": "one"` in its `_meta`.

---

## Property Reference

### Required

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The mastery's name, as weapons refer to it (required). Matching ignores case.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Source identifier — must exactly match a <code>json</code> value in <code>_meta.sources</code> (required).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The mastery's rules text (required). Plain strings are usual: the site supplies the "Mastery: Name" heading itself, so don't wrap the text in a headed block that repeats the name.</div>
  </div>
</div>

### Optional

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>page</code>
      <span class="prop-type">integer | string</span>
    </div>
    <div class="prop-card-val">Page in the source where the mastery is defined.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>prerequisite</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      What a character needs before they can use the mastery, in the same format feats use. It is shown as a "Prerequisite:" line when the mastery is viewed on its own. See the <a href="prerequisite-reference.md">Prerequisite Reference</a> for every key.
      <pre><code class="language-json">"prerequisite": [{ "level": 5 }]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>_copy</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Start from another mastery and override parts of it: <code>{ "name": "Push", "source": "XPHB" }</code> names the one to copy. Also accepts <code>_mod</code>, <code>_preserve</code> and <code>_templates</code>; see the <a href="Spec_Copy.md">Copy spec</a>.</div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Mastery name (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>page</code></td><td>integer | string</td><td>Page number in the source.</td></tr>
    <tr><td><code>prerequisite</code></td><td>array</td><td>Requirements, in the feat prerequisite format.</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>Rules text (required).</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit from another mastery, named by <code>name</code> + <code>source</code>.</td></tr>
  </tbody>
</table>

The object is closed (`additionalProperties: false`) — an unrecognised key is a validation error.

---

## Using a mastery

- **On a weapon:** add `"Name|Source"` to the `mastery` array of an `item` or `baseitem`. To add a note for one weapon, write `{ "uid": "Hobble|GearwrightFieldManual", "note": "thrown attacks only" }` instead of the plain string.
- **In text:** `{@itemMastery Hobble|GearwrightFieldManual}` links to the mastery.
- A reference with no source (`"Sap"`) means the 2024 Player's Handbook (`XPHB`). Always give your own source.

---

## Examples

### Example 1: One mastery

```json
{
  "_meta": {
    "sources": [
      {
        "json": "GearwrightFieldManual",
        "abbreviation": "GFM",
        "full": "The Gearwright's Field Manual",
        "version": "1.0.0",
        "authors": ["Your Name"]
      }
    ],
    "dateAdded": 1768435200,
    "dateLastModified": 1768435200,
    "edition": "one"
  },
  "itemMastery": [
    {
      "name": "Hobble",
      "source": "GearwrightFieldManual",
      "entries": [
        "If you hit a creature with this weapon, that creature can't take the {@action Dash|XPHB} action until the start of your next turn."
      ]
    }
  ]
}
```

### Example 2: Masteries with a page and a prerequisite, and the weapons that have them

Two masteries and two weapons. "Ricochet" has a level prerequisite. The Spring Bolas gives Hobble with a note that applies to that weapon only.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "GearwrightFieldManual",
        "abbreviation": "GFM",
        "full": "The Gearwright's Field Manual",
        "version": "1.0.0",
        "authors": ["Your Name"]
      }
    ],
    "dateAdded": 1768435200,
    "dateLastModified": 1768435200,
    "edition": "one"
  },
  "itemMastery": [
    {
      "name": "Hobble",
      "source": "GearwrightFieldManual",
      "page": 18,
      "entries": [
        "If you hit a creature with this weapon, that creature can't take the {@action Dash|XPHB} action until the start of your next turn."
      ]
    },
    {
      "name": "Ricochet",
      "source": "GearwrightFieldManual",
      "page": 18,
      "prerequisite": [
        {
          "level": 5
        }
      ],
      "entries": [
        "If your attack roll with this weapon misses a creature, you can make another attack roll with the same weapon against a different creature within 10 feet of the first. You can make this extra attack only once per turn.",
        "The second attack doesn't add your ability modifier to its damage unless that modifier is negative."
      ]
    }
  ],
  "item": [
    {
      "name": "Spring Bolas",
      "source": "GearwrightFieldManual",
      "page": 21,
      "type": "R|XPHB",
      "rarity": "none",
      "weaponCategory": "martial",
      "weight": 2,
      "value": 1500,
      "dmg1": "1d4",
      "dmgType": "B",
      "range": "20/60",
      "property": ["T|XPHB"],
      "mastery": [
        {
          "uid": "Hobble|GearwrightFieldManual",
          "note": "Large or smaller creatures only"
        }
      ],
      "entries": [
        "Three weighted cords joined by a spring clasp that snaps shut around whatever it wraps."
      ]
    },
    {
      "name": "Rivet Sling",
      "source": "GearwrightFieldManual",
      "page": 21,
      "type": "R|XPHB",
      "rarity": "none",
      "weaponCategory": "simple",
      "weight": 1,
      "value": 800,
      "dmg1": "1d6",
      "dmgType": "P",
      "range": "30/120",
      "property": ["A|XPHB"],
      "ammoType": "sling bullet|xphb",
      "mastery": ["Ricochet|GearwrightFieldManual"],
      "entries": [
        "A leather sling with a brass cup, made for throwing rivets across a workshop."
      ]
    }
  ]
}
```

---

## Common Mistakes

1. **Referencing the mastery without its source.** `"mastery": ["Hobble"]` looks for a 2024 Player's Handbook mastery called Hobble. Write `"Hobble|GearwrightFieldManual"`.
2. **A weapon that names a mastery no loaded file defines.** The site raises an error for that weapon instead of showing it. Check the name and source against the definition.
3. **Leaving out `entries`.** Unlike an item property, a mastery must have rules text.
4. **A heading inside `entries` that repeats the name.** The site already adds "Mastery: Hobble" above the text.
5. **Defining an official mastery again.** Reference Cleave, Graze, Nick, Push, Sap, Slow, Topple and Vex as `"Name|XPHB"`.
6. **Writing a mastery as an item property.** A mastery goes in the weapon's `mastery` list, not its `property` list, and is defined here, not in `itemProperty`.

---

## Schema References

- **Weapon mastery schema:** `5etools-utils/schema/brew/items-base.json` (`#/$defs/itemMastery`)
- **Mastery references on an item:** `5etools-utils/schema/brew/items-shared.json` (`#/$defs/itemMastery`)
- **Weapons:** [weapon-conversion.md](weapon-conversion.md), [baseitem-conversion.md](baseitem-conversion.md)
- **Prerequisites:** [prerequisite-reference.md](prerequisite-reference.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
