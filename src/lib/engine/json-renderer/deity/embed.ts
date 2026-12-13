// Generated copy, edits will be replaced.
/**
 * src/deity/embed.ts — a deity inside other records' text (a `statblock`
 * entry): its compact view as blocks, and the embed resolver
 * (`RenderOptions.embed`, or an entry of core's `embedResolvers`).
 * scripts/embed-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import { lineBlock, type Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { parseEntries } from '../core/entries.ts';
import { toDeityDoc } from './doc.ts';
import {
  toDeityView,
  type DeityData,
  type DeityView,
  type DeityViewOptions,
} from './view.ts';

/** Renderer.deity's compact view: the attribute lines, then the text at
 * depth 1 (its named parts run in); not the symbol, the "custom
 * extension" note or older printings. */
export function deityToBlocks(view: DeityView): Block[] {
  const doc = toDeityDoc(view);
  return [
    ...doc.attributes.map((a) => lineBlock(a)),
    ...parseEntries(view.ownEntries, 2, { style: view.style }),
  ];
}

export const deityEmbed = (
  deities: Iterable<DeityData>,
  opts: DeityViewOptions,
): EmbedResolver =>
  pageEmbed(['deity'], deities, (d) => deityToBlocks(toDeityView(d, opts)));
