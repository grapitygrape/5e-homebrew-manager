/**
 * The Lists page's rows as edited. Typed fields stay text until saved, so a
 * half-typed number can be shown as a problem instead of being lost.
 *
 * What each kind edits: items a count, a cost and how a spell sells; creatures
 * a count; spells nothing; a table a weight, plus its text rows. Everything
 * else on an entry is kept as it was.
 */
import type { ShopRow, SpellOffer } from '#lib/engine/index.ts';
import {
  isTextRow,
  type ListEntry,
  type ListKind,
  type ShopEntry,
  type TableTextRow,
} from '#lib/engine/shop-list.ts';

export interface EntryEditRow {
  id: number;
  type: 'entry';
  entry: ShopEntry;
  row: ShopRow;
  count: string;
  /** gp; blank charges the item's own cost. */
  cost: string;
  as: SpellOffer;
  /** Tables; blank means 1. */
  weight: string;
}

export interface TextEditRow {
  id: number;
  type: 'text';
  entry: TableTextRow;
  text: string;
  weight: string;
}

export type EditRow = EntryEditRow | TextEditRow;

const numText = (n: number | undefined): string => (n === undefined ? '' : String(n));

/**
 * Rows for a list's entries, in order. `resolved` has one row per hashed
 * entry (text rows have nothing to resolve), as `openShop` returns them.
 */
export function toEditRows(
  items: ListEntry[],
  resolved: ShopRow[],
  nextId: () => number,
): EditRow[] {
  let next = 0;
  return items.map((entry): EditRow => {
    if (isTextRow(entry)) {
      return { id: nextId(), type: 'text', entry, text: entry.text, weight: numText(entry.weight) };
    }
    return {
      id: nextId(),
      type: 'entry',
      entry,
      row: resolved[next++],
      count: String(entry.c),
      cost: numText(entry.cost),
      as: entry.as === 'spell' ? 'spell' : 'scroll',
      weight: numText(entry.weight),
    };
  });
}

export const newTextRow = (id: number): TextEditRow => ({
  id,
  type: 'text',
  entry: { text: '' },
  text: '',
  weight: '',
});

export const countOf = (r: EntryEditRow): number | null => {
  const n = Number(r.count);
  return Number.isInteger(n) && n >= 1 ? n : null;
};

/** The typed cost in gp: undefined when blank, null when it isn't a number. */
export const costOf = (r: EntryEditRow): number | undefined | null => {
  if (!r.cost.trim()) return undefined;
  const n = Number(r.cost);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

/** The typed weight: undefined when blank, null when it isn't a whole number from 1. */
export const weightOf = (r: EditRow): number | undefined | null => {
  if (!r.weight.trim()) return undefined;
  const n = Number(r.weight);
  return Number.isInteger(n) && n >= 1 ? n : null;
};

/** True when a field the kind edits doesn't parse, so the list can't be saved yet. */
export function isBad(r: EditRow, kind: ListKind): boolean {
  if (r.type === 'text') return !r.text.trim() || weightOf(r) === null;
  if (kind === 'table') return weightOf(r) === null;
  if (kind === 'spells') return false;
  return countOf(r) === null || (kind === 'items' && costOf(r) === null);
}

/** The entry a row saves as. Only call when `isBad` is false. */
export function toEntry(r: EditRow, kind: ListKind): ListEntry {
  const weight = kind === 'table' ? weightOf(r) : undefined;
  if (r.type === 'text') {
    const { weight: _weight, ...rest } = r.entry;
    const out: TableTextRow = { ...rest, text: r.text.trim() };
    if (typeof weight === 'number') out.weight = weight;
    return out;
  }
  if (kind === 'table') {
    const { weight: _weight, ...rest } = r.entry;
    const out: ShopEntry = { ...rest };
    if (typeof weight === 'number') out.weight = weight;
    return out;
  }
  if (kind === 'spells') return { ...r.entry };
  const { cost: _cost, as: _as, ...rest } = r.entry;
  const out: ShopEntry = { ...rest, c: countOf(r)! };
  if (kind === 'items') {
    const cost = costOf(r);
    if (typeof cost === 'number') out.cost = cost;
    // Scroll is the default, so only a service is written.
    if (r.row.kind === 'spell' && r.as === 'spell') out.as = 'spell';
  }
  return out;
}
