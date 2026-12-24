# Item Properties `itemProperty`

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
  "itemProperty": [ ... ]
}
```

---

## What is an item property?

An **item property** is a keyword an item carries in its `property` list, such as Finesse, Heavy or Thrown. The `itemProperty` array defines new ones. Each definition gives the keyword a short code (`abbreviation`), a name, the wording shown in an item's property line, and the rules text the site adds under every item that has it.

Write an `itemProperty` when a source introduces its own keyword ("Cumbersome", "Scatter", "Recipe") and several items share it. An item then lists the property as **`"ABBREVIATION|Source"`**:

```json
"property": ["V", "Tun|NineBellsArmory"]
```

You don't define the official properties; they already exist. The official codes are: <span class="schema-enum" data-enum="itemPropertyCodes"><code>"2H"</code> Two-Handed · <code>"2H|XPHB"</code> Two-Handed · <code>"A"</code> Ammunition · <code>"A|XPHB"</code> Ammunition · <code>"AF|DMG"</code> Ammunition (futuristic) · <code>"AF|XDMG"</code> Ammunition (futuristic) · <code>"BF|DMG"</code> Burst Fire · <code>"BF|XDMG"</code> Burst Fire · <code>"Evo|AU"</code> Evolving Item · <code>"F"</code> Finesse · <code>"F|XPHB"</code> Finesse · <code>"H"</code> Heavy · <code>"H|XPHB"</code> Heavy · <code>"L"</code> Light · <code>"L|XPHB"</code> Light · <code>"LD"</code> Loading · <code>"LD|XPHB"</code> Loading · <code>"OTH"</code> Other · <code>"R"</code> Reach · <code>"R|XPHB"</code> Reach · <code>"RLD"</code> Reload · <code>"RLD|XDMG"</code> Reload · <code>"S"</code> Special · <code>"T"</code> Thrown · <code>"T|XPHB"</code> Thrown · <code>"V"</code> Versatile · <code>"V|XPHB"</code> Versatile · <code>"Vst|EGW"</code> Vestige of Divergence</span>. A code with no source means the 2014 Player's Handbook.

`abbreviation` and `source` are required. Give the property either `entries` or `entriesTemplate`, never both.

---

## Property Reference

### Required

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>abbreviation</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The short code items use to refer to the property. Items look it up by code and source together, ignoring case, so it only needs to be unique within your source. Keep it short (two to four characters is usual).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Source identifier — must exactly match a <code>json</code> value in <code>_meta.sources</code>. It is the second half of the reference an item writes (<code>"Tun|NineBellsArmory"</code>).</div>
  </div>
</div>

### Name and display

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The property's display name. If you leave it out, the site uses the <code>name</code> of the first entry in <code>entries</code> (or <code>entriesTemplate</code>), and shows "Unknown" if that has none either.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>template</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">
      How the property reads in an item's property line. Without it, the line shows the plain <code>name</code>. Placeholders in double braces are filled in per item:
      <ul>
        <li><code>{{prop_name}}</code> — the property's name; <code>{{prop_name_lower}}</code> — the same in lowercase.</li>
        <li><code>{{item.&lt;property&gt;}}</code> — any property of the item, by path: <code>{{item.range}}</code>, <code>{{item.reload}}</code>, <code>{{item.strength}}</code>, <code>{{item.customProperties.pitch}}</code>.</li>
        <li><code>{{item.dmg1}}</code> and <code>{{item.dmg2}}</code> are shown as rollable damage, and <code>{{item.ammoType}}</code> as a link to that item.</li>
      </ul>
      <pre><code class="language-json">"template": "{{prop_name}} ({{item.customProperties.pitch}} pitch)"</code></pre>
      Official examples: Versatile is <code>"{{prop_name_lower}} ({{item.dmg2}})"</code>, Thrown is <code>"{{prop_name_lower}} (range {{item.range}} ft.)"</code>.
    </div>
  </div>
</div>

### Rules text

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The rules for the property. The site adds this text to every item that has the property, after the item's own description. The usual shape is one headed block: <code>{ "type": "entries", "name": "Tuned", "entries": ["..."] }</code>. A property with neither <code>entries</code> nor <code>entriesTemplate</code> adds no text; it is then only a label in the property line.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entriesTemplate</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Use instead of <code>entries</code> when the rules text quotes a value from the item. Every string inside may use <code>{{item.&lt;property&gt;}}</code> placeholders, filled in from the item being shown. <code>{{getFullImmRes item.resist}}</code> writes out a damage-type array as text ("cold", or "lightning, thunder"). <code>{{prop_name}}</code> works only in <code>template</code>, not here.</div>
  </div>
</div>

### Metadata

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>page</code>
      <span class="prop-type">integer | string</span>
    </div>
    <div class="prop-card-val">Page in the source where the property is defined.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>reprintedAs</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">References to a newer printing of the same property, as <code>"ABBREVIATION|Source"</code> strings. The 2014 properties point at their 2024 versions this way (<code>["F|XPHB"]</code>).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>_copy</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Start from another property and override parts of it. The property to copy is named by <code>abbreviation</code> and <code>source</code> (not <code>name</code>): <code>{ "abbreviation": "F", "source": "PHB" }</code>. Also accepts <code>_mod</code>, <code>_preserve</code> and <code>_templates</code>; see the <a href="Spec_Copy.md">Copy spec</a>.</div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>abbreviation</code></td><td>string</td><td>Short code items refer to (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>page</code></td><td>integer | string</td><td>Page number in the source.</td></tr>
    <tr><td><code>reprintedAs</code></td><td>array</td><td>Newer printings, as <code>"ABBREVIATION|Source"</code>.</td></tr>
    <tr><td><code>name</code></td><td>string</td><td>Display name. Defaults to the first entry's <code>name</code>.</td></tr>
    <tr><td><code>template</code></td><td>string</td><td>Wording in an item's property line, with <code>{{...}}</code> placeholders.</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>Rules text added to every item with the property.</td></tr>
    <tr><td><code>entriesTemplate</code></td><td>array</td><td>Rules text with <code>{{item.…}}</code> placeholders. Use instead of <code>entries</code>.</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit from another property, named by <code>abbreviation</code> + <code>source</code>.</td></tr>
  </tbody>
</table>

The object is closed (`additionalProperties: false`) — an unrecognised key is a validation error.

---

## Using a property

- **On an item:** add `"ABBREVIATION|Source"` to the item's `property` array (an `item` or a `baseitem`). To add a note to one item's use of the property, write `{ "uid": "Tun|NineBellsArmory", "note": "when drawn" }` instead of the plain string.
- **In text:** `{@itemProperty Tun|NineBellsArmory}` links to the property, with the code as the link text. Add a third part to show the name instead: `{@itemProperty Tun|NineBellsArmory|Tuned}`.
- **Values the template reads** have to be on the item. Use an existing item property where one fits (`range`, `reload`, `strength`, `dmg2`); otherwise put the value in the item's `customProperties`, which takes any strings, numbers or booleans.

---

## Examples

### Example 1: A keyword with rules text

The smallest useful definition. There is no `name`, so the property is called "Balanced", from its entry's heading.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "NineBellsArmory",
        "abbreviation": "NBA",
        "full": "The Nine Bells Armory",
        "version": "1.0.0",
        "authors": ["Your Name"]
      }
    ],
    "dateAdded": 1768435200,
    "dateLastModified": 1768435200,
    "edition": "classic"
  },
  "itemProperty": [
    {
      "abbreviation": "Bal",
      "source": "NineBellsArmory",
      "entries": [
        {
          "type": "entries",
          "name": "Balanced",
          "entries": [
            "When you miss with a balanced weapon, you can move 5 feet without provoking opportunity attacks from the creature you attacked."
          ]
        }
      ]
    }
  ]
}
```

