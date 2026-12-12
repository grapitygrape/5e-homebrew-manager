// Generated copy of 5etools-rebuild src/cultboon/text.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/cultboon/text.ts — a cult or boon as plain
 * text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks } from '../core/print/text.ts';
import { toCultBoonDoc } from './doc.ts';
import { cultBoonToHtml } from './html.ts';
import type { CultBoonView } from './view.ts';

export function cultBoonToText(view: CultBoonView): string {
  const doc = toCultBoonDoc(view);
  const head = [doc.name];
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
export function cultBoonToClipboard(
  view: CultBoonView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return {
    html: cultBoonToHtml(view, opts),
    text: cultBoonToText(view),
  };
}
