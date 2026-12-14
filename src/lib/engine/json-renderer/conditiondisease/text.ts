// Generated copy, edits will be replaced.
/**
 * src/conditiondisease/text.ts — a condition, disease or status as plain
 * text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import { toConditionDiseaseDoc } from './doc.ts';
import { conditionDiseaseToHtml } from './html.ts';
import type { ConditionDiseaseView } from './view.ts';

export function conditionDiseaseToText(
  view: ConditionDiseaseView,
  opts: TextOptions = {},
): string {
  const doc = toConditionDiseaseDoc(view);
  const head = [doc.name, inlineText(doc.type)].filter(Boolean);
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
export function conditionDiseaseToClipboard(
  view: ConditionDiseaseView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return {
    html: conditionDiseaseToHtml(view, opts),
    text: conditionDiseaseToText(view, opts),
  };
}
