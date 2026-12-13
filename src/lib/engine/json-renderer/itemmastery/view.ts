// Generated copy, edits will be replaced.
/**
 * src/itemmastery/view.ts — a weapon mastery property (Cleave, Vex, …) as display data.
 *
 * Weapon mastery properties have no page: a `{@itemMastery}` link opens a hover
 * (Renderer.itemMastery, on Renderer.generic.getCompactRenderedString without
 * the page row): the name, any prerequisite, and the entries, at depth 1. Printed by
 * src/core/simple-record.ts; scripts/itemmastery-parity.ts checks it.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import { prerequisiteText, type Prerequisite } from '../core/prerequisite.ts';
import type { SimpleRecordView } from '../core/simple-record.ts';
import type { Entry } from '../core/types.ts';

export type ItemMasteryStyle = 'classic' | 'one';
export type ItemMasteryView = SimpleRecordView;

export interface ItemMasteryData {
  name: string;
  source: string;
  page?: number;
  entries?: Entry[];
  [k: string]: unknown;
}

export function toItemMasteryView(
  ent: ItemMasteryData,
  { style }: { style: ItemMasteryStyle },
): ItemMasteryView {
  return {
    tag: 'itemMastery',
    name: ent.name,
    source: ent.source,
    page: ent.page,
    style,
    // `{entries}` at depth 0: its children sit at depth 1.
    entries: ent.entries ?? [],
    depth: 1,
    prerequisite: prerequisiteText(
      ent.prerequisite as Prerequisite[] | undefined,
      { style },
    ),
    sourceNotes: sourceNotes(ent as FooterProps, { tag: 'itemMastery' }),
  };
}
