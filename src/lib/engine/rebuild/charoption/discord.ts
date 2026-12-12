// Generated copy of 5etools-rebuild src/charoption/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/charoption/discord.ts — a character creation option as a
 * Discord embed: its card for core's `cardToDiscordEmbed`
 * (src/core/print/discord.ts).
 *
 * The prerequisite as subtitle, no fields, the text, the source.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { toCharoptionDoc } from './doc.ts';
import type { CharoptionView } from './view.ts';

export function charoptionToDiscordEmbed(
  view: CharoptionView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toCharoptionDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: doc.prerequisite,
      fields: [],
      body: doc.body,
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: 'Full option',
    },
    opts,
  );
}
