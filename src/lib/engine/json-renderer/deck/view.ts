// Generated copy, edits will be replaced.
/**
 * src/deck/view.ts — a deck, and a card, as plain display data.
 *
 * Upstream's decks page (js/render-decks.js, RenderDecks
 * .getRenderedDeckMeta) shows the deck's name, its entries, then "Cards":
 * each card's face beside its text (the name, a "Value of Suit" line, the
 * entries, an art-credit note), and the source. A card has no page of its
 * own; its hover (Renderer.card.getCompactRenderedString) shows the face
 * and the text. scripts/deck-parity.ts and scripts/card-parity.ts check
 * them.
 */
import { toTitleCase, uppercaseFirst } from '../core/case.ts';
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import { numberToText } from '../core/number.ts';
import type { Entry, EntryObject } from '../core/types.ts';

export type DeckStyle = 'classic' | 'one';

/** A card record: the loose shape upstream's loaded records and our
 * ResolvedCard both fit. */
export interface CardData {
  name: string;
  source: string;
  set: string;
  page?: number;
  face?: EntryObject;
  back?: EntryObject;
  suit?: string;
  value?: number;
  valueName?: string;
  entries?: Entry[];
  [k: string]: unknown;
}

/** A deck record, its `cards` filled in (src/deck/resolve.ts). */
export interface DeckData {
  name: string;
  source: string;
  page?: number;
  cards?: CardData[];
  back?: EntryObject;
  entries?: Entry[];
  [k: string]: unknown;
}

export interface CardView {
  name: string;
  set: string;
  source: string;
  page?: number;
  style: DeckStyle;
  /** The face, an `image` entry; absent when the data has none. */
  face?: EntryObject;
  /** Renderer.card.getFullEntries: "Value of Suit" in italics (unless it
   * is the name), the entries, then the art credits as a note. */
  entries: Entry[];
  sourceNotes: string[];
}

export interface DeckView {
  name: string;
  source: string;
  page?: number;
  style: DeckStyle;
  versionOf?: { name: string; source: string };
  entries: Entry[];
  /** One per copy, in the deck's order. */
  cards: CardView[];
  sourceNotes: string[];
}

const credit = (e: EntryObject | undefined) =>
  typeof e?.credit === 'string' ? e.credit : undefined;

/** Renderer.card.getFullEntries. `backCredit`: the deck's back art credit,
 * which the card viewer shows and the page doesn't. */
export function cardEntries(
  card: CardData,
  { backCredit }: { backCredit?: string } = {},
): Entry[] {
  const out: Entry[] = [...(card.entries ?? [])];
  if (card.suit && (card.valueName || card.value)) {
    const value = card.valueName || numberToText(card.value ?? 0);
    const line = `${toTitleCase(value)} of ${toTitleCase(card.suit)}`;
    if (line.toLowerCase() !== card.name.toLowerCase())
      out.unshift(`{@i ${line}}`);
  }
  const face = credit(card.face);
  const back = backCredit ?? credit(card.back);
  const credits = uppercaseFirst(
    [
      face ? `art credit: ${face}` : null,
      back ? `art credit (reverse): ${back}` : null,
    ]
      .filter(Boolean)
      .join(', '),
  );
  if (credits) out.push(`{@note {@style ${credits}|small}}`);
  return out;
}

export function toCardView(
  card: CardData,
  { style }: { style: DeckStyle },
): CardView {
  return {
    name: card.name,
    set: card.set,
    source: card.source,
    page: card.page,
    style,
    ...(card.face ? { face: card.face } : {}),
    entries: cardEntries(card),
    sourceNotes: sourceNotes(card as FooterProps, { tag: 'card' }),
  };
}

/** `ent`: one deck from `resolveDecks` / `resolveBrewDecks` (or upstream's
 * loaded record). */
export function toDeckView(
  ent: DeckData,
  { style }: { style: DeckStyle },
): DeckView {
  const base =
    ent._versionBase_isVersion &&
    typeof ent._versionBase_name === 'string' &&
    typeof ent._versionBase_source === 'string'
      ? { name: ent._versionBase_name, source: ent._versionBase_source }
      : undefined;
  return {
    name: ent.name,
    source: ent.source,
    page: ent.page,
    style,
    ...(base ? { versionOf: base } : {}),
    entries: ent.entries ?? [],
    cards: (ent.cards ?? []).map((c) => toCardView(c, { style })),
    sourceNotes: sourceNotes(ent as FooterProps, { tag: 'deck' }),
  };
}
