# Export to Foundry — architecture

How **Export to Foundry** (Manage Homebrew Files → a file's ⋮ menu) turns a
homebrew file into compendia in a connected Foundry world, and how to add a
type or another export format.

For the bridge connection itself, see [`FOUNDRY-BRIDGE.md`](./FOUNDRY-BRIDGE.md).

## Why it's ours

This is how the app's goals (see the README) reach Foundry, for a DM's own
homebrew and for a creator's published content. For creators, the cost
isn't the first conversion. It's keeping the Foundry version working every
time Foundry or dnd5e changes how it stores data. So the knowledge of
dnd5e's shapes lives in one place, `export/foundry/`. When the system
changes, that writer changes, and everyone exports again. Stable ids mean
the new export replaces the old documents in place, so links into them
keep working.

---

## The split

The manager builds the documents and the bridge module only writes them.

```
Manager                                                   Foundry world (bridge module)
  lib/foundry-export.ts
    read the file
    worldInfo ─────────────────────────────────────────►  write.js worldInfo()
                                                           (system, spell properties, statuses)
    engine/export  (pure)
      read/    site entry → what it does (format-agnostic)
      foundry/ that reading → dnd5e document data
    for each type's compendium:
      packOpen ────────────────────────────────────────►  write.js openPack()  (make or empty it)
      packWrite × batches of ≤25 docs / ~400 KB ───────►  write.js writePack() (create, keepId)
    ◄──────────────────────── written / replaced / refused per batch
  FoundryExportModal: progress, then the result
```

Neptunium isn't involved, and nothing format-specific lives in Foundry. The
bridge's three commands (`worldInfo`, `packOpen`, `packWrite`) would carry any
document another writer builds. Batching keeps every command inside the
bridge's default 15-second command timeout (no Rust change), and it moves the
progress bar: 391 spells write in about 2.4 s.

Every document gets a stable id from what it is (`ids.ts`: type, source, name).
A second export replaces the first export's documents in place, and anything
linked to them keeps working. **Empty each compendium first** is there for an
export that should leave nothing from the last one behind.

## Where the code lives

| Path | Role |
| --- | --- |
| `src/lib/engine/export/read/` | **Pure, format-agnostic.** `spell.ts` reads a spell: casting time, range and area (from the fields, then the printed text), targets, duration, components and price, attack or save, damage and healing rolls with slot or cantrip scaling, inflicted conditions. `dice.ts` reads rolls from text; `text.ts` holds the sentence and tag helpers. `notes` lists what a reader saw but couldn't turn into data. |
| `src/lib/engine/export/foundry/` | **Pure.** The dnd5e writer. `index.ts` holds the type registry (`FOUNDRY_TYPES`), `exportForFoundry`, copy resolution and `writeBatches`. `spell.ts` turns a spell reading into an Item. `activities.ts` builds the shared activities, damage parts and condition effects; `html.ts` turns entries into a description in the official compendia's style; `ids.ts` makes the stable ids; `compare.ts` scores documents against a reference compendium. |
| `src/lib/foundry-export.ts` | The orchestration above. `ExportIo` is injectable, so the flow is tested against a fake world (`state/foundry-export.test.ts`). |
| `src/lib/components/FoundryExportModal.svelte` | The dialog: the types the file holds (unsupported ones listed too), a compendium per type, an empty-first option, progress, and the result with what the exporter couldn't carry over. |
| `foundry-homebrew-bridge/scripts/write.js`, `scripts/lib/write.js` | The writer in Foundry. `lib/write.js` is pure: pack names, and the replace/create/refuse plan. |

## The world shapes the export

`worldInfo` reports what the world's system knows, and the writer only uses
that. A spell property such as a setting's own subschool goes in
only if the world defines it. A condition effect is only made for a status
the world has, and it uses the world's own icon. Anything left out is a
note in the result, not a failed document.

## Adding a type

1. A reader in `read/<type>.ts`, if the type needs one. A creature reader
   would reuse `dice.ts` and the activity reading.
2. A writer in `foundry/<type>.ts` returning an `ExportedDocument`. Use
   `activities.ts` for attacks, saves, damage, healing and effects.
3. One entry in `FOUNDRY_TYPES`: brew key, label, document class, writer.
   The dialog lists it, and the rest of the flow carries it unchanged.
4. Tests beside `__tests__/export-foundry-spell.test.ts`.

Creatures are next. Spellcasting creatures embed spells, which is why spells
came first.

## Adding a format

Add a sibling of `foundry/` that maps the same readings to its own shapes, and
an I/O module like `lib/foundry-export.ts` for wherever its output goes. The
readers stay shared.

## Measuring

`compare.ts` pairs documents by name and checks every field that changes how a
document plays: level, school, casting time, range, area, targets, duration,
components, each activity's rolls, saves and attack type, and conditions.
Descriptions and art aren't compared, and neither is a material's price (we
record it; the official packs leave it 0).

Dump a reference compendium from Foundry's console (F12, as a GM):

```js
const docs = (await game.packs.get("dnd-players-handbook.spells").getDocuments()).map((d) => d.toObject());
foundry.utils.saveDataToFile(JSON.stringify(docs), "application/json", "ref-spells.json");
```

Then score an export against it from the manager's folder (`--diffs out.json` writes every disagreement):

```powershell
node --experimental-strip-types --no-warnings scripts/export-benchmark.ts path\to\brew.json path\to\ref-spells.json
```

First results, against the official compendia:

| Exported | Reference | Fields that agree | Documents identical |
| --- | --- | --- | --- |
| Site XPHB spells (391) | the 2024 core rules' own Foundry module | 91.0% | 95 |
| A published adventure's spells (14), converted by the book converter | its publisher's Foundry module | 95.4% | 5 |

Where the remaining disagreements are, worst first, and what would close them:

- **Targets** (`affects` type and count). The official data is inconsistent, for example areas with and without "creature". Scaling counts like `@item.level - 1` aren't read yet.
- **Activity types** the writer doesn't make yet: `summon` (it needs creature profiles, so it waits for creatures), `teleport`, `check`, and spells with two activities (a smite's damage plus its save, a spell with two saves).
- **Conditions** the official data models as custom statuses ("marked") or leaves out (Command's prone).
- **Temporary hit points and hit-point maximum** heals (Aid, False Life).
