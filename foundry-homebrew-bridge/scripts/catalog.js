/**
 * catalog.js — list everything this world has, for the manager's Browse
 * Foundry page.
 *
 * Two commands, so no answer is too big for one POST or too slow for the
 * manager's command timeout:
 *   - `catalogPacks`: every compendium (and the world's own item and actor
 *     directories) the catalog lists, with how many documents each holds.
 *   - `catalogRows`: one slice of one of them, as rows (lib/catalog.js).
 * A compendium's index is read once per `catalogPacks` and kept until the
 * next one, so the slices of a large compendium don't each fetch it again.
 *
 * Also what an export can link to (`linkTargets`, for `worldInfo`): the
 * items and creatures in the world's compendia, and with `worldDocuments`
 * the world's own items and actors too, each tagged with where it is.
 */

import {
  CATALOG_DOCUMENTS,
  CATALOG_FIELDS,
  catalogRow,
  linkEntries,
  linkReplacements,
  readTogether,
} from './lib/catalog.js';
import CONSTANTS from './constants.js';
import { folderPath } from './lib/copies.js';
import { parseRules } from './lib/replacements.js';

/** Compendia read at once: a big world has over a hundred, and one after another they take a minute. */
const PACKS_AT_ONCE = 6;

/** The world's own directories the catalog lists, beside its compendiums. */
export const WORLD_DIRECTORIES = {
  'world:Item': {
    documentName: 'Item',
    label: 'World items',
    collection: () => game.items,
  },
  'world:Actor': {
    documentName: 'Actor',
    label: 'World actors',
    collection: () => game.actors,
  },
};

/** Rows read since the last `catalogPacks`, by collection. */
let cache = new Map();

const packageTitle = (type, id) =>
  (type === 'system'
    ? game.system?.id === id && game.system.title
    : type === 'world'
      ? game.world?.id === id && game.world.title
      : game.modules.get(id)?.title) || id;

/** @returns {import('./lib/catalog.js').CatalogSource & { count: number }} */
export function packSource(pack) {
  const { packageType, packageName } = pack.metadata;
  return {
    collection: pack.collection,
    label: pack.metadata.label ?? pack.title ?? pack.collection,
    documentName: pack.documentName,
    packageId: packageName,
    packageTitle: packageTitle(packageType, packageName),
    packageType,
    count: pack.index.size,
  };
}

/** What says which book a compendium is from (lib/replacements.js `bookLabels`). */
export function packPlace(pack) {
  const { packageType, packageName, label, flags } = pack.metadata;
  const module = packageType === 'module' ? game.modules.get(packageName) : null;
  // dnd5e takes a package's only registered book for its unlabelled items.
  const books = Object.keys(module?.flags?.dnd5e?.sourceBooks ?? {});
  return {
    book: flags?.dnd5e?.sourceBook ?? (books.length === 1 ? books[0] : ''),
    label: label ?? '',
    title: module?.title ?? '',
  };
}

/** The names of the folders a document or compendium is in; none when they can't be read. */
function pathOf(folder) {
  try {
    return folderPath(folder);
  } catch {
    return [];
  }
}

/** Every compendium and world directory the catalog lists, each with the sidebar folders it's in (`path`). */
export function catalogPacks() {
  cache = new Map();
  const sources = [];
  for (const [collection, dir] of Object.entries(WORLD_DIRECTORIES)) {
    const docs = dir.collection();
    if (!docs?.size) continue;
    sources.push({
      collection,
      label: dir.label,
      documentName: dir.documentName,
      packageId: game.world.id,
      packageTitle: game.world.title,
      packageType: 'world',
      count: docs.size,
      path: [],
    });
  }
  for (const pack of game.packs) {
    if (!CATALOG_DOCUMENTS.includes(pack.documentName) || !pack.visible) continue;
    sources.push({ ...packSource(pack), path: pathOf(pack.folder) });
  }
  return { packs: sources };
}

