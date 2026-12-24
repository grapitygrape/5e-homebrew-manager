# Encounter Shapes `encounterShape`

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
  "encounterShape": [ ... ]
}
```

---

## What is an encounter shape?

An **encounter shape** is a recipe for the make-up of a fight: how many kinds of creature there are, how many of each, and how much of the encounter's XP budget each kind gets. "Boss", "Boss with Minions", "Duo", "Trio" and "Horde" are the official ones.

Shapes are used in one place: the Encounter Builder on the site's Bestiary page. Its random-encounter row has a difficulty menu and a shape menu. The shape menu lists "Random", then every loaded shape by name, then "Custom". When the reader picks a shape and generates an encounter, the builder works out the party's XP budget for that difficulty and fills the shape with creatures from the filtered bestiary list.

A shape holds no creatures and no text. It never names a monster; it only says "one creature worth about half the budget, and four to eight more sharing the rest". There is no list page and no popup for a shape; the only thing a reader sees of it is its name in the menu.

This type is for sources that describe encounter make-ups in general terms (an "elite and escorts" pattern, a "pack" pattern). A specific fight with named creatures belongs in the adventure text; a table of things to meet is an `encounter` ([encounter-conversion.md](encounter-conversion.md)).

<code>name</code>, <code>source</code> and <code>shapeTemplate</code> are required (or <code>_copy</code> alone).

---

## How a shape is read

```
encounterShape
└─ shapeTemplate: [ layout, layout, … ]     alternative layouts; the builder may use any of them
   └─ groups: [ group, group, … ]           one group = one kind of creature
      ├─ count                              how many of that creature
      └─ ratio                              the group's share of the XP budget (0 to 1)
