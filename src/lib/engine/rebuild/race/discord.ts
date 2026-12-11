// Generated copy of 5etools-rebuild src/race/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/race/discord.ts — a race (species) as a Discord embed: its card for
 * core's `cardToDiscordEmbed` (src/core/print/discord.ts).
 *
 * As the page: no subtitle, no fields; the attributes, the traits, the NPC
 * note and the height and weight table with a sample roll, then the source.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { parseInline } from '../core/tags.ts';
import { raceBlocks, toRaceDoc } from './doc.ts';
import { rollHeightWeight } from './height-weight.ts';
import type { RaceView } from './view.ts';

export interface RaceDiscordOptions extends DiscordOptions {
  /** For the sample height and weight roll: returns [0, 1), as
   * Math.random (the default). */
  random?: () => number;
}

export function raceToDiscordEmbed(
  view: RaceView,
  { random, ...opts }: RaceDiscordOptions = {},
): DiscordEmbed {
  const doc = toRaceDoc(view);
  // Discord can't run the page's Roll button: a sample roll stands in.
  const rolled = view.heightWeightRoll
    ? rollHeightWeight(view.heightWeightRoll, random)
    : null;
  const example = rolled
    ? [
        {
          kind: 'paragraph' as const,
          children: parseInline(
            `{@i Example roll: ${rolled.height}; ${rolled.weight}}`,
          ),
        },
      ]
    : [];
  return cardToDiscordEmbed(
    {
      self: doc.self,
      title: doc.name,
      subtitle: [],
      fields: [],
      body: [...raceBlocks(doc), ...example],
      footerNotes: doc.sourceNotes.map(inlineText),
      sourceLine: doc.sourceLine,
      more: 'Full species',
    },
    opts,
  );
}
