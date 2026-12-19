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
import { isBookProp, noteRecord, pickableRecords, recordNamed } from './change.ts';

export interface RowNote {
  text: string;
  /** `issue` to look at; `info` to know. */
  tone: 'issue' | 'info';
  from: 'check' | 'converter' | 'foundry';
  /** A converter note on a record changed since the run started. */
  changed?: boolean;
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
  foundryFailed?: { name: string; reason: string }[];
  /** Records changed by Make changes, as "prop:name". */
  changed?: string[];
}

/**
 * Each record's notes, by `rowKey`, and the notes that name no record of the
 * brew (`loose`), for the run's own list.
 */
export function rowNotes(input: RowNotesInput): { byRow: Map<string, RowNote[]>; loose: string[] } {
  const { brew } = input;
  const changed = new Set((input.changed ?? []).map((k) => k.toLowerCase()));
  const byRow = new Map<string, RowNote[]>();
  const add = (prop: string, name: string, note: RowNote) => {
    const key = rowKey(prop, name);
    byRow.set(key, [...(byRow.get(key) ?? []), note]);
  };
  const converter = (prop: string, name: string, text: string, tone: RowNote['tone']) =>
    add(prop, name, { text, tone, from: 'converter', ...(changed.has(`${prop}:${name}`.toLowerCase()) ? { changed: true } : {}) });
  const loose: string[] = [];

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
        loose.push(
          `A ${NOUNS[n.prop] ?? n.prop} under "${n.name}"${n.page ? ` (page ${n.page})` : ''}: ${n.text}, and no ${NOUNS[n.prop] ?? n.prop} of that name is in the file. Check that it's there.`,
        );
    } else if (found) {
      if (!CHECKED.test(n.text)) converter(found.prop, found.name, n.text, 'issue');
    } else loose.push(`${n.name}: ${n.text}`);
  }

  for (const n of input.converterNotes ?? []) {
    const named = noteRecord(brew, n);
    if (!named) loose.push(n);
    else if (!CHECKED.test(named.rest)) converter(named.record.prop, named.record.name, named.rest, 'issue');
  }

  for (const f of input.foundryFailed ?? []) {
    const r = recordNamed(brew, f.name);
    // Each part of the reason starts with the record's name, which the row already shows.
    const reason = f.reason
      .split('; ')
      .map((part) => (part.startsWith(`${f.name} `) ? part.slice(f.name.length + 1) : part))
      .join('; ');
    if (r) add(r.prop, r.name, { text: `Foundry data failed the checks: ${reason}`, tone: 'issue', from: 'foundry' });
  }
  return { byRow, loose };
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
  const r = recordNamed(brew, name);
  return r ? { prop: r.prop, name: r.name } : null;
}
