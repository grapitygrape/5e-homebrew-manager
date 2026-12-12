// Generated copy of 5etools-rebuild src/object/text.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/object/text.ts — an object as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks } from '../core/print/text.ts';
import { toObjectDoc } from './doc.ts';
import { objectToHtml } from './html.ts';
import type { ObjectView } from './view.ts';

export function objectToText(view: ObjectView): string {
  const doc = toObjectDoc(view);
  const head = [doc.name, inlineText(doc.size)];
  const foot = [
    doc.sourceNotes.length
      ? `${doc.sourceNotes.map(inlineText).join('. ')}.`
      : '',
    doc.sourceLine,
  ].filter(Boolean);
  return [
    head.join('\n'),
    doc.attributes.map((a) => `${a.label}: ${inlineText(a.value)}`).join('\n'),
    textBlocks(doc.body),
    foot.join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Both forms at once, for a Copy button: rich editors take the HTML, plain
 * ones the text. */
export function objectToClipboard(
  view: ObjectView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: objectToHtml(view, opts), text: objectToText(view) };
}
