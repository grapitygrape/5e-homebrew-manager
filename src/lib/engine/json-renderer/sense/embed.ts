// Generated copy, edits will be replaced.
/**
 * src/sense/embed.ts — a sense inside other records' text: its compact
 * view as blocks, and the embed resolver.
 */
import type { Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { simpleRecordToBlocks } from '../core/simple-record.ts';
import {
  toSenseView,
  type SenseData,
  type SenseStyle,
  type SenseView,
} from './view.ts';

/** Renderer.sense.getCompactRenderedString: the entries. */
export const senseToBlocks = (view: SenseView): Block[] =>
  simpleRecordToBlocks(view);

export const senseEmbed = (
  senses: Iterable<SenseData>,
  opts: { style: SenseStyle },
): EmbedResolver =>
  pageEmbed(['sense'], senses, (s) => senseToBlocks(toSenseView(s, opts)));
