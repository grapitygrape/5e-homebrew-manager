# Languages `language`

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
  "language": [ ... ]
}
```

---

## What is a language?

A **language** entry is one tongue characters or creatures can know: a common trade speech, a monster's language, a secret code. The site lists them on its "Languages" page with a line for the kind of language, who speaks it and what it is written in, then any description. Only `name` and `source` are required, and many official languages are little more than that, so add only what the source says.

The same facts are written two ways, depending on the rules the source uses:

- **2014 style** names the people who speak it (`typicalSpeakers`) and the alphabet (`script`), and sorts languages into `"standard"` and `"exotic"`.
- **2024 style** gives where it comes from (`origin`) and sorts languages into `"standard"` and `"rare"`.

Follow the source's table. Don't fill in the other style's properties by guesswork.

The smallest valid entry:

```json
{
  "name": "Saltmere Cant",
  "source": "MyBrew"
}
```

With nothing else, the site shows "No information available." under the name.

---

## Property Reference

### Required

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The language's name, e.g. <code>"Saltmere Cant"</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>source</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Source identifier — must exactly match a <code>json</code> value in <code>_meta.sources</code> (not its <code>abbreviation</code>).</div>
  </div>
</div>

### Description

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>type</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">
      How common the language is. One of <span class="schema-enum" data-enum="languageTypes"><code>"standard"</code>, <code>"rare"</code>, <code>"exotic"</code>, <code>"secret"</code></span> — a closed list, lowercase. Printed under the name as "Standard language" and used by the Type filter. <code>"exotic"</code> is the 2014 word and <code>"rare"</code> the 2024 word for the same idea; use the one the source uses. <code>"secret"</code> is for codes and cants taught only to a group. Leave <code>type</code> out when the source doesn't classify the language, as with most languages that come from a bestiary.
      <pre><code class="language-json">"type": "exotic"</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>typicalSpeakers</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Who speaks it, one string per group, printed as "Typical Speakers:" and joined with commas. Tag the groups that have entries so they link.
      <pre><code class="language-json">"typicalSpeakers": ["{@race dwarf||Dwarves}", "{@creature merfolk}", "Saltmere fishers"]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>origin</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">
      Where the language comes from, printed as "Origin:". This is the 2024 column that replaced Typical Speakers.
      <pre><code class="language-json">"origin": "The drowned cities of the Saltmere"</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>script</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">
      The alphabet the language is written in, printed as "Script:" and used by the list's Script column and filter. Use the name of the script, capitalised, and spell it the same way on every language that shares it (<code>"Dwarvish"</code>, <code>"Elvish"</code>, <code>"Common"</code>). Leave it out when the source gives none.
      <pre><code class="language-json">"script": "Dwarvish"</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>dialects</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Names of the language's dialects. The site sorts them and adds the sentence itself: "This language is a family which includes the following dialects: … Creatures that speak different dialects of the same language can communicate with one another." So don't write that sentence in <code>entries</code>.
      <pre><code class="language-json">"dialects": ["Reef", "Deepwater", "Estuary"]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Any description the source gives: how it sounds, who may learn it, what it costs to use. Printed below the lines above. Optional.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>fonts</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Direct URLs to font files for the language's script (<code>.otf</code>, <code>.ttf</code>, <code>.woff2</code>). The site adds a Fonts tab where the reader can type sample text in each font and download it; a font is listed by its file name. This is separate from <code>_meta.fonts</code>, which names fonts for use inside entry text.
      <pre><code class="language-json">"fonts": ["https://example.com/fonts/SaltmereKnots.otf"]</code></pre>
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
      <code>additionalSources</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Other places that add to the language's description, printed as "Additional information from …". Objects with <code>source</code> and an optional <code>page</code>. The same source can be listed, to point at a second page.
      <pre><code class="language-json">"additionalSources": [{ "source": "MyBrew", "page": 140 }]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>fluff</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">
      Lore and pictures written inside the entry, as <code>entries</code> and/or <code>images</code>. Homebrew only. The site shows them on the entry's Info and Images tabs; for a language the picture is usually its alphabet chart. When <code>fluff</code> is present the site uses it and does not look for a separate <code>languageFluff</code> entry.
      <pre><code class="language-json">"fluff": { "images": [{ "type": "image", "href": { "type": "external", "url": "https://example.com/img/saltmere-alphabet.webp" } }] }</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>hasFluff</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">Set to <code>true</code> when a matching <code>languageFluff</code> entry has text. The site only looks for separate fluff when this or <code>hasFluffImages</code> is set. Not needed with inline <code>fluff</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>hasFluffImages</code>
      <span class="prop-type">boolean</span>
    </div>
    <div class="prop-card-val">Set to <code>true</code> when the matching <code>languageFluff</code> entry has images.</div>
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
    <tr><td><code>name</code></td><td>string</td><td>Language name (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>type</code></td><td>string</td><td><code>"standard"</code>, <code>"rare"</code>, <code>"exotic"</code> or <code>"secret"</code>.</td></tr>
    <tr><td><code>typicalSpeakers</code></td><td>array</td><td>Who speaks it, as strings (2014 style).</td></tr>
    <tr><td><code>origin</code></td><td>string</td><td>Where it comes from (2024 style).</td></tr>
    <tr><td><code>script</code></td><td>string</td><td>Name of the alphabet it is written in.</td></tr>
    <tr><td><code>dialects</code></td><td>array</td><td>Dialect names; the site writes the sentence around them.</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>Description text.</td></tr>
    <tr><td><code>fonts</code></td><td>array</td><td>Direct URLs to font files, shown on a Fonts tab.</td></tr>
    <tr><td><code>page</code></td><td>integer</td><td>Page number in the source.</td></tr>
    <tr><td><code>additionalSources</code></td><td>array</td><td>Places with more about the language, as <code>{ "source": "…", "page": 1 }</code> objects.</td></tr>
    <tr><td><code>otherSources</code></td><td>array</td><td>Other books in which the language is also printed, as <code>{ "source": "…", "page": 1 }</code> objects.</td></tr>
    <tr><td><code>referenceSources</code></td><td>array</td><td>Other books which reference the language, as source strings.</td></tr>
    <tr><td><code>reprintedAs</code></td><td>array</td><td>Newer printing(s) that supersede this entry. Each element is either a UID string (<code>"name|source"</code>) or an object with <code>uid</code> (required) plus <code>tag</code> and/or <code>edition</code> (<code>"classic"</code> / <code>"one"</code>).</td></tr>
    <tr><td><code>legacy</code></td><td>boolean</td><td>Marks pre-errata/legacy content.</td></tr>
    <tr><td><code>fluff</code></td><td>object</td><td>Inline lore (<code>entries</code>) and pictures (<code>images</code>). Homebrew only.</td></tr>
    <tr><td><code>hasFluff</code></td><td>boolean</td><td>Presence flag for text in a matching <code>languageFluff</code> entry.</td></tr>
    <tr><td><code>hasFluffImages</code></td><td>boolean</td><td>Presence flag for images in a matching <code>languageFluff</code> entry.</td></tr>
    <tr><td><code>foundryImg</code></td><td>string</td><td>Foundry icon path.</td></tr>
    <tr><td><code>foundryAdvice</code></td><td>object</td><td>Advice entry rendered for the Foundry importer.</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit from another language, then override. See the <a href="Spec_Copy.md">Copy spec</a> for every <code>_copy</code> key — <code>_mod</code>, <code>_templates</code>, <code>_preserve</code>, and the identity keys (<code>className</code>, <code>classSource</code>, <code>shortName</code>, <code>subclassShortName</code>, <code>subclassSource</code>, <code>level</code>, <code>raceName</code>, <code>raceSource</code>, <code>pantheon</code>).</td></tr>
  </tbody>
</table>

The object is closed (`additionalProperties: false`) — an unrecognised key is a validation error.

---

## Examples

### Example 1: A row from a 2014-style language table

```json
{
  "name": "Saltmere Cant",
  "source": "MyBrew",
  "page": 9,
  "type": "standard",
  "typicalSpeakers": ["Saltmere fishers", "{@creature merfolk}"],
  "script": "Common"
}
```

### Example 2: A row from a 2024-style language table

```json
{
  "name": "Brinetongue",
  "source": "MyBrew",
  "page": 9,
  "type": "rare",
  "origin": "The drowned cities of the Saltmere"
}
```

### Example 3: Full language

A secret language with dialects, a description, a font for its script, and an alphabet chart as inline fluff.

```json
{
  "name": "Knot-Speech",
  "source": "MyBrew",
  "page": 10,
  "additionalSources": [{ "source": "MyBrew", "page": 140 }],
  "type": "secret",
  "typicalSpeakers": ["Harbor Wardens", "{@class rogue||rogues} of the Greywater docks"],
  "script": "Knotwork",
  "dialects": ["Wet Hand", "Dry Hand"],
  "fonts": ["https://example.com/fonts/Knotwork.otf"],
  "entries": [
    "Knot-speech is tied, not spoken. A message is a cord of knots read by touch, which makes it as useful in the dark as in a crowd.",
    "Tying or reading a message takes one minute for every ten words. A creature that doesn't know knot-speech sees only a tangled cord, and can tell it is a message with a successful DC 15 Intelligence ({@skill Investigation}) check."
  ],
  "fluff": {
    "entries": [
      "The Harbor Wardens teach the Dry Hand to their own and say the Wet Hand, the smugglers' variant, doesn't exist."
    ],
    "images": [
      {
        "type": "image",
        "href": {
          "type": "external",
          "url": "https://example.com/img/knotwork-alphabet.webp"
        },
        "title": "The twenty-two knots of the Dry Hand"
      }
    ]
  }
}
```

---

## Linking to a language

In text, use the language tag: `{@language Saltmere Cant|MyBrew}`.

---

## Fluff

Lore and pictures can go inside the entry (`fluff`, as in Example 3) or in a separate `languageFluff` array, matched by `name` + `source` — see [languagefluff-conversion.md](languagefluff-conversion.md). With the separate array, set `hasFluff` and/or `hasFluffImages` on the language, or the site never looks for it.

---

## Common Mistakes

1. **`typicalSpeakers` as one string.** It is an array, one group per item: `["Dwarves", "Giants"]`, not `"Dwarves, Giants"`.
2. **A capitalised or invented `type`.** Only `"standard"`, `"rare"`, `"exotic"` and `"secret"` validate. If none fits, leave `type` out.
3. **Mixing the two styles.** A 2024 table gives an origin, not speakers or a script. Don't invent the missing columns.
4. **Writing the dialect sentence.** `dialects` generates it. Put only the names in the array.
5. **Different spellings of one script.** `"Elvish"` on one language and `"Elven"` on another become two filter values.
6. **A page link in `fonts`.** Each item must be the URL of the font file itself, or the Fonts tab shows nothing useful.
7. **A `languageScript` array.** The site's own data keeps a table of scripts and their fonts under that name, but the homebrew schema has no such array, so a file with one fails validation. Put `fonts` on each language.

---

## Schema References

- **Language schema:** `5etools-utils/schema/brew/languages.json` (v1.2.0) — `#/$defs/language`.
- **Fluff:** `5etools-utils/schema/brew/fluff-languages.json` — [languagefluff-conversion.md](languagefluff-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
