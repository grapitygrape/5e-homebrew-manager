// Generated copy of 5etools-rebuild src/table/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/table/discord.ts — a table as a Discord embed: its card for core's
 * `cardToDiscordEmbed` (src/core/print/discord.ts).
 *
 * No subtitle or fields: the table, the note, the source.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { toTableDoc } from './doc.ts';
import type { TableView } from './view.ts';

export function tableToDiscordEmbed(
  view: TableView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toTableDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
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
      more: 'Full table',
    },
    opts,
  );
}
