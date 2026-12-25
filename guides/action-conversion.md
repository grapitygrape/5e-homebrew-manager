# Actions `action`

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
  "action": [ ... ]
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
    <div class="prop-card-val">The action's display name.</div>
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
      <code>page</code>
      <span class="prop-type">integer</span>
    </div>
    <div class="prop-card-val">Page number in the source book. Required by the schema; use <code>1</code> for homebrew-only actions.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>entries</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Description and mechanics. Can include plain strings and entry objects.</div>
  </div>
</div>

### Optional

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>time</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Action cost. Each entry is an object with <code>number</code> (integer, usually <code>1</code>) and <code>unit</code> (string). Valid <code>unit</code> values: <code>"action"</code>, <code>"bonus"</code>, <code>"reaction"</code>.
      <pre><code class="language-json">"time": [{ "number": 1, "unit": "reaction" }]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>fromVariant</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">
      Links the action to a variant rule.
      <pre><code class="language-json">"fromVariant": "Variant: Dismounting|PHB"</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>seeAlsoAction</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Related action names for cross-reference, rendered as a "See Also" footnote. At least one entry if present, and duplicates are rejected.
      <pre><code class="language-json">"seeAlsoAction": ["Attack", "Shove|DMG"]</code></pre>
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>reprintedAs</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">
      Links to updated versions of this action in newer sources.
      Each entry is either a bare UID string, or an object when the reprint needs more than a UID:
      <ul>
        <li><code>uid</code> <span class="prop-type">string</span> (required) — the reprint's UID, e.g. <code>"longsword|xphb"</code>.</li>
        <li><code>tag</code> <span class="prop-type">string</span> — the renderer tag to link through (e.g. <code>"creature"</code>), for when the reprint is a different kind of entity.</li>
        <li><code>edition</code> <span class="prop-type">string</span> — <code>"classic"</code> or <code>"one"</code>, disambiguating a reprint that exists in both rule sets.</li>
      </ul>
      The object form must carry at least one key besides <code>uid</code> — with only a <code>uid</code>, use the bare string instead. No other keys are allowed, and duplicate entries are rejected.
      <pre><code class="language-json">"reprintedAs": [{ "uid": "NAME|XPHB", "edition": "one" }]</code></pre>
    </div>
  </div>
</div>

---

## Inline Tags

| Tag                 | Example                   | Use                    |
| ------------------- | ------------------------- | ---------------------- |
| `{@action Name}`    | `{@action Attack}`        | Link to another action |
| `{@spell name}`     | `{@spell fireball}`       | Link to a spell        |
| `{@condition name}` | `{@condition grappled}`   | Link to a condition    |
| `{@status name}`    | `{@status concentration}` | Link to a status       |

---

## Examples

### Example 1: Standard Action (Shoulder Through)

A standard combat action that uses 1 action and references a condition.

```json
{
  "name": "Shoulder Through",
  "source": "MyBrew",
  "page": 12,
  "time": [{ "number": 1, "unit": "action" }],
  "entries": [
    "You lower your shoulder and force a path through a crowd. Choose one creature within your reach that is no more than one size larger than you, and make a Strength (Athletics) check contested by its Strength (Athletics) check.",
    "If you win, you move through its space without spending extra movement. If you lose, the creature can use its reaction to give you the {@condition grappled} condition."
  ],
  "seeAlsoAction": ["Shove", "Brace|MyBrew"]
}
```

### Example 2: Action with Nested Entries (Rally)

A complex action using nested headers and text to outline detailed rules.

```json
{
  "name": "Rally",
  "source": "MyBrew",
  "page": 13,
  "time": [{ "number": 1, "unit": "action" }],
  "entries": [
    "When you take the Rally action, one ally within 30 feet who can hear you has {@variantrule Advantage|XPHB} on the next saving throw it makes before the start of your next turn.",
    {
      "type": "entries",
      "entries": [
        {
          "type": "entries",
          "name": "Rallying from Cover",
          "entries": [
            "You can take this action while you have the {@condition Prone|XPHB} condition, but your ally must then be within 10 feet of you."
          ]
        }
      ]
    }
  ],
  "seeAlsoAction": ["Help|XPHB"]
}
```

### Example 3: Reaction Action (Interpose)

An action triggered as a reaction to a specific combat event.

```json
{
  "name": "Interpose",
  "source": "MyBrew",
  "page": 13,
  "time": [{ "number": 1, "unit": "reaction" }],
  "entries": [
    "You can step in front of an ally when a creature you can see hits it with a melee attack. To do so, you must be within 5 feet of the ally. You use your reaction, swap places with it, and take the attack's damage in its place."
  ]
}
```

---

## Foundry VTT

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>foundryImg</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">Icon image path for Foundry VTT.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>foundrySystem</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Override dnd5e system fields in Foundry VTT.</div>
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
    <div class="prop-card-val">Foundry VTT dnd5e v4+ activity configurations.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>foundryAdvice</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Advice entry rendered for the Foundry importer.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>_foundryMerge</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Controls whether Foundry system/flags objects are merged with base values rather than overwritten. E.g. <code>{ "system": true }</code>.</div>
  </div>
</div>

---

## Schema Reference

Actions are validated against `5etools-utils/schema/brew/actions.json`.
