// Generated copy of 5etools-rebuild src/conditiondisease/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/conditiondisease/doc.ts — a ConditionDiseaseView read into nodes,
 * ready for any printer.
 */
import type { Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { ConditionDiseaseProp } from './resolve.ts';
import type { ConditionDiseaseStyle, ConditionDiseaseView } from './view.ts';

export interface ConditionDiseaseDoc extends RecordDoc {
  style: ConditionDiseaseStyle;
  prop: ConditionDiseaseProp;
  versionOf?: { name: string; source: string };
  /** The type line ("Magical Contagion"), set in italics by each printer;
   * empty when none. */
  type: Inline[];
  sourceNotes: Inline[][];
}

const parse = (s: string) => (s ? parseInline(s) : []);

export function toConditionDiseaseDoc(
  view: ConditionDiseaseView,
): ConditionDiseaseDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    view.prop,
  );
  return {
    ...record,
    style: view.style,
    prop: view.prop,
    versionOf: view.versionOf,
    type: parse(view.type),
    // Depth 1: upstream renders `{entries}`, a nameless entries at depth 0,
    // so named parts are headings, as on the backgrounds page.
    body: parseEntries(view.entries, 1, { style: view.style }),
    sourceNotes: view.sourceNotes.map(parse),
  };
}
