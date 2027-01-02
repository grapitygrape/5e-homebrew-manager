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

/** A type's heading: its label, as many ("Spells", "Classes", "Deities"); fluff is the format's word for descriptions. */
function groupLabel(key: string): string {
  if (LABELS[key]) return LABELS[key];
  const label = typeLabelFor(key).replace(/ Fluff$/, ' Description');
  if (/[^aeiou]y$/.test(label)) return `${label.slice(0, -1)}ies`;
  if (/(ss|x|ch|sh|us)$/.test(label)) return `${label}es`;
  return label.endsWith('s') ? label : `${label}s`;
}
/** General first, then the book: the rest as the file lists them. */
const FIRST = ['general', 'book', 'adventure'];

/** The group a record list's records go in. */
export const groupKey = (prop: string): string => GROUP_OF[prop] ?? prop;

/** Why a record failed, without the schema check's own wording: "it has no size and no type". */
function plainReason(reason: string): string {
  const found = /failed the schema check: (.*)$/s.exec(reason)?.[1];
  if (!found) return reason;
  const parts = found.split('; ').map((p) => p.replace(/^\/\S*: /, '').replace(/[.;]+$/, ''));
  const missing = parts.flatMap((p) => /^Missing required property "(.+)"$/.exec(p)?.[1] ?? []);
  return missing.length === parts.length ? `it has no ${missing.join(' and no ')}` : `its format is wrong (${parts.join('; ')})`;
}

/** A section or record that didn't make it into the file, as a note on its type. */
export function failedNote(f: BuildFailure, types: Record<string, SectionType>, headings: Record<string, string>): LooseNote {
  const heading = headings[f.section] ?? f.section;
  const type = types[f.section];
  const about = `${heading}${f.name && f.name !== heading ? `: ${f.name}` : ''}`;
  return { about, text: `This didn't make it into the file: ${plainReason(f.reason)}`, tone: 'issue', ...(type && type !== 'skip' ? { prop: BREW_PROP[type] } : {}) };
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
    if (!g) groups.set(key, (g = { key, label: groupLabel(key), notes: [], records: [] }));
    return g;
  };
  for (const key of always) group(key);
  for (const g of pickable) group(groupKey(g.prop)).records.push(...g.records);
  for (const n of notes) group(n.prop ? groupKey(n.prop) : 'general').notes.push(n);
  const rank = (key: string): number => (FIRST.includes(key) ? FIRST.indexOf(key) : FIRST.length);
  // Stable: past the first ones, the order the file has them in.
  return [...groups.values()].sort((a, b) => rank(a.key) - rank(b.key));
}
