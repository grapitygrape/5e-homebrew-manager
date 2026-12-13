// Generated copy, edits will be replaced.
/**
 * src/facility/embed.ts — a facility inside other records' text (a
 * `statblock` entry): its compact view as blocks, and the embed resolver
 * (`RenderOptions.embed`, or an entry of core's `embedResolvers`).
 * scripts/embed-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import { lineBlock, type Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { toFacilityDoc } from './doc.ts';
import {
  toFacilityView,
  type FacilityData,
  type FacilityStyle,
  type FacilityView,
} from './view.ts';

/** Renderer.facility.getCompactRenderedString: the level line, the text;
 * the same as the page. */
export function facilityToBlocks(view: FacilityView): Block[] {
  const doc = toFacilityDoc(view);
  return [
    ...(doc.level
      ? [lineBlock([{ kind: 'text', text: doc.level }], true)]
      : []),
    ...doc.body,
  ];
}

export const facilityEmbed = (
  facilities: Iterable<FacilityData>,
  opts: { style: FacilityStyle },
): EmbedResolver =>
  pageEmbed(['facility'], facilities, (f) =>
    facilityToBlocks(toFacilityView(f, opts)),
  );
