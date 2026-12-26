/**
 * lib/catalog.js — one row per Foundry document, for browsing what a world has.
 *
 * WHAT IT'S FOR
 *   Foundry's own compendium browser lists one compendium at a time, or every
 *   compendium with few filters. The manager's Browse Foundry page (and later a
 *   browser inside Foundry) shows everything the world has as one list. Each
 *   compendium entry, or each item or actor in the world, becomes a small flat
 *   row: what it is, its level or CR, rarity, school, where it comes from, and
 *   its UUID so it can be opened.
 *
 * PURE
 *   No `game`, `ui` or `document`: the manager imports this file too (its
 *   tests and its grouping), so there's one implementation. `catalog.js` does
 *   the reading in Foundry and hands each index entry to `catalogRow`.
 */

import { normalizeName } from './match.js';
import {
  bookLabels,
  indexRules,
  matchDocument,
  pickBySource,
} from './replacements.js';

/** The document types the catalog lists, in the order it shows them. */
export const CATALOG_DOCUMENTS = ['Item', 'Actor', 'JournalEntry', 'RollTable'];

/**
 * The index fields each document type needs, beyond the `name`, `type` and
 * `img` Foundry always indexes. Index fields are cheap: no document is loaded.
 *
 * Each path stops at a value whose parent is always an object. Foundry's
 * server throws on a path through a plain value (a vehicle's
 * `system.details.type` is "air"; some modules' `system.source` is a string),
 * and that fails the whole compendium, so `system.source.book` is asked for
 * as `system.source` and read here, whatever shape it has.
 */
export const CATALOG_FIELDS = {
  Item: [
    'system.type',
    'system.level',
    'system.school',
    'system.rarity',
    'system.source',
  ],
  Actor: [
    'system.details.cr',
    'system.details.level',
    'system.details.type',
    'system.traits.size',
    'system.source',
  ],
  JournalEntry: [],
  RollTable: [],
};

/** The value at a dotted path, or undefined. */
function at(obj, path) {
  let v = obj;
  for (const key of path.split('.')) {
    if (v == null || typeof v !== 'object') return undefined;
    v = v[key];
  }
  return v;
}

const text = (v) => (typeof v === 'string' ? v.trim() : '');

/** A field that's an object with `value` in dnd5e's data, or a plain string in older data. */
const valueOf = (v) => text(v && typeof v === 'object' ? v.value : v);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/**
 * @typedef {object} CatalogSource Where a row comes from: a compendium, or
 *   one of the world's own directories.
 * @property {string} collection  "dnd5e.spells24", or "world:Item" for the world's items
 * @property {string} label       the compendium's label ("Spells (2024)")
 * @property {string} documentName "Item", "Actor", "JournalEntry", "RollTable"
 * @property {string} packageId   "dnd5e", a module's id, or the world's id
 * @property {string} packageTitle the package's title, for display
 * @property {string} packageType "system", "module" or "world"
 */

/**
 * @typedef {object} CatalogRow
 * @property {string} uuid
 * @property {string} name
 * @property {string} doc   the document type ("Item", "Actor"…)
 * @property {string} type  the document's own type ("spell", "weapon", "npc"…)
 * @property {string} [sub] its subtype: a weapon's category, a feature's kind, a creature's type
 * @property {number} [level] a spell's level, or a character's level
 * @property {number} [cr]  a creature's challenge rating
 * @property {string} [school] a spell's school ("evo")
 * @property {string} [rarity] an item's rarity ("rare")
 * @property {string} [size] a creature's size ("med")
 * @property {string} [book] the book the document names, if any
 * @property {string} [rules] "2014" or "2024", if the document says
 * @property {string} [img]
 * @property {string} source the collection it's in (CatalogSource.collection)
 */

/**
 * One row for an index entry (or a world document's data) in `source`.
 * Empty fields are left out, so 20,000 rows stay small on the wire.
 * @param {Record<string, any>} entry
 * @param {CatalogSource} source
 * @returns {CatalogRow}
 */
