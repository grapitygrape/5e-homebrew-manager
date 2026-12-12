// Generated copy of 5etools-rebuild src/conditiondisease/text.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/conditiondisease/text.ts — a condition, disease or status as plain
 * text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks } from '../core/print/text.ts';
import { toConditionDiseaseDoc } from './doc.ts';
import { conditionDiseaseToHtml } from './html.ts';
import type { ConditionDiseaseView } from './view.ts';

export function conditionDiseaseToText(view: ConditionDiseaseView): string {
  const doc = toConditionDiseaseDoc(view);
  const head = [doc.name, inlineText(doc.type)].filter(Boolean);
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
 * ones the text. */
export function conditionDiseaseToClipboard(
  view: ConditionDiseaseView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return {
    html: conditionDiseaseToHtml(view, opts),
    text: conditionDiseaseToText(view),
  };
}
