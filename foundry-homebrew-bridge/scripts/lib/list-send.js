/**
 * lib/list-send.js — sending a manager list to Foundry: which targets take
 * which kind of list, how an entry finds the document it already is, and what
 * a send would add, update, remove and refuse.
 *
 * PURE, like lib/send.js: the manager's tests import this file. The Foundry
 * calls (reading a target's documents, importing, deleting) belong in
 * ../list-send.js. The wire shapes are in src/lib/engine/foundry/types.ts, and
 * the rules are docs/LISTS-PLAN.md, "Send modes".
 */

import { normalizeName } from './match.js';
import { HOLDERS, SHEETS } from './send.js';
import { neptuniumFlags } from './neptunium.js';
import { sourceLabelMatches } from './sources.js';

/**
 * @typedef {'items'|'spells'|'creatures'|'table'} ListKind
 * @typedef {{ h: string, c: number, page?: string, name?: string, source?: string, cost?: number, as?: 'scroll'|'spell', customHashId?: string }} HashEntry
 * @typedef {{ text: string, weight?: number, range?: [number, number] }} TextEntry
 * @typedef {HashEntry | TextEntry} ListEntry
 * @typedef {{ id: string, name: string, source: string, rules?: string|null, page: string|null, hash: string|null, type: string, quantity: number|null, price: number|null, customHashId?: string|null }} TargetDoc
 *   A target's document reduced to what matching needs. `page` and `hash` are
 *   Neptunium's flags (`flags.<id>`); `type` is the Foundry subtype, or
 *   'text' for a text table result; `price` is in gp. `customHashId` is
 *   the bridge's flag on a scaled creature it imported. A transform or summon
 *   activity's profile with no creature is of type 'filter'.
 * @typedef {import('../../../src/lib/engine/foundry/types.ts').ListSendPlan} ListSendPlan
 */

/** The module's id, which scopes its flags (constants.js `MODULE_ID`). */
const BRIDGE_ID = 'foundry-homebrew-bridge';
const ITEMS_PAGE = 'items.html';
const SPELLS_PAGE = 'spells.html';
const BESTIARY_PAGE = 'bestiary.html';

/** dnd5e's physical item types; a merchant's service items are `loot`. */
const PHYSICAL = new Set(['weapon', 'equipment', 'consumable', 'tool', 'loot', 'container', 'backpack']);
const ACTOR_TYPES = new Set(['npc', 'character', 'vehicle']);

/** What a list of each kind may remove when replacing. Player characters never go. */
/** An Item's activities that offer creatures, each profile one creature. */
export const ACTIVITY_KINDS = new Set(['transform', 'summon']);

const REMOVABLE = {
  items: (type) => PHYSICAL.has(type),
  spells: (type) => type === 'spell',
  creatures: (type) => type === 'npc',
  table: () => true,
};

/**
 * The targets each kind goes to; folders and packs also need the right
 * document class. Any list can become a roll table, one result per entry.
 */
const RECEIVES = {
  items: new Set([...SHEETS, ...HOLDERS, 'container', 'folder', 'pack', 'rolltable']),
  spells: new Set(['character', 'npc', 'folder', 'pack', 'spellpage', 'rolltable']),
  creatures: new Set(['folder', 'pack', 'encounter', 'rolltable', ...ACTIVITY_KINDS]),
  table: new Set(['rolltable']),
};

const HOLDS = { items: 'Item', spells: 'Item', creatures: 'Actor' };

/** Where a creature's count means something: an encounter's members, a summon's profiles. */
const COUNTED = new Set(['encounter', 'summon']);

const TARGET_NAMES = {
  character: 'A character',
  npc: 'An NPC',
  merchant: 'A merchant',
  party: 'A party',
  group: 'A group',
  encounter: 'An encounter',
  vehicle: 'A vehicle',
  container: 'A container',
  folder: 'That folder',
  pack: 'That compendium',
  rolltable: 'A roll table',
  spellpage: 'A spell list',
  transform: 'A transform activity',
  summon: 'A summon activity',
};

