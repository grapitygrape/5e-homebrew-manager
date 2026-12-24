# Creature Builder Templates `makebrewCreatureTrait` / `makebrewCreatureAction`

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
  "makebrewCreatureTrait": [ ... ],
  "makebrewCreatureAction": [ ... ]
}
```

---

## What are these?

The site's homebrew builder has a creature editor with two buttons, **Add Predefined Trait** and **Add Predefined Action**. Each opens a search over a list of ready-made traits and actions (Pack Tactics, Magic Resistance, a breath weapon), and the one picked is copied into the creature being built.

`makebrewCreatureTrait` and `makebrewCreatureAction` add entries to those two lists. They are **templates for people building creatures**, not creature content: nothing in these arrays appears on a stat block, in the bestiary, or in search until someone picks it in the builder.

Write them when a source is a monster-building toolkit: a book of reusable traits and actions meant to be bolted onto new creatures. If a trait belongs to one creature, write it in that creature's `trait` array instead ([monster guide](monster-conversion.md)). The table-style features with suggested CR adjustments are a different type again ([`monsterfeatures`](monsterfeatures-conversion.md)).

The two arrays have the same shape. `name`, `source` and `entries` are required.

---

## Property Reference

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The trait's or action's name (required). It is what the builder's search matches, and it becomes the name on the creature, so include a recharge or use limit the way a stat block would: <code>"Ember Cough (Recharge 5-6)"</code>.</div>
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
    <div class="prop-card-val">The text copied into the creature (required). Write it as a stat block would, with the usual tags (<code>{@atk mw}</code>, <code>{@hit …}</code>, <code>{@h}</code>, <code>{@damage …}</code>, <code>{@dc …}</code>, <code>{@condition …}</code>), and use the variables below wherever the text names the creature or depends on its numbers.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>reprintedAs</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">References to a newer printing of the same template, as <code>"Name|Source"</code> strings. Rarely needed.</div>
  </div>
</div>

### Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Name shown in the builder's search and on the creature (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>reprintedAs</code></td><td>array</td><td>Newer printings, as <code>"Name|Source"</code>.</td></tr>
    <tr><td><code>entries</code></td><td>array</td><td>Text copied into the creature, with <code>&lt;$…$&gt;</code> variables (required).</td></tr>
  </tbody>
</table>

The object is closed (`additionalProperties: false`) — an unrecognised key is a validation error. Each array, if present, needs at least one entry.

---

## Variables

A variable is written `<$name$>` or `<$name__detail$>` (two underscores before the detail). When a builder picks the template, each variable is replaced with a value worked out from the creature as it stands at that moment: its name, size, ability scores and challenge rating. The result is ordinary text; it doesn't update if the creature is changed afterwards.

The example results are for a Large creature named "Ashen Hound" with 16 in each ability score and a +2 proficiency bonus.

<table>
  <thead><tr><th>Variable</th><th>Becomes</th><th>Example result</th></tr></thead>
  <tbody>
    <tr><td><code>&lt;$name$&gt;</code></td><td>The creature's full name, as typed.</td><td>Ashen Hound</td></tr>
    <tr><td><code>&lt;$short_name$&gt;</code></td><td>The short name with its article, for mid-sentence use. A named creature gets no article.</td><td>the ashen hound</td></tr>
    <tr><td><code>&lt;$title_short_name$&gt;</code></td><td>The same, capitalised to start a sentence.</td><td>The ashen hound</td></tr>
    <tr><td><code>&lt;$dc__con$&gt;</code></td><td>A save DC: 8 + the ability's modifier + the proficiency bonus for the creature's CR.</td><td>13</td></tr>
    <tr><td><code>&lt;$spell_dc__cha$&gt;</code></td><td>A spell save DC, worked out the same way.</td><td>13</td></tr>
    <tr><td><code>&lt;$to_hit__str$&gt;</code></td><td>An attack bonus with its sign: the ability's modifier + proficiency bonus.</td><td>+5</td></tr>
    <tr><td><code>&lt;$damage_mod__str$&gt;</code></td><td>The ability's modifier as it follows damage dice, with its own spacing; empty when the modifier is 0.</td><td>&nbsp;+ 3</td></tr>
    <tr><td><code>&lt;$damage_avg__7+str$&gt;</code></td><td>The detail worked out as arithmetic and rounded down. An ability abbreviation stands for its modifier, and <code>size_mult</code> for the size multiplier.</td><td>10</td></tr>
    <tr><td><code>&lt;$size_mult__2$&gt;</code></td><td>The detail times the size multiplier: 1 for Medium and smaller, 2 for Large, 3 for Huge, 4 for Gargantuan. With no detail, the multiplier itself.</td><td>4</td></tr>
  </tbody>
</table>

The ability in the detail is one of <span class="schema-enum" data-enum="abilityAbbreviations"><code>"str"</code>, <code>"dex"</code>, <code>"con"</code>, <code>"int"</code>, <code>"wis"</code>, <code>"cha"</code></span>, without quotes.

Three rules keep the variables working:

- **Don't write the article.** `<$short_name$>` already includes "the". "The `<$short_name$>` howls" gives "The the ashen hound howls"; start a sentence with `<$title_short_name$>` instead.
- **Write `<$damage_mod__str$>` straight after the dice, with no space or sign of your own:** `{@damage 2d6<$damage_mod__str$>}` gives `{@damage 2d6 + 3}`.
- **Keep the average and the dice in step.** The average of 2d6 is 7, so the matching average is `<$damage_avg__7+str$>`. For dice that grow with size, multiply both: `<$damage_avg__(size_mult*3.5)+str$>` beside `{@damage <$size_mult__1$>d6<$damage_mod__str$>}`.

Parentheses in a `damage_avg` detail are ignored, so write it so that ordinary precedence (multiplication before addition) gives the right answer, as above.

An unknown variable name is left in the text as written.

---

## Examples

### Example 1: One trait

A trait with no numbers in it; the only variable is the creature's name.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "CinderwoodBestiaryKit",
        "abbreviation": "CBK",
        "full": "The Cinderwood Bestiary Kit",
        "version": "1.0.0",
        "authors": ["Your Name"]
      }
    ],
    "dateAdded": 1768435200,
    "dateLastModified": 1768435200,
    "edition": "classic"
  },
  "makebrewCreatureTrait": [
    {
      "name": "Ash Walker",
      "source": "CinderwoodBestiaryKit",
      "entries": [
        "<$title_short_name$> leaves no tracks in ash, soot, or cinders, and it ignores {@quickref difficult terrain||3} made of them."
      ]
    }
  ]
}
```

