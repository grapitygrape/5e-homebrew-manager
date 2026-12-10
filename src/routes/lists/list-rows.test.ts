/**
 * The Lists page's rows as edited: built from a list and what its entries
 * resolved to, checked, and turned back into entries, for each kind.
 */
import { describe, it, expect } from 'vitest';
import type { ShopRow } from '#lib/engine/index.ts';
import type { ListEntry } from '#lib/engine/shop-list.ts';
import {
  isBad,
  newTextRow,
  toEditRows,
  toEntry,
  type EditRow,
  type EntryEditRow,
  type TextEditRow,
} from './list-rows.ts';

const resolved = (name: string, over: Partial<ShopRow> = {}): ShopRow => ({
  hash: name.toLowerCase(),
  quantity: 1,
  found: true,
  name,
  source: 'PHB',
  kind: 'item',
  type: 'G',
  level: null,
  baseValueCp: null,
  valueCp: null,
  weight: null,
  ...over,
});

let id = 0;
const nextId = () => id++;

const rowsOf = (items: ListEntry[], resolvedRows: ShopRow[]): EditRow[] =>
  toEditRows(items, resolvedRows, nextId);

const entryRow = (entry: ListEntry, resolvedRow: ShopRow): EntryEditRow => {
  const [r] = rowsOf([entry], [resolvedRow]);
  if (r.type !== 'entry') throw new Error('expected an entry row');
  return r;
};

const textRow = (entry: ListEntry): TextEditRow => {
  const [r] = rowsOf([entry], []);
  if (r.type !== 'text') throw new Error('expected a text row');
  return r;
};

describe('toEditRows', () => {
  it('pairs each hashed entry with its resolved row and keeps text rows in place', () => {
    const items: ListEntry[] = [
      { h: 'rope_phb', c: 2, cost: 1.5, weight: 3 },
      { text: 'Nothing', weight: 2 },
      { h: 'light_phb', c: 1, page: 'spells.html', as: 'spell' },
    ];
    const rows = rowsOf(items, [resolved('Rope'), resolved('Light', { kind: 'spell' })]);
    expect(rows.map((r) => r.type)).toEqual(['entry', 'text', 'entry']);
    expect(rows[0]).toMatchObject({ count: '2', cost: '1.5', weight: '3', as: 'scroll' });
    expect(rows[0].type === 'entry' && rows[0].row.name).toBe('Rope');
    expect(rows[1]).toMatchObject({ text: 'Nothing', weight: '2' });
    expect(rows[2]).toMatchObject({ as: 'spell' });
    expect(rows[2].type === 'entry' && rows[2].row.name).toBe('Light');
  });
});

describe('isBad and toEntry by kind', () => {
  const rope = entryRow({ h: 'rope_phb', c: 2, cost: 1, weight: 2 }, resolved('Rope'));

  it('items: checks count and cost, and writes them', () => {
    expect(isBad({ ...rope, count: '0' }, 'items')).toBe(true);
    expect(isBad({ ...rope, cost: 'lots' }, 'items')).toBe(true);
    expect(isBad({ ...rope, weight: 'x' }, 'items')).toBe(false);
    expect(toEntry({ ...rope, count: '3', cost: '' }, 'items')).toEqual({ h: 'rope_phb', c: 3, weight: 2 });
  });

  it('creatures: checks the count only', () => {
    const wolf = entryRow({ h: 'wolf_xmm', c: 1, page: 'bestiary.html' }, resolved('Wolf', { kind: 'creature' }));
    expect(isBad({ ...wolf, count: 'two' }, 'creatures')).toBe(true);
    expect(isBad({ ...wolf, cost: 'lots' }, 'creatures')).toBe(false);
    expect(toEntry({ ...wolf, count: '4' }, 'creatures')).toEqual({ h: 'wolf_xmm', c: 4, page: 'bestiary.html' });
  });

  it('tables: checks and writes the weight, and leaves the count alone', () => {
    expect(isBad({ ...rope, weight: '1.5' }, 'table')).toBe(true);
    expect(isBad({ ...rope, weight: '0' }, 'table')).toBe(true);
    expect(isBad({ ...rope, count: 'x' }, 'table')).toBe(false);
    expect(toEntry({ ...rope, weight: '5' }, 'table')).toEqual({ h: 'rope_phb', c: 2, cost: 1, weight: 5 });
    expect(toEntry({ ...rope, weight: ' ' }, 'table')).toEqual({ h: 'rope_phb', c: 2, cost: 1 });
  });

  it('text rows need text, and save the weight or the range typed', () => {
    const text = textRow({ text: 'Rain', range: [1, 2] });
    expect(text.weight).toBe('1–2');
    expect(isBad({ ...text, text: '  ' }, 'table')).toBe(true);
    expect(isBad({ ...text, weight: '-1' }, 'table')).toBe(true);
    expect(toEntry({ ...text, text: ' Snow ', weight: '3' }, 'table')).toEqual({ text: 'Snow', weight: 3 });
    expect(toEntry({ ...text, weight: '4-5' }, 'table')).toEqual({ text: 'Rain', range: [4, 5] });
  });

  it('a new text row starts empty, and so is marked until it has text', () => {
    const row = newTextRow(nextId());
    expect(row).toMatchObject({ type: 'text', text: '', weight: '' });
    expect(isBad(row, 'table')).toBe(true);
  });
});
