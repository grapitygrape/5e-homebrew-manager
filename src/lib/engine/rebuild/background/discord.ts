// Generated copy of 5etools-rebuild src/background/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/background/discord.ts — a background as a Discord embed: its card
 * for core's `cardToDiscordEmbed` (src/core/print/discord.ts).
 *
 * As the page: the prerequisite as subtitle, no fields, the text, the
 * source.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { toBackgroundDoc } from './doc.ts';
import type { BackgroundView } from './view.ts';

export function backgroundToDiscordEmbed(
  view: BackgroundView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toBackgroundDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: doc.prerequisite,
      fields: [],
      body: doc.body,
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: 'Full background',
    },
    opts,
  );
}
