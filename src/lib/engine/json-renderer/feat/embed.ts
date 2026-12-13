// Generated copy, edits will be replaced.
/**
 * src/feat/embed.ts — a feat inside other records' text (a `statblock`
 * entry): its compact view as blocks, and the embed resolver
 * (`RenderOptions.embed`, or an entry of core's `embedResolvers`).
 * scripts/embed-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import { lineBlock, type Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { toFeatDoc } from './doc.ts';
import type { FeatData, FeatFormatOptions } from './format.ts';
import { toFeatView, type FeatView } from './view.ts';

/** Renderer.feat's compact view: the category and prerequisite line in
 * italics, "Repeatable", the text. */
export function featToBlocks(view: FeatView): Block[] {
  const doc = toFeatDoc(view);
  return [
    ...(doc.prerequisite.length ? [lineBlock(doc.prerequisite, true)] : []),
    ...(doc.repeatableLine.length ? [lineBlock(doc.repeatableLine)] : []),
    ...doc.body,
  ];
}

export const featEmbed = (
  feats: Iterable<FeatData>,
  opts: FeatFormatOptions,
): EmbedResolver =>
  pageEmbed(['feat'], feats, (f) => featToBlocks(toFeatView(f, opts)));
