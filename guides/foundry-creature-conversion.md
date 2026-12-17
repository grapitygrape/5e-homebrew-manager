# Foundry creature conversion

This guide takes a converted site bestiary (made with the other guides) to a Foundry VTT compendium that matches a hand-built one. It can also save that result back into the brew, so another world gets it without redoing the work.

- **Tools:** `tools/foundry/` (see its README for each function).
- **Evidence and measurements:** the numbers below come from two test books: one measured against hand-built compendia, one against its publisher's own Foundry module.
- **Tested on:** Foundry 14.370, dnd5e 6.1.2, Neptunium 3.20.7.

## One call

If the book was converted with the retired Python toolkit's `convert_book.py` (with `foundry.enabled`), which wrote `<slug>-pipeline.json`, the whole pipeline below is one call in the GM's browser console:

```js
eval(await fetch("/modules/hbm-creature-proto/pipeline.js").then(r => r.text()));
await HbmPipeline.run("/modules/hbm-creature-proto/<slug>-pipeline.json");        // { replace: true } to rebuild
```

`HbmPipeline` loads the tools, loads the brew into Neptunium, runs steps 1b–6b in order (skipping what the book doesn't have), saves the summaries `convert_book.py --compare` read, removes the brew from Neptunium, and returns the compendia, the timings and any audit issues. The rest of this guide is what each step does and how to run one by hand.

## The pipeline

| # | Step | Where | Required |
| --- | --- | --- | --- |
| 1 | `prepare_brew.py` resolves `_copy` (with `--base` for SRD creatures), attaches fluff, and rewrites 2024 stat block tags into the wording the refine and audit steps read | shell | yes |
| 1a | `foundry_entities.py`: items with magic variants expanded, backgrounds resolved, roll tables | shell | when the book has items, backgrounds or tables |
| 1b | Load the brew in Neptunium; `HbmEntities.importAll` the book's spells and items into compendia; `HbmRefine.refineItemPack` on the items and on the spells | GM client | when the book has spells or items |
| 2 | `HbmCreatures.run`: Neptunium import, then audit, patch and re-audit | GM client | yes |
| 3 | `extract_art.py`, then look at the contact sheet and write overrides | shell | if the book has art |
| 4 | `HbmCreatures.enrich`: biography, art, targets, spells | GM client | yes |
| 5 | `HbmRefine.refinePack`: structure, descriptions, conditions, icons, AC, weapon damage, spells (`spellPacks`) | GM client | yes |
| 6 | `HbmCreatures.audit`: must report **0 issues**, missing items included | GM client | yes |
| 6a | `HbmEntities.importAll({ entities, backgroundPack, tablePack, creaturePacks })`, then `HbmJournal.importBook` | GM client | for an adventure or a book with tables |
| 6b | `HbmSummary` + `compare_actors.py` / `compare_items.py` / `compare_tables.py` / `compare_journal.py` against a hand-built or publisher compendium | GM client and shell | when one exists |
| 7 | **Export Foundry data**: `HbmSideData.compile` writes a separate file, which `sidedata.py merge` can optionally merge into the brew | GM client and shell | optional |
| 8 | In another world: plain Neptunium import, then `HbmSideData.apply` | GM client | only with step 7 |

**"GM client"** means running in the browser console of a GM in the world. The scripts are served from a module folder that isn't enabled (`Data/modules/hbm-creature-proto/`) and loaded with `fetch` + `eval`. Nothing loads at startup, and the scripts write only to the compendia they're given.

```js
for (const f of ["creature-import-audit.js", "creature-refine.js", "creature-sidedata.js", "entity-import.js", "actor-summary.js", "journal-import.js"])
  eval(await fetch(`/modules/hbm-creature-proto/${f}`).then(r => r.text()));
const brew = await fetch("/modules/hbm-creature-proto/<full>.json").then(r => r.json());   // step 1 output
```

## Steps 1–6: build the compendium

```js
// 1b (books with their own spells or items): Neptunium must know the brew, and the spells must exist as items to link
await BrewUtil2.pAddBrewFromUrl(`${location.origin}/modules/hbm-creature-proto/<brew>.json?v=${Date.now()}`);
const entities = await fetch("/modules/hbm-creature-proto/<entities>.json").then(r => r.json());   // step 1a output
const ent = await HbmEntities.importAll({ entities: { spell: entities.spell, item: entities.item }, spellPack: "My Book (spells)", itemPack: "My Book (items)" });
await HbmRefine.refineItemPack({ brew: entities, pack: ent.items.pack, spellPacks: [ent.spells.pack, "dnd5e.spells"] });
await HbmRefine.refineItemPack({ brew: { spell: entities.spell }, pack: ent.spells.pack, spellPacks: [ent.spells.pack, "dnd5e.spells"] });

await HbmCreatures.run({ brew, packLabel: "My Bestiary", fix: true });
const artMap = await fetch("/modules/hbm-creature-proto/art_map.json").then(r => r.json());
await HbmCreatures.enrich({ brew, pack: "My Bestiary", artMap });
await HbmRefine.refinePack({ brew, pack: "My Bestiary", spellPacks: [ent.spells.pack, "dnd5e.spells"], itemPacks: [ent.items.pack, "dnd5e.items"] });
await HbmCreatures.audit({ brew, pack: "My Bestiary" });   // every row: issues = []

// 6a (adventures): backgrounds, roll tables and the book text, linked to everything above
const cp = game.packs.find(p => p.metadata.label === "My Bestiary").collection;
const more = await HbmEntities.importAll({ entities: { background: entities.background, rolltable: entities.rolltable }, spellPack: "My Book (spells)",
  backgroundPack: "My Book (backgrounds)", tablePack: "My Book (tables)", creaturePacks: [cp, "dnd5e.monsters"] });
await HbmJournal.importBook({ brew: fullBrew, packLabel: "My Book (journal)", creaturePacks: [cp, "dnd5e.monsters"], spellPacks: [ent.spells.pack, "dnd5e.spells"],
  itemPacks: [ent.items.pack, "dnd5e.items"], tablePacks: [more.tables.pack], backgroundPacks: [more.backgrounds.pack] });
```

`pipeline.js` (`HbmPipeline.run`) is this whole sequence for any book, driven by the `<slug>-pipeline.json` that the retired `convert_book.py` wrote.

**Compendium documents from `pack.getDocuments()` are not the cached instances.** An `update()` on one is saved but does not show on the object you hold; re-read with `pack.getDocument(id)` before the next step looks at it (`refineItemPack` does). Embedded items on an actor are fine: their updates change the parent you hold.

**Loading the brew in Neptunium is not enough for spells on creatures.** Neptunium 3.20.7 imported none of a creature's book spells (`{@spell <book spell>|<source>}`) even with the brew loaded; the spell pass creates them from the book's spell pack instead. Import the spells first.

**Treat an audit failure as a conversion defect first.** In this book, about one Foundry issue in four was the markdown's fault. Fix it in the converter (`src/lib/engine/convert/repair.ts` came from exactly this), rebuild the brew and run again.

### What the printed text promises, and where Foundry keeps it

| Printed | Foundry |
| --- | --- |
| `{@hit N}` | attack activity, `labels.toHit` |
| `{@dc N} <Ability> saving throw` | save activity, with the same ability and `dc.value`; `dc.calculation: ""` with a flat formula |
| `N ({@damage XdY}) <type> damage` | damage parts. Only dice followed by a damage type count. |
| `regains N ({@damage XdY}) hit points` | heal activity |
| "half as much / such damage" in the save's own text | `damage.onSave: "half"`, otherwise `"none"` |
| `{@recharge N}` | `uses.recovery[period=recharge, formula=N]`, plus `itemUses` consumption on every activity |
| `(N/Day)` | `uses.max` + `recovery[period=day]` |
| `(Costs N Actions)` | `activation{type:legendary, value:N}` |
| Legendary Resistance (N/Day) | `resources.legres.max` |
| `legendaryGroup.lairActions` | a Lair Actions item with one save activity per printed option, plus `resources.lair` |
| a condition after a failed save or a hit | an effect on that activity, with `statuses` and duration ("for 1 minute", "until the end of its next turn") |

### Structure rules learned from Neptunium's output

- **Options and rolled-table rows** become items of their own in Neptunium. Fold them back into the parent item: their activities become named activities on it, and their effects go onto the activity that applies them.
- **Never fold an item that is itself a statblock entry.** The Legendary Actions intro links every legendary action; folding them deleted all 55.
- **A printed attack is one attack activity.**
  - A "plus" part joins it.
  - An "or" part is an alternative attack (two-handed, a swarm at half hit points).
  - Everything else is a separate damage activity, named after its rule ("Charge", "Ongoing damage", "Extra damage").
- **A bare "Use" utility next to real activities** holds the recharge consumption. Give the consumption to the real activities, then remove the bare one.
- **Descriptions:**
  - re-render from the converted JSON with activity-linked enrichers (`[[/attack activity=…]]`, `[[/damage activity=… average]]`, `[[/save activity=… format=long]]`);
  - keep the book's own wording;
  - clear the copies of the item text that the importer puts in each activity's description.

### Condition rules learned from false positives

Skip a condition:
- in negating contexts: "immune", "can't be", "already", "unless", "instead of", "no longer", or "while" directly before it;
- used as an adjective ("each grappled target");
- in a save the creature makes itself ("the leviathan must succeed … or regurgitate").

"Ends" is **not** a negation: "Until this grapple ends, the target is restrained" applies restrained.

## Step 7 (optional): export the Foundry data

The refined compendium only exists in one world. This step writes it out as Neptunium **side data**: the `foundryMonster`, `foundryMonsterTrait`, `foundryMonsterAction`, `foundryMonsterBonus`, `foundryMonsterReaction` and `foundryMonsterLegendary` arrays, as defined in the 5etools-utils schema `bestiary/foundry.json`.

**The separate file is always written. Merging it into the brew is a choice.**

```js
const { side, report } = await HbmSideData.compile({ brew, pack: "My Bestiary" /*, artBase: "https://host/img/my-bestiary" */ });
const file = HbmSideData.toSideFile(side, { brewMeta: originalBrew._meta, json: "MyBestiaryFoundry", abbreviation: "MyBf", full: "My Bestiary (Foundry data)" });
await HbmSideData.writeFile(file, { filename: "Author; My Bestiary (Foundry).json" });   // → Data/modules/hbm-creature-proto/out/
```

```powershell
# copy the file next to the brew, then, only when you want the brew itself to carry it:
python tools/foundry/sidedata.py merge "Author; My Bestiary.json" "Author; My Bestiary (Foundry).json"            # → "… (with Foundry).json"
python tools/foundry/sidedata.py merge "Author; My Bestiary.json" "Author; My Bestiary (Foundry).json" -o "Author; My Bestiary.json"   # in place
python tools/foundry/sidedata.py split "Author; My Bestiary.json" "Author; My Bestiary (Foundry).json" --strip   # back out again
```

### What goes in

Per statblock entry:
- `activities`, with `foundryId` set to the refined activity id, so description links stay valid;
- `effects`, with `foundryId`;
- `ignoreSrdActivities` / `ignoreSrdEffects`, so these replace the importer's own;
- `img` and `identifier`;
- `system["description.value"]`.

Per creature:
- `img`;
- `prototypeToken` (art, sight off);
- `flags["hbm-creature-proto"].itemImg`, the icons for items no entry addresses (Spellcasting, Legendary Actions, Lair Actions).

Links that only work in one world are rewritten:
- spells become their dnd5e compendium uuid;
- creatures in the same brew become Neptunium's `@creature[name|source]{label}`, matched by the linked actor's name, not the label (labels can be plurals).

### What doesn't go in

These are rebuilt after import by `HbmRefine.finishActor`:
- the Lair Actions item;
- spell items and their per-day limits;
- the Spellcasting / Legendary Actions / Lair Actions descriptions.

The items Neptunium makes for list options are folded by `HbmRefine.mergeOptions`.

### Checks

| Check | Result |
| --- | --- |
| Schema validation, both forms | VALID |
| Merge run twice | idempotent |
| `split` | returns the same entries |
| Original brew file | left unchanged |
| Site tag tests | all pass except **DuplicateEntityCheck**, which keys `foundryMonster*` entries on source + name only. Different creatures with the same feature name ("Multiattack") are not duplicates: the schema requires `monsterName` for that reason. This is a site test limitation; leave it. |

## Step 8: import elsewhere with the Foundry data

**Neptunium 3.20.7 applies only the creature-level `foundryMonster` during a creature import.** That covers the token, system, effects and flags. The per-entry arrays are never looked up: its side-data debug log (`import.isDebugSideLoadedMatches`) shows only the creature-level lookups. So replay them after import:

```js
await HbmCreatures.run({ brew, packLabel: "My Bestiary", fix: false });   // plain Neptunium import
await HbmSideData.apply({ brew, side: file, pack: "My Bestiary" });       // fold options, replay entries, finishActor
await HbmCreatures.audit({ brew, pack: "My Bestiary" });                  // 0 issues
```

Or apply it automatically to every Neptunium creature import in the session. Neptunium fires its `importComplete` hook:

```js
const off = HbmSideData.enableAutoApply({ brew, side: file });   // off() to stop
```

**Measured round trip** (all 102 Bestiary creatures: plain import, then `apply`, compared with the refined compendium):

| Measure | Result |
| --- | --- |
| Activities | identical on every item, except the 3 Lair Actions items: they are rebuilt after import, with the same content under new activity ids |
| Icons | 855 of 855 items |
| Effects | the same on every item |
| Descriptions | the same, except spell links (which point at the new import's own spell items) and the portable creature links |
| Audit | 0 issues |
| Time | 39 seconds |

## What a publisher's module taught us

The publisher's Foundry module ships the same 64 creatures (plus the SRD ones its encounters use), the 14 spells and the book's items. Measured with `compare_actors.py` / `compare_items.py` after the full pipeline (numbers: ours matching theirs):

| Field | Match |
| --- | --- |
| HP, CR, type, size, senses, damage/condition immunities, legendary actions | 100% |
| Abilities, AC, movement | 97–98% (one or two creatures each: their module departs from the printed block, or gives an NPC the armour the prose mentions) |
| Saves, skills | 92% (PB changes after a CR change; their module adds proficiency) |
| Features matched by name | 345 of their 370 (the rest: variant traits they suffix "(Juggernaut)", equipment items from prose, Spellcasting on an NPC built from text) |
| Spell lists | 91% once this world's spell substitutions are mapped back |
| Damage formula and types | 91% (weapon damage now on the item, as theirs) |
| Save ability and DC | 92% |
| Item uses / activity uses | 98% / 100% |

Where we differ on purpose, because the book says so: their save activities default to `onSave: half` even when the text has no "half" (ours follow the text: 11 of 38 agree); their targets and damage types are often blank where ours are filled; their descriptions are plain text where ours carry live enrichers (198 items vs 6); their biographies are mostly empty (3 vs our 23). Their HP formulas keep a `+0`.

What we learned and built into the tools: weapon damage on the item (`system.damage.base`); the printed AC as an override; one save activity rolling the damage printed after it; the book's own spells linked from its own spell pack; 2014/2024 spell-name pairs and bridge substitution strays; item saves and per-day uses (`refineItemPack`); spell metadata in the converter so save spells import as saves.

Still open: their actors carry 26 actor-level effects to our 5; NPC equipment and spellcasting given in prose ("wears enchanted plate"); they expand magic variants into one item per base weapon (`variants: true` does this, at the cost of many items); their background feature and equipment items (we keep backgrounds as text).

## Gotchas

- **Never declare `_meta.dependencies` on a side file unless the dependency is loaded.** If Neptunium can't find it, its whole brew processing fails: every loaded brew comes back empty. `toSideFile` leaves dependencies out unless you pass `dependsOn`.
- **The browser caches brew URLs.** `BrewUtil2.pAddBrewFromUrl` with the same URL can load an old copy. Add a `?v=<time>` query.
- **Art paths in the side file are world paths** (`modules/hbm-creature-proto/art/…`) unless you pass `artBase` to `compile`. For a brew that leaves this world, host the images (the manager can) and pass that URL.
- **World spell substitution.** The Homebrew Manager Bridge replaces some spells on creation. Before the fix in this branch (`foundry-homebrew-bridge/scripts/lib/replacements.js`), the substitute lost the creature's per-day limit. `finishActor` re-applies limits either way. Its rules may not be in the world setting at all (they can come from the manager); the tools read substitutions off the items (`system.source.custom = "Replaces …"`). With "enforce imports" on it can re-create originals next to substitutes a moment later; `refinePack` cleans them up at the end (44 on the test adventure).
- **Adventure documents hold BaseActors.** Reading a publisher's Adventure pack gives actors without prepared data; build temporary actors (`new Actor.implementation(a.toObject())`) to read derived values like AC. `HbmSummary.ofAdventure` does this.
- **`_copy` creatures and Neptunium.** Neptunium splits a save from its damage on copied and trait entries (a save activity with no damage plus a damage activity). The refine joins them; the audit doesn't see it because the item does have damage somewhere.
- **The audit must report a printed entry with no item as an issue.** Reporting it on the side once let 55 deleted legendary actions pass as "clean".
