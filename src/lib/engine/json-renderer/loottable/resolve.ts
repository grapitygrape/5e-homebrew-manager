// Generated copy, edits will be replaced.
/**
 * src/loottable/resolve.ts — a file's `linkedLootTables` object as records,
 * one per source in it, `__prop` set.
 */
import type { Rec } from '../core/copy.ts';

export interface LootTableFile {
  linkedLootTables?: Record<string, Record<string, string[]>>;
}

export const resolveBrewLootTables = (brew: LootTableFile): Rec[] =>
  Object.entries(
    brew.linkedLootTables && typeof brew.linkedLootTables === 'object'
      ? brew.linkedLootTables
      : {},
  ).map(([source, links]) => ({
    name: 'Linked Loot Tables',
    source,
    links: structuredClone(links ?? {}),
    __prop: 'linkedLootTables',
  }));
