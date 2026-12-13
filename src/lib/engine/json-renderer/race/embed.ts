// Generated copy, edits will be replaced.
/**
 * src/race/embed.ts — a race (species) inside other records' text (a `statblock`
 * entry): its compact view as blocks, and the embed resolver
 * (`RenderOptions.embed`, or an entry of core's `embedResolvers`).
 * scripts/embed-parity.ts checks the blocks against upstream's compact
 * renderer.
 */
import type { Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { toRaceDoc } from './doc.ts';
import {
  toRaceView,
  type RaceData,
  type RaceStyle,
  type RaceView,
} from './view.ts';

/** Renderer.race's compact view: the attribute lines, the text, the
 * height and weight; not the page's DMG NPC note. */
export function raceToBlocks(view: RaceView): Block[] {
  const doc = toRaceDoc(view);
  return [...doc.attributes, ...doc.body, ...doc.heightWeight];
}

export const raceEmbed = (
  races: Iterable<RaceData>,
  opts: { style: RaceStyle },
): EmbedResolver =>
  pageEmbed(['race'], races, (r) => raceToBlocks(toRaceView(r, opts)));
