// Generated copy, edits will be replaced.
/**
 * src/item/fluff.ts — an item's fluff, as upstream's items page finds it
 * (Renderer.item.pGetFluff): its own, else, for a specific magic variant,
 * its generic variant's (`_variantName`).
 */
import type { Rec } from '../core/copy.ts';
import { fluffOf, type Fluff, type FluffIndex } from '../core/fluff.ts';

export function itemFluff(item: Rec, index: FluffIndex): Fluff | null {
  const own = fluffOf(item, 'itemFluff', index);
  if (own) return own;
  if (!item._variantName) return null;
  return fluffOf(
    {
      name: item._variantName,
      source: item.source,
      hasFluff: item.hasFluff,
      hasFluffImages: item.hasFluffImages,
    },
    'itemFluff',
    index,
  );
}