```

- **Layouts are alternatives.** A shape with three layouts gives the builder three ways to build the fight; it tries them all and picks among those that can be filled.
- **A group is one stat block.** A group with a count of 4 is four of the same creature.
- **`ratio` splits the budget.** A group with `ratio` 0.5 gets half of the encounter's XP budget, divided evenly between its creatures. Within a layout the ratios should add up to 1.
- **A group without `ratio` takes what is left.** The site adds up the ratios that are given and shares the remainder equally between the groups that have none. A layout whose only group has no ratio gives that group the whole budget.
- **Ranges make the result vary.** A count or ratio given as a range is tried at its lowest, at its highest and at a random point between.

---

## Property Reference

### The shape

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>name</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The shape's name, as it appears in the Encounter Builder's shape menu (required). Keep it short. Don't use "Random" or "Custom" with the source "Generic"; the builder keeps those two for itself.</div>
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
      <code>shapeTemplate</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The layouts (required). At least one, no duplicates. Each item is a layout object with one key, <code>groups</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>page</code>
      <span class="prop-type">integer | string</span>
    </div>
    <div class="prop-card-val">Page number in the source book. The builder doesn't show it.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>otherSources</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Other sources that print this same shape, as <code>{ "source": "…", "page": 1 }</code> objects. The builder doesn't show it.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>referenceSources</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Sources that mention this shape without reprinting it. The builder doesn't show it.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>reprintedAs</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">Newer printings that replace this one, as UIDs (<code>"Elite and Escorts|MyNewBrew"</code>).</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>_copy</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">Start from another shape and change parts of it. An entry with <code>_copy</code> needs nothing else; anything it does set replaces the copied value. See the <a href="Spec_Copy.md">Copy spec</a>.</div>
  </div>
</div>

### A layout (an item of `shapeTemplate`)

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>groups</code>
      <span class="prop-type">array</span>
    </div>
    <div class="prop-card-val">The groups of creatures in this layout (required). At least one. Official shapes list the strongest group first.</div>
  </div>
</div>

### A group (an item of `groups`)

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>count</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">
      How many creatures are in the group (required). One of three forms:
      <ul>
        <li><code>{ "exact": 1 }</code> — a fixed number.</li>
        <li><code>{ "min": 2, "max": 4 }</code> — a whole number in a range.</li>
        <li><code>{ "formulaMin": "players", "formulaMax": "players * 2" }</code> — a range worked out from the party's size.</li>
      </ul>
      Counts are whole numbers; fractions are not allowed here.
    </div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>ratio</code>
      <span class="prop-type">object</span>
    </div>
    <div class="prop-card-val">
      The group's share of the XP budget, from 0 to 1 (optional). One of two forms:
      <ul>
        <li><code>{ "exact": 0.5 }</code> — a fixed share.</li>
        <li><code>{ "min": 0.5, "max": 0.6 }</code> — a share in a range.</li>
      </ul>
      Any of these numbers can be a fraction object instead, for shares that don't have a tidy decimal: <code>{ "exact": { "num": 1, "denom": 3 } }</code>. Formulas are not allowed in a ratio. Leave <code>ratio</code> out to give the group whatever the other groups leave.
    </div>
  </div>
</div>

### Inside `count` and `ratio`

<div class="prop-cards">
  <div class="prop-card">
    <div class="prop-card-key">
      <code>exact</code>
      <span class="prop-type">integer | number | object</span>
    </div>
    <div class="prop-card-val">A fixed value. An integer in <code>count</code>; a number or a fraction object in <code>ratio</code>. It is used alone, never with <code>min</code>/<code>max</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>min</code>
      <span class="prop-type">integer | number | object</span>
    </div>
    <div class="prop-card-val">The low end of a range. Always paired with <code>max</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>max</code>
      <span class="prop-type">integer | number | object</span>
    </div>
    <div class="prop-card-val">The high end of a range. Always paired with <code>min</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>formulaMin</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The low end of a count, as arithmetic in a string. The word <code>players</code> stands for the number of characters in the party: <code>"players"</code>, <code>"players + 3"</code>, <code>"2"</code>. Only in <code>count</code>, and always paired with <code>formulaMax</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>formulaMax</code>
      <span class="prop-type">string</span>
    </div>
    <div class="prop-card-val">The high end of a count, written the same way: <code>"players * 2"</code>.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>num</code>
      <span class="prop-type">number</span>
    </div>
    <div class="prop-card-val">The top of a fraction object (1 or more). <code>{ "num": 1, "denom": 3 }</code> is one third.</div>
  </div>
  <div class="prop-card">
    <div class="prop-card-key">
      <code>denom</code>
      <span class="prop-type">number</span>
    </div>
    <div class="prop-card-val">The bottom of a fraction object (1 or more).</div>
  </div>
</div>

---

## Complete Property Index

<table>
  <thead><tr><th>Property</th><th>Type</th><th>Notes</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td>string</td><td>Name shown in the Encounter Builder's shape menu (required).</td></tr>
    <tr><td><code>source</code></td><td>string</td><td>Source identifier — a <code>_meta.sources[].json</code> value (required).</td></tr>
    <tr><td><code>shapeTemplate</code></td><td>array</td><td>Alternative layouts, each <code>{ "groups": [ … ] }</code> (required).</td></tr>
    <tr><td><code>page</code></td><td>integer | string</td><td>Page number in the source.</td></tr>
    <tr><td><code>otherSources</code></td><td>array</td><td>Other sources that print this shape.</td></tr>
    <tr><td><code>referenceSources</code></td><td>array</td><td>Sources that mention this shape.</td></tr>
    <tr><td><code>reprintedAs</code></td><td>array</td><td>Newer printings that replace this one.</td></tr>
    <tr><td><code>_copy</code></td><td>object</td><td>Inherit from another shape, then override. See the <a href="Spec_Copy.md">Copy spec</a>.</td></tr>
  </tbody>
</table>

Every object in a shape is closed: an unknown key is a validation error. There is no `entries` property, so a shape can't carry a description.

---

## Examples

### Example 1: Minimal shape

One layout with one group and no ratio: a single creature that takes the whole budget.

```json
{
  "name": "Lone Hunter",
  "source": "MySource",
  "shapeTemplate": [
    {
      "groups": [{ "count": { "exact": 1 } }]
    }
  ]
}
```

### Example 2: Full shape with alternative layouts

"Elite and Escorts" has three layouts. In the first, one creature takes 50–60% of the budget and a pack sized to the party shares the rest. In the second, a lieutenant is added with a quarter of the budget. In the third, two equal elites take a third each, written as fractions, and one to three escorts share the last third.

```json
{
  "name": "Elite and Escorts",
  "source": "MySource",
  "page": 18,
  "shapeTemplate": [
    {
      "groups": [
        {
          "count": { "exact": 1 },
          "ratio": { "min": 0.5, "max": 0.6 }
        },
        {
          "count": { "formulaMin": "players", "formulaMax": "players * 2" }
        }
      ]
    },
    {
      "groups": [
        {
          "count": { "exact": 1 },
          "ratio": { "exact": 0.5 }
        },
        {
          "count": { "exact": 1 },
          "ratio": { "exact": 0.25 }
        },
        {
          "count": { "min": 2, "max": 4 },
          "ratio": { "exact": 0.25 }
        }
      ]
    },
    {
      "groups": [
        {
          "count": { "exact": 2 },
          "ratio": { "exact": { "num": 2, "denom": 3 } }
        },
        {
          "count": { "min": 1, "max": 3 },
          "ratio": { "exact": { "num": 1, "denom": 3 } }
        }
      ]
    }
  ]
}
```

### Example 3: Copying a shape

A second name for the shape in Example 2, for a source that uses the same pattern under two headings. Because it copies an entry in the same file, <code>_meta.internalCopies</code> must list <code>"encounterShape"</code> (see [meta.md](meta.md)).

```json
{
  "name": "Warlord and Guard",
  "source": "MySource",
  "_copy": {
    "name": "Elite and Escorts",
    "source": "MySource"
  }
}
```

---

## Common Mistakes

1. **Naming creatures.** A shape has nowhere to put them. The builder chooses creatures from the bestiary list; the shape only sets how many and how strong.
2. **Ratios as percentages.** Half the budget is `0.5`, not `50`.
3. **Ratios that add up to more than 1.** Nothing is left for a group without a ratio, and the encounter comes out over budget.
4. **A bare number.** `"count": 2` and `"ratio": 0.5` fail. Both are objects: `{ "exact": 2 }`, `{ "exact": 0.5 }`.
5. **A ratio on a group of two meant as "each".** The ratio is for the whole group and is divided between its creatures. Two elites at a third of the budget each are one group with a ratio of two thirds.
6. **Mixing forms.** `exact` with `min`, or `min` with `formulaMax`, is rejected. Use one form per value.
7. **A formula in `ratio`, or a fraction in `count`.** Formulas are for counts only; fraction objects are for ratios only.
8. **Formulas as numbers.** `formulaMin` and `formulaMax` are strings, even when the value is fixed: `"2"`, not `2`.
9. **Expecting text to show.** There is no description. If the source explains when to use the pattern, put that in a `variantrule` and name the shape after it.

---

## Schema References

- **Encounter shape schema:** `5etools-utils/schema/brew/encounterbuilder.json` — `#/$defs/encounterShape`, with `#/$defs/_shapeTemplateItem` for a layout and `#/$defs/_shapeTemplateGroup` for a group
- **Encounter tables:** [encounter-conversion.md](encounter-conversion.md)
- **Copy / inheritance:** [Spec_Copy.md](Spec_Copy.md)
- **`_meta` block:** [meta.md](meta.md)
