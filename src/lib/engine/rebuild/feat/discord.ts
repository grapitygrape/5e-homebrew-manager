// Generated copy of 5etools-rebuild src/feat/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/feat/discord.ts — a feat as a Discord embed: the feat's card for
 * core's `cardToDiscordEmbed` (src/core/print/discord.ts), which keeps it
 * inside Discord's limits.
 *
 * Subtitle: the category and prerequisite line, as the page's italic line.
 * Field: Repeatable, when the page shows it. Body: the text, ability score
 * increases merged in.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { parseInline } from '../core/tags.ts';
import { toFeatDoc } from './doc.ts';
import type { FeatView } from './view.ts';

export function featToDiscordEmbed(
  view: FeatView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toFeatDoc(view);
  const repeatable = view.repeatableLine.replace(/^{@b Repeatable:} /, '');
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: doc.prerequisite,
      fields: repeatable
        ? [{ label: 'Repeatable', value: parseInline(repeatable) }]
        : [],
      body: doc.body,
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: 'Full feat',
    },
    opts,
  );
}
