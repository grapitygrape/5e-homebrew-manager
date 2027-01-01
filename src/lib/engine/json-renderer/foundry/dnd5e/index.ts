// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/index.ts — a homebrew file as Foundry (dnd5e) documents.
 *
 * INTENT
 *   The Foundry exporter, one writer per site type. `FOUNDRY_TYPES` is the
 *   registry: a type is supported when it has an entry, and a new type is one
 *   new entry plus its writer module (spell.ts is the pattern). The exporter
 *   builds the documents; the bridge module only writes them into a world, so
 *   nothing format-specific lives in Foundry.
 *
 * FLOW
 *   brew → its records through resolveFile (`_copy` applied) → each
 *   supported type's writer → `FoundryExport`
 *   (documents grouped by compendium) → `writeBatches()` splits them into
 *   bridge-sized commands. A family whose documents link to each other (a
 *   class, its subclasses and their features) has one writer for the whole
 *   file (`writeAll`) and one compendium; `covers` names its other brew keys.
 *   Last, the file's Foundry side data (`foundrySpell`, `foundrySystem`…)
 *   is merged into the documents it names (`side-data.ts`), with any the
 *   caller passes (`sideData`, the manager's intake results) over it, and
 *   each document gets its record key and gaps (`gaps.ts`). Each record's
 *   documents follow its own rules, else the file's (`rules.ts`).
 *
 * REUSE NOTES
 *   - Pure: the caller reads the file and talks to the bridge.
 *   - `_copy` bases outside the file come from `dependencies` and
 *     `siteFiles` (`siteDataPaths` names the site files); a copy whose base
 *     is in none of them is reported as failed.
 */
import { resolveFile } from '../../api/index.ts';
import { copyProblem, type CopyFinder, type Rec } from '../../core/copy.ts';
import {
  fluffIndex,
  fluffOf,
  resolveFluffRecords,
  type FluffIndex,
} from '../../core/fluff.ts';
import { filesFinder } from '../../core/page-records.ts';
import type { Entity } from '../entity.ts';
import { CLASS_KEYS, classesToFoundry } from './class.ts';
import { expandedListCount, spellListsToFoundry } from './feature-spells.ts';
import { spellToFoundry } from './spell.ts';
import { creatureToFoundry } from './creature.ts';
import { objectToFoundry, trapToFoundry } from './trap.ts';
import { vehicleToFoundry, vehicleUpgradeToFoundry } from './vehicle.ts';
import { itemExported, itemToFoundry } from './item.ts';
import { featToFoundry } from './feat.ts';
import { backgroundToFoundry } from './background.ts';
import { racesToFoundry } from './race.ts';
import { optionalFeatureToFoundry } from './optionalfeature.ts';
import { cultBoonToFoundry, rewardToFoundry } from './reward.ts';
import { charoptionToFoundry } from './charoption.ts';
import { facilityToFoundry } from './facility.ts';
import { plainTableCount, rollTableCount, tablesToFoundry } from './table.ts';
import { readItem } from '../read/item.ts';
import { linkDescriptions, RULE_KINDS } from './journal-links.ts';
import { rulesToFoundry } from './journal-rules.ts';
import { deckJournalsToFoundry, decksToFoundry, linkedDecks } from './deck.ts';
import { booksToFoundry } from './journal.ts';
import { readSideData } from '../read/side-data.ts';
import { showTables } from '../read/shown-tables.ts';
import { linkShownRecords } from '../read/shown-records.ts';
import {
  addSubEntities,
  applySideDataToExport,
  ITEM_PROPS as ITEM_WRITER_PROPS,
  sideDataCr,
  sideDataGives,
  subItemCount,
} from './side-data.ts';
import { applyFolders } from './folders.ts';
import { summonCount } from './creature-summon.ts';
import { addPictures } from './pictures.ts';
import { addLore } from './record-lore.ts';
import { itemFluff } from '../../item/fluff.ts';
import { recordContext, recordRules } from './rules.ts';
import { addRecordsAndGaps } from './gaps.ts';
import type {
  ExportedDocument,
  ExportedPack,
  FoundryExport,
  FoundryExportContext,
} from './types.ts';

export type {
  ExportedDocument,
  ExportedPack,
  ExportGap,
  FoundryExport,
  FoundryExportContext,
  FoundryWorldInfo,
  GapKind,
  PackFolder,
  RecordKey,
} from './types.ts';
export { GAP_KINDS, MODEL_GAP_KINDS } from './gaps.ts';
export { IMPORT_FOLDER, picturesOf, usePictures } from './pictures.ts';

export interface FoundryTypeWriter {
  /** The brew array key. */
  key: string;
  /** Plural label: the compendium is "<book> <label>". */
  label: string;
  documentName: ExportedPack['documentName'];
  /** One entity at a time (with any documents it owns, such as a
   * background's feature, after it). */
  write?: (
    entity: Entity,
    ctx: FoundryExportContext,
    /** The brew key the record is under: its own, or one it covers. */
    prop: string,
  ) => ExportedDocument | ExportedDocument[];
  /** The whole file at once, for a family whose documents link to each other. */
  writeAll?: (
    brew: Record<string, unknown>,
    ctx: FoundryExportContext,
    files: ExportFiles,
  ) => { documents: ExportedDocument[]; failed: FoundryExport['failed'] };
  /** Other brew keys whose entries go in this writer's compendium. */
  covers?: string[];
  /** What its compendium says about itself (`ExportedPack`). */
  pack?: Pick<ExportedPack, 'flags' | 'foldersInOrder'>;
  /** Which records `write` takes (default: all); the rest wait for a later writer. */
  accepts?: (entity: Entity) => boolean;
  /** The keys the dialog counts (default: all of them); features ride along with their class. */
  counts?: string[];
  /** What it writes from elsewhere in the file (items in side data, tables
   * that aren't rolled on): counted too, so a file without its own keys still exports. */
  inside?: (brew: Record<string, unknown>) => number;
  /** What it writes, when that isn't an entry for each of its keys' (roll
   * tables, which are also inside items and books). */
  total?: (brew: Record<string, unknown>) => number;
  /** Another writer's key this one is part of: `types` naming that key
   * selects it too (a deck's card pages with the deck). */
  partOf?: string;
  /** What the exported text brings from elsewhere or links while this
   * writer isn't selected (decks whose cards it tags): the writer runs
   * for them, selected or not. */
  linked?: (brew: Record<string, unknown>, files: ExportFiles) => number;
}

const count = (brew: Record<string, unknown>, key: string): number =>
  Array.isArray(brew[key]) ? (brew[key] as unknown[]).length : 0;

/** How many entries of a writer's keys a file has. */
const writerCount = (
  brew: Record<string, unknown>,
  t: FoundryTypeWriter,
  keys = [t.key, ...(t.covers ?? [])],
): number =>
  t.total?.(brew) ??
  keys.reduce((n, k) => n + count(brew, k), 0) + (t.inside?.(brew) ?? 0);

/** Every brew key some writer handles. */
const supportedKeys = (): Set<string> =>
  new Set(FOUNDRY_TYPES.flatMap((t) => [t.key, ...(t.covers ?? [])]));

/** A book's compendium: dnd5e shows it as a table of contents. */
const BOOK_PACK: FoundryTypeWriter['pack'] = {
  flags: { dnd5e: { display: 'table-of-contents' } },
  foldersInOrder: true,
};

/** Every site type the Foundry exporter writes, in the order they're written. */
export const FOUNDRY_TYPES: FoundryTypeWriter[] = [
  {
    key: 'spell',
    label: 'Spells',
    documentName: 'Item',
    write: spellToFoundry,
  },
  {
    key: 'class',
    label: 'Classes',
    documentName: 'Item',
    writeAll: classesToFoundry,
    covers: CLASS_KEYS.filter((k) => k !== 'class'),
    counts: ['class', 'subclass'],
  },
  {
    // Spells a subclass (or species, feat…) adds to a class's list, as
    // dnd5e spell list pages.
    key: 'spellList',
    label: 'Spell Lists',
    documentName: 'JournalEntry',
    writeAll: spellListsToFoundry,
    counts: [],
    inside: expandedListCount,
  },
  {
    key: 'monster',
    label: 'Creatures',
    documentName: 'Actor',
    write: creatureToFoundry,
  },
  {
    key: 'vehicle',
    label: 'Vehicles',
    documentName: 'Actor',
    write: vehicleToFoundry,
  },
  {
    // What a vehicle can be fitted with, to drop on its sheet.
    key: 'vehicleUpgrade',
    label: 'Vehicle Upgrades',
    documentName: 'Item',
    write: vehicleUpgradeToFoundry,
  },
  {
    // To put on the map, as dnd5e's own are (`trap.ts`).
    key: 'trap',
    label: 'Traps and Hazards',
    documentName: 'Actor',
    write: trapToFoundry,
    covers: ['hazard'],
  },
  {
    // Siege weapons, barrels, doors.
    key: 'object',
    label: 'Objects',
    documentName: 'Actor',
    write: objectToFoundry,
  },
  {
    key: 'item',
    label: 'Items',
    documentName: 'Item',
    write: itemToFoundry,
    // Generic magic variants as enchantments (decision 40).
    covers: ['baseitem', 'magicvariant'],
    accepts: itemExported,
    // Items another record's side data brings along (`addSubEntities`).
    inside: subItemCount,
  },
  {
    key: 'feat',
    label: 'Feats',
    documentName: 'Item',
    write: featToFoundry,
    // Features that summon a creature (`creature-summon.ts`).
    inside: summonCount,
  },
  {
    // Its feat links to the export's Feats compendium (`ctx.packs.feat`), a
    // 2014 background's feature into its own (`ctx.packs.background`).
    key: 'background',
    label: 'Backgrounds',
    documentName: 'Item',
    write: backgroundToFoundry,
  },
  {
    // A species and its traits, which its advancement grants by UUID
    // (`ctx.packs.race`). Subraces are merged in, as the site lists them.
    key: 'race',
    label: 'Species',
    documentName: 'Item',
    writeAll: racesToFoundry,
    covers: ['subrace'],
    counts: ['race'],
    // A file may only add subraces to the site's races.
    inside: (brew) => (count(brew, 'race') ? 0 : count(brew, 'subrace')),
  },
  {
    key: 'optionalfeature',
    label: 'Optional Features',
    documentName: 'Item',
    write: optionalFeatureToFoundry,
  },
  {
    // Supernatural gifts, transformations, story paths.
    key: 'charoption',
    label: 'Character Creation Options',
    documentName: 'Item',
    write: charoptionToFoundry,
  },
  {
    // For the Bastion tab of a character's sheet.
    key: 'facility',
    label: 'Bastion Facilities',
    documentName: 'Item',
    write: facilityToFoundry,
  },
  {
    // Blessings, charms, boons, curses and gifts, to drop on a character.
    key: 'reward',
    label: 'Rewards',
    documentName: 'Item',
    write: rewardToFoundry,
  },
  {
    // What a cult's follower may be given.
    key: 'boon',
    label: 'Cult Boons',
    documentName: 'Item',
    write: cultBoonToFoundry,
  },
  {
    // Roll tables: the file's tables and groups, and the roll tables inside
    // its records and books (`table.ts`).
    key: 'table',
    label: 'Tables',
    documentName: 'RollTable',
    writeAll: tablesToFoundry,
    covers: ['tableGroup'],
    total: rollTableCount,
  },
  {
    // Conditions, diseases, statuses and variant rules, and what dnd5e has no
    // document for (actions, cults, deities, languages, item groups): a
    // journal entry for each kind, a page for each record; and one for the
    // tables that aren't rolled on (`journal-rules.ts`).
    key: 'variantrule',
    label: 'Rules',
    documentName: 'JournalEntry',
    writeAll: rulesToFoundry,
    covers: RULE_KINDS.filter((k) => k !== 'variantrule'),
    inside: plainTableCount,
  },
  {
    // A deck as a roll table, a result per card linking its page
    // (`deck.ts`).
    key: 'deck',
    label: 'Decks',
    documentName: 'RollTable',
    writeAll: decksToFoundry,
    linked: linkedDecks,
  },
  {
    // A deck's cards as a journal entry, a page per card, which the deck's
    // results link (`ctx.packs.card`); written with the decks.
    key: 'card',
    label: 'Cards',
    documentName: 'JournalEntry',
    writeAll: deckJournalsToFoundry,
    counts: ['deck'],
    partOf: 'deck',
    linked: linkedDecks,
  },
  {
    // A book as dnd5e's are: a folder per chapter, a chapter entry and an
    // entry per section, a page per subsection, the compendium shown as a
    // table of contents; its links to itself go to the page and heading
    // (`journal.ts`).
    key: 'book',
    label: 'Books',
    documentName: 'JournalEntry',
    writeAll: booksToFoundry('book'),
    covers: ['bookData'],
    counts: ['book'],
    pack: BOOK_PACK,
  },
  {
    key: 'adventure',
    label: 'Adventures',
    documentName: 'JournalEntry',
    writeAll: booksToFoundry('adventure'),
    covers: ['adventureData'],
    counts: ['adventure'],
    pack: BOOK_PACK,
  },
];

/** Brew keys that hold entities a later exporter will want (reported as unsupported until then). */
const CONTENT_KEYS = [
  'monster',
  'spell',
  'item',
  'magicvariant',
  'baseitem',
  'feat',
  'background',
  'race',
  'subrace',
  'class',
  'subclass',
  'classFeature',
  'subclassFeature',
  'optionalfeature',
  'object',
  'vehicle',
  'vehicleUpgrade',
  'trap',
  'hazard',
  'deity',
  'reward',
  'boon',
  'charoption',
  'action',
  'condition',
  'disease',
  'table',
  // No writer, and none planned.
  'psionic',
  'recipe',
];

/** The files a `_copy` may name besides the file itself, as `resolveFile`
 * takes them. */
export interface ExportFiles {
  /** Other homebrew files the file builds on (its `_meta.dependencies`). */
  dependencies?: unknown[];
  /** The site's data files it needs (`siteDataPaths`), loaded by the host. */
  siteFiles?: unknown[];
  /** The brew keys of the writers `types` selects; all when unset. */
  keys?: string[];
}

export interface ExportOptions extends ExportFiles {
  /** Only these brew keys (default: every supported one the file has). */
  types?: string[];
  /** Sort documents into folders inside each compendium (`folders.ts`;
   * default true). Off for a bridge that can't make folders. */
  folders?: boolean;
  /**
   * Side data from outside the file, each an object holding `foundry*`
   * arrays as a file does (`{ foundryClassFeature: [...] }`): the
   * manager's accepted intake results, which it keeps in its own data.
   * Applied over the file's own side data (`read/side-data.ts`); entries
   * that match nothing are reported in `failed` like the file's.
   */
  sideData?: unknown[];
}

export function exportForFoundry(
  file: Record<string, unknown>,
  context: FoundryExportContext,
  opts: ExportOptions = {},
): FoundryExport {
  const packs: ExportedPack[] = [];
  const failed: FoundryExport['failed'] = [];
  const supported = supportedKeys();
  const selected = (w: FoundryTypeWriter) =>
    !opts.types ||
    opts.types.includes(w.key) ||
    (!!w.partOf && opts.types.includes(w.partOf));
  const files: ExportFiles = {
    dependencies: opts.dependencies,
    siteFiles: opts.siteFiles,
    ...(opts.types && {
      keys: FOUNDRY_TYPES.filter(selected).flatMap((w) => [
        w.key,
        ...(w.covers ?? []),
        ...(w.counts ?? []),
      ]),
    }),
  };
  // The tables the text shows by name in the text, other records as links.
  const brew = linkShownRecords(showTables(file, files));
  let lib: ReturnType<typeof resolveFile> | undefined;
  // A creature's spells to copy: the file's (resolved), then the others'.
  let others: CopyFinder<Rec> | undefined;
  // A creature's gear to copy, the same way: items, then base items.
  const ITEM_PROPS = ['item', 'baseitem'];
  let otherItems: CopyFinder<Rec>[] | undefined;
  let groups: CopyFinder<Rec> | undefined;
  const fluff = new Map<string, FluffIndex>();
  const ctx: FoundryExportContext = {
    findItem: (name, source) => {
      lib ??= resolveFile(brew, files);
      // Gear names its items in lower case ("longsword|xphb").
      const is = (v: unknown, w: string) =>
        String(v).toLowerCase() === w.toLowerCase();
      for (const prop of ITEM_PROPS) {
        const own = lib
          .records(prop)
          .find((r) => is(r.name, name) && is(r.source, source));
        if (own) {
          const { __prop: _, ...rec } = own as Entity;
          return rec;
        }
      }
      otherItems ??= ITEM_PROPS.map((prop) =>
        filesFinder(prop, [
          ...(files.dependencies ?? []),
          ...(files.siteFiles ?? []),
        ] as object[]),
      );
      for (const [i, find] of otherItems.entries()) {
        const hit = find(name, source, ITEM_PROPS[i]);
        if (hit) {
          const { __prop: _, ...rec } = hit as Entity;
          return rec;
        }
      }
      return undefined;
    },
    findSpell: (name, source) => {
      // Refs are lower case ("fireball|xphb"), as for items.
      const is = (v: unknown, w: string) =>
        String(v).toLowerCase() === w.toLowerCase();
      const own = (lib ??= resolveFile(brew, files))
        .records('spell')
        .find((r) => is(r.name, name) && is(r.source, source));
      if (own) {
        const { __prop: _, ...rec } = own as Entity;
        return rec;
      }
      others ??= filesFinder('spell', [
        ...(files.dependencies ?? []),
        ...(files.siteFiles ?? []),
      ] as object[]);
      const hit = others(name, source, 'spell');
      if (!hit) return undefined;
      const { __prop: _, ...rec } = hit as Entity;
      return rec;
    },
    // A creature's legendary group: the file's, then the others'.
    findLegendaryGroup: (name, source) => {
      groups ??= filesFinder('legendaryGroup', [
        brew,
        ...(files.dependencies ?? []),
        ...(files.siteFiles ?? []),
      ] as object[]);
      const hit = groups(name, source, 'legendaryGroup');
      if (!hit) return undefined;
      const { __prop: _, ...rec } = hit as Entity;
      return rec;
    },
    findFluff: (prop, rec) => {
      if (!fluff.has(prop)) {
        const arrays = [
          brew,
          ...(files.dependencies ?? []),
          ...(files.siteFiles ?? []),
        ] as Rec[];
        const fallback = filesFinder(prop, arrays);
        fluff.set(
          prop,
          fluffIndex(
            arrays.flatMap((file) =>
              resolveFluffRecords(
                structuredClone(
                  Array.isArray(file[prop]) ? file[prop] : [],
                ) as Rec[],
                prop,
                { fallback },
              ),
            ),
          ),
        );
      }
      const index = fluff.get(prop)!;
      const find = (r: Rec) =>
        prop === 'itemFluff' ? itemFluff(r, index) : fluffOf(r, prop, index);
      // Lore of its name and source is its own, also when the creator
      // didn't mark the record as having any.
      return find(rec as Rec) ?? find({ ...rec, hasFluff: true });
    },
    // Refs are case-insensitive ("alert|xphb").
    hasRecord: (prop, name, source) =>
      (lib ??= resolveFile(brew, files))
        .records(prop)
        .some(
          (r) =>
            String(r.name).toLowerCase() === name.toLowerCase() &&
            String(r.source).toLowerCase() === source.toLowerCase(),
        ),
    records: (prop) =>
      (lib ??= resolveFile(brew, files)).records(prop) as Entity[],
    dependencies: files.dependencies,
    ...context,
  };
  // The side data: the file's, its dependencies', and what the caller
  // passes (`opts.sideData`). The item writer asks it for an item's type.
  // A copy of an official feature does what the site's side data says.
  const sideIndex = readSideData(
    brew,
    [
      ...(opts.dependencies ?? []),
      ...(ctx.copyOfficial ? (opts.siteFiles ?? []) : []),
    ],
    opts.sideData,
  );
  for (const writer of FOUNDRY_TYPES) {
    // Decks the selected text links come with it (`linked`).
    const linked = writer.linked?.(brew, files) ?? 0;
    if (!selected(writer) && !linked) continue;
    if (writer.writeAll) {
      if (!writerCount(brew, writer, writer.counts) && !linked) continue;
      // The roll tables are read from the file as written: one a text shows
      // is written once, as the table it is.
      const out = writer.writeAll(
        writer.key === 'table' ? file : brew,
        ctx,
        files,
      );
      failed.push(...out.failed);
      packs.push({
        key: writer.key,
        label: writer.label,
        documentName: writer.documentName,
        documents: out.documents,
        ...writer.pack,
      });
      continue;
    }
    const write = writer.write;
    if (!write) continue;
    // Records as every output reads them: `_copy` applied from the file,
    // its dependencies and the site files the host loaded.
    const all = (lib ??= resolveFile(brew, files));
    const list = [writer.key, ...(writer.covers ?? [])]
      .flatMap((k) => all.records(k))
      .filter((r) => writer.accepts?.(r as Entity) ?? true);
    for (const f of all.failed(writer.key))
      failed.push({ key: writer.key, ...f });
    if (!list.length) continue;
    const documents: ExportedDocument[] = [];
    // Two records with the same name and source make the same document:
    // the first is written, the second reported (the world would refuse it).
    const seen = new Set<string>();
    for (const rec of list) {
      const { __prop: _, ...entity } = rec as Entity;
      const name = String(entity.name ?? '?');
      try {
        if (entity._copy) throw new Error(copyProblem(entity));
        // The record's own rules (`rules.ts`), and the item type its side
        // data asks for.
        const prop = String(rec.__prop ?? writer.key);
        const peeked = ITEM_WRITER_PROPS.has(prop)
          ? sideIndex.peek(prop, entity)?.data
          : undefined;
        const asked = peeked?.type;
        const own = recordContext(ctx, entity);
        const docs = [
          write(
            entity,
            {
              ...own,
              ...(typeof asked === 'string' && { sideDataType: asked }),
              ...sideDataGives(peeked),
              ...(prop === 'monster' &&
                sideDataCr(sideIndex.peek(prop, entity)?.data)),
            },
            prop,
          ),
        ].flat();
        // The record's own document comes first (a background's feature
        // after it says its own origin).
        if (docs[0])
          docs[0].origin ??= {
            prop: String(rec.__prop ?? writer.key),
            record: entity,
          };
        const first = docs[0] && String(docs[0].data._id ?? '');
        if (first && seen.has(first)) {
          failed.push({
            key: writer.key,
            name,
            error: `the file has this record twice (${name}, ${String(entity.source ?? '')}); only the first is written`,
          });
          continue;
        }
        for (const d of docs) {
          const id = String(d.data._id ?? '');
          if (id && seen.has(id)) continue;
          if (id) seen.add(id);
          documents.push(d);
        }
      } catch (err) {
        failed.push({
          key: writer.key,
          name,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    packs.push({
      key: writer.key,
      label: writer.label,
      documentName: writer.documentName,
      documents,
    });
  }
  // Items the side data asks to import with a record (`subEntities`),
  // written before the links and the merge so both reach them.
  addSubEntities(packs, sideIndex, ctx);
  // Links in every document's text, as journals have them.
  linkDescriptions(packs, brew, ctx, files);
  // The file's Foundry side data, over what the writers wrote.
  const side = applySideDataToExport(packs, sideIndex, ctx);
  failed.push(...side.failed);
  for (const pack of packs) for (const doc of pack.documents) keepRolled(doc);
  // Folders inside each compendium, from the records the documents came
  // from (their origins).
  if (opts.folders !== false)
    applyFolders(packs, { source: context.source.json, meta: brew._meta });
  // Each document's record key and gaps (`gaps.ts`), for the intake.
  addRecordsAndGaps(packs, sideIndex);
  // After the gaps, which are about the rules: lore has nothing to automate.
  addLore(packs, ITEM_WRITER_PROPS, brew, ctx, files);
  // The pictures to copy, where side data gave no art.
  addPictures(packs, ITEM_WRITER_PROPS, ctx);
  // Origins are for those steps only: `record` is their serialisable key.
  for (const pack of packs) for (const doc of pack.documents) delete doc.origin;
  const unsupported = CONTENT_KEYS.filter(
    (k) =>
      !supported.has(k) &&
      Array.isArray(brew[k]) &&
      (brew[k] as unknown[]).length,
  ).map((key) => ({
    key,
    count: (brew[key] as unknown[]).length,
  }));
  unsupported.push(...side.unsupported);
  return { packs, unsupported, failed };
}

/**
 * An item whose starting quantity was rolled once (`rollOnce`), after its
 * side data: one that gives the most the roll can is the same number not yet
 * rolled, so ours stays (2026-12-22, decision 102); any other count, or
 * a button that rolls it, is the creator's, and the note goes.
 */
function keepRolled(doc: ExportedDocument): void {
  const n = doc.notes.findIndex((x) => ROLLED_ONCE.test(x));
  const record = doc.origin?.record;
  if (n < 0 || !record || !ITEM_WRITER_PROPS.has(doc.origin!.prop)) return;
  const system = doc.data.system as {
    uses?: { max?: unknown };
    activities?: object;
  };
  if (!system.uses) return;
  const ours = ROLLED_ONCE.exec(doc.notes[n])![1];
  const max = String(system.uses.max ?? '');
  const most = String(readItem(record).rolled?.most);
  // A button that takes a roll away, or gives one: "1d6 - 1" of the most.
  const rolls = Object.values(system.activities ?? {}).some((a) =>
    (a.consumption?.targets ?? []).some((t: { value?: unknown }) =>
      /\dd\d/.test(String(t.value)),
    ),
  );
  if (!rolls && (max === ours || max === most)) {
    system.uses.max = ours;
    return;
  }
  if (rolls && max === ours) system.uses.max = most;
  doc.notes.splice(n, 1);
}
const ROLLED_ONCE = /\brolled once here, (\d+)\b/;

/** A brew's source names, from `_meta.sources` (the first one, or the one its entries use). */
export function brewSource(
  brew: Record<string, unknown>,
): FoundryExportContext['source'] {
  const meta = (brew._meta ?? {}) as {
    sources?: { json?: string; abbreviation?: string; full?: string }[];
  };
  const s = meta.sources?.[0] ?? {};
  const json = s.json ?? '';
  return { json, abbreviation: s.abbreviation ?? json, full: s.full ?? json };
}

/** The compendium a pack goes to by default: "<book> spells". */
export const defaultPackLabel = (
  source: FoundryExportContext['source'],
  typeLabel: string,
): string => `${source.full || source.json} ${typeLabel.toLowerCase()}`.trim();

/** What a file holds, by brew key: what the exporter writes and what it can't yet. */
export function exportableTypes(
  brew: Record<string, unknown>,
): { key: string; label: string; count: number; supported: boolean }[] {
  const out = FOUNDRY_TYPES.filter((t) => writerCount(brew, t)).map((t) => ({
    key: t.key,
    label: t.label,
    count: writerCount(brew, t, t.counts),
    supported: true,
  }));
  const supported = supportedKeys();
  for (const key of CONTENT_KEYS)
    if (
      !supported.has(key) &&
      Array.isArray(brew[key]) &&
      (brew[key] as unknown[]).length
    )
      out.push({
        key,
        label: key,
        count: (brew[key] as unknown[]).length,
        supported: false,
      });
  return out;
}

/** dnd5e's rules version for a brew: `_meta.edition` "one" is the 2024 rules.
 * A file that doesn't say, of an official source, goes by that source's date. */
export const brewRules = (brew: Record<string, unknown>): '2014' | '2024' => {
  const edition = (brew._meta as { edition?: string } | undefined)?.edition;
  return recordRules({ edition, source: brewSource(brew).json }, '2014');
};

/**
 * Split a pack's documents into writes the bridge takes one at a time. A
 * command carries at most `maxDocs` documents and about `maxBytes` of JSON,
 * so each finishes well inside the bridge's command timeout and a progress
 * bar moves.
 */
export function writeBatches(
  documents: ExportedDocument[],
  maxDocs = 25,
  maxBytes = 400_000,
): ExportedDocument[][] {
  const out: ExportedDocument[][] = [];
  let batch: ExportedDocument[] = [];
  let bytes = 0;
  for (const doc of documents) {
    const size = JSON.stringify(doc.data).length;
    if (batch.length && (batch.length >= maxDocs || bytes + size > maxBytes)) {
      out.push(batch);
      batch = [];
      bytes = 0;
    }
    batch.push(doc);
    bytes += size;
  }
  if (batch.length) out.push(batch);
  return out;
}
