// Generated copy, edits will be replaced.
/**
 * src/sense/view.ts — a sense (Blindsight, Darkvision, …) as display data.
 *
 * Senses have no page: a `{@sense}` link opens a hover
 * (Renderer.sense, on Renderer.generic.getCompactRenderedString without
 * the page row): the name and the entries, at depth 1. Printed by
 * src/core/simple-record.ts; scripts/sense-parity.ts checks it.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import type { SimpleRecordView } from '../core/simple-record.ts';
import type { Entry } from '../core/types.ts';

export type SenseStyle = 'classic' | 'one';
export type SenseView = SimpleRecordView;

export interface SenseData {
  name: string;
  source: string;
  page?: number;
  entries?: Entry[];
  [k: string]: unknown;
}

export function toSenseView(
  ent: SenseData,
  { style }: { style: SenseStyle },
): SenseView {
  return {
    tag: 'sense',
    name: ent.name,
    source: ent.source,
    page: ent.page,
    style,
    // `{entries}` at depth 0: its children sit at depth 1.
    entries: ent.entries ?? [],
    depth: 1,
    sourceNotes: sourceNotes(ent as FooterProps, { tag: 'sense' }),
  };
}