/**
 * Whether a target of `targetKind` takes a list of `listKind`. A folder or
 * pack must hold the list's document class (`docType`: 'Item' or 'Actor').
 * @param {ListKind} listKind
 * @param {string} targetKind
 * @param {string} [docType]
 */
export function canListReceive(listKind, targetKind, docType) {
  if (!RECEIVES[listKind]?.has(targetKind)) return false;
  if (targetKind === 'folder' || targetKind === 'pack') return docType === HOLDS[listKind];
  return true;
}

/** @param {ListEntry} entry @returns {entry is TextEntry} */
const isText = (entry) => typeof /** @type {HashEntry} */ (entry).h !== 'string';

/** The name and source a hash stands for, when the entry has no snapshot. */
function fromHash(hash) {
  const at = hash.lastIndexOf('_');
  const raw = at >= 0 ? hash.slice(0, at) : hash;
  let name = raw;
  try {
    name = decodeURIComponent(raw);
  } catch {
    // A malformed escape: the raw text is still the best name there is.
  }
  return { name, source: at >= 0 ? hash.slice(at + 1) : '' };
}

/** @param {ListEntry} entry */
export function entryName(entry) {
  if (isText(entry)) return entry.text;
  return entry.name ?? fromHash(entry.h).name;
}

/** Whether a document of `type` can be what the entry's page holds. */
function typeFits(page, type) {
  if (page === SPELLS_PAGE) return type === 'spell';
  if (page === BESTIARY_PAGE) return ACTOR_TYPES.has(type);
  return type !== 'spell' && type !== 'text' && !ACTOR_TYPES.has(type);
}

/**
 * Whether `doc` already is `entry`: by Neptunium's hash and page when the
 * document has them, else by name and source. `sure` leaves out a document
 * that names no source, which otherwise matches any: the world's compendiums
 * hold the same name from several books.
 * @param {ListEntry} entry
 * @param {TargetDoc} doc
 * @param {{ sure?: boolean }} [options]
 */
export function matchEntry(entry, doc, { sure = false } = {}) {
  if (isText(entry)) return doc.type === 'text' && normalizeName(doc.name) === normalizeName(entry.text);
  const page = (entry.page ?? ITEMS_PAGE).toLowerCase();
  // A scaled creature is a different creature from its base, though Neptunium flags both alike.
  if ((entry.customHashId ?? null) !== (doc.customHashId ?? null)) return false;
  if (doc.hash) {
    const samePage = !doc.page || doc.page.toLowerCase() === page;
    return samePage && doc.hash.toLowerCase() === entry.h.toLowerCase();
  }
  if (!typeFits(page, doc.type)) return false;
  const want = entry.name ?? fromHash(entry.h).name;
  if (normalizeName(want) !== normalizeName(doc.name)) return false;
  if (sure && !doc.source) return false;
  return sourceLabelMatches(doc.source, entry.source ?? fromHash(entry.h).source);
}

/** The 2024 core books; dnd5e marks a document's rules edition (`source.rules`). */
const MODERN = /^x(phb|dmg|mm)$/i;

/**
 * The document among `docs` to link for an entry: one that surely is it,
 * else one that shares its name from the entry's edition of the rules (the
 * SRD's packs name no book), else any that shares its name.
 * @template {TargetDoc} D
 * @param {ListEntry} entry
 * @param {D[]} docs in the order to prefer them
 * @returns {D|undefined}
 */
export function bestMatch(entry, docs) {
  const sure = docs.find((doc) => matchEntry(entry, doc, { sure: true }));
  if (sure) return sure;
  const named = docs.filter((doc) => matchEntry(entry, doc));
  const rules = MODERN.test(isText(entry) ? '' : (entry.source ?? fromHash(entry.h).source)) ? '2024' : '2014';
  return named.find((doc) => doc.rules === rules) ?? named[0];
}

