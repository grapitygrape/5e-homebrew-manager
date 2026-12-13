// Generated copy, edits will be replaced.
/**
 * src/reward/embed.ts — a reward inside other records' text (a `statblock`
 * entry): its compact view as blocks, and the embed resolver
 * (`RenderOptions.embed`, or an entry of core's `embedResolvers`).
 * scripts/embed-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import { lineBlock, type Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { parseInline } from '../core/tags.ts';
import { toRewardDoc } from './doc.ts';
import {
  toRewardView,
  type RewardData,
  type RewardStyle,
  type RewardView,
} from './view.ts';

/** Renderer.reward's compact view: the type line, the text; not the page's
 * "See also". */
export function rewardToBlocks(view: RewardView): Block[] {
  const doc = toRewardDoc(view);
  return [
    ...(doc.type ? [lineBlock(parseInline(doc.type), true)] : []),
    ...doc.body,
  ];
}

export const rewardEmbed = (
  rewards: Iterable<RewardData>,
  opts: { style: RewardStyle },
): EmbedResolver =>
  pageEmbed(['reward'], rewards, (r) => rewardToBlocks(toRewardView(r, opts)));
