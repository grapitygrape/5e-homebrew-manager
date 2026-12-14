// Generated copy, edits will be replaced.
/**
 * src/cultboon/text.ts — a cult or boon as plain
 * text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import { toCultBoonDoc } from './doc.ts';
import { cultBoonToHtml } from './html.ts';
import type { CultBoonView } from './view.ts';

export function cultBoonToText(
  view: CultBoonView,
  opts: TextOptions = {},
): string {
  const doc = toCultBoonDoc(view);
  const head = [doc.name];
  const foot = [
    doc.sourceNotes.length
      ? `${doc.sourceNotes.map(inlineText).join('. ')}.`
      : '',
    doc.sourceLine,
  ].filter(Boolean);
  return [head.join('\n'), textBlocks(doc.body, opts), foot.join('\n')]
    .filter(Boolean)
    .join('\n\n');
}

/** Both forms at once, for a Copy button: rich editors take the HTML, plain
 * ones the text. */
export function cultBoonToClipboard(
  view: CultBoonView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return {
    html: cultBoonToHtml(view, opts),
    text: cultBoonToText(view, opts),
  };
}
