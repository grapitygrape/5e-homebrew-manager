// Generated copy of 5etools-rebuild src/reward/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/reward/discord.ts — a reward as a Discord embed: its card for core's
 * `cardToDiscordEmbed` (src/core/print/discord.ts).
 *
 * The type as subtitle, no fields, the text and its notes, the source.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { toRewardDoc } from './doc.ts';
import type { RewardView } from './view.ts';

export function rewardToDiscordEmbed(
  view: RewardView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toRewardDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: doc.type ? [{ kind: 'text', text: doc.type }] : [],
      fields: [],
      body: [
        ...doc.body,
        ...doc.notes.map((children) => ({
          kind: 'paragraph' as const,
          children,
        })),
      ],
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: 'Full reward',
    },
    opts,
  );
}
