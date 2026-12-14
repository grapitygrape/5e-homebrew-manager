// Generated copy, edits will be replaced.
/**
 * src/spelllist/view.ts — a homebrew spell list as display data.
 *
 * A spell list names spells (by uid) and other lists (a spell group, a
 * class's or subclass's list), either as a group other lists can include
 * (`spellListType: "groups"`) or as a variant list for a class
 * (`"variantClass"`). Upstream has no page for them: its spell pages read
 * them to fill each spell's class lists. Here: the name, a line saying what
 * the list is, then its members as a list (spells and classes as links).
 * Printed by src/core/simple-record.ts.
 */
import type { SimpleRecordView } from '../core/simple-record.ts';
import type { Entry } from '../core/types.ts';
import { schoolName } from '../spell/format.ts';

export type SpellListStyle = 'classic' | 'one';
export type SpellListView = SimpleRecordView;

export type SpellListMember =
  | string
  | {
      groupName?: string;
      groupSource?: string;
      spellSchools?: string[];
      className?: string;
      classSource?: string;
      subclassName?: string;
      subclassShortName?: string;
      subclassSource?: string;
      subSubclassName?: string;
      subSubclassSource?: string;
    };

export interface SpellListData {
  name: string;
  source: string;
  spellListType?: string;
  className?: string;
  classSource?: string;
  spells?: SpellListMember[];
  [k: string]: unknown;
}

const orList = (xs: string[]) =>
  xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs.at(-1)}`;

/** One member in words: a spell link, or the list it includes. */
export function spellListMember(m: SpellListMember): string {
  if (typeof m === 'string') return `{@spell ${m}}`;
  if (m.groupName) {
    const schools = m.spellSchools?.length
      ? ` (${orList(m.spellSchools.map(schoolName))} spells only)`
      : '';
    return `Every spell in the ${m.groupName} spell list${schools}`;
  }
  if (m.className && m.subclassShortName) {
    const sub = `{@class ${m.className}|${m.classSource ?? ''}|${m.subclassName ?? m.subclassShortName}|${m.subclassShortName}|${m.subclassSource ?? ''}}`;
    return m.subSubclassName
      ? `The ${sub} (${m.subSubclassName}) spell list`
      : `The ${sub} spell list`;
  }
  if (m.className)
    return `The {@class ${m.className}|${m.classSource ?? ''}} spell list`;
  return JSON.stringify(m);
}

export function toSpellListView(
  ent: SpellListData,
  { style }: { style: SpellListStyle },
): SpellListView {
  const what =
    ent.spellListType === 'variantClass' && ent.className
      ? `{@i Expanded spell list for the {@class ${ent.className}|${ent.classSource ?? ''}}}`
      : '{@i Spell list other lists can include}';
  const items = (ent.spells ?? []).map(spellListMember);
  return {
    tag: 'spellList',
    name: ent.name,
    source: ent.source,
    style,
    entries: [what, ...(items.length ? [{ type: 'list', items } as Entry] : [])],
    depth: 1,
    sourceNotes: [],
  };
}
