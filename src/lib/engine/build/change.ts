/**
 * engine/build/change.ts — "Make changes" after a Build New Source run: the
 * prompt that asks a model to change chosen records, and which guides it
 * needs. The reply goes back through the brew merge (audit/brew-merge.ts).
 * Pure; the guides' text is passed in.
 */
import { isObj, type Obj } from '../../util.ts';
import { BREW_PROP } from './convert-calls.ts';
import { GUIDES_FOR } from './guides.ts';
import type { BuildSource, SectionType } from './types.ts';

/** Lists a book holds that no section type owns: the guide of the record's kind. */
const EXTRA_GUIDES: Readonly<Record<string, string[]>> = {
  classFeature: ['classfeature-conversion.md'],
  subclassFeature: ['subclassfeature-conversion.md'],
  magicvariant: ['magicvariant-conversion.md'],
};

/** The guides for these brew lists, each once, in the order they are first needed. */
export function guidesForProps(props: Iterable<string>): string[] {
  const out: string[] = [];
  const add = (names: string[]): void => {
    for (const n of names) if (!out.includes(n)) out.push(n);
  };
  for (const prop of props) {
    const types = (Object.keys(BREW_PROP) as Exclude<SectionType, 'skip'>[]).filter((t) => BREW_PROP[t] === prop);
    for (const t of types) add(GUIDES_FOR[t]);
    add(EXTRA_GUIDES[prop] ?? []);
  }
  return out;
}

/**
 * The request: the picked records as they are now (by brew list), the
 * creator's note, the guides of their types, and how to answer.
 */
export function changePrompt(
  records: Record<string, Obj[]>,
  note: string,
  source: BuildSource,
  guides: Record<string, string>,
  /** What's known to be wrong with the records ('monster "Mire Hulk": no type'). */
  issues: string[] = [],
): string {
  const props = Object.keys(records);
  const guideNames = guidesForProps(props).filter((n) => guides[n] !== undefined);
  return [
    `You are changing records of a 5e homebrew book, "${source.full}" (${source.rules} rules), in the homebrew format's JSON.`,
    '',
    `Change only what the note below asks for. Keep every other field of each record as it is.${guideNames.length ? ` Follow the guide${guideNames.length > 1 ? 's' : ''} below for the format.` : ''}`,
    '',
    ...guideNames.flatMap((n) => [`=== GUIDE: ${n} ===`, guides[n].trim(), '=== END GUIDE ===', '']),
    'THE RECORDS (as they are now)',
    '```json',
    JSON.stringify(records, null, 2),
    '```',
    '',
    'THE CHANGE',
    note.trim(),
    '',
    ...(issues.length
      ? ['KNOWN PROBLEMS WITH THESE RECORDS (fix one only where the change or the records say how; never make up numbers)', ...issues.map((i) => `- ${i}`), '']
      : []),
    `Reply with the changed records only, as one fenced json block and no other text. Keep each record under its list, as above, with its "name" and "source" (${JSON.stringify(source.json)}) so it replaces the original. A new record goes under the list it belongs in.`,
    'A record is identified by its name and source together, so a renamed or moved record is added as a new one, and the old one stays unless the creator deletes it.',
    '',
  ].join('\n');
}

/** A record a creator can pick: its list and its place in it. */
export interface PickableRecord {
  prop: string;
  index: number;
  name: string;
}

/** The brew's records, by list, to pick from. Lists that aren't arrays of named objects are left out. */
export function pickableRecords(brew: Obj): { prop: string; records: PickableRecord[] }[] {
  const out: { prop: string; records: PickableRecord[] }[] = [];
  for (const [prop, list] of Object.entries(brew)) {
    if (prop.startsWith('_') || !Array.isArray(list)) continue;
    const records = list.flatMap((r, index) => {
      const name = isObj(r) ? (typeof r.name === 'string' ? r.name : typeof r.id === 'string' ? r.id : '') : '';
      return name ? [{ prop, index, name }] : [];
    });
    if (records.length) out.push({ prop, records });
  }
  return out;
}

/** Book text is no record to preview: it would draw the whole book. */
const BOOK_PROPS: ReadonlySet<string> = new Set(['book', 'bookData', 'adventure', 'adventureData']);
export const isBookProp = (prop: string): boolean => BOOK_PROPS.has(prop);

/** The brew's record of this name (case aside), to preview; book text never. */
export function recordNamed(brew: Obj, name: string): PickableRecord | null {
  const key = name.trim().toLowerCase();
  if (!key) return null;
  for (const g of pickableRecords(brew)) {
    if (BOOK_PROPS.has(g.prop)) continue;
    const r = g.records.find((x) => x.name.toLowerCase() === key);
    if (r) return r;
  }
  return null;
}

/**
 * The record a note starts with ("Powerful Animated Object Spirit: no ability
 * scores…"), and the rest of the note. Null when the note names no record of
 * the brew ("51 spells not read: …").
 */
export function noteRecord(brew: Obj, note: string): { record: PickableRecord; name: string; rest: string } | null {
  const at = note.indexOf(': ');
  if (at < 1) return null;
  const name = note.slice(0, at);
  const record = recordNamed(brew, name);
  return record ? { record, name, rest: note.slice(at + 2) } : null;
}

/** The picked records, by list, as the brew holds them now. */
export function pickedRecords(brew: Obj, picked: Iterable<PickableRecord>): Record<string, Obj[]> {
  const out: Record<string, Obj[]> = {};
  for (const { prop, index } of picked) {
    const rec = (brew[prop] as unknown[] | undefined)?.[index];
    if (isObj(rec)) (out[prop] ??= []).push(rec);
  }
  return out;
}