export function catalogRow(entry, source) {
  const doc = source.documentName;
  const id = text(entry._id);
  const row = {
    uuid:
      text(entry.uuid) ||
      (source.collection.startsWith('world:')
        ? `${doc}.${id}`
        : `Compendium.${source.collection}.${doc}.${id}`),
    name: text(entry.name),
    doc,
    type: text(entry.type),
    source: source.collection,
  };
  const set = (key, value) => {
    if (value !== undefined && value !== '') row[key] = value;
  };
  if (doc === 'Item') {
    set('sub', valueOf(at(entry, 'system.type')));
    set('level', num(at(entry, 'system.level')));
    set('school', text(at(entry, 'system.school')));
    set('rarity', text(at(entry, 'system.rarity')));
  } else if (doc === 'Actor') {
    set('sub', valueOf(at(entry, 'system.details.type')));
    set('cr', num(at(entry, 'system.details.cr')));
    set('level', num(at(entry, 'system.details.level')));
    set('size', text(at(entry, 'system.traits.size')));
  }
  // dnd5e's source is an object; some modules' is the book's name as a string.
  const origin = at(entry, 'system.source');
  if (origin && typeof origin === 'object') {
    set('book', text(origin.book));
    set('rules', text(origin.rules));
  } else set('book', text(origin));
  set('img', text(entry.img));
  return row;
}

/** A name as rows are grouped by it: case, apostrophes and spacing ignored. */
export const groupName = (name) =>
  String(name ?? '')
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Rows that are the same thing in different places (a 2014 and a 2024
 * version, a module's copy of a system item) share a key: name, document type
 * and the document's own type.
 */
export const groupKey = (row) => `${row.doc}|${row.type}|${groupName(row.name)}`;

/**
 * The rows grouped by `groupKey`, each group's rows newest rules first, then
 * a system's compendium before a module's before the world's. Groups keep the
 * order their first row came in.
 * @param {CatalogRow[]} rows
 * @param {Record<string, { packageType: string }>} sources by collection
 * @returns {{ key: string, rows: CatalogRow[] }[]}
 */
export function groupRows(rows, sources) {
  const RANK = { system: 0, module: 1, world: 2 };
  const groups = new Map();
  for (const row of rows) {
    const key = groupKey(row);
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else groups.set(key, { key, rows: [row] });
  }
  const rank = (row) => RANK[sources[row.source]?.packageType] ?? 3;
  for (const group of groups.values())
    group.rows.sort(
      (a, b) =>
        (b.rules ?? '').localeCompare(a.rules ?? '') || rank(a) - rank(b),
    );
  return [...groups.values()];
}

/**
 * The item types an export links to: spells, gear, feats (only feats proper,
 * not class features), and the classes, subclasses, backgrounds and species
 * a journal's tags name.
 */
const LINKED_ITEM_TYPES = new Set([
  'spell',
  'weapon',
  'equipment',
  'consumable',
  'tool',
  'loot',
  'container',
  'feat',
  'class',
  'subclass',
  'background',
  'race',
]);

/** The actor types an export links to: creatures. */
const LINKED_ACTOR_TYPES = new Set(['npc']);

/**
 * What `read` gives for each item, `atOnce` at a time and in their order.
 * One that fails, or hasn't answered after `patience` ms, is undefined: a
 * compendium that never answers doesn't hold up the rest.
 * @template T, R
 * @param {T[]} items
 * @param {number} atOnce
 * @param {(item: T) => Promise<R>} read
 * @param {number} [patience]
 * @returns {Promise<(R | undefined)[]>}
 */
export async function readTogether(items, atOnce, read, patience = 60_000) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      let timer;
      const late = new Promise((resolve) => {
        timer = setTimeout(resolve, patience);
      });
      try {
        out[i] = await Promise.race([read(items[i]), late]);
      } catch {
        out[i] = undefined;
      } finally {
        clearTimeout(timer);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, worker));
  return out;
}

/**
 * @typedef {object} LinkSource One place the export can link into.
 * @property {string} collection   "dnd5e.spells24", or "world:Item" for the world's items
 * @property {string} packageType  "system", "module" or "world"
 * @property {string} documentName "Item" or "Actor"
 * @property {'compendium'|'world'|'actor'} origin where it is: a compendium,
 *   an entry imported into the world's sidebar, or one of the world's actors
 * @property {object[]} entries    index entries, or world documents' data
 * @property {{ book?: string, label?: string, title?: string }} [place] what
 *   says which book a compendium is from (lib/replacements.js `bookLabels`)
 */

