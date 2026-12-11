// Generated copy of 5etools-rebuild src/optionalfeature/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/optionalfeature/discord.ts — an optional feature as a Discord embed: its
 * card for core's `cardToDiscordEmbed` (src/core/print/discord.ts).
 *
 * As the page: the type (from its detail bar) as subtitle, then the
 * prerequisite and cost lines, the text, the "earlier version" note, the
 * source notes and the source.
 */
import { inlineText, type Inline } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { toOptionalfeatureDoc } from './doc.ts';
import type { OptionalfeatureView } from './view.ts';

export function optionalfeatureToDiscordEmbed(
  view: OptionalfeatureView,
  opts: DiscordOptions = {},
): DiscordEmbed {
  const doc = toOptionalfeatureDoc(view);
  // The page sets the prerequisite in italics in the 2024 style only.
  const prerequisite: Inline[] =
    doc.style === 'one' && doc.prerequisite.length
      ? [{ kind: 'em', children: doc.prerequisite }]
      : doc.prerequisite;
  const lead = [prerequisite, doc.cost]
    .filter((l) => l.length)
    .map((children) => ({ kind: 'paragraph' as const, children }));
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: [{ kind: 'text', text: doc.type }],
      fields: [],
      body: [...lead, ...doc.body],
      ...(doc.previouslyPrinted.length ? { note: doc.previouslyPrinted } : {}),
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: 'Full optional feature',
    },
    opts,
  );
}
