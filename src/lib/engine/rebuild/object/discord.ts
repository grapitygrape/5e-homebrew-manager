// Generated copy of 5etools-rebuild src/object/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/object/discord.ts — an object as a Discord embed: its card for core's
 * `cardToDiscordEmbed` (src/core/print/discord.ts).
 *
 * As the creature card: the size line as subtitle, Armor Class, Hit Points
 * and Speed as inline fields, the other attribute lines, the text, the
 * source.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordCard,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { attributeBlock, toObjectDoc } from './doc.ts';
import type { ObjectView } from './view.ts';

const FIELDS: Record<string, string> = {
  ArmorClass: 'AC',
  HitPoints: 'HP',
  Speed: 'Speed',
};

export const objectToDiscordEmbed = (
  view: ObjectView,
  opts: DiscordOptions = {},
): DiscordEmbed => cardToDiscordEmbed(objectCard(view), opts);

/** The object's card, for objectToDiscordEmbed and for records shown as an
 * object (an object-type vehicle). */
export function objectCard(view: ObjectView): DiscordCard {
  const doc = toObjectDoc(view);
  return {
    self: doc.self,
    title: doc.name,
    subtitle: doc.size,
    fields: doc.attributes
      .filter((a) => FIELDS[a.key])
      .map((a) => ({ label: FIELDS[a.key], value: a.value, inline: true })),
    body: [
      ...doc.attributes.filter((a) => !FIELDS[a.key]).map(attributeBlock),
      ...doc.body,
    ],
    footerNotes: doc.sourceNotes.map(inlineText),
    sourceLine: doc.sourceLine,
    more: 'Full object',
  };
}
