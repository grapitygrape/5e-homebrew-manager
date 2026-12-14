// Generated copy, edits will be replaced.
/**
 * src/loottable/view.ts — a file's linked loot tables
 * (`linkedLootTables`: source → item name → the loot tables that roll it)
 * as display data.
 *
 * Upstream uses them on the items page, to say which magic item tables a
 * generic variant's specific items appear on. The data is one object, not
 * a list of records: here each source in it is one record, named for the
 * source, listing its items (as links) with their tables. Printed by
 * src/core/simple-record.ts.
 */
import type { SimpleRecordView } from '../core/simple-record.ts';
import type { Entry } from '../core/types.ts';

export type LootTableStyle = 'classic' | 'one';
export type LootTableView = SimpleRecordView;

/** One source's links, as a record (resolve.ts makes them). */
export interface LootTableData {
  name: string;
  source: string;
  /** Item name → the tables that roll it. */
  links: Record<string, string[]>;
  [k: string]: unknown;
}

export function toLootTableView(
  ent: LootTableData,
  { style }: { style: LootTableStyle },
): LootTableView {
  const items = Object.entries(ent.links).map(
    ([item, tables]) =>
      `{@item ${item}|${ent.source}}: ${(tables ?? []).join(', ')}`,
  );
  return {
    tag: 'linkedLootTables',
    name: ent.name,
    source: ent.source,
    style,
    entries: [
      '{@i The magic item tables each item is rolled on}',
      ...(items.length ? [{ type: 'list', items } as Entry] : []),
    ],
    depth: 1,
    sourceNotes: [],
  };
}
