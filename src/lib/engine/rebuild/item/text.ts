// Generated copy of 5etools-rebuild src/item/text.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/item/text.ts — an item as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks } from '../core/print/text.ts';
import { toItemDoc } from './doc.ts';
import { itemToHtml } from './html.ts';
import type { ItemView } from './view.ts';

export function itemToText(view: ItemView): string {
  const doc = toItemDoc(view);
  const head = [
    doc.name,
    doc.typeRarity,
    doc.tier,
    doc.subtype,
    doc.costWeight,
    doc.priceNote,
    ...doc.stats,
  ]
    .map((l) => (typeof l === 'string' ? l : inlineText(l)))
    .filter(Boolean);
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
export function itemToClipboard(
  view: ItemView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: itemToHtml(view, opts), text: itemToText(view) };
}
