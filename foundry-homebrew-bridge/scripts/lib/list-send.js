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
 * @typedef {{ id: string, name: string, source: string, page: string|null, hash: string|null, type: string, quantity: number|null, price: number|null, customHashId?: string|null }} TargetDoc
 *   A target's document reduced to what matching needs. `page` and `hash` are
 *   Neptunium's flags (`flags.<id>`); `type` is the Foundry subtype, or
 *   'text' for a text table result; `price` is in gp. `customHashId` is
 *   the bridge's flag on a scaled creature it imported.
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
  creatures: new Set(['folder', 'pack', 'encounter', 'rolltable']),
  table: new Set(['rolltable']),
};

const HOLDS = { items: 'Item', spells: 'Item', creatures: 'Actor' };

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
 * document has them, else by name and source.
 * @param {ListEntry} entry
 * @param {TargetDoc} doc
 */
export function matchEntry(entry, doc) {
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
  return sourceLabelMatches(doc.source, entry.source ?? fromHash(entry.h).source);
}

/** How an entry arrives on this target, and why when it isn't as listed. */
function arrival(entry, kind, targetKind) {
  if (isText(entry)) return { as: 'text' };
  if (entry.page === BESTIARY_PAGE) return { as: 'creature' };
  if (entry.page !== SPELLS_PAGE) return { as: 'item' };
  if (kind !== 'items') return { as: 'spell' };
  if (entry.as !== 'spell') return { as: 'scroll' };
  if (targetKind === 'merchant') return { as: 'service' };
  return { as: 'scroll', note: 'Sells as a scroll: only a merchant can sell spellcasting.' };
}

/**
 * What sending `entries` to a target holding `docs` would do. Each document
 * matches one entry at most, so an entry listed twice adds a second copy.
 *
 * @param {ListEntry[]} entries
 * @param {TargetDoc[]} docs
 * @param {{ kind: ListKind, mode: 'add'|'replace', targetKind: string, docType?: string }} options
 * @returns {import('../../../src/lib/engine/foundry/types.ts').ListSendPlan}
 */
export function planListSend(entries, docs, { kind, mode, targetKind, docType }) {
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
  const counts = !toTable && (kind === 'items' || (kind === 'creatures' && targetKind === 'encounter'));
  const prices = !toTable && kind === 'items';
  const unmatched = [...docs];

  for (const entry of entries) {
    const at = unmatched.findIndex((doc) => matchEntry(entry, doc));
    const name = entryName(entry);
    if (at < 0) {
      const add = { name, entry, ...arrival(entry, kind, targetKind) };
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

  if (replace) {
    plan.remove = unmatched
      .filter((doc) => toTable || REMOVABLE[kind](doc.type))
      .map(({ id, name, type }) => ({ id, name, type }));
  }
  return plan;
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
      // A service the bridge made carries its spell's hash in the bridge's own flag.
      const flags = neptuniumFlags(data) ?? data.flags?.[BRIDGE_ID]?.service ?? {};
      const source = data.system?.source;
      return {
        id: data.id ?? data._id,
        name: data.name ?? '',
        source: typeof source === 'string' ? source : (source?.book ?? ''),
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
 * An Item Piles service selling a spell's casting: a `loot` item a merchant
 * lists under services, priced from the entry, its description linking the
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
      'item-piles': { item: { isService: true } },
      [BRIDGE_ID]: { service: { page: SPELLS_PAGE, hash: /** @type {HashEntry} */ (add.entry).h } },
    },
  };
  if (add.price !== undefined) data.system.price = { value: add.price, denomination: 'gp' };
  return data;
}
