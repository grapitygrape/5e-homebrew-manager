// Generated copy, edits will be replaced.
/**
 * src/deck/text.ts — a deck, or a card, as plain text, and the clipboard
 * pairs.
 */
import { inlineText, type Inline, type RenderOptions } from '../core/doc.ts';
import { textBlocks, type TextOptions } from '../core/print/text.ts';
import { toCardDoc, toDeckDoc } from './doc.ts';
import { cardToBlocks } from './embed.ts';
import { cardToHtml, deckToHtml } from './html.ts';
import type { CardView, DeckView } from './view.ts';

const foot = (notes: Inline[][], sourceLine: string) =>
  [notes.length ? `${notes.map(inlineText).join('. ')}.` : '', sourceLine]
    .filter(Boolean)
    .join('\n');

export function deckToText(view: DeckView, opts: TextOptions = {}): string {
  const doc = toDeckDoc(view);
  const cards = doc.cards.map(({ card, text }) =>
    [textBlocks(card.face, opts), textBlocks(text, opts)]
      .filter(Boolean)
      .join('\n'),
  );
  return [
    doc.name,
    textBlocks(doc.body, opts),
    cards.length ? ['Cards', ...cards].join('\n\n') : '',
    foot(doc.sourceNotes, doc.sourceLine),
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function cardToText(view: CardView, opts: TextOptions = {}): string {
  const doc = toCardDoc(view);
  return [
    doc.name,
    textBlocks(cardToBlocks(view), opts),
    foot(doc.sourceNotes, doc.sourceLine),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Both forms at once, for a Copy button: rich editors take the HTML, plain
 * ones the text. */
export function deckToClipboard(
  view: DeckView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: deckToHtml(view, opts), text: deckToText(view, opts) };
}

export function cardToClipboard(
  view: CardView,
  opts: RenderOptions = {},
): { html: string; text: string } {
  return { html: cardToHtml(view, opts), text: cardToText(view, opts) };
}
