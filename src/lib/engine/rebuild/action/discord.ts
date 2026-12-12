// Generated copy of 5etools-rebuild src/action/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/action/discord.ts — an action as a Discord embed: its card for core's
 * `cardToDiscordEmbed` (src/core/print/discord.ts).
 *
 * The time as subtitle, no fields, the text and its notes, the source.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { toActionDoc } from './doc.ts';
import type { ActionView } from './view.ts';

export function actionToDiscordEmbed(
  view: ActionView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toActionDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: doc.time ? [{ kind: 'text', text: doc.time }] : [],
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
      more: 'Full action',
    },
    opts,
  );
}
