// Generated copy of 5etools-rebuild src/spell/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/spell/discord.ts — a spell as a Discord embed: the spell's card for
 * core's `cardToDiscordEmbed` (src/core/print/discord.ts), which keeps it
 * inside Discord's limits.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { toSpellDoc } from './doc.ts';
import type { SpellView } from './view.ts';

export {
  DISCORD_LIMITS,
  embedLength,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';

export function spellToDiscordEmbed(
  view: SpellView,
  opts: DiscordOptions & {
    /** An embed color for a school ("evocation"); none by default. */
    schoolColor?: (school: string) => number | undefined;
  } = {},
): DiscordEmbed {
  const { schoolColor, ...rest } = opts;
  const doc = toSpellDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: doc.levelSchool,
      fields: doc.meta,
      body: doc.body,
      note: doc.sourcesNote,
      footerNotes: [
        ...doc.sources.map(
          (l) => `${l.label}: ${l.refs.map(inlineText).join(', ')}`,
        ),
        ...doc.sourceNotes.map(inlineText),
      ],
      sourceLine: doc.sourceLine,
      color: doc.school ? schoolColor?.(doc.school) : undefined,
      more: 'Full spell',
    },
    rest,
  );
}
