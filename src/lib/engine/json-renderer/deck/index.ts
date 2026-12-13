// Generated copy, edits will be replaced.
/**
 * src/deck — the decks renderer: resolved decks and cards (resolve.ts) →
 * DeckView / CardView → output. Built to match upstream's decks page and
 * card hovers; scripts/deck-parity.ts and scripts/card-parity.ts check it
 * against upstream's own renderer.
 */
export * from './resolve.ts';
export * from './view.ts';
export * from './doc.ts';
export { cardToHtml, deckToHtml } from './html.ts';
export {
  cardToClipboard,
  cardToText,
  deckToClipboard,
  deckToText,
} from './text.ts';
export {
  cardToMarkdown,
  deckToMarkdown,
  type MarkdownOptions,
} from './markdown.ts';
export { cardToDiscordCardEmbed, deckToDiscordEmbed } from './discord.ts';
export * from './coverage.ts';
export * from './embed.ts';
