/**
 * Rolling from a list: weighted by range for a table, by count for the rest,
 * with or without repeats. The rng is passed in, so the picks are fixed.
 */
import { describe, it, expect } from 'vitest';
import { rollFromList } from '../list-roll.ts';
import type { ShopFile } from '../shop-list.ts';

/** Returns the given values in turn, as Math.random would. */
const rngOf = (...values: number[]) => () => values.shift() ?? 0;

const shop = (kind: ShopFile['kind'], items: ShopFile['items']): ShopFile => ({
  fileType: 'x',
  kind,
  name: 'Loot',
  items,
});

describe('rollFromList', () => {
  it('weights a table by how many rolls each row takes', () => {
    const table = shop('table', [{ text: 'Rain', range: [1, 9] }, { text: 'Snow' }]);
    // 0.95 of 10 rolls lands on the tenth, Snow's only roll.
    expect(rollFromList(table, 1, { repeats: true, rng: rngOf(0.95) })).toEqual([{ text: 'Snow' }]);
    expect(rollFromList(table, 1, { repeats: true, rng: rngOf(0.5) })).toEqual([{ text: 'Rain', range: [1, 9] }]);
  });

  it('without repeats takes no more of an entry than the list has', () => {
    const list = shop('items', [
      { h: 'potion_xphb', c: 2 },
      { h: 'rope_xphb', c: 1 },
    ]);
    const picks = rollFromList(list, 5, { repeats: false, rng: rngOf(0, 0, 0, 0, 0) });
    expect(picks).toEqual([
      { h: 'potion_xphb', c: 2 },
      { h: 'rope_xphb', c: 1 },
    ]);
  });

  it('with repeats can take an entry more often than it is listed', () => {
    const list = shop('items', [{ h: 'rope_xphb', c: 1 }]);
    expect(rollFromList(list, 3, { repeats: true, rng: rngOf(0, 0, 0) })).toEqual([{ h: 'rope_xphb', c: 3 }]);
  });
});