/**
 * The entries an export links to, for `worldInfo`'s `compendium` (the
 * exporter's `CompendiumEntry`): uuid, name, type, dnd5e's subtype (an
 * item's `system.type.value`, a creature's type), rules version, a spell's
 * level, the package type, whether an item sits inside a container, and
 * where it is (`origin`, left out for a compendium), and for a world actor
 * whether it was copied from a compendium (`copied`). The exporter prefers a
 * compendium's, then a world import's, then a world actor's, a copied one
 * before one made in the world. An item one of the GM's replacement `rules`
 * covers says which (`replaced`, its place in the list).
 * @param {LinkSource[]} sources
 * @param {{ originalName: string, originalSource: string }[]} [rules]
 */
export function linkEntries(sources, rules = []) {
  const byName = indexRules(rules.map((r, i) => ({ ...r, id: String(i) })));
  return linkRows(sources).map(({ row, entry }) => {
    const hit = byName.size ? matchDocument(entry, byName) : null;
    return hit?.state === 'original' ? { ...row, replaced: Number(hit.ruleId) } : row;
  });
}

/**
 * The GM's replacement rules for an export (the exporter's
 * `ContentReplacement`), each with its replacement's link entry when
 * `sources` have it: the one of the rule's source, or the only one of that
 * name. Without `entry` the export keeps the original.
 * @param {LinkSource[]} sources
 * @param {{ originalName: string, originalSource: string, replacementName: string, replacementSource: string }[]} rules
 */
export function linkReplacements(sources, rules) {
  const wanted = new Set(rules.map((r) => normalizeName(r.replacementName)));
  const byName = new Map();
  for (const { row, entry, place } of linkRows(sources)) {
    const name = normalizeName(row.name);
    if (!wanted.has(name)) continue;
    const list = byName.get(name) ?? [];
    byName.set(name, list);
    list.push({ row, labels: bookLabels(entry, place) });
  }
  return rules.map((r) => {
    // An item on its own before a pack's copy of it.
    const found = (byName.get(normalizeName(r.replacementName)) ?? []).sort(
      (a, b) => Number(!!a.row.contained) - Number(!!b.row.contained),
    );
    const pick = found[pickBySource(found, r.replacementSource)];
    return {
      name: String(r.originalName),
      source: String(r.originalSource ?? ''),
      to: { name: String(r.replacementName), source: String(r.replacementSource ?? '') },
      ...(pick ? { entry: pick.row } : {}),
    };
  });
}

/** Each entry an export can link to, beside its link entry. */
function linkRows(sources) {
  const out = [];
  for (const { collection, packageType, documentName, origin, entries, place } of sources ?? []) {
    const isActor = documentName === 'Actor';
    const types = isActor ? LINKED_ACTOR_TYPES : LINKED_ITEM_TYPES;
    const world = String(collection ?? '').startsWith('world:');
    for (const e of entries ?? []) {
      if (!e?._id || !e.name || !types.has(e.type)) continue;
      const subtype = valueOf(isActor ? at(e, 'system.details.type') : at(e, 'system.type'));
      if (e.type === 'feat' && subtype !== 'feat') continue;
      const source = at(e, 'system.source');
      const rules = source && typeof source === 'object' ? text(source.rules) : '';
      const level = at(e, 'system.level');
      const row = {
        uuid:
          text(e.uuid) ||
          (world ? `${documentName}.${e._id}` : `Compendium.${collection}.${documentName}.${e._id}`),
        name: String(e.name),
        type: String(e.type),
        ...(subtype ? { subtype } : {}),
        ...(rules ? { rules } : {}),
        ...(!isActor && typeof level === 'number' ? { level } : {}),
        packageType: String(packageType ?? ''),
        // A pack's copy of its gear: links prefer the item on its own.
        ...(at(e, 'system.container') ? { contained: true } : {}),
        ...(origin && origin !== 'compendium' ? { origin } : {}),
        // A world actor copied from a compendium wins over a hand-made one.
        ...(origin === 'actor' && text(at(e, '_stats.compendiumSource')) ? { copied: true } : {}),
      };
      out.push({ row, entry: e, place });
    }
  }
  return out;
}
