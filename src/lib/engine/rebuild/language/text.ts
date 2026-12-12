// Generated copy of 5etools-rebuild src/language/text.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/language/text.ts — a language as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks } from '../core/print/text.ts';
import { toLanguageDoc } from './doc.ts';
import { languageToHtml } from './html.ts';
import type { LanguageView } from './view.ts';

export function languageToText(view: LanguageView): string {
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
    textBlocks(doc.body),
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
  return { html: languageToHtml(view, opts), text: languageToText(view) };
}