### Example 2: Properties with templates, and the items that use them

Three properties and two weapons. "Tuned" reads a value from each item's `customProperties`, both in the property line (`template`) and in the rules text (`entriesTemplate`). "Braced" quotes the item's `strength`. "Bellmetal" is a label only, with no rules text.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "NineBellsArmory",
        "abbreviation": "NBA",
        "full": "The Nine Bells Armory",
        "version": "1.0.0",
        "authors": ["Your Name"]
      }
    ],
    "dateAdded": 1768435200,
    "dateLastModified": 1768435200,
    "edition": "classic"
  },
  "itemProperty": [
    {
      "abbreviation": "Tun",
      "source": "NineBellsArmory",
      "name": "Tuned",
      "page": 6,
      "template": "{{prop_name}} ({{item.customProperties.pitch}} pitch)",
      "entriesTemplate": [
        {
          "type": "entries",
          "name": "Tuned",
          "entries": [
            "This weapon rings at a {{item.customProperties.pitch}} pitch when it strikes. Once on each of your turns when you hit with it, each other creature of your choice within 5 feet of the target must succeed on a {@dc 12} Constitution saving throw or be {@condition deafened} until the start of your next turn.",
            "Two tuned weapons of the same pitch can't be used in this way on the same turn."
          ]
        }
      ]
    },
    {
      "abbreviation": "Brc",
      "source": "NineBellsArmory",
      "name": "Braced",
      "page": 7,
      "template": "{{prop_name_lower}} (Str {{item.strength}})",
      "entriesTemplate": [
        {
          "type": "entries",
          "name": "Braced",
          "entries": [
            "You have disadvantage on attack rolls with this weapon unless your Strength score is {{item.strength}} or higher or the weapon is resting on a solid surface."
          ]
        }
      ]
    },
    {
      "abbreviation": "Blm",
      "source": "NineBellsArmory",
      "name": "Bellmetal",
      "page": 7
    }
  ],
  "item": [
    {
      "name": "Chime Hammer",
      "source": "NineBellsArmory",
      "page": 10,
      "type": "M",
      "rarity": "none",
      "weaponCategory": "martial",
      "weight": 4,
      "value": 4500,
      "dmg1": "1d8",
      "dmgType": "B",
      "dmg2": "1d10",
      "property": ["V", "Tun|NineBellsArmory", "Blm|NineBellsArmory"],
      "customProperties": {
        "pitch": "high"
      },
      "entries": [
        "A long-handled hammer with a hollow bronze head, cast in the Nine Bells foundry."
      ]
    },
    {
      "name": "Tolling Maul",
      "source": "NineBellsArmory",
      "page": 10,
      "type": "M",
      "rarity": "none",
      "weaponCategory": "martial",
      "weight": 14,
      "value": 9000,
      "dmg1": "2d6",
      "dmgType": "B",
      "strength": "15",
      "property": ["2H", "H", "Tun|NineBellsArmory", "Brc|NineBellsArmory"],
      "customProperties": {
        "pitch": "low"
      },
      "entries": [
        "The largest weapon the foundry makes. Its head is a small bell with the mouth filled in."
      ]
    }
  ]
}
```

The Chime Hammer's property line includes "Tuned (high pitch)", and its description ends with the Tuned rules, with "high" filled in.

---

## Common Mistakes

1. **Defining an official property again.** Finesse, Heavy, Reach and the rest already exist. Reference them by code; don't copy their text into your file.
2. **Referencing the property without its source.** A bare code such as `"Tun"` is read as a 2014 Player's Handbook property. It only resolves through a fallback for old files, which the site has marked for removal. Write `"Tun|NineBellsArmory"`.
3. **An item that uses a property no loaded file defines.** The site reports "Item property … not found!" and leaves it out of the property line. Check the code and source against the definition.
4. **Both `entries` and `entriesTemplate`.** The schema allows one or the other.
5. **A placeholder for a value the item doesn't have.** `{{item.customProperties.pitch}}` on an item with no `pitch` prints "undefined". Every item with the property needs the value.
6. **Putting the keyword's rules in each item instead.** If three items repeat the same paragraph, that paragraph is a property.
7. **Two definitions with the same code and source.** Only the first one loaded is used.

---

## Schema References

- **Item property schema:** `5etools-utils/schema/brew/items-base.json` (`#/$defs/itemPropertyLookup`)
- **Property references on an item:** `5etools-utils/schema/brew/items-shared.json` (`#/$defs/itemPropertyOrWrapperArray`)
- **Items that carry properties:** [item-conversion.md](item-conversion.md), [weapon-conversion.md](weapon-conversion.md), [baseitem-conversion.md](baseitem-conversion.md)
- **Related lookups:** [itemtype-conversion.md](itemtype-conversion.md), [itemmastery-conversion.md](itemmastery-conversion.md), [itementry-conversion.md](itementry-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
