# Foundry creature tools (prototype)

The step-by-step guide is `guides/foundry-creature-conversion.md`. This file lists what each tool does.

These tools turn converted site creatures into a Foundry compendium that matches a hand-built one.
Neptunium imports the creatures. These tools then check the result against the printed statblocks, fix the gaps and fill in what Neptunium never does.
Background and measurements: `docs/conversion-review/2026-12-foundry-creatures-analysis.md`.

| File | What it does |
| --- | --- |
| `neptunium.js` | Defines `globalThis.HbmNeptunium`: Neptunium's module id, its API, flags and import hook. The other tools read the id from it, so load it first (`HbmPipeline` does). |
| `prepare_brew.py` | Resolves `_copy` creatures and attaches fluff, so Neptunium gets whole creatures and writes biographies. `--base <5e/data/bestiary/bestiary-mm.json>` resolves copies of SRD creatures too (an adventure's NPCs and variants are mostly copies). 2024 stat block tags are rewritten in the wording the Foundry tools read (`classic_tags()`: `{@atkr m}` → `{@atk m}`, `{@actSave int} {@dc 25}` → `{@dc 25} Intelligence saving throw`, `{@actSaveFail}` → *Failure:*), so a 2024 book gets the same activities, effects and enrichers as a 2014 one. |
| `pipeline.js` | Defines `globalThis.HbmPipeline`: `run(configUrl, { replace? })` builds every compendium of a converted book in one call, from the `<slug>-pipeline.json` that the retired Python toolkit's `convert_book.py` wrote (spells, items, creatures, backgrounds, roll tables, journal), audits, saves summaries and removes the brew from Neptunium again. `start(...)` does it in the background (`HbmPipeline.state`). |
| `foundry_entities.py` | Prepares everything that isn't a creature: the book's items plus **every magic variant expanded per base item** ("Flametongue (Longsword)"), variant backgrounds resolved, and **every dN table as a roll table** (names from the caption, column or section; an encounter-name row gets the encounter's description from the book). `python foundry_entities.py <brew> <out.json> --data <5e/data>` |
| `entity-import.js` | Defines `globalThis.HbmEntities`: imports spells, items and backgrounds with Neptunium, and creates roll tables directly with every result rendered as live links and rolls. Backgrounds get the Trait advancements Neptunium leaves out (skills, languages, tools, with choices) and their feature as a granted feat. |
| `journal-import.js` | Defines `globalThis.HbmJournal`: imports the book text as journals (one entry per chapter, one page per section), every tag a live link or roll, "Roll on this table" links above tables that are roll tables, the first plain mention of each of the book's creatures on a page linked, and backgrounds, items and spells placed in a chapter printed in full. `summary(pack)` gives comparable numbers. |
| `compare_tables.py`, `compare_journal.py` | Roll tables and journals against another conversion: pairs, rows and ranges, and how much each result or page carries (text, links, rolls, references). |
| `actor-summary.js` | Defines `globalThis.HbmSummary`: a compact, comparable summary of every actor in a pack (`ofPack`), in an Adventure document (`ofAdventure`), of every item/spell in a pack (`ofItemPack`), or of roll tables (`ofTablePack`). `save(name, data)` writes it to `out/`. |
| `compare_actors.py`, `compare_items.py` | Field-by-field comparison of two summaries (ours against a publisher's module, or two runs). Prints a match rate per field and the differences. |
| `creature-import-audit.js` | Runs in a GM client. Defines `globalThis.HbmCreatures`: import, audit, patch, enrich. |
| `creature-refine.js` | Runs after it. Defines `globalThis.HbmRefine`: brings the result up to a hand-built compendium (see below). |
| `creature-sidedata.js` | Optional export. Defines `globalThis.HbmSideData`: compiles a refined compendium into Neptunium side data (`foundryMonster*`), writes it as a separate file, and replays it onto plain imports. |
| `sidedata.py` | Merges a side-data file into a brew (optional), splits it back out, or prints stats. |
| `extract_art.py` | Picks one portrait per creature from the PDF converter/marker images, writes art and tokens, and makes a contact sheet to review. |


## `HbmCreatures`

| Call | Use |
| --- | --- |
| `run({ brew, packLabel, fix, names?, existingPack? })` | Imports with Neptunium into a world compendium, then audits, patches and re-audits. Skips creatures that are already in the compendium. |
| `audit({ brew, pack })` | Audits an existing compendium (any importer) against the converted JSON. Read-only. A printed entry with no item counts as an issue. |
| `enrich({ brew, pack, artMap, spellPacks? })` | Sets the biography from fluff, the art and token, activity targets and templates, and compendium spells (keeping per-day limits). |
| `profilePack(packId)` / `profile(actor)` | Feature counts, for comparing against a baseline compendium. |

`brew` is a converted file with every `_copy` resolved. Fluff can be attached as `fluff` on each creature or supplied as `monsterFluff`.

## `HbmEntities.importAll({ brew | entities, spellPack, itemPack, backgroundPack?, tablePack?, creaturePacks?, variants? })`

Imports spells and items with Neptunium's importers into the named world compendia (created when missing; re-runs skip what is there). With `entities` (the `foundry_entities.py` output) the magic variants are already expanded per base item; with a plain `brew` they are left out unless `variants: true`. `backgroundPack` imports the backgrounds and adds their advancements; `tablePack` creates the roll tables, rendering results against `creaturePacks` (the book's creature pack first) and the spell pack. Run spells and items **before** the creature import and pass the spell pack to `refinePack({ spellPacks })` and the item pack to `refinePack({ itemPacks })`; run tables after it, so results can link the creatures.

## `HbmRefine.refineItemPack({ brew, pack, spellPacks?, itemIconPacks? })`

The item side of the refine: a printed save the importer missed becomes a save activity (with its damage and the "half" rule; "a DC 15 Constitution save" counts as well as "saving throw"), split activities are cleaned as for creatures, and "once per day" / "until the next dawn" / "once per long rest" items get `uses`. Also: an item that is used up ("It shatters on impact", "consume a full pouch") becomes a consumable that destroys itself; "gain N temporary hit points" becomes a temp-HP heal; a usable item with no activity gets a utility activity with its activation; charges that "are lost" at dawn start empty and are lost at dawn; targeting and condition effects as for creatures; descriptions re-rendered with live links (spells link the given spell packs); placeholder icons replaced from the item compendia. On a spell pack: "a saving throw using the chosen ability" becomes a save offering all six abilities with the chosen damage types.

`HbmRefine.addGear(actor, mon, itemPacks)` (called by `refineActor` / `finishActor` with `itemPacks`): the creature's `gear` as equipped items, copied from the item packs (the book's own first; "+3 Rapier" is "Rapier +3" in the SRD). Neptunium adds some gear itself but cancels the creation of an item carrying its import flags, so the copy is made without them. A gear weapon that duplicates a statblock attack is dropped; the attack keeps the printed numbers. Armour the creature now wears keeps the AC live when the system's calculation gives the printed value.

## `HbmRefine.refinePack({ brew, pack, iconPacks?, tokenSight?, spellPacks? })`

Per creature, in this order (each step is idempotent):

| Step | What it fixes |
| --- | --- |
| Merge options | Neptunium splits option lists and rolled tables into separate items. They are merged back into the parent: the options' activities become named activities on it, and their effects go onto the activity that applies them. |
| Missing saves | A printed save with no activity (for example lair actions) becomes a save activity named after its option. |
| Clean activities | Removes the bare "Use" utility, after handing its recharge consumption to the real activities. Removes duplicate damage activities. Joins one printed save that was split per damage type. Sets the save outcome to `half` only when the text says "half". Names option activities after their option. |
| Targeting | Range, area template and targets per activity, taken from its own option text. An area placed at a point gets that range; a cone or breath starts at the creature. |
| Conditions | A condition applied on a failed save or a hit becomes an effect on that activity, with its duration ("for 1 minute", "until the end of its next turn"). Contexts like "immune to" and "already" are skipped. |
| Descriptions | Re-rendered from the converted JSON with activity-linked enrichers: `[[/attack activity=…]]`, `[[/damage activity=… average]]`, `[[/save activity=… format=long]]`, `[[/heal …]]`, `[[/check …]]`, `&Reference[…]`, `[[lookup @name lowercase]]`, spell links and creature links. The book's wording stays; the rolls and references become live. This also covers Spellcasting, Legendary Actions and Lair Actions. |
| Icons | Placeholder icons are replaced with icons learned from hand-built compendia: same name first, then a distinctive word, then the condition applied, then the kind of attack or save by damage type. Unmatched passives keep the placeholder. |
| Identifiers, token | `system.identifier` is set from the name. Prototype token sight is turned off, as in the hand-built compendia. |
| Armor class | The printed AC wins. An importer that equips magic items can add their bonuses on top of an AC that already includes them (one test creature: printed 17, computed 20); dnd5e 6 keeps the printed value in `ac.override`. |
| Weapon damage | A weapon's first damage roll moves from the attack activity (`2d8 + @mod`) to the item (`system.damage.base`), as dnd5e's own monsters and the publisher modules do; the sheet then shows the weapon's damage and the modifier is added by the system. |
| Saves with split damage | A save with no damage plus a separate damage activity for the damage printed after that save become one save activity that rolls the damage (the importer splits these for traits and for `_copy` creatures). |
| Spells (final pass) | Spells are linked from `spellPacks` (default `["dnd5e.spells"]`; put the book's own spell pack first). Per-day limits are re-applied after any world substitution, and cast activities are named after the spell they cast. Neptunium resolving a 2014 spell to its 2024 reprint ("branding smite" → Shining Smite) counts as the printed spell. |
| Substitution strays (after the loop) | With the Homebrew Manager Bridge enforcing substitutions, an original can be re-created next to its substitute a moment after the Spellcasting item changes. `dropReplacedOriginals` runs once everything has settled and removes the original (the substitute keeps the id the cast activities point at; it is recognised by `system.source.custom = "Replaces <Name> <Source>"`). |

## `HbmSideData` (optional export, step 7 of the guide)

| Call | Use |
| --- | --- |
| `compile({ brew, pack, artBase? })` | Reads the refined compendium and returns `{ side, report }`: one `foundryMonster` entry per creature, and one `foundryMonster<Section>` entry per statblock entry. |
| `toSideFile(side, { brewMeta, json, abbreviation, full, dependsOn? })` | Makes a standalone, schema-valid file with its own source. No `dependencies` unless asked for (a missing dependency breaks Neptunium's brew loading). |
| `writeFile(obj, { filename, folder? })` | Uploads into `Data/modules/hbm-creature-proto/out/`. The separate file is always written. |
| `mergeInto(brew, side)` | The same merge as `sidedata.py merge`, in memory. |
| `apply({ brew, side, pack })` | After a plain Neptunium import: folds options, replays every entry, then runs `HbmRefine.finishActor`. Neptunium 3.20.7 applies only the creature-level part by itself. |
| `enableAutoApply({ brew, side })` | Replays automatically after each Neptunium creature import (its `importComplete` hook). Returns `off()`. |

`HbmRefine.finishActor(actor, mon, { brew, creatureIndex, lair })` rebuilds what side data can't carry: legendary and lair resources, the Lair Actions item and its activities, the Spellcasting / Legendary / Lair descriptions, spell links with their per-day limits, and the icons carried in the creature's flags.

## Order

`HbmPipeline.run` does this for you; the order matters only when you run the steps by hand.

1. `python prepare_brew.py brew.json full.json --base ../5e/data/bestiary/bestiary-mm.json`.
2. Load the full brew in Neptunium (`BrewUtil2.pAddBrewFromUrl`), then `HbmEntities.importAll` for the book's spells and items, and `HbmRefine.refineItemPack` on the item pack.
3. `run` with `fix: true`.
4. `python extract_art.py ...`. Look at `art_contact_sheet.jpg`, add the corrections to the overrides file and run it again.
5. `enrich`.
6. `HbmRefine.refinePack` with `spellPacks: [<book spell pack>, "dnd5e.spells"]`.
7. `audit`: expect 0 issues.
8. When a hand-built or publisher compendium exists: `HbmSummary.save` both sides and run `compare_actors.py` / `compare_items.py`.
9. Optional: `HbmSideData.compile` → `toSideFile` → `writeFile`. Then, if wanted, `python sidedata.py merge <brew> <side>`.

A Foundry audit failure is often a conversion defect. Fix it in the converter: `src/lib/engine/convert/repair.ts` came out of exactly this.

## What the audit checks

Every check compares the item with what the statblock prints.

| Printed | Foundry |
| --- | --- |
| `{@hit N}` | attack activity `labels.toHit` |
| `{@dc N} <Ability> saving throw` | save activity: same ability and same `dc.value`; when one item has several DCs, the exact match is preferred |
| `{@damage XdY} <type>` | damage parts. **Only dice followed by a damage type count**: max-HP reductions and healing do not |
| `regains N ({@damage XdY}) hit points` | heal activity |
| `{@recharge N}` | `uses.recovery[period=recharge, formula=N]` |
| `(N/Day)` | `uses.max` + `recovery[period=day]` |
| `(Costs N Actions)` | `activation{type:legendary, value:N}` |
| Legendary Resistance (N/Day) | `resources.legres.max` |
| Lair actions in the `legendaryGroup` | a "Lair Actions" item and `resources.lair` |

## Known world interaction

The Homebrew Manager Bridge replaces some spells when they are created (for example Fireball → Fireblast). The replacement drops the creature's per-day limit; `enrich` and the final spell pass put it back (the bridge patch in this branch also keeps it).
Its replacement rules may live only in the Homebrew Manager, not in the world setting, so the tools read substitutions off the items (`system.source.custom = "Replaces …"`). With "enforce imports" on, the bridge can re-create the original next to the substitute after a Spellcasting item changes; `refinePack` removes those strays at the end. When comparing with another module, pass the substitutions to `compare_actors.py --subs`.
