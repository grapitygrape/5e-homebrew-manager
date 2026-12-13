// Generated copy, edits will be replaced.
/**
 * src/deck/embed.ts — a deck or a card inside other records' text (a
 * `statblock` entry): its compact view as blocks, and the embed resolvers
 * (`RenderOptions.embed`, or entries of core's `embedResolvers`).
 * scripts/deck-parity.ts and scripts/card-parity.ts check the blocks
 * against upstream's compact renderers.
 */
import type { Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { parseEntries } from '../core/entries.ts';
import { toCardDoc, toDeckDoc } from './doc.ts';
import { cardKey } from './resolve.ts';
import {
  toCardView,
  toDeckView,
  type CardData,
  type CardView,
  type DeckData,
  type DeckStyle,
  type DeckView,
} from './view.ts';

/** Renderer.deck.getCompactRenderedString: the entries, a rule, then
 * "Cards", a list of links in three columns (one per copy). */
export function deckToBlocks(view: DeckView): Block[] {
  const doc = toDeckDoc(view);
  const list = parseEntries(
    [
      {
        type: 'entries',
        name: 'Cards',
        entries: [
          {
            type: 'list',
            columns: 3,
            items: view.cards.map(
              (c) => `{@card ${c.name}|${c.set}|${c.source}}`,
            ),
          },
        ],
      },
    ],
    1,
    { style: view.style },
  );
  return [...doc.body, { kind: 'rule' }, ...list];
}

/** Renderer.card.getCompactRenderedString: the face (untitled), then a
 * rule and the text when there is any. */
export function cardToBlocks(view: CardView): Block[] {
  const doc = toCardDoc(view);
  const face = view.face
    ? parseEntries([view.face], 1, { style: view.style })
    : [];
  return [
    ...face,
    ...(doc.body.length ? [{ kind: 'rule' } as Block] : []),
    ...doc.body,
  ];
}

export const deckEmbed = (
  decks: Iterable<DeckData>,
  opts: { style: DeckStyle },
): EmbedResolver =>
  pageEmbed(['deck'], decks, (d) => deckToBlocks(toDeckView(d, opts)));

/** Found by name, set and source (the first of that name and source when
 * the entry names no set). */
export function cardEmbed(
  cards: Iterable<CardData>,
  opts: { style: DeckStyle },
): EmbedResolver {
  const list = [...cards];
  const byName = pageEmbed(['card'], list, (c) =>
    cardToBlocks(toCardView(c, opts)),
  );
  const bySet = new Map(list.map((c) => [cardKey(c.name, c.set, c.source), c]));
  return (node) => {
    const set = node.keys?.set;
    if (node.tag !== 'card' || !set) return byName(node);
    const card = bySet.get(cardKey(node.name, set, node.source));
    return card ? cardToBlocks(toCardView(card, opts)) : null;
  };
}
