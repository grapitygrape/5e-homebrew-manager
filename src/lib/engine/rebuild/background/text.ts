// Generated copy of 5etools-rebuild src/background/text.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/background/text.ts — a background as plain text, and the clipboard
 * pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks } from '../core/print/text.ts';
import { toBackgroundDoc } from './doc.ts';
import { backgroundToHtml } from './html.ts';
import type { BackgroundView } from './view.ts';

export function backgroundToText(view: BackgroundView): string {
  const doc = toBackgroundDoc(view);
  const head = [doc.name, inlineText(doc.prerequisite)].filter(Boolean);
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
export function backgroundToClipboard(
  view: BackgroundView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: backgroundToHtml(view, opts), text: backgroundToText(view) };
}
