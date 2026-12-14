// Generated copy, edits will be replaced.
/**
 * src/facility/text.ts — a facility as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import { toFacilityDoc } from './doc.ts';
import { facilityToHtml } from './html.ts';
import type { FacilityView } from './view.ts';

export function facilityToText(
  view: FacilityView,
  opts: TextOptions = {},
): string {
  const doc = toFacilityDoc(view);
  const head = [doc.name, doc.level].filter(Boolean);
  const foot = [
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
export function facilityToClipboard(
  view: FacilityView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: facilityToHtml(view, opts), text: facilityToText(view, opts) };
}
