// Generated copy of 5etools-rebuild src/feat/text.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/feat/text.ts — a feat as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks } from '../core/print/text.ts';
import { toFeatDoc } from './doc.ts';
import { featToHtml } from './html.ts';
import type { FeatView } from './view.ts';

export function featToText(view: FeatView): string {
  const doc = toFeatDoc(view);
  const head = [
    doc.name,
    inlineText(doc.prerequisite),
    inlineText(doc.repeatableLine),
  ].filter(Boolean);
  const foot = [
    doc.sourceNotes.length
      ? `${doc.sourceNotes.map(inlineText).join('. ')}.`
      : '',
    doc.sourceLine,
  ].filter(Boolean);
  return [head.join('\n'), textBlocks(doc.body), foot.join('\n')]
    .filter(Boolean)
    .join('\n\n');
}

/** Both forms at once, for a Copy button: rich editors take the HTML, plain
 * ones the text. Use with `new ClipboardItem({ 'text/html': …, 'text/plain': … })`. */
export function featToClipboard(
  view: FeatView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: featToHtml(view, opts), text: featToText(view) };
}
