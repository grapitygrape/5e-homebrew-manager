// Generated copy, edits will be replaced.
/**
 * src/optionalfeature/text.ts — an optional feature as plain text, and the
 * clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import { toOptionalfeatureDoc } from './doc.ts';
import { optionalfeatureToHtml } from './html.ts';
import type { OptionalfeatureView } from './view.ts';

export function optionalfeatureToText(
  view: OptionalfeatureView,
  opts: TextOptions = {},
): string {
  const doc = toOptionalfeatureDoc(view);
  const head = [
    doc.name,
    doc.type,
    inlineText(doc.prerequisite),
    inlineText(doc.cost),
  ].filter(Boolean);
  const foot = [
    inlineText(doc.previouslyPrinted),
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
export function optionalfeatureToClipboard(
  view: OptionalfeatureView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return {
    html: optionalfeatureToHtml(view, opts),
    text: optionalfeatureToText(view, opts),
  };
}
