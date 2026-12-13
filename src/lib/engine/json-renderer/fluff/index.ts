// Generated copy, edits will be replaced.
/**
 * src/fluff — a record's fluff, whatever its type: the record's page's own
 * way of finding it (creatures add their legendary group; items fall back
 * to their generic variant's; the rest `${prop}Fluff`), and the printers
 * that put it beneath a record (src/core/print/fluff.ts).
 * scripts/fluff-parity.ts checks it against upstream's.
 */
import type { Rec } from '../core/copy.ts';
import { fluffOf, type Fluff, type FluffIndex } from '../core/fluff.ts';
import { creatureFluff } from '../creature/fluff.ts';
import { itemFluff } from '../item/fluff.ts';

export * from '../core/fluff.ts';
export * from '../core/print/fluff.ts';
export { creatureFluff, withLegendaryGroup } from '../creature/fluff.ts';
export { itemFluff } from '../item/fluff.ts';

export interface RecordFluffOptions {
  /** A creature's legendary group (`resolveCreatures(…).legendaryGroup`),
   * whose text its fluff adds. */
  legendaryGroup?: (ref: { name: string; source: string }) => Rec | undefined;
}

/** Upstream's fluff for a resolved record (its `__prop` picks the way). */
export function recordFluff(
  rec: Rec,
  index: FluffIndex,
  opts: RecordFluffOptions = {},
): Fluff | null {
  switch (rec.__prop) {
    case 'monster':
      return creatureFluff(
        rec,
        index,
        opts.legendaryGroup ?? (() => undefined),
      );
    case 'item':
    case 'itemGroup':
    case 'magicvariant':
    case 'baseitem':
      return itemFluff(rec, index);
    default:
      return fluffOf(rec, `${String(rec.__prop)}Fluff`, index);
  }
}
