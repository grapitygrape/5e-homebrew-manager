// Generated copy, edits will be replaced.
/**
 * src/legendarygroup/embed.ts — a legendary group inside other records'
 * text: its compact view as blocks, and the embed resolver.
 */
import type { Block } from '../core/doc.ts';
import { pageEmbed, type EmbedResolver } from '../core/embed.ts';
import { simpleRecordToBlocks } from '../core/simple-record.ts';
import {
  toLegendaryGroupView,
  type LegendaryGroupData,
  type LegendaryGroupStyle,
  type LegendaryGroupView,
} from './view.ts';

/** Renderer.legendaryGroup.getCompactRenderedString: the summary
 * section. */
export const legendaryGroupToBlocks = (view: LegendaryGroupView): Block[] =>
  simpleRecordToBlocks(view);

export const legendaryGroupEmbed = (
  groups: Iterable<LegendaryGroupData>,
  opts: { style: LegendaryGroupStyle },
): EmbedResolver =>
  pageEmbed(['legroup'], groups, (g) =>
    legendaryGroupToBlocks(toLegendaryGroupView(g, opts)),
  );
