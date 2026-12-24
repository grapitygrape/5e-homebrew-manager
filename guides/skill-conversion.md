# Skills `skill`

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
  "skill": [ ... ]
}
```

---

## What is a skill?

A **skill** entry describes a skill a character can be proficient in: its name, the ability it normally uses, and what it covers. Add one when a source introduces a new skill (Psionics, Engineering, Seafaring) or rewrites an existing one.

Skills have no list page on the site. An entry is the text of the popup that opens when a reader hovers over a <code>{@skill Name|Source}</code> link, with the ability shown in italics above the description. So the entry is only seen where something links to it: write the tag wherever the rest of the file mentions the skill.

A skill entry is description only; on its own it grants nothing. Proficiency comes from whatever grants it. In a `skillProficiencies` or `startingProficiencies.skills` block, or in a creature's `skill` object, a homebrew skill is written as a lowercase `"name|source"` key, for example `"clockwork|mysource": true` (a creature gives its bonus instead: `"clockwork|mysource": "+5"`). The site then links that key to this entry.

<code>name</code>, <code>source</code> and <code>entries</code> are required (or <code>_copy</code> alone, see below).

---

## Property Reference

### Required

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The skill's name, as it is written in <code>{@skill …}</code> links.</div>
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
    <div class="prop-card-val">What the skill covers and when the DM calls for it (strings and entry objects).</div>
  </div>
</div>

### Optional

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>ability</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">
      The ability the skill normally uses, as a lowercase three-letter code: <span class="schema-enum" data-enum="abilityAbbreviations"><code>"str"</code>, <code>"dex"</code>, <code>"con"</code>, <code>"int"</code>, <code>"wis"</code>, <code>"cha"</code></span>. The popup shows it as "Ability: Intelligence". One code only, not an array. If a skill has no fixed ability, leave it out and say so in <code>entries</code>.
      <pre><code class="language-json">"ability": "int"</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>page</code>
      <span class="prop-type">integer | string</span>
    </div>
    <div class="prop-card-val">Page number in the source book, shown at the foot of the popup.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>reprintedAs</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Newer printings that replace this one, as UIDs. <pre><code class="language-json">"reprintedAs": ["Seafaring|MyNewBrew"]</code></pre>
      An entry may be an object instead, with <code>uid</code> (required) plus <code>tag</code> or <code>edition</code> (<code>"classic"</code> or <code>"one"</code>). With only a <code>uid</code>, use the bare string.
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>_copy</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Start from another skill and change parts of it. An entry with <code>_copy</code> needs nothing else; anything it does set replaces the copied value. See the <a href="Spec_Copy.md">Copy spec</a>.</div>
  </div>
</div>

---

## Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>The skill's name (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>What the skill covers (required).</td></tr>
    <tr><td><code>ability</code></td><td>string</td><td>The usual ability, as a three-letter code.</td></tr>
    <tr><td><code>page</code></td><td>integer | string</td><td>Page number in the source.</td></tr>
    <tr><td><code>reprintedAs</code></td><td>array</td><td>Newer printings that replace this one.</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit from another skill, then override. See the <a href="Spec_Copy.md">Copy spec</a>.</td></tr>
  </tbody>
</table>

The skill object is closed (`additionalProperties: false`): an unknown key is a validation error. There is no `alias`, `otherSources` or fluff.

---

## Examples

### Example 1: Minimal skill

```json
{
  "name": "Seafaring",
  "source": "MySource",
  "entries": [
    "Your Wisdom (Seafaring) check covers reading the weather at sea, handling a vessel in rough water, and judging a ship's condition at a glance."
  ]
}
```

### Example 2: Full skill

A new Intelligence skill with a list of typical uses. Other entries in the file link to it with <code>{@skill Clockwork|MySource}</code>.

```json
{
  "name": "Clockwork",
  "source": "MySource",
  "page": 23,
  "ability": "int",
  "entries": [
    "Your Intelligence (Clockwork) check measures your ability to understand, repair and sabotage machines driven by springs, gears and escapements. The DM might call for one when you try to do any of the following:",
    {
      "type": "list",
      "items": [
        "Work out what an unfamiliar mechanism does",
        "Reset a triggered mechanical trap so that it can fire again",
        "Wind an automaton that has run down, or stop one safely"
      ]
    },
    "A creature proficient with {@item tinker's tools|phb} can use them to make this check with advantage when it has at least 1 minute to work."
  ]
}
```

### Example 3: Copying an official skill

Reprints the 2014 Arcana skill under the homebrew source, then adds a paragraph to it. The file's <code>_meta</code> must declare where the copied skill comes from: <code>"dependencies": { "skill": ["PHB"] }</code> (see [Spec_Copy.md](Spec_Copy.md)).

```json
{
  "name": "Arcana",
  "source": "MySource",
  "_copy": {
    "name": "Arcana",
    "source": "PHB",
    "_mod": {
      "entries": {
        "mode": "appendArr",
        "items": "In this setting, an Intelligence (Arcana) check is also used to read ley-line charts."
      }
    }
  }
}
```

---

## Common Mistakes

1. **Expecting the entry to grant anything.** It only supplies the hover text. Proficiency comes from a `"name|source": true` key in `skillProficiencies` on a background, ancestry, class or feat.
2. **Leaving the source off a link.** <code>{@skill Clockwork}</code> looks in the 2014 Player's Handbook and finds nothing. Homebrew needs <code>{@skill Clockwork|MySource}</code>.
3. **Writing the ability in full or in capitals.** <code>"Intelligence"</code> and <code>"INT"</code> fail; the value is <code>"int"</code>.
4. **An array of abilities.** `ability` takes one code. Describe alternatives in `entries`.
5. **Adding a skill entry for an official skill you only mention.** <code>{@skill Stealth}</code> already links to the official text; a homebrew entry is only for a new or changed skill.

---

## Schema References

- **Skill schema:** `5etools-utils/schema/brew/skills.json` — `#/$defs/skill`
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
- **Entry types:** `5etools-utils/schema/brew/entry.json`
- **`_meta` block:** [meta.md](meta.md)
