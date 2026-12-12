// Generated copy of 5etools-rebuild src/traphazard/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/traphazard/doc.ts — a TrapHazardView read into nodes, ready for any
 * printer.
 */
import type { Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { TrapHazardProp } from './resolve.ts';
import type { TrapHazardStyle, TrapHazardView } from './view.ts';

export interface TrapHazardDoc extends RecordDoc {
  style: TrapHazardStyle;
  prop: TrapHazardProp;
  versionOf?: { name: string; source: string };
  /** The type and rating line, set in italics by each printer; empty when
   * none. */
  type: Inline[];
  sourceNotes: Inline[][];
}

const parse = (s: string) => (s ? parseInline(s) : []);

export function toTrapHazardDoc(view: TrapHazardView): TrapHazardDoc {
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
    body: view.parts.flatMap((p) =>
      parseEntries(p.entries, p.depth, { style: view.style }),
    ),
    sourceNotes: view.sourceNotes.map(parse),
  };
}
