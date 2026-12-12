// Generated copy of 5etools-rebuild src/traphazard/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/traphazard/discord.ts — a trap or hazard as a Discord
 * embed: its card for core's `cardToDiscordEmbed`
 * (src/core/print/discord.ts).
 *
 * As the page: the type and rating line as subtitle, no fields, the text, the source.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { toTrapHazardDoc } from './doc.ts';
import type { TrapHazardView } from './view.ts';

const MORE = {
  trap: 'Full trap',
  hazard: 'Full hazard',
} as const;

export function trapHazardToDiscordEmbed(
  view: TrapHazardView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toTrapHazardDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: doc.type,
      fields: [],
      body: doc.body,
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: MORE[doc.prop],
    },
    opts,
  );
}
