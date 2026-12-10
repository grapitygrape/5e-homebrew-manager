# Foundry Fields Reference

This is the reference for the `foundry*` fields on a 5etools homebrew entry: `foundryActivities`, `foundryEffects`, `foundryImg` and `foundrySystem`. They are Plutonium's side data. Plutonium reads them each time someone imports the entry into Foundry, so a fix made here reaches every world that imports it.

Three other places describe the same things, and none of them is enough alone:

- The dnd5e wiki ([Activities](https://github.com/foundryvtt/dnd5e/wiki/Activities)) describes the item sheet. It names no JSON fields and says nothing about scaling modes.
- The homebrew schema, [`util-foundry.json`](https://github.com/TheGiddyLimit/5etools-utils/blob/master/schema/brew/util-foundry.json) in 5etools-utils, has every field's shape. This guide doesn't copy it, and the Parser's **Validate** checks it.
- The conversion guides list each field in one line, in a card.

What the schema can't say is what Plutonium *does* with the fields. That is this guide. It was checked against Plutonium 3.16.2 and dnd5e 6.1.0.

---

## Where the fields go

Put them on the entry itself. Plutonium also reads a top-level `foundrySpell` or `foundryItem` array in a homebrew file (and the same for other types), and it reads its own bundled data. When more than one of these has a field, the first in this list wins:

1. The automation add-on module
2. Fields on the entry (this guide)
3. Prerelease data
4. Homebrew arrays (`foundrySpell`, `foundryItem`, ...)
5. Plutonium's internal data

The winner is chosen field by field. A lower source fills in a field the winner doesn't have. When the winner has the field, a lower source is added only if the winner names that field in `_foundryMerge`.

The Parser's **Merge into entry** writes to the entry, not to one of the arrays. (Plutonium 3.16.2: `SideDataMatcherBase._pGetSideLoadedMatch`.)

Class and subclass features are the exception. The schema doesn't allow `foundryActivities`, `foundryEffects` or `foundrySystem` on them, only `foundryImg`. Their activities, effects and `system` go in a top-level `foundryClassFeature` or `foundrySubclassFeature` record, named the same way as the feature: `name`, `source`, `className`, `classSource` and `level`, plus `subclassShortName` and `subclassSource` for a subclass feature. In that record the fields are `activities`, `effects` and `system`. Merge writes that record, beside the feature's `foundryImg`.

---

## `foundryActivities` is all or nothing

If an entry has `foundryActivities`, Plutonium uses that list **in place of** its own activities. It does not add to them. List only a save activity on a spell, and the spell has only a save activity; the attack or utility activity Plutonium would have made is gone.

So the list has to be complete. Merge follows the same rule: taking activities from a Foundry copy writes every activity of that copy and replaces the old list. (Plutonium 3.16.2: `_pGetMergedActivitiesSystem_pMutApplyActivities`.)

---

## Sparse form

Write only what differs from dnd5e's blank activity of that type. Plutonium (through dnd5e) fills in the rest. Merge does this for you, by these rules:

- **No `_id` and no `sort`.** An activity gets its id from Plutonium. Use [`foundryId`](#links-between-activities-and-effects) only when something points at the activity.
- **`type` is always kept.**
- **Objects are compared key by key.** Only the keys that differ are written.
- **Arrays and plain values are kept whole when they differ.** A damage part is written in full, because half an array would mean something else.
- **Array elements lose their `_id` and their empty values.** Inside each element (a damage part or a summon profile, for example), Merge drops `_id` and any value that is `""`, `null`, `[]` or `{}`, at every depth. `false` and `0` stay. An element that empties out stays as `{}`, since an empty summon profile still means one profile. Plutonium fills dnd5e's defaults back in. Arrays of plain values, such as `save.ability`, are left alone, and so are the `effects` links on an activity.
- **Inherited blocks are dropped.** `activation`, `duration`, `range` and `target` with `override: false` just repeat the item's, so they're left out. With `override: true` they are kept.
- **Empty `flags` are dropped.**
- **Spent uses are dropped.** `uses.spent` belongs to one character's sheet, so every import starts with full uses.
- **A description keeps only its chat flavor.** `description.value` is the world's prose, so it's left out. A chat flavor is written as the dotted key `"description.chatFlavor"`, because the schema types `description` as a string.

Nested objects and dotted keys both work, and dotted keys are common in the existing homebrew: `{ "activation.type": "bonus" }` is the same as `{ "activation": { "type": "bonus" } }`.

An effect keeps its `name`, `img`, `changes`, `duration`, `statuses`, `description` and any `flags`, plus its `foundryId`. The rest is Foundry housekeeping, and a top-level `null` is dropped. `disabled` and `transfer` are written only when they are `true`: the schema takes nothing else, and Plutonium reads a missing one as `false`. `type` is kept only for an `enchantment`.

Foundry 14 keeps an effect's changes under `system.changes` and calls each row's mode `type`; Merge reads them from there and writes them as `changes` with `mode`, which is what Plutonium reads. Each row keeps its `key`, `mode` and `value`, and its `priority` and `phase` when they are set. `value` stays even when it is empty, because the schema requires it.

---

## Links between activities and effects

Without a `foundryId`, Plutonium gives an activity or effect a random id when it imports. So every link between them is written as a `foundryId`.

- An activity applies an effect with `"effects": [{ "foundryId": "..." }]`. The same `foundryId` is on the matching entry in `foundryEffects`. An effect link may also have `"onSave": true` (apply it even when the target saves) and a `level` range.
- A rider (an activity or effect that comes along with the effect) goes under the link: `"riders": { "activity": [{ "foundryId": "..." }], "effect": [{ "foundryId": "..." }] }`. Each rider is **exactly** `{ "foundryId": "..." }`. Any other key makes Plutonium throw during the import. (`_getHydratedActivity_mutEffectLink_riders`)
- A forward activity points at its target with `"activity": { "foundryId": "..." }`.
- An activity only gets a `foundryId` when a rider or a forward activity points at it. An effect always has one.
- An activity or effect with a `foundryId` must not also have `_id` or `id`. Plutonium throws on that too.

Plutonium pads a `foundryId` to 16 characters with `x`, so `GiftTheatre` and `GiftTheatrexxxxx` are the same id. The schema allows 1 to 16 letters and digits. Merge writes Foundry's own `_id`, which is already 16 characters, so a merged id needs no padding. A short one is fine when you write it by hand. (`getPaddedIdCustom`, `_getHydrated_mutIdObjNoFallback`)

Only effects an activity applies are written to `foundryEffects`. A passive effect on the item (one that just sits on it) belongs to the item, not to an activity. When you merge, passive effects already in your file are kept, and the effects the old activities applied are replaced.

---

## References: `@tag[Name|Source]` only

A world's UUIDs mean nothing in another world. So the file never holds one. Where an activity points at another document, write a 5etools tag, and Plutonium looks the document up when it imports:

- A **cast** activity's `spell.uuid`: `@spell[Fire Bolt|PHB]`
- Each **summon** profile's `uuid`: `@creature[Ember Hound|MyHomebrew]`

The pattern is `@tag[Name|Source]`, with the tag in lower case and then letters, as in `@creature`. (`_getHydratedActivity_mutGenericUuid`)

These are the only two places a tag is read. A UUID anywhere else, such as a transform profile or an item rider, can't travel in a file. Nor can a consumption target that names another item (`itemUses` or `material` with a `target`), because the `target` is that item's id on one sheet.

When you merge from a Foundry copy, the module writes the tag for you if the document it points at came from a 5etools import (it has a source recorded by Plutonium). `@creature` is for actors, `@spell` for spells and `@item` for other items. If a document has no 5etools source, **Merge refuses to take the activities** and shows the activity's name and why, such as "points at an actor with no 5etools source". Nothing is written. Swap the reference in Foundry for the imported document, or write that activity by hand.

---

## Upcast scaling

A damage part only scales when its `scaling.mode` is `whole` or `half`:

| `scaling.mode` | Steps counted |
| :--- | :--- |
| `whole` | Every step above the base: the part gains `scaling.number` dice per step |
| `half` | Every second step (the count is halved and rounded down) |
| empty (or anything else) | None. The part never scales |

An empty `mode` means no scaling, whatever `scaling.number` or `scaling.formula` say. They're ignored, so a part with `"scaling": { "number": 1 }` and no mode doesn't scale.

A step is a slot level above the spell's level. For a cantrip it's the character-level step at 5th, 11th and 17th level. (dnd5e 6.1.0: `DamageData.scaledFormula` in `module/data/shared/damage-field.mjs`)

---

## Art: `foundryImg`

`foundryImg` only takes a path that starts with `icons/` (Foundry's own art) or `systems/dnd5e/` (the system's), or a full `https://` address. Those work in every install. A path under `modules/`, `ddb-images/` or `worlds/` belongs to one world, and shows as a broken image everywhere else.

Merge refuses art from any other path, says where it lives, and writes nothing for the art.

The same goes for the `img` of an activity or an effect. Merge leaves out art from any other path and says how many images it left out. Without one, Plutonium uses the item's art and dnd5e the activity type's.

---

## `foundrySystem`

An object of dnd5e `system` values. Plutonium lays it over the system data it builds from the entry, key by key. So write **only the paths you mean to override**, never a whole `system`. A whole one would also override values Plutonium works out from the entry's own fields.

Merge can write four paths, as raw Foundry values:

- `properties`: the item's property keys, such as `["mgc", "ver"]`
- `damage.base`: a weapon's base damage
- `damage.versatile`: a weapon's versatile damage
- `uses`: an item's uses and how they recover, without the copy's spent uses

Taking a path adds it under `foundrySystem`. Other keys already there stay. The values are what Foundry holds, so a damage part carries every field of dnd5e's damage model. Trim any you don't need.

---

## Examples

Each example is a complete entry that passes the brew schema. The keys that matter are the `foundry*` ones.

### Example 1: Save spell whose damage scales on upcast

A 3rd-level spell with one save activity. `scaling.mode` is `whole`, so the damage gains one d6 for each slot level above 3rd.

```json
{
  "name": "Rimefall Burst",
  "source": "MyHomebrew",
  "page": 4,
  "level": 3,
  "school": "V",
  "time": [{ "number": 1, "unit": "action" }],
  "range": {
    "type": "point",
    "distance": { "type": "feet", "amount": 120 }
  },
  "components": { "v": true, "s": true },
  "duration": [{ "type": "instant" }],
  "entries": [
    "Frost bursts from a point you choose within range. Each creature in a 20-foot-radius sphere centered on that point makes a Dexterity saving throw, taking {@damage 6d6} cold damage on a failed save, or half as much on a successful one."
  ],
  "entriesHigherLevel": [
    {
      "type": "entries",
      "name": "At Higher Levels",
      "entries": [
        "When you cast this spell using a spell slot of 4th level or higher, the damage increases by {@scaledamage 6d6|3-9|1d6} for each slot level above 3rd."
      ]
    }
  ],
  "savingThrow": ["dexterity"],
  "damageInflict": ["cold"],
  "foundryImg": "icons/magic/water/projectile-ice-snowball.webp",
  "foundryActivities": [
    {
      "type": "save",
      "save": { "ability": ["dex"], "dc": { "calculation": "spellcasting" } },
      "damage": {
        "parts": [
          {
            "number": 6,
            "denomination": 6,
            "types": ["cold"],
            "scaling": { "mode": "whole", "number": 1 }
          }
        ]
      }
    }
  ]
}
```

### Example 2: An activity that applies an effect

A save activity applies an effect, and the two are linked by the same `foundryId`. The effect slows the target for a minute. It is in `foundryEffects` because the activity applies it. The id is 16 characters, as Merge writes it.

```json
{
  "name": "Numbing Rime",
  "source": "MyHomebrew",
  "page": 5,
  "level": 1,
  "school": "T",
  "time": [{ "number": 1, "unit": "action" }],
  "range": {
    "type": "point",
    "distance": { "type": "feet", "amount": 30 }
  },
  "components": { "v": true, "s": true },
  "duration": [{ "type": "timed", "duration": { "type": "minute", "amount": 1 } }],
  "entries": [
    "A creature you can see within range makes a Constitution saving throw. On a failed save, its speed is reduced by 10 feet for the duration."
  ],
  "savingThrow": ["constitution"],
  "foundryActivities": [
    {
      "type": "save",
      "save": { "ability": ["con"], "dc": { "calculation": "spellcasting" } },
      "effects": [{ "foundryId": "Kp3vQ8mZ1tYw5NcR" }]
    }
  ],
  "foundryEffects": [
    {
      "foundryId": "Kp3vQ8mZ1tYw5NcR",
      "name": "Numbed",
      "img": "icons/magic/water/projectile-ice-snowball.webp",
      "changes": [
        { "key": "system.attributes.movement.walk", "mode": 2, "value": "-10" }
      ],
      "duration": { "seconds": 60 }
    }
  ]
}
```

### Example 3: A summon with an `@creature` profile

A summon activity names the creature with a tag, not a UUID. A profile taken from Foundry has lost its `_id` and blank fields, so it looks like this. The creature has to exist in the world, so import `Ember Hound` from your homebrew first, as `foundryAdvice` tells the importer.

```json
{
  "name": "Call Ember Hound",
  "source": "MyHomebrew",
  "page": 6,
  "level": 3,
  "school": "C",
  "time": [{ "number": 1, "unit": "action" }],
  "range": {
    "type": "point",
    "distance": { "type": "feet", "amount": 30 }
  },
  "components": { "v": true, "s": true },
  "duration": [
    {
      "type": "timed",
      "duration": { "type": "hour", "amount": 1, "upTo": true },
      "concentration": true
    }
  ],
  "entries": [
    "You call a smoldering hound into an unoccupied space within range. It uses the {@creature Ember Hound|MyHomebrew} stat block and acts on your initiative."
  ],
  "miscTags": ["SMN"],
  "foundryImg": "icons/creatures/mammals/wolf-shadow-black.webp",
  "foundryActivities": [
    {
      "type": "summon",
      "profiles": [
        { "count": "1", "uuid": "@creature[Ember Hound|MyHomebrew]" }
      ]
    }
  ],
  "foundryAdvice": "Import the Ember Hound creature before casting; the summon profile finds it by name and source."
}
```

### Example 4: A weapon with `foundrySystem` overrides

Only the paths that differ are overridden. The rest of the item comes from the entry as usual.

```json
{
  "name": "Emberglow Longsword",
  "source": "MyHomebrew",
  "page": 7,
  "rarity": "rare",
  "type": "M",
  "weaponCategory": "martial",
  "bonusWeapon": "+1",
  "dmg1": "1d8",
  "dmg2": "1d10",
  "dmgType": "S",
  "property": ["V"],
  "entries": [
    "You have a +1 bonus to attack and damage rolls made with this magic weapon. Its blade glows like a coal."
  ],
  "foundryImg": "icons/weapons/swords/sword-runed-glowing.webp",
  "foundrySystem": {
    "properties": ["mgc", "ver"],
    "damage": {
      "base": { "number": 1, "denomination": 8, "types": ["slashing"] },
      "versatile": { "number": 1, "denomination": 10, "types": ["slashing"] }
    }
  }
}
```

---

## The usual workflow

1. Build or fix the item in Foundry's sheet. The dnd5e wiki's [Activities page](https://github.com/foundryvtt/dnd5e/wiki/Activities) covers the sheet.
2. In the Homebrew Manager, open the entry in the Parser and go to its **Foundry** tab. It needs a connected world.
3. **Find copies.** The list shows each Foundry document with the entry's name, where it lives, and whether it comes from the entry's source. Same-named entries from other books are folded away. Click the copy that has your changes: a dialog gives each fact a row (same, differs, only in the text, only in Foundry, and so on) and spells out both sides' activities and effects.
4. Tick what to take: the art, the activities, or any of the four `foundrySystem` paths above.
5. **Merge into entry.** The entry's text changes in the editor as one undoable change, and Validate runs. If something can't be taken (art outside `icons/`, `systems/dnd5e/` and the web, or an activity that points at a world-only document), the pane says why and writes nothing for it.
6. Review the changes and **Save**. Saving is a separate step. Merge rewrites the whole entry in the editor's layout, so the diff can show more lines than the ones that merged.

Merge only goes from Foundry to the file. It never writes to Foundry, and it never brings back prose: the description stays whatever the entry says.
