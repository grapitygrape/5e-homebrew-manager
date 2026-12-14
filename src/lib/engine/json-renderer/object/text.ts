// Generated copy, edits will be replaced.
/**
 * src/object/text.ts — an object as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import { toObjectDoc } from './doc.ts';
import { objectToHtml } from './html.ts';
import type { ObjectView } from './view.ts';

export function objectToText(view: ObjectView, opts: TextOptions = {}): string {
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
    textBlocks(doc.body, opts),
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
  return { html: objectToHtml(view, opts), text: objectToText(view, opts) };
}
