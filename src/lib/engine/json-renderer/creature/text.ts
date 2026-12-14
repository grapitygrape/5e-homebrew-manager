// Generated copy, edits will be replaced.
/**
 * src/creature/text.ts — a creature as plain text, and the clipboard pair.
 */
import { inlineText, type RenderOptions } from '../core/doc.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import { docToBlocks, toCreatureDoc } from './doc.ts';
import { creatureToHtml } from './html.ts';
import type { CreatureView } from './view.ts';

export function creatureToText(
  view: CreatureView,
  opts: TextOptions = {},
): string {
  const doc = toCreatureDoc(view);
  const line = (l: {
    label: string;
    value: Parameters<typeof inlineText>[0];
  }) => `${l.label} ${inlineText(l.value)}`;
  const blocks = docToBlocks(doc, { abilities: 'line' });
  const middle = blocks.slice(
    1 + doc.head.length,
    blocks.length - doc.body.length - doc.stats.length,
  );
  const foot = [
    doc.sourceNotes.length
      ? `${doc.sourceNotes.map(inlineText).join('. ')}.`
      : '',
    doc.sourceLine,
  ].filter(Boolean);
  return [
    [doc.name, inlineText(doc.sizeTypeAlignment)].filter(Boolean).join('\n'),
    doc.head.map(line).join('\n'),
    textBlocks(middle, opts),
    doc.stats.map(line).join('\n'),
    textBlocks(doc.body, opts),
    foot.join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Both forms at once, for a Copy button: rich editors take the HTML, plain
 * ones the text. Use with `new ClipboardItem({ 'text/html': …, 'text/plain': … })`. */
export function creatureToClipboard(
  view: CreatureView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: creatureToHtml(view, opts), text: creatureToText(view, opts) };
}
