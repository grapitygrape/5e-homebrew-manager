// Generated copy of 5etools-rebuild src/cultboon/doc.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/cultboon/doc.ts — a CultBoonView read into nodes, ready for any
 * printer.
 */
import type { Inline } from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { toRecordDoc, type RecordDoc } from '../core/record.ts';
import { parseInline } from '../core/tags.ts';
import type { CultBoonProp } from './resolve.ts';
import type { CultBoonStyle, CultBoonView } from './view.ts';

export interface CultBoonDoc extends RecordDoc {
  style: CultBoonStyle;
  prop: CultBoonProp;
  versionOf?: { name: string; source: string };
  sourceNotes: Inline[][];
}

const parse = (s: string) => (s ? parseInline(s) : []);

export function toCultBoonDoc(view: CultBoonView): CultBoonDoc {
  const record = toRecordDoc(
    { name: view.name, source: view.source, page: view.page },
    view.prop,
  );
  return {
    ...record,
    style: view.style,
    prop: view.prop,
    versionOf: view.versionOf,
    body: view.parts.flatMap((p) =>
      parseEntries(p.entries, p.depth, { style: view.style }),
    ),
    sourceNotes: view.sourceNotes.map(parse),
  };
}
