// Generated copy, edits will be replaced.
/**
 * src/background/embed.ts — a background inside other records' text (a `statblock`
 * entry): its compact view as blocks, and the embed resolver
 * (`RenderOptions.embed`, or an entry of core's `embedResolvers`).
 * scripts/embed-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import { lineBlock, type Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { toBackgroundDoc } from './doc.ts';
import {
  toBackgroundView,
  type BackgroundData,
  type BackgroundStyle,
  type BackgroundView,
} from './view.ts';

/** Renderer.background's compact view (Renderer.generic's): the
 * prerequisite, not in italics there, then the text. */
export function backgroundToBlocks(view: BackgroundView): Block[] {
  const doc = toBackgroundDoc(view);
  return [
    ...(doc.prerequisite.length ? [lineBlock(doc.prerequisite)] : []),
    ...doc.body,
  ];
}

export const backgroundEmbed = (
  backgrounds: Iterable<BackgroundData>,
  opts: { style: BackgroundStyle },
): EmbedResolver =>
  pageEmbed(['background'], backgrounds, (b) =>
    backgroundToBlocks(toBackgroundView(b, opts)),
  );