/** How an entry arrives on this target, and why when it isn't as listed. */
function arrival(entry, kind, targetKind, services) {
  if (isText(entry)) return { as: 'text' };
  if (entry.page === BESTIARY_PAGE) return { as: 'creature' };
  if (entry.page !== SPELLS_PAGE) return { as: 'item' };
  if (kind !== 'items') return { as: 'spell' };
  if (entry.as !== 'spell') return { as: 'scroll' };
  if (targetKind === 'merchant' && services) return { as: 'service' };
  return { as: 'scroll', note: 'Sells as a scroll: only a merchant can sell spellcasting.' };
}

/**
 * What sending `entries` to a target holding `docs` would do. Each document
 * matches one entry at most, so an entry listed twice adds a second copy.
 *
 * @param {ListEntry[]} entries
 * @param {TargetDoc[]} docs
 * @param {{ kind: ListKind, mode: 'add'|'replace', targetKind: string, docType?: string, services?: boolean }} options
 *   `services` is false for a merchant that isn't Item Piles', which has no service items.
 * @returns {import('../../../src/lib/engine/foundry/types.ts').ListSendPlan}
 */
export function planListSend(entries, docs, { kind, mode, targetKind, docType, services = true }) {
  /** @type {import('../../../src/lib/engine/foundry/types.ts').ListSendPlan} */
  const plan = { add: [], update: [], remove: [], refuse: [] };
  if (!canListReceive(kind, targetKind, docType)) {
    const reason = `${TARGET_NAMES[targetKind] ?? 'That target'} can't take a ${kind} list.`;
    plan.refuse = entries.map((entry) => ({ name: entryName(entry), entry, reason }));
    return plan;
  }
  // A roll table always becomes exactly the list; its results have no counts or prices.
  const toTable = targetKind === 'rolltable';
  const replace = mode === 'replace' || kind === 'table' || toTable;
  const counts = !toTable && (kind === 'items' || (kind === 'creatures' && COUNTED.has(targetKind)));
  const prices = !toTable && kind === 'items';
  const unmatched = [...docs];

  for (const entry of entries) {
    const at = unmatched.findIndex((doc) => matchEntry(entry, doc));
    const name = entryName(entry);
    if (at < 0) {
      const add = { name, entry, ...arrival(entry, kind, targetKind, services) };
      if (counts && !isText(entry)) add.quantity = entry.c;
      if (prices && !isText(entry) && entry.cost !== undefined) add.price = entry.cost;
      plan.add.push(add);
      continue;
    }
    const [doc] = unmatched.splice(at, 1);
    if (!replace || isText(entry)) continue;
    const update = { id: doc.id, name: doc.name };
    if (counts && doc.quantity !== entry.c) update.quantity = entry.c;
    if (prices && entry.cost !== undefined && doc.price !== entry.cost) update.price = entry.cost;
    if (Object.keys(update).length > 2) plan.update.push(update);
  }

  // An activity that offers listed creatures can't also filter by CR, so its filters go either way.
  const filters = ACTIVITY_KINDS.has(targetKind);
  plan.remove = unmatched
    .filter((doc) => (filters && doc.type === 'filter') || (replace && (toTable || REMOVABLE[kind](doc.type))))
    .map(({ id, name, type }) => ({ id, name, type }));
  return plan;
}

/**
 * How a list reaches a target: into its inventory, folder or compendium
 * (`holder`), or as an encounter's members, an activity's profiles, a spell
 * list's links or a table's results. `listKind` may be 'any', for reading.
 * @param {string} listKind
 * @param {string} targetKind
 * @returns {'holder'|'members'|'profiles'|'spellpage'|'rolltable'}
 */
export function sendRoute(listKind, targetKind) {
  if (targetKind === 'rolltable' || targetKind === 'spellpage') return targetKind;
  if (ACTIVITY_KINDS.has(targetKind)) return 'profiles';
  // An encounter has members and, like any actor, an inventory for items.
  if (targetKind === 'encounter' && listKind !== 'items' && listKind !== 'spells') return 'members';
  return 'holder';
}

/**
 * A target the bridge makes when the list is sent, named by the send's
 * `newName`: `new:<kind>` or `new:<kind>:<docType>`, with an optional `#n` so
 * the manager can offer two of a kind. Null for any other uuid.
 * @param {string} uuid
 * @returns {{ kind: string, docType: string } | null}
 */
