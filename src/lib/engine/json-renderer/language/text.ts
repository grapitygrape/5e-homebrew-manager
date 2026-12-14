// Generated copy, edits will be replaced.
/**
 * src/language/text.ts — a language as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import { toLanguageDoc } from './doc.ts';
import { languageToHtml } from './html.ts';
import type { LanguageView } from './view.ts';

export function languageToText(
  view: LanguageView,
  opts: TextOptions = {},
): string {
  const doc = toLanguageDoc(view);
  const head = [doc.name, inlineText(doc.type)].filter(Boolean);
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
export function languageToClipboard(
  view: LanguageView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: languageToHtml(view, opts), text: languageToText(view, opts) };
}
