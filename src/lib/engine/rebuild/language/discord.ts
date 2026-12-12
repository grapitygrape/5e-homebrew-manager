// Generated copy of 5etools-rebuild src/language/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/language/discord.ts — a language as a Discord embed: its card for core's
 * `cardToDiscordEmbed` (src/core/print/discord.ts).
 *
 * The type line as subtitle, Typical Speakers, Origin and Script as fields,
 * the text, the source.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { toLanguageDoc } from './doc.ts';
import type { LanguageView } from './view.ts';

export function languageToDiscordEmbed(
  view: LanguageView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toLanguageDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: doc.type,
      // Origin and Script are short; Typical Speakers can run long.
      fields: doc.attributes.map((a) => ({
        label: a.label,
        value: a.value,
        inline: a.key !== 'TypicalSpeakers',
      })),
      body: doc.body,
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: 'Full language',
    },
    opts,
  );
}
