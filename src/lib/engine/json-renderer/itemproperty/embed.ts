// Generated copy, edits will be replaced.
/**
 * src/itemproperty/embed.ts — an item property inside other records'
 * text: its compact view as blocks, and the embed resolver (by
 * abbreviation, as `{@itemProperty}` names it, or by name).
 */
import type { Block, EmbedBlock } from '../core/doc.ts';
import type { EmbedResolver } from '../core/embed.ts';
import { simpleRecordToBlocks } from '../core/simple-record.ts';
import { itemPropertyKey } from './resolve.ts';
import {
  itemPropertyEntries,
  toItemPropertyView,
  type ItemPropertyData,
  type ItemPropertyStyle,
  type ItemPropertyView,
} from './view.ts';

/** Renderer.itemProperty.getCompactRenderedString: the entries. */
export const itemPropertyToBlocks = (view: ItemPropertyView): Block[] =>
  simpleRecordToBlocks(view);

export function itemPropertyEmbed(
  props: Iterable<ItemPropertyData>,
  opts: { style: ItemPropertyStyle },
): EmbedResolver {
  const index = new Map<string, ItemPropertyData>();
  for (const p of props)
    for (const k of [
      itemPropertyKey(p.abbreviation, p.source),
      itemPropertyKey(itemPropertyEntries(p).name, p.source),
    ])
      if (!index.has(k)) index.set(k, p);
  return (node: EmbedBlock) => {
    if (node.tag !== 'itemProperty') return null;
    const rec =
      (node.data as ItemPropertyData | undefined) ??
      index.get(itemPropertyKey(node.name, node.source));
    if (!rec || rec._copy) return null;
    return itemPropertyToBlocks(toItemPropertyView(rec, opts));
  };
}