### Example 2: Traits and actions with scaling numbers

Two traits and two actions. The save DCs, the attack bonus and the damage all follow the creature's ability scores and CR; the bite's dice also grow with its size.

```json
{
  "_meta": {
    "sources": [
      {
        "json": "CinderwoodBestiaryKit",
        "abbreviation": "CBK",
        "full": "The Cinderwood Bestiary Kit",
        "version": "1.0.0",
        "authors": ["Your Name"]
      }
    ],
    "dateAdded": 1768435200,
    "dateLastModified": 1768435200,
    "edition": "classic"
  },
  "makebrewCreatureTrait": [
    {
      "name": "Smoldering Hide",
      "source": "CinderwoodBestiaryKit",
      "entries": [
        "A creature that touches <$short_name$> or hits it with a melee attack while within 5 feet of it takes 3 ({@damage 1d6}) fire damage."
      ]
    },
    {
      "name": "Choking Smoke (1/Day)",
      "source": "CinderwoodBestiaryKit",
      "entries": [
        "When <$short_name$> is reduced to half its hit points or fewer, smoke pours from its body. Each creature within 10 feet of it must succeed on a DC <$dc__con$> Constitution saving throw or be {@condition poisoned} until the end of its next turn.",
        "The smoke lingers until the start of <$short_name$>'s next turn, and the area is heavily obscured."
      ]
    }
  ],
  "makebrewCreatureAction": [
    {
      "name": "Cinder Bite",
      "source": "CinderwoodBestiaryKit",
      "entries": [
        "{@atk mw} {@hit <$to_hit__str$>} to hit, reach 5 ft., one target. {@h}<$damage_avg__(size_mult*4.5)+str$> ({@damage <$size_mult__1$>d8<$damage_mod__str$>}) piercing damage plus 3 ({@damage 1d6}) fire damage."
      ]
    },
    {
      "name": "Ember Cough (Recharge 5-6)",
      "source": "CinderwoodBestiaryKit",
      "entries": [
        "<$title_short_name$> coughs burning embers in a 15-foot cone. Each creature in that area must make a DC <$dc__con$> Dexterity saving throw, taking 14 ({@damage 4d6}) fire damage on a failed save, or half as much damage on a successful one."
      ]
    }
  ]
}
```

Picked for a Large creature named "Ashen Hound" with Strength 16 and a +2 proficiency bonus, Cinder Bite is copied in as: "{@atk mw} {@hit +5} to hit, reach 5 ft., one target. {@h}12 ({@damage 2d8 + 3}) piercing damage plus 3 ({@damage 1d6}) fire damage."

---

## Common Mistakes

1. **Using these arrays for a creature's own traits.** Nothing here is shown on a stat block. A creature's traits and actions go in the `monster` entry.
2. **Hard-coding the creature's name.** "The wolf has advantage…" reads wrongly on every other creature. Use `<$short_name$>` or `<$title_short_name$>`.
3. **"The `<$short_name$>`".** The article is already included.
4. **A single underscore: `<$dc_con$>`.** The name and the detail are separated by two underscores. With one, the variable isn't recognised and is left in the text.
5. **A fixed average beside variable dice** (or the reverse). The two must be built from the same numbers.
6. **Leaving out `entries`.** All three of `name`, `source` and `entries` are required.

---

## Schema References

- **Schema:** `5etools-utils/schema/brew/makebrew-creature.json` (`#/properties/makebrewCreatureTrait`, `#/properties/makebrewCreatureAction`)
- **Creatures:** [monster-conversion.md](monster-conversion.md)
- **Feature-picker entries with CR adjustments:** [monsterfeatures-conversion.md](monsterfeatures-conversion.md)
- **`_meta` block:** [meta.md](meta.md)
