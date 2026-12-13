// Generated copy, edits will be replaced.
/**
 * src/charoption/embed.ts — a character creation option inside other records' text (a `statblock`
 * entry): its compact view as blocks, and the embed resolver
 * (`RenderOptions.embed`, or an entry of core's `embedResolvers`).
 * scripts/embed-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import { lineBlock, type Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { toCharoptionDoc } from './doc.ts';
import {
  toCharoptionView,
  type CharoptionData,
  type CharoptionStyle,
  type CharoptionView,
} from './view.ts';

/** Renderer.charoption's compact view: the prerequisite (not in italics
 * there), the note, the text. */
export function charoptionToBlocks(view: CharoptionView): Block[] {
  const doc = toCharoptionDoc(view);
  return [
    ...(doc.prerequisite.length ? [lineBlock(doc.prerequisite)] : []),
    ...doc.body,
  ];
}

export const charoptionEmbed = (
  options: Iterable<CharoptionData>,
  opts: { style: CharoptionStyle },
): EmbedResolver =>
  pageEmbed(['charoption'], options, (c) =>
    charoptionToBlocks(toCharoptionView(c, opts)),
  );
