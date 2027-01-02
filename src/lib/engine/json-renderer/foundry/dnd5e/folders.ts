// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/folders.ts — folders inside the compendia an export
 * writes.
 *
 * INTENT
 *   dnd5e's own compendia, and the modules publishers make for their books,
 *   sort a compendium's documents into folders: spells by level, creatures
 *   by type, a class with its subclasses and their features, a species'
 *   traits under the species, feats by category, items by type. An export does the same,
 *   so a book's hundreds of documents can be browsed the way the official
 *   ones are.
 *
 * FLOW
 *   After the writers and the side data, `applyFolders` gives each document
 *   a folder path: the one its writer set (`ExportedDocument.folder`, a book's
 *   chapter), else its compendium's layout, read from the
 *   record the document was written from (`origin`). Each path becomes
 *   Folder documents (`ExportedPack.folders`, parents first), and the
 *   document's `folder` is its folder's id. The bridge makes the folders
 *   before it writes the documents.
 *
 * REUSE NOTES
 *   - Pure. A folder's id comes from the file's source, the compendium's
 *     key and the folder's path, so a second export keeps its folders, and
 *     two books' "Cantrips" folders stay apart when both are imported into
 *     a world (Foundry keeps a compendium folder's id on import).
 *   - A book's compendium (`ExportedPack.foldersInOrder`) keeps its
 *     folders in the order its documents come, a book's in reading
 *     order, and sorts each folder's contents by hand (`sorting: "m"`).
 *   - Foundry nests folders inside a compendium at most three deep
 *     (`PACK_FOLDER_DEPTH`); a deeper path is cut there.
 *   - A layout only reads what a record states (a spell's level, a
 *     creature's type, a feat's category). Anything else stays at the
 *     compendium's top level.
 *   - A code ("RK:R") is never a folder's name. A type the file's `_meta`
 *     doesn't name takes the name of the choice that offers it; with none,
 *     its records stay at the top level.
 */
import { FEAT_CATEGORY_TO_FULL } from '../../core/prerequisite.ts';
import { toTitleCase } from '../../core/case.ts';
import { OPT_FEATURE_TYPE_TO_FULL } from '../../optionalfeature/format.ts';
import { charoptionTypeNames } from './charoption.ts';
import { stableId } from './ids.ts';
import type { ExportedDocument, ExportedPack, PackFolder } from './types.ts';

/** How deep Foundry nests folders inside a compendium (its
 * `FOLDER_MAX_DEPTH` less one). */
export const PACK_FOLDER_DEPTH = 3;

type Obj = Record<string, unknown>;

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const key = (...parts: unknown[]): string =>
  parts.map((p) => text(p).toLowerCase()).join('|');

const ORDINALS = ['th', 'st', 'nd', 'rd'];

/** dnd5e's name for a spell level's folder: "Cantrips", "1st Level" …
 * "9th Level". */
export function spellLevelFolder(level: unknown): string | undefined {
  if (typeof level !== 'number' || !Number.isInteger(level)) return undefined;
  if (level < 0 || level > 9) return undefined;
  if (level === 0) return 'Cantrips';
  return `${level}${ORDINALS[level] ?? 'th'} Level`;
}

/** A creature type as a folder: "Beast"; "Swarm" for a swarm. A creature
 * of one of several types ("choose") has none. */
export function creatureTypeFolder(type: unknown): string | undefined {
  if (typeof type === 'string')
    return text(type) ? toTitleCase(text(type)) : undefined;
  if (!type || typeof type !== 'object') return undefined;
  const t = type as Obj;
  if (t.swarmSize) return 'Swarm';
  return creatureTypeFolder(t.type);
}

/** Names by code. */
type Names = Record<string, string>;

/**
 * What the file's choices call each type they offer ("Dance Flares"), by
 * lowercase code: from `prop` (`optionalfeatureProgression`,
 * `featProgression`) on any record. A choice of several types names none.
 */
function choiceNames(brew: Obj, prop: string, codes: string): Names {
  const out: Names = {};
  for (const list of Object.values(brew)) {
    if (!Array.isArray(list)) continue;
    for (const rec of list as (Obj | null)[]) {
      const choices = rec?.[prop];
      if (!Array.isArray(choices)) continue;
      for (const c of choices as (Obj | null)[]) {
        const offered = c?.[codes];
        if (!Array.isArray(offered) || offered.length !== 1) continue;
        const name = text(c?.name);
        if (name) out[key(offered[0])] ??= name;
      }
    }
  }
  return out;
}

/** A feat category as a folder, as dnd5e names them ("Origin Feats");
 * the fighting style replacements keep their own names. Homebrew
 * categories come from the file's `_meta.featCategories` (`extra`), else
 * from the choice that offers them. */
export function featCategoryFolder(
  category: unknown,
  extra?: Names,
  choices?: Names,
): string | undefined {
  const c = text(category);
  const full = FEAT_CATEGORY_TO_FULL[c] ?? extra?.[c] ?? choices?.[key(c)];
  if (!full) return undefined;
  return ['FS:P', 'FS:R'].includes(c) || /\bfeats$/i.test(full)
    ? full
    : `${full} Feats`;
}

/** An optional feature's type as a folder ("Eldritch Invocation"), its
 * first that has a name; homebrew types come from the file's
 * `_meta.optionalFeatureTypes` (`extra`), else from the choice that offers
 * them. */
export function optionalFeatureFolder(
  featureType: unknown,
  extra?: Names,
  choices?: Names,
): string | undefined {
  return [featureType]
    .flat()
    .map(text)
    .map((t) => OPT_FEATURE_TYPE_TO_FULL[t] ?? extra?.[t] ?? choices?.[key(t)])
    .find(Boolean);
}

/** Where a document goes inside its compendium, outermost folder first. */
type Layout = (doc: ExportedDocument) => string[] | undefined;

interface LayoutContext {
  documents: ExportedDocument[];
  brew: Obj;
  meta: Obj;
}

const record = (doc: ExportedDocument): Obj =>
  (doc.origin?.record ?? {}) as Obj;

/** A class's folder holds the class and its subclasses, with "Class
 * Features" and "Subclass Features/<subclass>" inside, as dnd5e's 2024
 * classes compendium does. */
function classLayout({ documents }: LayoutContext): Layout {
  const subclasses = new Map<string, string>();
  for (const d of documents)
    if (d.origin?.prop === 'subclass') {
      const r = record(d);
      subclasses.set(key(r.className, r.shortName), d.name);
    }
  return (doc) => {
    const r = record(doc);
    switch (doc.origin?.prop) {
      case 'class':
        return [text(r.name)];
      case 'subclass':
        return [text(r.className)];
      case 'classFeature':
        return [text(r.className), 'Class Features'];
      case 'subclassFeature':
        return [
          text(r.className),
          'Subclass Features',
          subclasses.get(key(r.className, r.subclassShortName)) ??
            text(r.subclassShortName),
        ];
      default:
        return undefined;
    }
  };
}

/** Species at the top, each one's traits in "Traits/<species>", as
 * dnd5e's 2024 origins compendium does. */
function speciesLayout({ documents }: LayoutContext): Layout {
  const species = new Map<string, string>();
  for (const d of documents)
    if (d.origin?.prop === 'race') {
      const r = record(d);
      species.set(key(r.name, r.source), d.name);
    }
  return (doc) => {
    if (doc.origin?.prop !== 'raceFeature') return undefined;
    const r = record(doc);
    const name = species.get(key(r.raceName, r.raceSource)) ?? text(r.raceName);
    return name ? ['Traits', name] : undefined;
  };
}

/** dnd5e's armor types (`system.type.value` on equipment). */
const ARMOR = new Set(['light', 'medium', 'heavy', 'shield', 'natural']);

/** An item's folder by its dnd5e document type, as the top level of
 * dnd5e's 2024 equipment compendium (2026-12-15): Weapons, Armor,
 * Equipment, Consumables, Tools, Containers, Loot. */
export function itemTypeFolder(doc: ExportedDocument): string | undefined {
  const data = doc.data as Obj;
  const sub = text(((data.system as Obj)?.type as Obj)?.value);
  switch (data.type) {
    case 'weapon':
      return 'Weapons';
    case 'equipment':
      return ARMOR.has(sub) ? 'Armor' : 'Equipment';
    case 'consumable':
      return 'Consumables';
    case 'tool':
      return 'Tools';
    case 'container':
      return 'Containers';
    case 'loot':
      return 'Loot';
    default:
      return undefined;
  }
}

/** dnd5e's kinds of vehicle as folders. */
const VEHICLE_FOLDER: Record<string, string> = {
  air: 'Air Vehicles',
  land: 'Land Vehicles',
  space: 'Space Vehicles',
  water: 'Water Vehicles',
};
const vehicleKind = (doc: ExportedDocument): unknown =>
  (((doc.data as Obj).system as Obj)?.details as Obj)?.type;

const metaNames = (meta: Obj, prop: string): Names =>
  (meta[prop] && typeof meta[prop] === 'object' ? meta[prop] : {}) as Names;

/** A reward's or a cult boon's type ("Dark Gift"). */
const rewardLayout: Layout = (doc) => {
  const type = text(record(doc).type);
  return type ? [toTitleCase(type)] : undefined;
};

/** Each compendium's layout, by the brew key its writer has. */
const LAYOUTS: Record<string, (c: LayoutContext) => Layout> = {
  spell: () => (doc) => {
    const name = spellLevelFolder(record(doc).level);
    return name ? [name] : undefined;
  },
  monster: () => (doc) => {
    const name = creatureTypeFolder(record(doc).type);
    return name ? [name] : undefined;
  },
  vehicle: () => (doc) => {
    const name = VEHICLE_FOLDER[text(vehicleKind(doc))];
    return name ? [name] : undefined;
  },
  item: () => (doc) => {
    const name = itemTypeFolder(doc);
    return name ? [name] : undefined;
  },
  class: classLayout,
  race: speciesLayout,
  feat: ({ brew, meta }) => {
    const named = metaNames(meta, 'featCategories');
    const choices = choiceNames(brew, 'featProgression', 'category');
    return (doc) => {
      const name = featCategoryFolder(record(doc).category, named, choices);
      return name ? [name] : undefined;
    };
  },
  optionalfeature: ({ brew, meta }) => {
    const named = metaNames(meta, 'optionalFeatureTypes');
    const choices = choiceNames(
      brew,
      'optionalfeatureProgression',
      'featureType',
    );
    return (doc) => {
      const type = record(doc).featureType;
      const name = optionalFeatureFolder(type, named, choices);
      return name ? [name] : undefined;
    };
  },
  trap: () => (doc) => [doc.origin?.prop === 'hazard' ? 'Hazards' : 'Traps'],
  object: () => (doc) => [
    record(doc).objectType === 'SW' ? 'Siege Weapons' : 'Objects',
  ],
  charoption: () => (doc) => {
    const [name] = charoptionTypeNames(record(doc) as never);
    return name ? [name] : undefined;
  },
  reward: () => rewardLayout,
  boon: () => rewardLayout,
};

/** A folder's place among its siblings: spell levels in level order,
 * anything else by name. */
function siblingOrder(a: string, b: string): number {
  const rank = (n: string) =>
    n === 'Cantrips' ? 0 : /^(\d)\w\w Level$/.test(n) ? Number(n[0]) : 99;
  return (
    rank(a) - rank(b) ||
    a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' })
  );
}

/**
 * Give every document of every pack its folder, and each pack the folders
 * its documents need. `source` is the file's source (`_meta.sources`), for
 * the folders' ids; `brew` the file, for homebrew category names.
 */
export function applyFolders(
  packs: ExportedPack[],
  opts: { source: string; brew?: Obj },
): void {
  const brew = opts.brew ?? {};
  const meta = (
    brew._meta && typeof brew._meta === 'object' ? brew._meta : {}
  ) as Obj;
  for (const pack of packs) {
    const layout = LAYOUTS[pack.key]?.({
      documents: pack.documents,
      brew,
      meta,
    });
    const byPath = new Map<string, PackFolder>();
    const children = new Map<string | null, string[]>();
    const folderFor = (path: string[]): PackFolder => {
      const k = path.join('\n');
      const have = byPath.get(k);
      if (have) return have;
      const parent = path.length > 1 ? folderFor(path.slice(0, -1)) : null;
      const folder: PackFolder = {
        _id: stableId(`folder:${opts.source}:${pack.key}:${k}`),
        name: path[path.length - 1],
        type: pack.documentName,
        folder: parent?._id ?? null,
        sorting: pack.foldersInOrder ? 'm' : 'a',
        sort: 0,
        color: null,
      };
      byPath.set(k, folder);
      const siblings = children.get(folder.folder) ?? [];
      siblings.push(folder._id);
      children.set(folder.folder, siblings);
      return folder;
    };
    for (const doc of pack.documents) {
      const path = (doc.folder ?? layout?.(doc) ?? [])
        .map(text)
        .filter(Boolean)
        .slice(0, PACK_FOLDER_DEPTH);
      if (!path.length) continue;
      doc.folder = path;
      doc.data.folder = folderFor(path)._id;
    }
    if (!byPath.size) continue;
    const all = [...byPath.values()];
    const named = new Map(all.map((f) => [f._id, f]));
    for (const ids of children.values()) {
      const listed = ids.map((id) => named.get(id)!);
      // A book's folders stay in reading order (`foldersInOrder`).
      const sorted = pack.foldersInOrder
        ? listed
        : listed.sort((a, b) => siblingOrder(a.name, b.name));
      sorted.forEach((f, i) => (f.sort = (i + 1) * 100_000));
    }
    // Parents come before their children (`folderFor` adds them first).
    pack.folders = all;
  }
}
