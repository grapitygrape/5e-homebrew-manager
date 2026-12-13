// Generated copy, edits will be replaced.
/**
 * src/facility/discord.ts — a facility as a Discord embed: its card for core's
 * `cardToDiscordEmbed` (src/core/print/discord.ts).
 *
 * The level as subtitle, no fields, the text, the source.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { toFacilityDoc } from './doc.ts';
import type { FacilityView } from './view.ts';

export function facilityToDiscordEmbed(
  view: FacilityView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toFacilityDoc(view);
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: doc.level ? [{ kind: 'text', text: doc.level }] : [],
      fields: [],
      body: doc.body,
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: 'Full facility',
    },
    opts,
  );
}
