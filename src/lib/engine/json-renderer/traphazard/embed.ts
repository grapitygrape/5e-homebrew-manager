// Generated copy, edits will be replaced.
/**
 * src/traphazard/embed.ts — a trap or hazard inside other records' text (a `statblock`
 * entry): its compact view as blocks, and the embed resolver
 * (`RenderOptions.embed`, or an entry of core's `embedResolvers`).
 * scripts/embed-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import { lineBlock, type Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { toTrapHazardDoc } from './doc.ts';
import {
  toTrapHazardView,
  type TrapHazardData,
  type TrapHazardStyle,
  type TrapHazardView,
} from './view.ts';

/** Renderer.traphazard's compact view: the type line, the body. */
export function trapHazardToBlocks(view: TrapHazardView): Block[] {
  const doc = toTrapHazardDoc(view);
  return [...(doc.type.length ? [lineBlock(doc.type, true)] : []), ...doc.body];
}

export const trapHazardEmbed = (
  records: Iterable<TrapHazardData>,
  opts: { style: TrapHazardStyle },
): EmbedResolver =>
  pageEmbed(['trap', 'hazard'], records, (t) =>
    trapHazardToBlocks(toTrapHazardView(t, opts)),
  );
