// Generated copy, edits will be replaced.
/**
 * src/cultboon/discord.ts — a cult or boon as a Discord
 * embed: its card for core's `cardToDiscordEmbed`
 * (src/core/print/discord.ts).
 *
 * As the page: no subtitle or fields, the lists and text, the source.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { toCultBoonDoc } from './doc.ts';
import type { CultBoonView } from './view.ts';

const MORE = {
  cult: 'Full cult',
  boon: 'Full boon',
} as const;

export function cultBoonToDiscordEmbed(
  view: CultBoonView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toCultBoonDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      fields: [],
      body: doc.body,
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: MORE[doc.prop],
    },
    opts,
  );
}
