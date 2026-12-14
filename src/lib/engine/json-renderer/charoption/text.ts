// Generated copy, edits will be replaced.
/**
 * src/charoption/text.ts — a character creation option as
 * plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import { toCharoptionDoc } from './doc.ts';
import { charoptionToHtml } from './html.ts';
import type { CharoptionView } from './view.ts';

export function charoptionToText(
  view: CharoptionView,
  opts: TextOptions = {},
): string {
  const doc = toCharoptionDoc(view);
  const head = [doc.name, inlineText(doc.prerequisite)].filter(Boolean);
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
export function charoptionToClipboard(
  view: CharoptionView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return {
    html: charoptionToHtml(view, opts),
    text: charoptionToText(view, opts),
  };
}
