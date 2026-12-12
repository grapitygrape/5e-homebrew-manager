// Generated copy of 5etools-rebuild src/vehicle/discord.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/vehicle/discord.ts — a vehicle as a Discord embed: its card for
 * core's `cardToDiscordEmbed` (src/core/print/discord.ts).
 *
 * The subtitle line; the header lines (and a spelljammer's or airship's
 * summary cells) as inline fields; the note, ability scores, defenses and
 * sections in the body. Creature and object vehicles use those types'
 * cards, linked to the vehicle.
 */
import { inlineText } from '../core/doc.ts';
import {
  cardToDiscordEmbed,
  type DiscordCard,
  type DiscordEmbed,
  type DiscordOptions,
} from '../core/print/discord.ts';
import { toRecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import { creatureCard } from '../creature/discord.ts';
import { objectCard } from '../object/discord.ts';
import { toVehicleDoc } from './doc.ts';
import type { VehicleView } from './view.ts';

const MORE = 'Full vehicle';

export function vehicleCard(view: VehicleView): DiscordCard {
  const tag = view.prop === 'vehicle' ? 'vehicle' : 'vehupgrade';
  if (view.kind === 'creature' || view.kind === 'object') {
    const card =
      view.kind === 'creature'
        ? creatureCard(view.creature)
        : objectCard(view.object);
    return { ...card, self: toRecordDoc(view, tag).self, more: MORE };
  }
  // The summary goes to the fields, so the body leaves it out.
  const doc = toVehicleDoc({ ...view, summary: [] });
  return {
    self: doc.self,
    title: doc.name,
    ...(doc.subtitle.length ? { subtitle: doc.subtitle } : {}),
    fields: [
      ...doc.lines.map((l) => ({ label: l.label, value: l.value })),
      ...view.summary.flat().map((c) => ({
        label: c.label,
        value: parseInline(c.value),
      })),
    ],
    body: [
      ...(doc.note
        ? [{ kind: 'paragraph' as const, children: doc.note.value }]
        : []),
      ...doc.body,
    ],
    footerNotes: doc.sourceNotes.map(inlineText),
    sourceLine: doc.sourceLine,
    more: MORE,
  };
}

export const vehicleToDiscordEmbed = (
  view: VehicleView,
  opts: DiscordOptions = {},
): DiscordEmbed => cardToDiscordEmbed(vehicleCard(view), opts);
