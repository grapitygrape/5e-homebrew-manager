// Generated copy, edits will be replaced.
/**
 * src/deck/discord.ts — a deck, or a card, as a Discord embed: its card
 * for core's `cardToDiscordEmbed` (src/core/print/discord.ts).
 *
 * A deck sends its compact view (the text, then the cards as links), as
 * a full page of card faces won't fit; a card sends its face and text.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { toCardDoc, toDeckDoc } from './doc.ts';
import { cardToBlocks, deckToBlocks } from './embed.ts';
import type { CardView, DeckView } from './view.ts';

export function deckToDiscordEmbed(
  view: DeckView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toDeckDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: [],
      fields: [],
      body: deckToBlocks(view),
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: 'Full deck',
    },
    opts,
  );
}

export function cardToDiscordCardEmbed(
  view: CardView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toCardDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: [{ kind: 'text', text: doc.set }],
      fields: [],
      body: cardToBlocks(view),
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: 'Full card',
    },
    opts,
  );
}
