/**
 * engine/build/summary — the Conversion summary's groups: a built brew's
 * records by type, each with the notes about its type but no one record of
 * it (a section that never made it into the file, a converter note), and
 * General first, for notes about no type. A book and its text are one group.
 */
import { typeLabelFor } from '../audit/type-schema.ts';
import type { PickableRecord } from './change.ts';
import { BREW_PROP } from './convert-calls.ts';
import type { LooseNote } from './record-notes.ts';
import type { BuildFailure, SectionType } from './types.ts';

export interface SummaryGroup {
  /** `general`, `book` (a book and its text), `adventure`, else the record list. */
  key: string;
  label: string;
  /** Notes about the type, not one record of it. */
  notes: LooseNote[];
  records: PickableRecord[];
}

const GROUP_OF: Readonly<Record<string, string>> = { book: 'book', bookData: 'book', adventure: 'adventure', adventureData: 'adventure' };
const LABELS: Readonly<Record<string, string>> = { general: 'General', book: 'Book', adventure: 'Adventure' };
/** General first, then the book: the rest as the file lists them. */
const FIRST = ['general', 'book', 'adventure'];

/** The group a record list's records go in. */
export const groupKey = (prop: string): string => GROUP_OF[prop] ?? prop;

/** A section or record that didn't make it into the file, as a note on its type. */
export function failedNote(f: BuildFailure, types: Record<string, SectionType>, headings: Record<string, string>): LooseNote {
  const heading = headings[f.section] ?? f.section;
  const type = types[f.section];
  const text = `Not in the file: ${heading}${f.name && f.name !== heading ? ` · ${f.name}` : ''}: ${f.reason}`;
  return { text, tone: 'issue', ...(type && type !== 'skip' ? { prop: BREW_PROP[type] } : {}) };
}

/**
 * The groups, General first when it has notes. `always`: groups to show even
 * with nothing in them yet (the book, when the file's coverage is about it).
 */
export function summaryGroups(
  pickable: { prop: string; records: PickableRecord[] }[],
  notes: LooseNote[],
  always: string[] = [],
): SummaryGroup[] {
  const groups = new Map<string, SummaryGroup>();
  const group = (key: string): SummaryGroup => {
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { key, label: LABELS[key] ?? typeLabelFor(key), notes: [], records: [] }));
    return g;
  };
  for (const key of always) group(key);
  for (const g of pickable) group(groupKey(g.prop)).records.push(...g.records);
  for (const n of notes) group(n.prop ? groupKey(n.prop) : 'general').notes.push(n);
  const rank = (key: string): number => (FIRST.includes(key) ? FIRST.indexOf(key) : FIRST.length);
  // Stable: past the first ones, the order the file has them in.
  return [...groups.values()].sort((a, b) => rank(a.key) - rank(b.key));
}