export function parseNewTarget(uuid) {
  if (!uuid.startsWith('new:')) return null;
  const [kind, docType] = uuid.slice('new:'.length).split('#')[0].split(':');
  if (kind === 'spellpage') return { kind, docType: 'JournalEntryPage' };
  if (kind === 'rolltable') return { kind, docType: 'RollTable' };
  if ((kind === 'folder' || kind === 'pack') && (docType === 'Item' || docType === 'Actor')) return { kind, docType };
  if (kind === 'merchant' || kind === 'encounter') return { kind, docType: 'Actor' };
  if (ACTIVITY_KINDS.has(kind)) return { kind, docType: 'Activity' };
  return null;
}

/** The picker's order: who first, then where. */
const KIND_ORDER = [
  'character',
  'npc',
  'merchant',
  'party',
  'group',
  'encounter',
  'vehicle',
  'container',
  'folder',
  'pack',
  'rolltable',
  'spellpage',
  'transform',
  'summon',
];

/**
 * The picker's entries for a list of `kind`: only targets that take it, by
 * kind and then name. A locked compendium is offered but blocked, so it's
 * clear why it can't be picked.
 * @param {{ uuid: string, name: string, kind: string, docType: string, folder: string, locked: boolean }[]} candidates
 * @param {ListKind|null} kind null for Import from Foundry: every source, none blocked
 * @returns {import('../../../src/lib/engine/foundry/types.ts').ListTarget[]}
 */
export function buildListTargets(candidates, kind) {
  return candidates
    .filter((c) => !kind || canListReceive(kind, c.kind, c.docType))
    .map((c) => {
      // With no kind the picker is for reading, which a locked compendium allows.
      const blocked = Boolean(kind) && c.locked;
      const target = { ...c, blocked };
      if (blocked) target.reason = 'This compendium is locked. Unlock it in Foundry first.';
      return target;
    })
    .sort(
      (a, b) =>
        KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
        a.name.localeCompare(b.name) ||
        a.folder.localeCompare(b.folder),
    );
}

/**
 * A dnd5e price in gp. `currencies` is `CONFIG.DND5E.currencies`, where
 * `conversion` is how many of a coin make one gp.
 * @param {{ value?: number|null, denomination?: string }|undefined} price
 * @param {Record<string, { conversion: number }>} currencies
 * @returns {number|null}
 */
export function priceInGp(price, currencies) {
  if (price?.value === null || price?.value === undefined) return null;
  const value = Number(price.value);
  if (!Number.isFinite(value)) return null;
  const rate = currencies?.[price.denomination || 'gp']?.conversion || 1;
  return value / rate;
}

/**
 * A target's documents (or compendium index entries) in the planner's shape.
 * Only what sits directly in the target counts: on an actor, what isn't in a
 * container; in a container, its own contents. An items list never compares
 * with spells, so a spellbook spell can't stand in for its scroll.
 * @param {object[]} raw Foundry documents or index entries
 * @param {{ kind: ListKind, container?: string|null, currencies: Record<string, { conversion: number }> }} options
 * @returns {(TargetDoc & { container: string|null })[]}
 */
export function readTargetDocs(raw, { kind, container = null, currencies }) {
  return raw
    .filter((data) => (data.system?.container ?? null) === container)
    // An items list never compares with spells, nor a spells list with scrolls.
    .filter((data) => (kind === 'items' ? data.type !== 'spell' : kind !== 'spells' || data.type === 'spell'))
    .map((data) => {
      // A service the bridge made carries its spell's hash in the bridge's own flag, as
      // does what the world's replacement rules swapped in for an entry (`entry`).
      const own = data.flags?.[BRIDGE_ID];
      const flags = own?.entry ?? neptuniumFlags(data) ?? own?.service ?? {};
      // dnd5e keeps an actor's source beside an item's; before 4.0 it sat under `details`.
      const source = data.system?.source ?? data.system?.details?.source;
      return {
        id: data.id ?? data._id,
        name: data.name ?? '',
        source: typeof source === 'string' ? source : (source?.book ?? ''),
        rules: source?.rules ?? null,
        page: flags.page ?? null,
        hash: flags.hash ?? null,
        type: data.type ?? '',
        quantity: data.system?.quantity ?? null,
        level: data.system?.level ?? null,
        price: priceInGp(data.system?.price, currencies),
        container: data.system?.container ?? null,
        customHashId: data.flags?.[BRIDGE_ID]?.customHashId ?? null,
        // A table result's roll, and the document a result points at.
        ...(data.range && { range: data.range, weight: data.weight }),
        ...(data.documentUuid && { documentUuid: data.documentUuid }),
      };
    });
}

