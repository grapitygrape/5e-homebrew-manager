// Generated copy, edits will be replaced.
/**
 * src/deck/doc.ts — a DeckView (and a CardView) read into nodes, ready for
 * any printer.
 */
import type { Block, Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { CardView, DeckStyle, DeckView } from './view.ts';

export interface CardDoc extends RecordDoc {
  style: DeckStyle;
  set: string;
  /** The face as the page shows it (titled with the card's name), or
   * none. */
  face: Block[];
  sourceNotes: Inline[][];
}

export interface DeckDoc extends RecordDoc {
  style: DeckStyle;
  versionOf?: { name: string; source: string };
  /** Each card's face and text, one per copy. */
  cards: { card: CardDoc; text: Block[] }[];
  sourceNotes: Inline[][];
}

/** The card's name and text, as the deck page and the card viewer show
 * it: `{name, entries}` at depth 1, headings citing no page
 * (RenderDecks.getCardTextHtml). */
export const cardText = (view: CardView): Block[] =>
  parseEntries(
    [{ type: 'entries', name: view.name, entries: view.entries }],
    1,
    { style: view.style, noHeadingCite: true },
  );

export function toCardDoc(view: CardView): CardDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'card',
  );
  return {
    ...record,
    style: view.style,
    set: view.set,
    face: view.face
      ? parseEntries(
          [{ ...view.face, title: view.name, altText: view.name }],
          1,
          { style: view.style },
        )
      : [],
    // `{type: entries}` at depth 1: its children sit at depth 2
    // (Renderer.card.getCompactRenderedString).
    body: parseEntries(view.entries, 2, { style: view.style }),
    sourceNotes: view.sourceNotes.map(parseInline),
  };
}

export function toDeckDoc(view: DeckView): DeckDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'deck',
  );
  return {
    ...record,
    style: view.style,
    versionOf: view.versionOf,
    // `{entries}` at depth 1: its children sit at depth 2.
    body: parseEntries(view.entries, 2, { style: view.style }),
    cards: view.cards.map((c) => ({ card: toCardDoc(c), text: cardText(c) })),
    sourceNotes: view.sourceNotes.map(parseInline),
  };
}
