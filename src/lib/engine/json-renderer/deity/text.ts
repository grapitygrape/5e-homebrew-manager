// Generated copy, edits will be replaced.
/**
 * src/deity/text.ts — a deity as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import { deityFullName, toDeityDoc, type DeityBodyDoc } from './doc.ts';
import { deityToHtml } from './html.ts';
import type { DeityView } from './view.ts';

export function deityToText(view: DeityView, opts: TextOptions = {}): string {
  const doc = toDeityDoc(view);
  const parts = (b: DeityBodyDoc) => [
    b.attributes.map(inlineText).join('\n'),
    textBlocks(b.symbol, opts),
    textBlocks(b.body, opts),
  ];
  const foot = [
    doc.sourceNotes.length
      ? `${doc.sourceNotes.map(inlineText).join('. ')}.`
      : '',
    doc.sourceLine,
  ].filter(Boolean);
  return [
    inlineText(deityFullName(doc)),
    ...parts(doc),
    foot.join('\n'),
    ...doc.previousVersions.flatMap((p) => [
      '---',
      inlineText(p.note),
      ...parts(p),
    ]),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Both forms at once, for a Copy button: rich editors take the HTML, plain
 * ones the text. */
export function deityToClipboard(
  view: DeityView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: deityToHtml(view, opts), text: deityToText(view, opts) };
}
