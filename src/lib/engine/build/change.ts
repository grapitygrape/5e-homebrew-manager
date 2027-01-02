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

/** What to change in one record: the creator's own words for it, and what's known to be wrong with it. */
export interface RecordAsk {
  prop: string;
  name: string;
  /** '' when only the change for all of them applies. */
  note: string;
  problems?: string[];
}

/**
 * The request: the picked records as they are now (by brew list), what to
 * change in each and in all of them, the guides of their types, and how to
 * answer.
 */
export function changePrompt(
  records: Record<string, Obj[]>,
  asks: RecordAsk[],
  all: string,
  source: BuildSource,
  guides: Record<string, string>,
): string {
  const props = Object.keys(records);
  const guideNames = guidesForProps(props).filter((n) => guides[n] !== undefined);
  const each = asks.filter((a) => a.note.trim() || a.problems?.length);
  return [
    `You are changing records of a 5e homebrew book, "${source.full}" (${source.rules} rules), in the homebrew format's JSON.`,
    '',
    `Change only what is asked below. Keep every other field of each record as it is.${guideNames.length ? ` Follow the guide${guideNames.length > 1 ? 's' : ''} below for the format.` : ''}`,
    '',
    ...guideNames.flatMap((n) => [`=== GUIDE: ${n} ===`, guides[n].trim(), '=== END GUIDE ===', '']),
    'THE RECORDS (as they are now)',
    '```json',
    JSON.stringify(records, null, 2),
    '```',
    '',
    ...(each.length
      ? [
          'WHAT TO CHANGE IN EACH RECORD',
          ...each.flatMap((a) => [
            `- ${a.prop} "${a.name}": ${a.note.trim() || '(nothing of its own)'}`,
            ...(a.problems?.length
              ? [`  Known problems (fix one only where the change or the record says how; never make up numbers): ${a.problems.join('; ')}`]
              : []),
          ]),
          '',
        ]
      : []),
    ...(all.trim() ? ['WHAT TO CHANGE IN ALL OF THEM', all.trim(), ''] : []),
    `Reply with the changed records only, as one fenced json block. Keep each record under its list, as above, with its "name" and "source" (${JSON.stringify(source.json)}) so it replaces the original. A new record goes under the list it belongs in.`,
    'A record is identified by its name and source together, so to rename one, say so beside the lists: {"_renamed": {"spell": {"Old Name": "New Name"}}}. The old one then goes, and links to it follow. If only its name changes, that is all it needs: don\'t send the record. If more changes, send it too, under its new name.',
    'To take a record out, when asked to or when it is only a copy of another: {"_removed": {"spell": {"Its Name": "the record it is a copy of"}}}, with "" when it is a copy of none. Name what you removed in your words before the block.',
    "If a record is already as asked, or you can't make its change, leave it out of the block and say why before the block, in a sentence or two of plain words: the creator reads it. If none of them changes, send an empty block: {}.",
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

/** A record as the creator picks it. A book is two records: its title and contents list, and all its text. */
export const recordLabel = (prop: string, name: string): string =>
  prop === 'book' || prop === 'adventure' ? 'Title and table of contents' : prop === 'bookData' || prop === 'adventureData' ? 'The whole book text' : name;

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
