// Generated copy, edits will be replaced.
/**
 * src/itemmastery/embed.ts — a itemMastery inside other records' text: its compact
 * view as blocks, and the embed resolver.
 */
import type { Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { simpleRecordToBlocks } from '../core/simple-record.ts';
import {
  toItemMasteryView,
  type ItemMasteryData,
  type ItemMasteryStyle,
  type ItemMasteryView,
} from './view.ts';

/** Renderer.itemMastery.getCompactRenderedString: the entries. */
export const itemMasteryToBlocks = (view: ItemMasteryView): Block[] =>
  simpleRecordToBlocks(view);

export const itemMasteryEmbed = (
  itemMasteries: Iterable<ItemMasteryData>,
  opts: { style: ItemMasteryStyle },
): EmbedResolver =>
  pageEmbed(['itemMastery'], itemMasteries, (s) =>
    itemMasteryToBlocks(toItemMasteryView(s, opts)),
  );
