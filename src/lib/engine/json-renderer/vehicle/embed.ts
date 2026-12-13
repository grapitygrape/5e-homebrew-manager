// Generated copy, edits will be replaced.
/**
 * src/vehicle/embed.ts — a vehicle or upgrade inside other records' text (a `statblock`
 * entry): its compact view as blocks, and the embed resolver
 * (`RenderOptions.embed`, or an entry of core's `embedResolvers`).
 * scripts/embed-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import { lineBlock, type Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { creatureToBlocks } from '../creature/doc.ts';
import { objectToBlocks } from '../object/doc.ts';
import { lineBlock as vehicleLine, toVehicleDoc } from './doc.ts';
import {
  toVehicleView,
  type VehicleData,
  type VehicleView,
  type VehicleViewOptions,
} from './view.ts';

/** Renderer.vehicle's compact view: the page's stat block without its
 * name and source; creature and object vehicles as those types show. */
export function vehicleToBlocks(view: VehicleView): Block[] {
  if (view.kind === 'creature') return creatureToBlocks(view.creature);
  if (view.kind === 'object') return objectToBlocks(view.object);
  const doc = toVehicleDoc(view);
  return [
    ...(doc.subtitle.length ? [lineBlock(doc.subtitle, true)] : []),
    ...doc.lines.map(vehicleLine),
    ...(doc.note ? [lineBlock(doc.note.value)] : []),
    ...doc.body,
  ];
}

export const vehicleEmbed = (
  vehicles: Iterable<VehicleData>,
  opts: VehicleViewOptions,
): EmbedResolver =>
  pageEmbed(['vehicle', 'vehupgrade'], vehicles, (v) =>
    vehicleToBlocks(toVehicleView(v, opts)),
  );
