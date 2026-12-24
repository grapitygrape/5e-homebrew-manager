# Character Creation Options `charoption`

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
  "charoption": [ ... ]
}
```

---

## What is a character creation option?

A **character creation option** is something a character picks, or is dealt, when they are made, outside their class, ancestry and background: a supernatural gift, a dark gift, a secret drawn from a deck, a feature that replaces the one a background gives. The site lists them on its "Other Character Creation Options" page. `name`, `source`, `optionType`, and `entries` are required.

Use another type when one fits better:

- A choice a class feature offers (an invocation, a maneuver, a fighting style) is an `optionalfeature` — see [optionalfeature-conversion.md](optionalfeature-conversion.md).
- A gift earned in play (a blessing, a charm, an epic boon) is a `reward` — see [reward-conversion.md](reward-conversion.md).
- A feat is a `feat`, even when it can only be taken at 1st level.

The smallest valid entry:

```json
{
  "name": "Storm-Marked",
  "source": "MyBrew",
  "optionType": ["SG"],
  "entries": [
    "You were born during a great storm, and it left its mark. You have resistance to lightning damage."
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
    <div class="prop-card-val">The option's display name, e.g. <code>"Storm-Marked"</code>.</div>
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
      <code>optionType</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      What kind of option this is, as an array holding one string. The site shows it in the list's Type column and in the "Feature Type" filter. The official codes are <span class="schema-enum" data-enum="charoptionTypes"><code>"CS"</code> Character Secret · <code>"DG"</code> Dark Gift · <code>"OF"</code> Optional Feature · <code>"PTH"</code> Path · <code>"RF:B"</code> · <code>"SG"</code> Supernatural Gift</span>, and the site turns each into its full name (<code>"RF:B"</code> is "Replacement Feature: Background").
      <pre><code class="language-json">"optionType": ["DG"]</code></pre>
      Any other string is allowed in homebrew and is shown exactly as written. There is no <code>_meta</code> table for naming custom codes, so write the readable name itself:
      <pre><code class="language-json">"optionType": ["Epic Path"]</code></pre>
      Two codes add a note above the text. <code>"RF:B"</code> adds "You may replace the standard feature of your background with this feature." <code>"CS"</code> adds a pointer to the character-secret rules of the official adventure that introduced it, which is wrong for a homebrew secret — give those your own type, such as <code>["Character Secret"]</code>.
      <br><br>
      Give one type per entry. The schema accepts several, but the site only expands a code into its full name when it is the only one.
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The option's text: strings and entry objects. Put each named benefit in its own <code>{ "type": "entries", "name": "…" }</code> block so it gets a heading.</div>
  </div>
</div>

### Optional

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
      <code>prerequisite</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Who can take the option, shown in a line under the name. Same structure as feats — see <a href="prerequisite-reference.md">prerequisite reference</a>. A <code>note</code> adds text after the generated line.
      <pre><code class="language-json">"prerequisite": [{ "race": [{ "name": "human" }, { "name": "half-elf" }], "note": "If you don't qualify, draw again." }]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>fluff</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">
      Lore and pictures written inside the entry, as <code>entries</code> and/or <code>images</code>. Homebrew only, and the simplest way to add either. The site shows them on the entry's Info and Images tabs. When <code>fluff</code> is present the site uses it and does not look for a separate <code>charoptionFluff</code> entry.
      <pre><code class="language-json">"fluff": { "entries": ["The storm-marked are welcome on any ship and trusted on none."] }</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>hasFluff</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">Set to <code>true</code> when a matching <code>charoptionFluff</code> entry has text. The site only looks for separate fluff when this or <code>hasFluffImages</code> is set. Not needed with inline <code>fluff</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>hasFluffImages</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">Set to <code>true</code> when the matching <code>charoptionFluff</code> entry has images.</div>
  </div>
</div>

---

## Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Option name (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>optionType</code></td><td>array</td><td>One type string (required): an official code, or a readable name of your own.</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>Rules text (required).</td></tr>
    <tr><td><code>page</code></td><td>integer</td><td>Page number in the source.</td></tr>
    <tr><td><code>prerequisite</code></td><td>array</td><td>Who can take it — see <a href="prerequisite-reference.md">prerequisite reference</a>.</td></tr>
    <tr><td><code>otherSources</code></td><td>array</td><td>Other books in which the option is also printed, as <code>{ "source": "…", "page": 1 }</code> objects.</td></tr>
    <tr><td><code>referenceSources</code></td><td>array</td><td>Other books which reference the option, as source strings.</td></tr>
    <tr><td><code>reprintedAs</code></td><td>array</td><td>Newer printing(s) that supersede this entry. Each element is either a UID string (<code>"name|source"</code>) or an object with <code>uid</code> (required) plus <code>tag</code> and/or <code>edition</code> (<code>"classic"</code> / <code>"one"</code>).</td></tr>
    <tr><td><code>fluff</code></td><td>object</td><td>Inline lore (<code>entries</code>) and pictures (<code>images</code>). Homebrew only.</td></tr>
    <tr><td><code>hasFluff</code></td><td>boolean</td><td>Presence flag for text in a matching <code>charoptionFluff</code> entry.</td></tr>
    <tr><td><code>hasFluffImages</code></td><td>boolean</td><td>Presence flag for images in a matching <code>charoptionFluff</code> entry.</td></tr>
    <tr><td><code>foundrySystem</code></td><td>object</td><td>Foundry VTT integration field.</td></tr>
    <tr><td><code>foundryActivities</code></td><td>array</td><td>Foundry VTT integration field.</td></tr>
    <tr><td><code>foundryFlags</code></td><td>object</td><td>Foundry VTT integration field.</td></tr>
    <tr><td><code>foundryEffects</code></td><td>array</td><td>Foundry VTT integration field.</td></tr>
    <tr><td><code>foundryImg</code></td><td>string</td><td>Foundry icon path.</td></tr>
    <tr><td><code>foundryAdvice</code></td><td>object</td><td>Advice entry rendered for the Foundry importer.</td></tr>
    <tr><td><code>_foundryMerge</code></td><td>object</td><td>Foundry merge directive.</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit from another option, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
  </tbody>
</table>

The object is closed (`additionalProperties: false`) — an unrecognised key is a validation error, not a silently ignored field.

---

## Examples

The smallest valid entry is shown at the top of this guide.

### Example 1: Replacement background feature

`"RF:B"` adds the "You may replace the standard feature of your background…" note by itself, so the text doesn't repeat it.

```json
{
  "name": "Tollkeeper's Ledger",
  "source": "MyBrew",
  "page": 41,
  "optionType": ["RF:B"],
  "entries": [
    "You kept the books at a river toll for years. You can tell at a glance whether a cargo manifest has been altered, and tollkeepers along the same river let you and your companions pass without payment."
  ]
}
```

### Example 2: Full entry with a custom type, prerequisite and fluff

```json
{
  "name": "Heir of the Drowned Court",
  "source": "MyBrew",
  "page": 44,
  "optionType": ["Bloodline Secret"],
  "prerequisite": [
    {
      "race": [{ "name": "human" }, { "name": "half-elf" }],
      "note": "If you don't meet this prerequisite, choose a different secret."
    }
  ],
  "entries": [
    "You are the last living heir of a court that sank beneath the Saltmere three generations ago. Nobody alive knows it but you.",
    {
      "type": "entries",
      "name": "Tidal Birthright",
      "entries": [
        "You can breathe water. Once per long rest you can cast {@spell fog cloud} without expending a spell slot; Charisma is your spellcasting ability for it."
      ]
    },
    {
      "type": "entries",
      "name": "The Claim",
      "entries": [
        "If your lineage becomes known, the Harbor Wardens will try to seize you. The DM decides who already suspects."
      ]
    }
  ],
  "fluff": {
    "entries": [
      "The Drowned Court is a nursery story along the Saltmere coast. Fishers still leave a share of the first catch on the tide line for its queen."
    ],
    "images": [
      {
        "type": "image",
        "href": {
          "type": "external",
          "url": "https://example.com/img/drowned-court.webp"
        },
        "title": "The sunken throne room",
        "credit": "A. N. Artist"
      }
    ]
  }
}
```

---

## Fluff

Lore and pictures can go inside the entry (`fluff`, as in Example 2) or in a separate `charoptionFluff` array, matched by `name` + `source` — see [charoptionfluff-conversion.md](charoptionfluff-conversion.md). With the separate array, set `hasFluff` and/or `hasFluffImages` on the option, or the site never looks for it.

```json
{
  "charoption": [
    {
      "name": "Storm-Marked",
      "source": "MyBrew",
      "optionType": ["SG"],
      "entries": ["You have resistance to lightning damage."],
      "hasFluff": true
    }
  ],
  "charoptionFluff": [
    {
      "name": "Storm-Marked",
      "source": "MyBrew",
      "entries": ["Sailors say the storm-marked can smell rain a day away."]
    }
  ]
}
```

---

## Common Mistakes

1. **`optionType` as a string.** It is an array: `["SG"]`, not `"SG"`.
2. **A made-up short code.** `["EP"]` is shown as "EP". Custom types have no label table, so write `["Epic Path"]`.
3. **`"CS"` on a homebrew secret.** It adds a note pointing at an official adventure's rules. Use your own type string.
4. **Repeating the background-replacement sentence.** `"RF:B"` already adds it.
5. **Using this type for class choices.** Invocations, maneuvers and similar picks are `optionalfeature` entries; they need a `featureType` so classes can list them.
6. **A separate fluff entry with no flag.** Without `hasFluff` or `hasFluffImages` on the option, a `charoptionFluff` entry is never read.

---

## Schema References

- **Character creation option schema:** `5etools-utils/schema/brew/charcreationoptions.json` (v1.3.1) — `#/$defs/charoption`.
- **Fluff:** `5etools-utils/schema/brew/fluff-charcreationoptions.json` — [charoptionfluff-conversion.md](charoptionfluff-conversion.md)
- **Prerequisites:** [prerequisite-reference.md](prerequisite-reference.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
