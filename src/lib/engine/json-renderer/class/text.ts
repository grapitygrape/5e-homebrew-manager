// Generated copy, edits will be replaced.
/**
 * src/class/text.ts — a class or subclass as plain text, and the clipboard
 * pairs.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import { toClassDoc, toSubclassDoc } from './doc.ts';
import { classToHtml, subclassToHtml } from './html.ts';
import type { ClassView, SubclassView } from './view.ts';

const foot = (notes: Parameters<typeof inlineText>[0][], sourceLine: string) =>
  [notes.length ? `${notes.map(inlineText).join('. ')}.` : '', sourceLine]
    .filter(Boolean)
    .join('\n');

export function classToText(view: ClassView, opts: TextOptions = {}): string {
  const doc = toClassDoc(view);
  return [
    [doc.name, inlineText(doc.nameSub), inlineText(doc.authors)]
      .filter(Boolean)
      .join('\n'),
    ...doc.sidebar.map((s) =>
      [s.title, textBlocks(s.blocks, opts)].filter(Boolean).join('\n'),
    ),
    textBlocks([doc.table], opts),
    textBlocks(doc.body, opts),
    foot(doc.sourceNotes, doc.sourceLine),
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function subclassToText(
  view: SubclassView,
  opts: TextOptions = {},
): string {
  const doc = toSubclassDoc(view);
  return [
    `${doc.name}\n${doc.className} subclass`,
    doc.table ? textBlocks([doc.table], opts) : '',
    textBlocks(doc.body, opts),
    foot(doc.sourceNotes, doc.sourceLine),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Both forms at once, for a Copy button: rich editors take the HTML, plain
 * ones the text. Use with `new ClipboardItem({ 'text/html': …, 'text/plain': … })`. */
export function classToClipboard(
  view: ClassView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: classToHtml(view, opts), text: classToText(view, opts) };
}

export function subclassToClipboard(
  view: SubclassView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: subclassToHtml(view, opts), text: subclassToText(view, opts) };
}
