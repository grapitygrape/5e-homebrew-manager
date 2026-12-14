/**
 * lib/write.js — the bookkeeping for writing finished documents into a compendium.
 *
 * The manager's exporters build complete Foundry documents (synced from
 * 5etools-rebuild into engine/json-renderer/foundry/);
 * the bridge only puts them in a pack. These are the pure parts: the pack's
 * name from its label, which documents replace ones already there, and a
 * check that a document is one the pack can hold.
 *
 * Also the world's compendium index the export links to.
 *
 * Pure: no `game`, `ui` or `document`, so Vitest runs it directly.
 */

/** A world compendium's name from its label: "My Book spells" → "my-book-spells". */
export function packSlug(label) {
  return (
    String(label ?? '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'export'
  );
}

/** The first name of `base`, `base-2`, `base-3` … that `taken` doesn't have. */
export function freeName(base, taken) {
  let name = base;
  for (let n = 2; taken(name); n++) name = `${base}-${n}`;
  return name;
}

/** The item types an export links to: spells, gear, and feats (a
 * background's feat; only feats proper, not class features). */
const LINKED_TYPES = new Set([
  'spell',
  'weapon',
  'equipment',
  'consumable',
  'tool',
  'loot',
  'container',
  'feat',
]);

/**
 * The items in the world's Item compendia, as the export links to them (a
 * creature's spells and gear, a background's feat): uuid, name, type, rules
 * version, a spell's level, whether the compendium is a system's, a
 * module's or the world's, and whether the item sits inside a container.
 * @param {{ collection: string, packageType: string, entries: object[] }[]} packs
 */
export function compendiumEntries(packs) {
  const out = [];
  for (const { collection, packageType, entries } of packs ?? [])
    for (const e of entries ?? []) {
      if (!e?._id || !e.name || !LINKED_TYPES.has(e.type)) continue;
      if (e.type === 'feat' && e.system?.type?.value !== 'feat') continue;
      const rules = e.system?.source?.rules;
      const level = e.system?.level;
      out.push({
        uuid: e.uuid ?? `Compendium.${collection}.Item.${e._id}`,
        name: String(e.name),
        type: String(e.type ?? ''),
        ...(rules ? { rules: String(rules) } : {}),
        ...(typeof level === 'number' ? { level } : {}),
        packageType: String(packageType ?? ''),
        // A pack's copy of its gear: links prefer the item on its own.
        ...(e.system?.container ? { contained: true } : {}),
      });
    }
  return out;
}

const SCOPE = 'foundry-homebrew-bridge';

const getPath = (o, path) =>
  path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), o);

function setPath(o, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  let at = o;
  for (const k of keys) at = at[k] && typeof at[k] === 'object' ? at[k] : (at[k] = {});
  at[last] = value;
}

/**
 * An exported item that names a compendium item (a creature's gear), made
 * that item: the compendium's data with the export's id, quantity and
 * equipped state, and the fields the export's `keep` lists (a weapon keeps
 * the stat block's name, text, attack and uses). With no compendium item
 * (`source` null: it's gone from the world), the export's own item, unlinked.
 * @param {object} item the exported item
 * @param {object | null} source the compendium item's `toObject()` data
 */
export function linkedItem(item, source) {
  const link = item?.flags?.[SCOPE];
  if (!link?.compendiumSource) return item;
  const { compendiumSource, keep = [], ...rest } = link;
  const flags = { ...item.flags };
  if (Object.keys(rest).length) flags[SCOPE] = rest;
  else delete flags[SCOPE];
  if (!source) return { ...item, flags };
  const out = structuredClone(source);
  out._id = item._id;
  delete out.folder;
  out.system ??= {};
  for (const path of keep) {
    const v = getPath(item, path);
    if (v !== undefined) setPath(out, path, structuredClone(v));
  }
  if (item.system?.quantity != null) out.system.quantity = item.system.quantity;
  if (item.system?.equipped != null) out.system.equipped = item.system.equipped;
  out.flags = { ...(out.flags ?? {}), ...flags };
  out._stats = { ...(out._stats ?? {}), compendiumSource };
  return out;
}

const ID = /^[a-zA-Z0-9]{16}$/;

/**
 * Sort an export into what replaces a document already in the pack and what's new.
 * A document with no usable id is refused: ids are what make a second export
 * overwrite the first instead of adding copies.
 * @param {Set<string>} existing ids already in the pack
 * @param {{ _id?: string, name?: string, type?: string }[]} documents
 * @param {string[]} [types] subtypes the pack's document class allows
 */
export function planWrite(existing, documents, types) {
  const replace = [];
  const create = [];
  const refused = [];
  const seen = new Set();
  for (const doc of documents ?? []) {
    const name = String(doc?.name ?? '?');
    if (!doc || typeof doc !== 'object' || !ID.test(String(doc._id ?? ''))) {
      refused.push({ name, error: 'has no 16-character id' });
    } else if (seen.has(doc._id)) {
      refused.push({
        name,
        error: 'shares its id with another document in this export',
      });
    } else if (types && doc.type && !types.includes(doc.type)) {
      refused.push({
        name,
        error: `is a "${doc.type}", which this world's system doesn't have`,
      });
    } else {
      seen.add(doc._id);
      (existing.has(doc._id) ? replace : create).push(doc);
    }
  }
  return { replace, create, refused };
}
