// Generated copy, edits will be replaced.
/**
 * src/race/text.ts — a race (species) as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import { raceBlocks, toRaceDoc } from './doc.ts';
import { raceToHtml } from './html.ts';
import type { RaceView } from './view.ts';

export function raceToText(view: RaceView, opts: TextOptions = {}): string {
  const doc = toRaceDoc(view);
  const foot = [
    doc.sourceNotes.length
      ? `${doc.sourceNotes.map(inlineText).join('. ')}.`
      : '',
    doc.sourceLine,
  ].filter(Boolean);
  return [doc.name, textBlocks(raceBlocks(doc), opts), foot.join('\n')]
    .filter(Boolean)
    .join('\n\n');
}

/** Both forms at once, for a Copy button: rich editors take the HTML, plain
 * ones the text. */
export function raceToClipboard(
  view: RaceView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: raceToHtml(view, opts), text: raceToText(view, opts) };
}
