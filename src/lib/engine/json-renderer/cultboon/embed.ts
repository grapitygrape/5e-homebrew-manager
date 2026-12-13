// Generated copy, edits will be replaced.
/**
 * src/cultboon/embed.ts — a cult or boon inside other records' text (a `statblock`
 * entry): its compact view as blocks, and the embed resolver
 * (`RenderOptions.embed`, or an entry of core's `embedResolvers`).
 * scripts/embed-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import type { Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { toCultBoonDoc } from './doc.ts';
import {
  toCultBoonView,
  type CultBoonData,
  type CultBoonStyle,
  type CultBoonView,
} from './view.ts';

/** Renderer.cultboon's compact view: the list, the text. */
export const cultBoonToBlocks = (view: CultBoonView): Block[] =>
  toCultBoonDoc(view).body;

export const cultBoonEmbed = (
  records: Iterable<CultBoonData>,
  opts: { style: CultBoonStyle },
): EmbedResolver =>
  pageEmbed(['cult', 'boon'], records, (c) =>
    cultBoonToBlocks(toCultBoonView(c, opts)),
  );
