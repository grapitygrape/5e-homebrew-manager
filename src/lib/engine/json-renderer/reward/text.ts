// Generated copy, edits will be replaced.
/**
 * src/reward/text.ts — a reward as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import { toRewardDoc } from './doc.ts';
import { rewardToHtml } from './html.ts';
import type { RewardView } from './view.ts';

export function rewardToText(view: RewardView, opts: TextOptions = {}): string {
  const doc = toRewardDoc(view);
  const head = [doc.name, doc.type].filter(Boolean);
  const foot = [
    doc.sourceNotes.length
      ? `${doc.sourceNotes.map(inlineText).join('. ')}.`
      : '',
    doc.sourceLine,
  ].filter(Boolean);
  return [
    head.join('\n'),
    textBlocks(doc.body, opts),
    doc.notes.map(inlineText).join('\n'),
    foot.join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Both forms at once, for a Copy button: rich editors take the HTML, plain
 * ones the text. */
export function rewardToClipboard(
  view: RewardView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: rewardToHtml(view, opts), text: rewardToText(view, opts) };
}
