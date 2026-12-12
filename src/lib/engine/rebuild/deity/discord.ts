// Generated copy of 5etools-rebuild src/deity/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/deity/discord.ts — a deity as a Discord embed: its card for core's
 * `cardToDiscordEmbed` (src/core/print/discord.ts).
 *
 * The pantheon as subtitle, no fields, the attribute lines, the symbol and
 * the text, the source. Older printings are left to the full page (the
 * "Full deity" link), as they would crowd out the current one.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { deityFullName, toDeityDoc } from './doc.ts';
import type { DeityView } from './view.ts';

export function deityToDiscordEmbed(
  view: DeityView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toDeityDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: inlineText(deityFullName(doc)),
      subtitle: doc.pantheon ? [{ kind: 'text', text: doc.pantheon }] : [],
      fields: [],
      body: [
        ...doc.attributes.map((children) => ({
          kind: 'paragraph' as const,
          children,
        })),
        ...doc.symbol,
        ...doc.body,
      ],
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: 'Full deity',
    },
    opts,
  );
}
