/**
 * engine/list-roll.ts — pick entries at random from a list: a random restock
 * from a shop, a random encounter from a creatures list, a roll on a table.
 * docs/LISTS-PLAN.md, T2. The rng is passed in, so tests are fixed.
 */
import { assignRanges } from './table-range.ts';
import { isTextRow, type ListEntry, type ShopFile } from './shop-list.ts';

export interface RollOptions {
  /** Whether an entry can come up more often than its share allows. */
  repeats: boolean;
  /** Like Math.random: a number from 0 up to 1. */
  rng: () => number;
}

/**
 * Pick `n` times from `list`. A table weighs each row by how many rolls it
 * takes, and without repeats a row comes up once at most. Other lists weigh
 * an entry by its count, and without repeats take no more than that count.
 * Picks come back as entries in the list's order, `c` counting how often a
 * hashed entry came up; a table's rows come back as they are.
 */
export function rollFromList(list: ShopFile, n: number, { repeats, rng }: RollOptions): ListEntry[] {
  const table = list.kind === 'table';
  const ranges = table ? assignRanges(list.items.map((e) => ({ weight: e.weight, range: e.range }))) : [];
  // How much of the roll each entry still has.
  const shares = list.items.map((e, i) => (table ? ranges[i][1] - ranges[i][0] + 1 : isTextRow(e) ? 0 : e.c));
  const picked = list.items.map(() => 0);

  for (let k = 0; k < n; k++) {
    const total = shares.reduce((a, b) => a + b, 0);
    if (total <= 0) break;
    let at = rng() * total;
    let i = 0;
    while (i < shares.length - 1 && (at >= shares[i] || shares[i] === 0)) {
      at -= shares[i];
      i++;
    }
    picked[i]++;
    // Without repeats, a table row goes once; another entry loses one of its count.
    if (!repeats) shares[i] = table ? 0 : shares[i] - 1;
  }

  return list.items.flatMap((e, i) => {
    if (!picked[i]) return [];
    if (table || isTextRow(e)) return Array.from({ length: picked[i] }, () => e);
    return [{ ...e, c: picked[i] }];
  });
}
