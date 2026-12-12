// Generated copy of 5etools-rebuild src/creature/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/creature/discord.ts — a creature as a Discord embed: the creature's
 * card for core's `cardToDiscordEmbed` (src/core/print/discord.ts), which
 * keeps it inside Discord's limits.
 */
import { text, type Block, type Inline } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordCard,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { inlineText } from '../core/doc.ts';
import { abilityLine, lineBlock, special, toCreatureDoc } from './doc.ts';
import type { CreatureView } from './view.ts';

// Short header lines as inline fields; the rest go into the description.
const FIELDS = new Set(['ac', 'initiative', 'hp', 'speed', 'challenge']);

export const creatureToDiscordEmbed = (
  view: CreatureView,
  opts: DiscordOptions = {},
): DiscordEmbed => cardToDiscordEmbed(creatureCard(view), opts);

/** The creature's card, for creatureToDiscordEmbed and for records shown
 * as a creature (a creature-type vehicle). */
export function creatureCard(view: CreatureView): DiscordCard {
  const doc = toCreatureDoc(view);
  const fieldLines = [...doc.head, ...doc.stats].filter((l) =>
    FIELDS.has(l.key),
  );
  const otherLines = [...doc.head, ...doc.stats].filter(
    (l) => !FIELDS.has(l.key),
  );
  const abilities: Block[] = doc.abilities.length
    ? [{ kind: 'paragraph', children: abilityLine(doc) }]
    : [];
  // The other header lines as one block, a line each.
  const lines: Block[] = otherLines.length
    ? [
        {
          kind: 'paragraph',
          children: otherLines.flatMap((l, i) => [
            ...(i ? [text('\n')] : []),
            ...(lineBlock(l) as { children: Inline[] }).children,
          ]),
        },
      ]
    : [];
  return {
    self: doc.self,
    title: doc.name,
    subtitle: doc.sizeTypeAlignment,
    fields: fieldLines
      .map((l) => ({ label: l.label, value: l.value }))
      .filter((f) => inlineText(f.value).trim()),
    body: [...abilities, ...special(doc), ...lines, ...doc.body],
    footerNotes: doc.sourceNotes.map(inlineText),
    sourceLine: doc.sourceLine,
    more: 'Full stat block',
  };
}
