// Generated copy, edits will be replaced.
/**
 * src/table/text.ts — a table as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import { toTableDoc } from './doc.ts';
import { tableToHtml } from './html.ts';
import type { TableView } from './view.ts';

export function tableToText(view: TableView, opts: TextOptions = {}): string {
  const doc = toTableDoc(view);
  const head = [doc.name];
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
export function tableToClipboard(
  view: TableView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: tableToHtml(view, opts), text: tableToText(view, opts) };
}
