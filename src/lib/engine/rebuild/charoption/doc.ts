// Generated copy of 5etools-rebuild src/charoption/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/charoption/doc.ts — a CharoptionView read into nodes, ready for any
 * printer.
 */
import type { Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { CharoptionStyle, CharoptionView } from './view.ts';

export interface CharoptionDoc extends RecordDoc {
  style: CharoptionStyle;
  versionOf?: { name: string; source: string };
  /** "Prerequisite: …", in italics; empty when none. */
  prerequisite: Inline[];
  sourceNotes: Inline[][];
}

const parse = (s: string) => (s ? parseInline(s) : []);

export function toCharoptionDoc(view: CharoptionView): CharoptionDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    'charoption',
  );
  return {
    ...record,
    style: view.style,
    versionOf: view.versionOf,
    prerequisite: parse(view.prerequisite),
    body: view.parts.flatMap((p) =>
      parseEntries(p.entries, p.depth, { style: view.style }),
    ),
    sourceNotes: view.sourceNotes.map(parse),
  };
}
