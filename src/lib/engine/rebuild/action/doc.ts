// Generated copy of 5etools-rebuild src/action/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/action/doc.ts — an ActionView read into nodes, ready for any printer.
 */
import type { Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { ActionStyle, ActionView } from './view.ts';

export interface ActionDoc extends RecordDoc {
  style: ActionStyle;
  versionOf?: { name: string; source: string };
  /** The time line ("Bonus Action"); "" when none. */
  time: string;
  /** The notes under the text: the optional-rule note, then "See also";
   * each one line. */
  notes: Inline[][];
  sourceNotes: Inline[][];
}

const parse = (s: string) => (s ? parseInline(s) : []);

export function toActionDoc(view: ActionView): ActionDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'action',
  );
  return {
    ...record,
    style: view.style,
    versionOf: view.versionOf,
    time: view.time,
    // Depth 1: upstream renders `{entries}`, a nameless entries at depth 0,
    // so named parts are headings, as on the conditions page.
    body: parseEntries(view.entries, 1, { style: view.style }),
    notes: [view.fromVariant, view.seeAlso].filter(Boolean).map(parse),
    sourceNotes: view.sourceNotes.map(parse),
  };
}
