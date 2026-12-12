// Generated copy of 5etools-rebuild src/action/text.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/action/text.ts — an action as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks } from '../core/print/text.ts';
import { toActionDoc } from './doc.ts';
import { actionToHtml } from './html.ts';
import type { ActionView } from './view.ts';

export function actionToText(view: ActionView): string {
  const doc = toActionDoc(view);
  const head = [doc.name, doc.time].filter(Boolean);
  const foot = [
    doc.sourceNotes.length
      ? `${doc.sourceNotes.map(inlineText).join('. ')}.`
      : '',
    doc.sourceLine,
  ].filter(Boolean);
  return [
    head.join('\n'),
    textBlocks(doc.body),
    doc.notes.map(inlineText).join('\n'),
    foot.join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Both forms at once, for a Copy button: rich editors take the HTML, plain
 * ones the text. */
export function actionToClipboard(
  view: ActionView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: actionToHtml(view, opts), text: actionToText(view) };
}
