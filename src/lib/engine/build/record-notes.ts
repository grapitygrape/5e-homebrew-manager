/**
 * engine/build/record-notes — what to know about each record of a built
 * brew, for its row in Make changes.
 *
 * Three sources. Checks read off the record as it is now (a creature with no
 * ability scores), so they go once a change fixes them. The converter's notes
 * from the start of the run (recordNotes; older runs' converterNotes that
 * start with a record's name), marked once the record has been changed since,
 * as they may no longer hold. And the Foundry answers that failed their
 * checks, which the Foundry pass asks again after a change.
 */
import type { Obj } from '../../util.ts';
import type { RecordNote } from '../convert/report.ts';
import { subraceName } from '../json-renderer/race/resolve.ts';
import { isBookProp, noteRecord, pickableRecords, recordNamed } from './change.ts';

export interface RowNote {
  text: string;
  /** `issue` to look at; `info` to know. */
  tone: 'issue' | 'info';
  from: 'check' | 'converter' | 'foundry';
  /** A converter note on a record changed since the run started. */
  changed?: boolean;
}

/** A note that names no record of the brew, with the list it is about when it says. */
export interface LooseNote {
  text: string;
  prop?: string;
  /** `issue`: something is wrong or missing, not only worth knowing. */
  tone?: 'issue';
}

/** A record's row: its list and name, case aside. */
export const rowKey = (prop: string, name: string): string => `${prop}\0${name.toLowerCase()}`;

const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
const NOUNS: Record<string, string> = { monster: 'creature', spell: 'spell', item: 'magic item', background: 'background' };

/** Converter notes a check says better: the check goes once the record is fixed. */
const CHECKED = /no ability scores|only \d+ ability scores|no type line|no Challenge line|missing (speed|cr)\b/i;

/** What can be read off a record as it is now. */
export function recordChecks(prop: string, r: Obj): string[] {
  // A copy takes what it lacks from the creature it copies.
  if (prop !== 'monster' || r._copy) return [];
  const out: string[] = [];
  const missing = ABILITIES.filter((a) => typeof r[a] !== 'number');
  if (missing.length === ABILITIES.length) out.push('no ability scores');
  else if (missing.length) out.push(`no ${missing.join(', ')} score`);
  if (r.type == null) out.push('no type');
  if (r.speed == null) out.push('no speed');
  // A summon's challenge rating is its summoner's.
  if (r.cr == null && !r.summonedBySpell && !r.summonedByClass) out.push('no challenge rating');
  return out;
}

export interface RowNotesInput {
  brew: Obj;
  recordNotes?: RecordNote[];
  /** An older run's notes, as text: one that starts with a record's name goes on its row. */
  converterNotes?: string[];
  /**
   * `prop`: the record's list; `owner`: the record a creature's, species' or
   * background's part belongs to, which has the row.
   */
  foundryFailed?: { name: string; reason: string; prop?: string; owner?: { prop: string; name: string } }[];
  /** Records changed by Make changes, as "prop:name". */
  changed?: string[];
}

/**
 * Each record's notes, by `rowKey`, and the notes that name no record of the
 * brew (`loose`), for the run's own list.
 */
