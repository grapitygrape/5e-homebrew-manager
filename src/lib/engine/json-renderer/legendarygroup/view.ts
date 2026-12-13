// Generated copy, edits will be replaced.
/**
 * src/legendarygroup/view.ts — a legendary group as display data.
 *
 * Groups have no page of their own (a creature's page prints its group's
 * lair actions and regional effects: src/creature). A `{@legroup}` link
 * opens a hover (Renderer.legendaryGroup.getCompactRenderedString): a
 * section of "Lair Actions", "Regional Effects" and "As a Mythic
 * Encounter", each named, at depth 0, and the page row. Printed by
 * src/core/simple-record.ts; scripts/legendarygroup-parity.ts checks it.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import type { SimpleRecordView } from '../core/simple-record.ts';
import type { Entry } from '../core/types.ts';

export type LegendaryGroupStyle = 'classic' | 'one';
export type LegendaryGroupView = SimpleRecordView;

export interface LegendaryGroupData {
  name: string;
  source: string;
  page?: number;
  lairActions?: Entry[];
  regionalEffects?: Entry[];
  mythicEncounter?: Entry[];
  [k: string]: unknown;
}

/** Renderer.legendaryGroup.getSummaryEntry: the parts it has, or nothing. */
export function legendaryGroupEntries(g: LegendaryGroupData): Entry[] {
  const parts = (
    [
      ['Lair Actions', g.lairActions],
      ['Regional Effects', g.regionalEffects],
      ['As a Mythic Encounter', g.mythicEncounter],
    ] as const
  )
    .filter(([, entries]) => entries)
    .map(([name, entries]) => ({ type: 'entries', name, entries }) as Entry);
  return parts.length ? [{ type: 'section', entries: parts } as Entry] : [];
}

export function toLegendaryGroupView(
  ent: LegendaryGroupData,
  { style }: { style: LegendaryGroupStyle },
): LegendaryGroupView {
  return {
    tag: 'legroup',
    name: ent.name,
    source: ent.source,
    page: ent.page,
    style,
    entries: legendaryGroupEntries(ent),
    depth: 0,
    sourceNotes: sourceNotes(ent as FooterProps, { tag: 'legroup' }),
  };
}
