/**
 * engine/list-import.ts — Import from Foundry: turn the documents the bridge
 * read (`listRead`) into list entries, and suggest which kind of list they
 * make. docs/LISTS-PLAN.md, "Pulling from Foundry".
 */
import { siteSource } from '../../../foundry-homebrew-bridge/scripts/lib/sources.js';
import type { ListReadDoc } from './foundry/types.ts';
import { BESTIARY_PAGE, itemHash, SPELLS_PAGE, type ShopRow } from './item-list.ts';

const ITEMS_PAGE = 'items.html';
import { isTextRow, type ListEntry, type ListKind, type ShopEntry } from './shop-list.ts';

/** Lists leave an item's page out, so Plutonium's `items.html` becomes none. */
const pageFor = (doc: ListReadDoc): string | undefined => {
  const flagged = doc.page?.toLowerCase();
  if (flagged === ITEMS_PAGE) return undefined;
  if (flagged) return flagged;
  if (doc.type === 'spell') return SPELLS_PAGE;
  if (doc.type === 'npc') return BESTIARY_PAGE;
  return undefined;
};

/** One kind for all of them: spells or creatures only when that's all there is. */
function suggestKind(docs: ListReadDoc[]): ListKind {
  if (docs.some((d) => d.type === 'text' || d.range || d.weight !== undefined)) return 'table';
  if (docs.length && docs.every((d) => d.type === 'spell')) return 'spells';
  if (docs.length && docs.every((d) => d.type === 'npc')) return 'creatures';
  return 'items';
}

function toEntry(doc: ListReadDoc): ListEntry {
  const table = { ...(doc.weight !== undefined && { weight: doc.weight }), ...(doc.range && { range: doc.range }) };
  if (doc.type === 'text') return { text: doc.name, ...table };
  const source = siteSource(doc.source);
  const entry: ShopEntry = {
    // Plutonium's hash names the exact entity; without one, the name and source make it.
    h: doc.hash?.toLowerCase() || itemHash(doc.name, source),
    c: doc.quantity ?? 1,
    name: doc.name,
    source,
    ...table,
  };
  const page = pageFor(doc);
  if (page) entry.page = page;
  if (doc.price !== null) entry.cost = doc.price;
  if (doc.level !== null && doc.type === 'spell') entry.level = doc.level;
  if (doc.customHashId) entry.customHashId = doc.customHashId;
  return entry;
}

/** The entries for `docs`, in order, and the kind of list they suggest. */
export function entriesFromFoundry(docs: ListReadDoc[]): { entries: ListEntry[]; kind: ListKind } {
  return { entries: docs.map(toEntry), kind: suggestKind(docs) };
}

/**
 * Drop each `cost` that only repeats the catalog's value, so a list keeps a
 * price only where the Foundry one was changed. `rows` are the list resolved
 * against the catalog (`openShop`); values there are in copper.
 */
export function dropCatalogCosts(items: ListEntry[], rows: ShopRow[]): ListEntry[] {
  const catalog = new Map(rows.map((r) => [r.hash.toLowerCase(), r.baseValueCp]));
  return items.map((entry) => {
    if (isTextRow(entry) || entry.cost === undefined) return entry;
    const value = catalog.get(entry.h.toLowerCase());
    if (value === null || value === undefined || Math.round(entry.cost * 100) !== value) return entry;
    const { cost: _cost, ...rest } = entry;
    return rest;
  });
}