export function rowNotes(input: RowNotesInput): { byRow: Map<string, RowNote[]>; loose: LooseNote[] } {
  const { brew } = input;
  const changed = new Set((input.changed ?? []).map((k) => k.toLowerCase()));
  const byRow = new Map<string, RowNote[]>();
  const add = (prop: string, name: string, note: RowNote) => {
    const key = rowKey(prop, name);
    byRow.set(key, [...(byRow.get(key) ?? []), note]);
  };
  const converter = (prop: string, name: string, text: string, tone: RowNote['tone']) =>
    add(prop, name, { text, tone, from: 'converter', ...(changed.has(`${prop}:${name}`.toLowerCase()) ? { changed: true } : {}) });
  const loose: LooseNote[] = [];

  for (const g of pickableRecords(brew)) {
    if (isBookProp(g.prop)) continue;
    const list = brew[g.prop] as Obj[];
    for (const r of g.records)
      for (const text of recordChecks(g.prop, list[r.index])) add(g.prop, r.name, { text, tone: 'issue', from: 'check' });
  }

  for (const n of input.recordNotes ?? []) {
    const found = findRecord(brew, n.prop, n.name);
    if (n.tone === 'info') {
      // The converter didn't read it: a request made it, or nothing did.
      if (found) converter(found.prop, found.name, `${n.text}, so your agent made it`, 'info');
      // The heading above may be a section's, not the record's own: say where, not what it's called.
      else
        loose.push({
          text: `A ${NOUNS[n.prop] ?? n.prop} under "${n.name}"${n.page ? ` (page ${n.page})` : ''}: ${n.text}, and no ${NOUNS[n.prop] ?? n.prop} of that name is in the file. Check that it's there.`,
          prop: n.prop,
          tone: 'issue',
        });
    } else if (found) {
      if (!CHECKED.test(n.text)) converter(found.prop, found.name, n.text, 'issue');
    } else loose.push({ text: `${n.name}: ${n.text}`, prop: n.prop, tone: 'issue' });
  }

  for (const n of input.converterNotes ?? []) {
    const named = noteRecord(brew, n);
    if (!named) loose.push(looseNote(n));
    else if (!CHECKED.test(named.rest)) converter(named.record.prop, named.record.name, named.rest, 'issue');
  }

  for (const f of input.foundryFailed ?? []) {
    const r = f.owner ? findRecord(brew, f.owner.prop, f.owner.name) : recordNamed(brew, f.name);
    // Each part of the reason starts with the record's name, which the row already shows.
    const reason = f.reason
      .split('; ')
      .map((part) => (part.startsWith(`${f.name} `) ? part.slice(f.name.length + 1) : part))
      .join('; ');
    // A part's failure goes on its creature's (or class's) row, named.
    const text = `${f.owner ? `${f.name}: ` : ''}Foundry data failed the checks: ${reason}`;
    if (r) add(r.prop, r.name, { text, tone: 'issue', from: 'foundry' });
    else {
      const prop = f.owner?.prop ?? f.prop;
      loose.push({ text: `${f.name}: ${text}`, tone: 'issue', ...(prop ? { prop } : {}) });
    }
  }
  return { byRow, loose };
}

/** The record list a note's words are about ("1 stat block warning", "the spell after"), when they name one. */
const NOTE_NOUNS: [RegExp, string][] = [
  [/table of contents/i, 'book'],
  [/stat ?block|creature|monster/i, 'monster'],
  [/\bspells?\b/i, 'spell'],
  [/\bitems?\b/i, 'item'],
  [/\bbackgrounds?\b/i, 'background'],
  [/\bfeats?\b/i, 'feat'],
  [/\bsubclass/i, 'subclass'],
  [/\bclass(es)?\b/i, 'class'],
  [/\bspecies\b|\brace\b/i, 'race'],
  [/\btables?\b/i, 'table'],
  [/\bchapters?\b|\bbook\b/i, 'book'],
];

/**
 * The record a Foundry request's part has its row under: a creature's action
 * or trait, a species' or background's trait. Class and subclass features
 * are records of their own.
 */
export function partOwner(key: { prop?: string; monsterName?: string; raceName?: string; backgroundName?: string } | undefined): { prop: string; name: string } | undefined {
  // A subrace is a row of its own; the race in its key only tells it apart.
  if (key?.prop === 'subrace') return undefined;
  if (key?.monsterName) return { prop: 'monster', name: key.monsterName };
  if (key?.raceName) return { prop: 'race', name: key.raceName };
  if (key?.backgroundName) return { prop: 'background', name: key.backgroundName };
  return undefined;
}

/** A converter note as text, with the list it names first, if any. */
export function looseNote(text: string): LooseNote {
  const prop = NOTE_NOUNS.find(([re]) => re.test(text))?.[1];
  return prop ? { text, prop } : { text };
}

/** A row needs a look while it has an issue that a change hasn't touched. */
export const needsLook = (notes: RowNote[] | undefined): boolean => !!notes?.some((n) => n.tone === 'issue' && !n.changed);

/** The record a note names, in its own list first (a creature and a feat can share a name). */
function findRecord(brew: Obj, prop: string, name: string): { prop: string; name: string } | null {
  const list = brew[prop];
  const key = name.toLowerCase();
  if (Array.isArray(list)) {
    const hit = (list as unknown[]).find(
      (r): r is Obj => typeof r === 'object' && r !== null && String((r as Obj).name ?? '').toLowerCase() === key,
    );
    if (hit) return { prop, name: String(hit.name) };
  }
  // A subrace's trait names the species it is merged into: "Elf (Sun)".
  const sub = prop === 'race' && Array.isArray(brew.subrace) ? (brew.subrace as Obj[]).find((s) => !!s?.name && subraceName(String(s.raceName), String(s.name)).toLowerCase() === key) : undefined;
  if (sub) return { prop: 'subrace', name: String(sub.name) };
  const r = recordNamed(brew, name);
  return r ? { prop: r.prop, name: r.name } : null;
}
