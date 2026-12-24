# Objects `object`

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
  "object": [ ... ]
}
```

---

## What is an object?

An **object** entry is a thing with an Armor Class and hit points that isn't a creature and isn't carried gear: a siege weapon, a turret a class feature creates, an animated statue, a tree that can be chopped down. The site lists them on its "Objects" page with a short stat block: size, AC, hit points, immunities, then the description and any actions. `name`, `source`, `size`, `objectType`, and `hp` are required.

Use another type when one fits better:

- Something a character buys, carries or attunes to is an `item` — see [item-conversion.md](item-conversion.md).
- Something creatures ride in or on, with crew, capacity and travel pace, is a `vehicle` — see [vehicle-conversion.md](vehicle-conversion.md).
- Something with a full stat block that acts by itself (initiative, saving throws, a challenge rating) is a `monster` — see [monster-conversion.md](monster-conversion.md).
- A danger that is triggered or simply present, with no hit points to speak of, is a `trap` or `hazard`.

The smallest valid entry:

```json
{
  "name": "Harbor Chain",
  "source": "MyBrew",
  "size": ["G"],
  "objectType": "U",
  "hp": 80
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
    <div class="prop-card-val">The object's display name, e.g. <code>"Chain Thrower"</code>.</div>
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
      <code>size</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Size code or codes, always an array, no duplicates: <span class="schema-enum" data-enum="sizes"><code>"F"</code> Fine · <code>"D"</code> Diminutive · <code>"T"</code> Tiny · <code>"S"</code> Small · <code>"M"</code> Medium · <code>"L"</code> Large · <code>"H"</code> Huge · <code>"G"</code> Gargantuan · <code>"C"</code> Colossal · <code>"V"</code> Varies</span>. Several codes are printed as alternatives, so <code>["T", "S"]</code> reads "Tiny or Small object".
      <pre><code class="language-json">"size": ["L"]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>objectType</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">
      One of <span class="schema-enum" data-enum="objectTypes"><code>"GEN"</code> Generic · <code>"SW"</code> Siege weapon · <code>"U"</code> Unknown</span>. A closed list: nothing else validates.
      <ul>
        <li><code>"SW"</code> for a siege weapon.</li>
        <li><code>"U"</code> for everything else. Most non-siege objects use it.</li>
        <li><code>"GEN"</code> only for a rules entry about objects in general. The site then prints "Variable size object" and ignores <code>size</code>.</li>
      </ul>
      <pre><code class="language-json">"objectType": "SW"</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>hp</code>
      <span class="prop-type">integer | object</span>
    </div>
    <div class="prop-card-val">
      Hit points: a number, or <code>{ "special": "…" }</code> when the source gives a formula or a sentence. Tags are allowed in the text.
      <pre><code class="language-json">"hp": 50</code></pre>
      <pre><code class="language-json">"hp": { "special": "equal to five times your artificer level" }</code></pre>
    </div>
  </div>
</div>

### Statistics

The site prints each of these on its own labelled line, in this order, and skips the ones that are absent.

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>ac</code>
      <span class="prop-type">integer | object</span>
    </div>
    <div class="prop-card-val">
      Armor Class: a number, or <code>{ "special": "…" }</code> for text. Not required by the schema, but nearly every object has one.
      <pre><code class="language-json">"ac": 15</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>speed</code>
      <span class="prop-type">integer | object</span>
    </div>
    <div class="prop-card-val">
      Only for an object that moves or whose source lists a speed. A number is a walking speed in feet (<code>0</code> for "Speed 0 ft."); the object form is the same as a creature's, with <code>walk</code>, <code>burrow</code>, <code>climb</code>, <code>fly</code> and <code>swim</code>.
      <pre><code class="language-json">"speed": { "walk": 50, "burrow": 30 }</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>str</code>
      <span class="prop-type">integer</span>
    </div>
    <div class="prop-card-val">
      An ability score, for an object that has them (an animated statue, a summoned turret). The other five are <code>dex</code>, <code>con</code>, <code>int</code>, <code>wis</code> and <code>cha</code>, each its own property. The site lists only the scores that are present, so give just the ones the source gives. Most siege weapons have none.
      <pre><code class="language-json">"str": 14, "dex": 10, "int": 3, "wis": 3, "cha": 1</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>immune</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Damage immunities. Same structure as a creature's: lowercase damage type strings (<span class="schema-enum" data-enum="damageTypes"><code>"acid"</code>, <code>"bludgeoning"</code>, <code>"cold"</code>, <code>"fire"</code>, <code>"force"</code>, <code>"lightning"</code>, <code>"necrotic"</code>, <code>"piercing"</code>, <code>"poison"</code>, <code>"psychic"</code>, <code>"radiant"</code>, <code>"slashing"</code>, <code>"thunder"</code></span>), or <code>{ "special": "…" }</code> for text. Most objects are immune to poison and psychic damage.
      <pre><code class="language-json">"immune": ["poison", "psychic"]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>resist</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Damage resistances, written the same way as <code>immune</code>.
      <pre><code class="language-json">"resist": ["piercing"]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>vulnerable</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Damage vulnerabilities, written the same way as <code>immune</code>.
      <pre><code class="language-json">"vulnerable": ["fire"]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>conditionImmune</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Condition immunities, as lowercase condition names. Same structure as a creature's.
      <pre><code class="language-json">"conditionImmune": ["charmed", "frightened", "poisoned"]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>senses</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Senses, as an array of strings written the way a creature's are.
      <pre><code class="language-json">"senses": ["blindsight 30 ft. (blind beyond this radius)"]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>creatureType</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Replaces the word "object" in the line under the name, so <code>"construct"</code> with size <code>["L"]</code> reads "Large construct". For an object that also counts as a creature type. Lowercase; the usual values are <span class="schema-enum" data-enum="creatureTypes"><code>"aberration"</code>, <code>"beast"</code>, <code>"celestial"</code>, <code>"construct"</code>, <code>"dragon"</code>, <code>"elemental"</code>, <code>"fey"</code>, <code>"fiend"</code>, <code>"giant"</code>, <code>"humanoid"</code>, <code>"monstrosity"</code>, <code>"ooze"</code>, <code>"plant"</code>, <code>"undead"</code>, <code>"vehicle"</code>, <code>"special"</code></span>. Leave it out for an ordinary object.</div>
  </div>
</div>

### Text

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The description: what the object is and how it is operated (crew needed, actions to load and aim). Printed under the statistics.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>actionEntries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      What the object does when used: firing a siege weapon, a statue's attack. Printed after <code>entries</code>. Give each action its own named block and write attacks with the same tags as a creature's action.
      <pre><code class="language-json">"actionEntries": [{ "type": "entries", "name": "Bolt", "entries": ["{@atk rw} {@hit 6} to hit, range 120/480 ft., one target. {@h}16 ({@damage 3d10}) piercing damage."] }]</code></pre>
      Keep the split clean: how to operate the object goes in <code>entries</code>, the result of operating it goes here.
    </div>
  </div>
</div>

### Token

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>tokenHref</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">
      The object's token image, shown beside its name. The way to give a homebrew object a token.
      <pre><code class="language-json">"tokenHref": { "type": "external", "url": "https://example.com/img/chain-thrower-token.webp" }</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>token</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">
      Reuse another object's token on the site, by that object's <code>name</code> and <code>source</code>. Useful for a variant of an official object.
      <pre><code class="language-json">"token": { "name": "Ballista", "source": "DMG" }</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>hasToken</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">Says a token exists at the site's own path for this name and source. That is only true of official objects, so leave it out of homebrew and use <code>tokenHref</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>tokenCredit</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The token artist's name, shown when hovering over the token.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>tokenCustom</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">When present it must be <code>true</code>. Marks a token that isn't from the source book; the site says so when hovering over the token.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>altArt</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Extra tokens the reader can flip through. In homebrew each item has a <code>tokenHref</code> (or <code>token</code>), with an optional <code>name</code>, <code>source</code>, <code>tokenCredit</code> and <code>tokenCustom</code>.
      <pre><code class="language-json">"altArt": [{ "name": "Chain Thrower (Top-Down)", "tokenHref": { "type": "external", "url": "https://example.com/img/chain-thrower-top.webp" } }]</code></pre>
    </div>
  </div>
</div>

### Fluff and sources

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>page</code>
      <span class="prop-type">integer</span>
    </div>
    <div class="prop-card-val">Page number in the source.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>fluff</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">
      Lore and pictures written inside the entry, as <code>entries</code> and/or <code>images</code>. Homebrew only. The site shows them on the entry's Info and Images tabs. When <code>fluff</code> is present the site uses it and does not look for a separate <code>objectFluff</code> entry.
      <pre><code class="language-json">"fluff": { "images": [{ "type": "image", "href": { "type": "external", "url": "https://example.com/img/chain-thrower.webp" } }] }</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>hasFluff</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">When present it must be <code>true</code> (<code>false</code> fails). Set it when a matching <code>objectFluff</code> entry has text. The site only looks for separate fluff when this or <code>hasFluffImages</code> is set.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>hasFluffImages</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">When present it must be <code>true</code>. Set it when the matching <code>objectFluff</code> entry has images.</div>
  </div>
</div>

---

## Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Object name (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>size</code></td><td>array</td><td>Size codes (required), e.g. <code>["L"]</code>.</td></tr>
    <tr><td><code>objectType</code></td><td>string</td><td><code>"SW"</code> siege weapon, <code>"U"</code> anything else, <code>"GEN"</code> generic rules entry (required).</td></tr>
    <tr><td><code>hp</code></td><td>integer | object</td><td>Hit points (required): a number or <code>{ "special": "…" }</code>.</td></tr>
    <tr><td><code>ac</code></td><td>integer | object</td><td>Armor Class: a number or <code>{ "special": "…" }</code>.</td></tr>
    <tr><td><code>speed</code></td><td>integer | object</td><td>Speed, as for a creature.</td></tr>
    <tr><td><code>str</code></td><td>integer</td><td>Strength score.</td></tr>
    <tr><td><code>dex</code></td><td>integer</td><td>Dexterity score.</td></tr>
    <tr><td><code>con</code></td><td>integer</td><td>Constitution score.</td></tr>
    <tr><td><code>int</code></td><td>integer</td><td>Intelligence score.</td></tr>
    <tr><td><code>wis</code></td><td>integer</td><td>Wisdom score.</td></tr>
    <tr><td><code>cha</code></td><td>integer</td><td>Charisma score.</td></tr>
    <tr><td><code>immune</code></td><td>array</td><td>Damage immunities.</td></tr>
    <tr><td><code>resist</code></td><td>array</td><td>Damage resistances.</td></tr>
    <tr><td><code>vulnerable</code></td><td>array</td><td>Damage vulnerabilities.</td></tr>
    <tr><td><code>conditionImmune</code></td><td>array</td><td>Condition immunities.</td></tr>
    <tr><td><code>senses</code></td><td>array</td><td>Senses, as strings.</td></tr>
    <tr><td><code>creatureType</code></td><td>string</td><td>Creature type printed in place of "object".</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>Description and how the object is operated.</td></tr>
    <tr><td><code>actionEntries</code></td><td>array</td><td>Actions available with the object, printed after <code>entries</code>.</td></tr>
    <tr><td><code>page</code></td><td>integer</td><td>Page number in the source.</td></tr>
    <tr><td><code>reprintedAs</code></td><td>array</td><td>Newer printing(s) that supersede this entry. Each element is either a UID string (<code>"name|source"</code>) or an object with <code>uid</code> (required) plus <code>tag</code> and/or <code>edition</code> (<code>"classic"</code> / <code>"one"</code>).</td></tr>
    <tr><td><code>isNpc</code></td><td>boolean</td><td>Allowed by the schema and set on a few official objects, but the site's Objects page doesn't read it. Leave it out.</td></tr>
    <tr><td><code>tokenHref</code></td><td>object</td><td>Token image, as a media href (<code>{ "type": "external", "url": "…" }</code>).</td></tr>
    <tr><td><code>token</code></td><td>object</td><td>Reuse another object's token: <code>{ "name": "…", "source": "…" }</code>.</td></tr>
    <tr><td><code>tokenUrl</code></td><td>string</td><td>Deprecated full token URL. Use <code>tokenHref</code>.</td></tr>
    <tr><td><code>hasToken</code></td><td>boolean</td><td>A token exists at the site's own path. Official data only.</td></tr>
    <tr><td><code>tokenCredit</code></td><td>string</td><td>Artist credit for the token.</td></tr>
    <tr><td><code>tokenCustom</code></td><td>boolean</td><td>Marks a custom/unofficial token. Always <code>true</code> when present.</td></tr>
    <tr><td><code>altArt</code></td><td>array</td><td>Alternate tokens.</td></tr>
    <tr><td><code>tokenHref3d</code></td><td>object</td><td>Foundry VTT / token integration field — href for a 3D token.</td></tr>
    <tr><td><code>foundryTokenScale</code></td><td>number</td><td>Foundry VTT / token integration field — token scale, 0.2 to 3 in steps of 0.1.</td></tr>
    <tr><td><code>foundryTokenSubjectHref</code></td><td>object</td><td>Foundry VTT / token integration field — href for a token subject image.</td></tr>
    <tr><td><code>foundryTokenSubjectScale</code></td><td>number</td><td>Foundry VTT / token integration field — subject scale, 0.8 to 3 in steps of 0.1.</td></tr>
    <tr><td><code>foundryImg</code></td><td>string</td><td>Foundry icon path.</td></tr>
    <tr><td><code>foundryAdvice</code></td><td>object</td><td>Advice entry rendered for the Foundry importer.</td></tr>
    <tr><td><code>fluff</code></td><td>object</td><td>Inline lore (<code>entries</code>) and pictures (<code>images</code>). Homebrew only.</td></tr>
    <tr><td><code>hasFluff</code></td><td>boolean</td><td>Presence flag for text in a matching <code>objectFluff</code> entry. Always <code>true</code> when present.</td></tr>
    <tr><td><code>hasFluffImages</code></td><td>boolean</td><td>Presence flag for images in a matching <code>objectFluff</code> entry. Always <code>true</code> when present.</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit from another object, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
  </tbody>
</table>

The object is closed (`additionalProperties: false`) — an unrecognised key is a validation error. There is no `otherSources`, `legacy`, saving throw, skill or challenge rating property; an object that needs those is a `monster`.

---

## Examples

### Example 1: Siege weapon

```json
{
  "name": "Chain Thrower",
  "source": "MyBrew",
  "page": 71,
  "size": ["L"],
  "objectType": "SW",
  "ac": 15,
  "hp": 60,
  "immune": ["poison", "psychic"],
  "entries": [
    "A chain thrower is a squat, windlass-driven engine that hurls a length of weighted chain to tangle rigging and legs alike. It takes one action to wind the weapon, one action to aim it, and one action to fire it."
  ],
  "actionEntries": [
    {
      "type": "entries",
      "name": "Weighted Chain",
      "entries": [
        "{@atk rw} {@hit 6} to hit, range 80/320 ft., one target. {@h}13 ({@damage 2d12}) bludgeoning damage, and a Large or smaller target must succeed on a {@dc 14} Strength saving throw or be {@condition restrained} until it or another creature uses an action to pull the chain free."
      ]
    }
  ]
}
```

### Example 2: Object with a formula for hit points

Something a feature creates, with ability scores and two possible sizes.

```json
{
  "name": "Lantern Sentry",
  "source": "MyBrew",
  "page": 23,
  "size": ["T", "S"],
  "objectType": "U",
  "ac": 16,
  "hp": {
    "special": "equal to three times your level in the class that created it"
  },
  "str": 6,
  "dex": 14,
  "con": 10,
  "int": 1,
  "wis": 10,
  "cha": 1,
  "immune": ["poison", "psychic"],
  "conditionImmune": [
    "blinded",
    "charmed",
    "deafened",
    "frightened",
    "paralyzed",
    "petrified",
    "poisoned"
  ],
  "entries": [
    "{@note Created by the Lantern Sentry feature.}",
    "The sentry is a brass lantern on three jointed legs. It can't move by itself, but you can carry it or command it to hold on to a surface."
  ],
  "actionEntries": [
    {
      "type": "entries",
      "name": "Flare",
      "entries": [
        "The sentry sheds bright light in a 30-foot radius until the start of your next turn. Each creature of your choice in that light must succeed on a Constitution saving throw against your spell save DC or be {@condition blinded} until the light ends."
      ]
    }
  ]
}
```

### Example 3: Full object with a creature type, speed, token and fluff

```json
{
  "name": "Animated Tide Idol",
  "source": "MyBrew",
  "page": 118,
  "size": ["H"],
  "creatureType": "construct",
  "objectType": "U",
  "ac": 17,
  "hp": 90,
  "speed": { "walk": 20, "swim": 40 },
  "str": 20,
  "dex": 8,
  "con": 18,
  "int": 3,
  "wis": 10,
  "cha": 1,
  "immune": ["poison", "psychic"],
  "resist": ["cold"],
  "vulnerable": ["thunder"],
  "conditionImmune": ["charmed", "exhaustion", "frightened", "poisoned"],
  "senses": ["blindsight 30 ft. (blind beyond this radius)"],
  "entries": [
    "The idol is a barnacled basalt statue of the Brine Mother that stands in the flooded nave of her temple. It wakes when a creature that doesn't bear her mark enters the water, and it returns to its plinth when no such creature remains."
  ],
  "actionEntries": [
    {
      "type": "entries",
      "name": "Slam",
      "entries": [
        "{@atk mw} {@hit 8} to hit, reach 10 ft., one target. {@h}18 ({@damage 3d8 + 5}) bludgeoning damage."
      ]
    },
    {
      "type": "entries",
      "name": "Drowning Gaze (Recharge 5-6)",
      "entries": [
        "The idol's eyes weep seawater. Each creature within 30 feet of it that can see it must make a {@dc 15} Constitution saving throw, taking 22 ({@damage 4d10}) cold damage on a failed save, or half as much damage on a successful one."
      ]
    }
  ],
  "tokenHref": {
    "type": "external",
    "url": "https://example.com/img/tide-idol-token.webp"
  },
  "tokenCredit": "A. N. Artist",
  "tokenCustom": true,
  "fluff": {
    "entries": [
      "Each idol was carved from a single column of a drowned lighthouse. The temple's priests claim the statues still turn, very slowly, to face the nearest ship."
    ]
  }
}
```

---

## Fluff

Lore and pictures can go inside the entry (`fluff`, as in Example 3) or in a separate `objectFluff` array, matched by `name` + `source` — see [objectfluff-conversion.md](objectfluff-conversion.md). With the separate array, set `hasFluff` and/or `hasFluffImages` on the object, or the site never looks for it.

---

## Common Mistakes

1. **`size` as a string.** It is an array even for one size: `["L"]`, not `"L"`.
2. **`"G"` for a generic object.** The type code is `"GEN"`. (`"G"` is the size code for Gargantuan, and the schema's own description of `objectType` mislabels it.)
3. **`"GEN"` for an ordinary object.** It hides the size. Anything that isn't a siege weapon is `"U"`.
4. **Text in `hp` or `ac`.** `"hp": "see below"` fails. Use a number, or `{ "special": "see below" }`.
5. **Monster-style `ac` and `hp`.** `"ac": [15]` and `"hp": { "average": 50, "formula": "…" }` are creature shapes; an object takes a plain number.
6. **Attacks in `entries`.** What the object does goes in `actionEntries`; `entries` describes it and says how to operate it.
7. **`hasToken` on homebrew.** It points at a file only official objects have. Use `tokenHref`.
8. **`"hasFluff": false`.** The fluff flags can only be `true`. Leave them out instead.
9. **Padding out ability scores.** List only the scores the source gives; the site prints only those.

---

## Schema References

- **Object schema:** `5etools-utils/schema/brew/objects.json` (v1.4.0) — `#/$defs/object`.
- **Fluff:** `5etools-utils/schema/brew/fluff-objects.json` — [objectfluff-conversion.md](objectfluff-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
