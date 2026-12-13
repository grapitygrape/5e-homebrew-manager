// Generated copy, edits will be replaced.
/**
 * src/facility/doc.ts — a FacilityView read into nodes, ready for any printer.
 */
import type { Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { FacilityStyle, FacilityView } from './view.ts';

export interface FacilityDoc extends RecordDoc {
  style: FacilityStyle;
  versionOf?: { name: string; source: string };
  /** "Level 5 Bastion Facility", in italics; "" for a basic one. */
  level: string;
  sourceNotes: Inline[][];
}

export function toFacilityDoc(view: FacilityView): FacilityDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'facility',
  );
  return {
    ...record,
    style: view.style,
    versionOf: view.versionOf,
    level: view.level,
    // Depth 2: upstream renders each part at depth 2
    // (_getCommonHtmlParts_entries), so named parts run in.
    body: parseEntries(view.entries, 2, { style: view.style }),
    sourceNotes: view.sourceNotes.map(parseInline),
  };
}