async function rowsOf(collection) {
  const cached = cache.get(collection);
  if (cached) return cached;
  let rows;
  const dir = WORLD_DIRECTORIES[collection];
  if (dir) {
    const source = { collection, documentName: dir.documentName };
    rows = dir
      .collection()
      .contents.map((d) =>
        catalogRow(
          { ...d.toObject(false), uuid: d.uuid },
          source,
          pathOf(d.folder),
        ),
      );
  } else {
    const pack = game.packs.get(collection);
    if (!pack) throw new Error(`No compendium "${collection}".`);
    const index = await indexOf(pack);
    const source = packSource(pack);
    rows = [...index.values()].map((e) =>
      catalogRow(e, source, pathOf(pack.folders?.get(e.folder))),
    );
  }
  cache.set(collection, rows);
  return rows;
}

/**
 * A compendium's index with the catalog's fields. If the server can't build
 * it (a document whose data the fields don't fit), the plain index instead:
 * the rows lose their level, rarity and so on, but the compendium is listed.
 */
async function indexOf(pack) {
  try {
    return await pack.getIndex({
      fields: ['folder', ...(CATALOG_FIELDS[pack.documentName] ?? [])],
    });
  } catch (err) {
    console.warn(
      `Homebrew Manager Bridge | ${pack.collection}: listed without details:`,
      err,
    );
    return pack.getIndex();
  }
}

/** One slice of one compendium's (or world directory's) rows. */
export async function catalogRows({ pack, offset = 0, limit = 1000 }) {
  const rows = await rowsOf(String(pack ?? ''));
  return {
    rows: rows.slice(offset, offset + limit),
    total: rows.length,
  };
}

/** The index fields an export's links need, by document type. Each path
 * stops at an object, as `CATALOG_FIELDS` explains. */
const LINK_FIELDS = {
  Item: ['system.source', 'system.level', 'system.type', 'system.container'],
  Actor: ['system.source', 'system.details.type'],
};

/**
 * What an export can link to, for `worldInfo`'s `compendium`: every item
 * and creature in the world's Item and Actor compendia; with
 * `worldDocuments`, also the items in the world's sidebar (origin "world")
 * and its actors (origin "actor"). The exporter picks a compendium's first,
 * then a world item's, then a world actor's (lib/catalog.js `linkEntries`).
 * Also what the GM replaces (the manager's Replace Content), so the export
 * links the replacement: one in a compendium first, else a world item.
 * @param {{ worldDocuments?: boolean }} [options]
 */
export async function linkTargets({ worldDocuments = false } = {}) {
  const packs = [...game.packs].filter((p) => LINK_FIELDS[p.documentName]);
  // A compendium that won't index is left out.
  const indexes = await readTogether(packs, PACKS_AT_ONCE, (pack) =>
    pack.getIndex({ fields: LINK_FIELDS[pack.documentName] }),
  );
  const sources = packs.flatMap((pack, i) =>
    indexes[i]
      ? [
          {
            collection: pack.collection,
            packageType: pack.metadata.packageType,
            documentName: pack.documentName,
            origin: 'compendium',
            entries: [...indexes[i].values()],
            place: packPlace(pack),
          },
        ]
      : [],
  );
  const data = (d) => ({
    _id: d.id,
    uuid: d.uuid,
    name: d.name,
    type: d.type,
    system: d.system,
    _stats: { compendiumSource: d._stats?.compendiumSource ?? null },
  });
  const worldItems = {
    collection: 'world:Item',
    packageType: 'world',
    documentName: 'Item',
    origin: 'world',
    entries: (game.items?.contents ?? []).map(data),
  };
  const rules = parseRules(
    game.settings.get(CONSTANTS.MODULE_ID, CONSTANTS.SETTINGS.RULES),
  ).filter((r) => r.replacementName);
  const replacements = linkReplacements([...sources, worldItems], rules);
  if (worldDocuments) {
    sources.push(
      worldItems,
      {
        collection: 'world:Actor',
        packageType: 'world',
        documentName: 'Actor',
        origin: 'actor',
        entries: (game.actors?.contents ?? []).map(data),
      },
    );
  }
  return { compendium: linkEntries(sources, rules), replacements };
}
