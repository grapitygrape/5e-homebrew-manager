// Generated copy of 5etools-rebuild src/table/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/table/doc.ts — a TableView read into nodes, ready for any printer.
 */
import type { Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { TableStyle, TableView } from './view.ts';

export interface TableDoc extends RecordDoc {
  style: TableStyle;
  versionOf?: { name: string; source: string };
  prop: 'table' | 'tableGroup';
  /** The note under the table: where it can be found, or what it's from;
   * empty when none. */
  notes: Inline[][];
  sourceNotes: Inline[][];
}

const parse = (s: string) => (s ? parseInline(s) : []);

export function toTableDoc(view: TableView): TableDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    // Groups have no tag of their own; both live on the tables page.
    'table',
  );
  return {
    ...record,
    style: view.style,
    versionOf: view.versionOf,
    prop: view.prop,
    // Depth 0: the page renders the record itself as a table entry.
    body: parseEntries(view.entry, 0, { style: view.style }),
    notes: [view.from].filter(Boolean).map(parse),
    sourceNotes: view.sourceNotes.map(parse),
  };
}