/**
 * Which Neptunium page imports a planned add, and whether as a scroll.
 * @param {ListSendPlan['add'][number]} add
 */
export function importStep(add) {
  if (add.as === 'scroll') return { page: SPELLS_PAGE, isSpellScroll: true };
  return { page: /** @type {HashEntry} */ (add.entry).page || ITEMS_PAGE, isSpellScroll: false };
}

/**
 * What to set on a document Neptunium just imported for a planned add, as an
 * update's dotted keys: the list it came from, and whatever the import didn't
 * do. Neptunium applies a quantity only to some imports (not in a folder or
 * compendium, nor to a scroll), and a scroll doesn't land in the container it
 * was sent to. What the world's replacement rules swapped in doesn't say
 * which entry it was, so it gets the bridge's `entry` flag, or the next send
 * would add it again.
 * @param {ListSendPlan['add'][number]} add
 * @param {{ quantity?: number, container?: string|null, hash?: string|null }} landed the imported document's quantity, container and Neptunium hash
 * @param {{ list: { file: string, name: string }, containerId?: string|null }} options
 * @returns {Record<string, unknown>}
 */
export function importPatch(add, landed, { list, containerId = null }) {
  const entry = /** @type {HashEntry} */ (add.entry);
  const patch = { [`flags.${BRIDGE_ID}.list`]: { file: list.file, name: list.name } };
  // Neptunium flags a scaled creature like its base, so the scaling is ours to record.
  if (entry.customHashId) patch[`flags.${BRIDGE_ID}.customHashId`] = entry.customHashId;
  if ((landed.hash ?? '').toLowerCase() !== entry.h.toLowerCase()) {
    patch[`flags.${BRIDGE_ID}.entry`] = { page: entry.page ?? ITEMS_PAGE, hash: entry.h };
  }
  if (add.price !== undefined) patch['system.price'] = { value: add.price, denomination: 'gp' };
  if (add.quantity !== undefined && landed.quantity !== undefined && landed.quantity !== add.quantity) {
    patch['system.quantity'] = add.quantity;
  }
  if (containerId && landed.container !== containerId) patch['system.container'] = containerId;
  return patch;
}

/**
 * An Item Piles service selling a spell's casting: a `loot` item a merchant
 * lists under services and never runs out of, priced from the entry, its description linking the
 * spell through Neptunium's `@spell` tag. The bridge's flag holds the spell's
 * hash so the next send matches it.
 * @param {ListSendPlan['add'][number]} add
 * @param {{ name: string, source: string }} spell the resolved site spell
 */
export function serviceItem(add, spell) {
  const data = {
    name: `Spellcasting: ${spell.name}`,
    type: 'loot',
    system: {
      description: { value: `<p>The merchant casts @spell[${spell.name}|${spell.source}] for you.</p>` },
      quantity: 1,
      source: { book: spell.source },
    },
    flags: {
      // Casting isn't stock: without this the service sells once and sits sold out.
      'item-piles': { item: { isService: true, infiniteQuantity: 'yes' } },
      [BRIDGE_ID]: { service: { page: SPELLS_PAGE, hash: /** @type {HashEntry} */ (add.entry).h } },
    },
  };
  if (add.price !== undefined) data.system.price = { value: add.price, denomination: 'gp' };
  return data;
}
