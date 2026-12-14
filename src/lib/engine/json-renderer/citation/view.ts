// Generated copy, edits will be replaced.
/**
 * src/citation/view.ts — a citation (a homebrew file's reference note) as
 * display data.
 *
 * Citations have no page: a `{@cite}` link opens a hover
 * (Renderer.hover.getGenericCompactRenderedString): the name and the
 * entries. Printed by src/core/simple-record.ts. Only homebrew has them.
 */
import type { SimpleRecordView } from '../core/simple-record.ts';
import type { Entry } from '../core/types.ts';

export type CitationStyle = 'classic' | 'one';
export type CitationView = SimpleRecordView;

export interface CitationData {
  name: string;
  source: string;
  page?: number;
  entries?: Entry[];
  [k: string]: unknown;
}

export function toCitationView(
  ent: CitationData,
  { style }: { style: CitationStyle },
): CitationView {
  return {
    tag: 'citation',
    name: ent.name,
    source: ent.source,
    page: ent.page,
    style,
    entries: ent.entries ?? [],
    depth: 1,
    sourceNotes: [],
  };
}
