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
 *
 * The creator can say a note is fine as it is (`settled`, by `noteKey`): it
 * stays listed, and no longer needs a look.
 */
import type { Obj } from '../../util.ts';
import type { RecordNote } from '../convert/report.ts';
import { subraceName } from '../json-renderer/race/resolve.ts';
import { findPassage } from './book-passage.ts';
import { isBookProp, noteRecord, pickableRecords, recordNamed } from './change.ts';
import type { BuildFailure } from './types.ts';

export interface RowNote {
  text: string;
  /** `issue` to look at; `info` to know. */
  tone: 'issue' | 'info';
  from: 'check' | 'converter' | 'foundry';
  /** A converter note on a record changed since the run started. */
  changed?: boolean;
  /** The creator said it's fine as it is. */
  settled?: true;
}

/** A note that names no record of the brew, with the list it is about when it says. */
export interface LooseNote {
  text: string;
  prop?: string;
  /** `issue`: something is wrong or missing, not only worth knowing. */
  tone?: 'issue';
  /** The creator said it's fine as it is. */
  settled?: true;
}

/** What a settled note is kept by: its list, its record ('' for a note about none) and its words, so a new problem shows again. */
export const noteKey = (prop: string | undefined, name: string, text: string): string => `${prop ?? ''}\0${name.toLowerCase()}\0${text}`;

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

/** The page's label for a kind, in capitals in front of a name ("SPELL Corpselight"). Only these words: "EMP Grenade" is a name. */
const LABEL = /^(SPELL|ITEM|FEAT|RUNE|INVOCATION|INFUSION|MANEUVER|METAMAGIC|CREATURE|MONSTER|BACKGROUND|SPECIES|RACE|SUBCLASS|CLASS|FEATURE|TABLE) (?=.*[a-z])/;
const labelOf = (name: string): string => LABEL.exec(name)?.[1] ?? '';
/** A name printed twice over with nothing between, as a PDF's outlined headings read: "PilferPilfer", and the tag after it: "NBNB". "Lom Lom Dagger" is a name. */
const TWICE = /^([\p{L}\p{N}].{2,}?(?<=[\p{L}\p{N}]))\1/u;
const TAG_TWICE = /([A-Z]{2,})\1$/;
const PLACEHOLDER = /^(unnamed|untitled)\b/i;

/** What is wrong with a list's names, by name: what a reader of the book would see at once. */
export function nameChecks(prop: string, names: string[]): Map<string, string[]> {
  const bare = (n: string): string => n.replace(LABEL, '');
  const clean = (n: string): string => bare(n).replace(TWICE, '$1').replace(TAG_TWICE, '$1').toLowerCase();
  const same = new Map<string, string[]>();
  for (const n of names) same.set(clean(n), [...(same.get(clean(n)) ?? []), n]);

  const out = new Map<string, string[]>();
  for (const n of names) {
    const found: string[] = [];
    if (PLACEHOLDER.test(n)) found.push("its name is a placeholder: the book's own name for it wasn't found");
    if (labelOf(n)) found.push(`“${labelOf(n)}” in its name is probably the page's label, not part of the name`);
    if (TWICE.test(bare(n))) found.push('its name is written twice over');
    const other = clean(n) === n.toLowerCase() ? undefined : same.get(clean(n))!.find((x) => x !== n);
    if (other) found.push(`probably the same ${NOUNS[prop] ?? 'record'} as “${other}”`);
    if (found.length) out.set(n, found);
  }
  return out;
}

const wordsOf = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * The record a name that ran on is about: "RUNIC CONSTRUCT CR: - Medium or
 * larger construct" is the Runic Construct. Two words or more, as one alone
 * names too much (Fire, for Fire Elemental); the longest wins.
 */
function runOnRecord(brew: Obj, name: string, prop?: string): { prop: string; name: string } | null {
  const words = wordsOf(name);
  let best: { prop: string; name: string } | null = null;
  let length = 1;
  for (const g of pickableRecords(brew)) {
    if (isBookProp(g.prop) || g.prop.endsWith('Fluff') || (prop && g.prop !== prop)) continue;
    for (const r of g.records) {
      const own = wordsOf(r.name);
      if (own.length > length && own.length < words.length && own.every((w, i) => w === words[i])) {
        best = { prop: g.prop, name: r.name };
        length = own.length;
      }
    }
  }
  return best;
}

/** The record a failed one probably is in the file all the same, made by another request. */
export const madeAnyway = (brew: Obj, f: BuildFailure): { prop: string; name: string } | null => (f.name ? runOnRecord(brew, f.name) : null);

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
  /** Sections and records that failed: one whose record is in the file all the same goes on its row (`madeAnyway`). */
  failed?: BuildFailure[];
  /** Records changed by Make changes, as "prop:name". */
  changed?: string[];
  /** The notes the creator said are fine, by `noteKey`. */
  settled?: string[];
}

/**
 * Each record's notes, by `rowKey`, and the notes that name no record of the
 * brew (`loose`), for the run's own list.
 */
export function rowNotes(input: RowNotesInput): { byRow: Map<string, RowNote[]>; loose: LooseNote[] } {
  const { brew } = input;
  const changed = new Set((input.changed ?? []).map((k) => k.toLowerCase()));
  const settled = new Set(input.settled ?? []);
  const byRow = new Map<string, RowNote[]>();
  const add = (prop: string, name: string, note: RowNote) => {
    const key = rowKey(prop, name);
    byRow.set(key, [...(byRow.get(key) ?? []), settled.has(noteKey(prop, name, note.text)) ? { ...note, settled: true } : note]);
  };
  const converter = (prop: string, name: string, text: string, tone: RowNote['tone']) =>
    add(prop, name, { text, tone, from: 'converter', ...(changed.has(`${prop}:${name}`.toLowerCase()) ? { changed: true } : {}) });
  const loose: LooseNote[] = [];

  for (const g of pickableRecords(brew)) {
    if (isBookProp(g.prop)) continue;
    const list = brew[g.prop] as Obj[];
    const names = g.prop.endsWith('Fluff') ? null : nameChecks(g.prop, g.records.map((r) => r.name));
    for (const r of g.records)
      for (const text of [...(names?.get(r.name) ?? []), ...recordChecks(g.prop, list[r.index])])
        add(g.prop, r.name, { text, tone: 'issue', from: 'check' });
  }

  for (const f of input.failed ?? []) {
    const r = madeAnyway(brew, f);
    if (r) add(r.prop, r.name, { text: `“${f.name}” couldn't be read, and this is probably it. Check that nothing is missing.`, tone: 'issue', from: 'converter' });
  }

  for (const n of input.recordNotes ?? []) {
    const found = findRecord(brew, n.prop, n.name);
    if (n.tone === 'info') {
      // The converter didn't read it: a request made it, or nothing did.
      if (found) converter(found.prop, found.name, `${n.text}, so your agent made it`, 'info');
      // The heading above may be a section's, not the record's own: say where, not what it's called.
      else
        loose.push({
          text: `${n.page ? `Page ${n.page}, under` : 'Under'} "${n.name}": this looks like a ${NOUNS[n.prop] ?? n.prop}, but ${n.text}, and the file has none of that name. Check that it's in the file under its own name.`,
          prop: n.prop,
          tone: 'issue',
        });
    } else if (found) {
      if (!CHECKED.test(n.text)) converter(found.prop, found.name, n.text, 'issue');
    } else {
      const ranOn = runOnRecord(brew, n.name, n.prop);
      if (!ranOn) loose.push({ text: `${n.name}: ${n.text}`, prop: n.prop, tone: 'issue' });
      else if (!CHECKED.test(n.text)) converter(ranOn.prop, ranOn.name, `${n.name}: ${n.text}`, 'issue');
    }
  }

  for (const n of input.converterNotes ?? []) {
    const named = noteRecord(brew, n);
    if (!named) {
      // Left out when the run started; a request may have put it in the book since.
      const quote = LEFT_OUT.exec(n)?.[3];
      const field = UNREAD_VALUE.exec(n)?.[1];
      if (field) {
        // The run didn't keep whose value it was: only a spell that says "Special" can be wrong by it.
        const special = spellsSaying(brew, field);
        if (special.length) loose.push({ ...looseNote(n), text: `${looseNote(n).text} It may be one of these: ${special.join(', ')}.` });
      } else if (!quote || !findPassage(brew, { headings: [], quote })) loose.push(looseNote(n));
    }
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
  return { byRow, loose: [...new Map(loose.map((n) => [n.text, n])).values()] };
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

/** Text before the first chapter or between two: its size, its pages, its first words. */
const LEFT_OUT = /^(\d+) words on (pages? [\d-]+) are in no chapter and left out of the book text \("(.*?)\s*…"\)/;

/** A spell's value the converter couldn't read, from runs that didn't say whose. */
const UNREAD_VALUE = /^(range|duration) "(.*)"$/;

/** The spells whose range or duration is "Special". */
function spellsSaying(brew: Obj, field: string): string[] {
  const spells = Array.isArray(brew.spell) ? (brew.spell as Obj[]) : [];
  return spells
    .filter((s) => [s?.[field]].flat().some((v) => (v as Obj | undefined)?.type === 'special'))
    .map((s) => String(s.name));
}

/** The converter's own log lines that a reader can't act on, in words, each with its list. */
const PLAIN: [RegExp, (m: RegExpExecArray) => LooseNote][] = [
  [LEFT_OUT, (m) => ({ text: `${m[1]} words on ${m[2]} are under no chapter, so the book text leaves them out. They start: “${m[3]} …”`, prop: 'book', tone: 'issue' })],
  [
    UNREAD_VALUE,
    (m) => ({ text: `A spell's ${m[1]}, “${m[2]}”, wasn't understood, so that spell may say “Special” instead.`, prop: 'spell' }),
  ],
  [
    /^the spell after (.+) has no heading, so it is left as book text$/,
    (m) => ({ text: `The spell after “${m[1]}” has no heading in your text, so its name is missing. Check that it's in the file under its own name.`, prop: 'spell', tone: 'issue' }),
  ],
  [
    /^roll table (.+) \(d(\d+), p(\d+)\): no place found$/,
    (m) => ({ text: `The roll table “${m[1]}” (d${m[2]}, page ${m[3]}) isn't in the book text: it's on the PDF's page, but its place in your text wasn't found.`, prop: 'table', tone: 'issue' }),
  ],
];

/** A converter note as text, with the list it names first, if any. */
export function looseNote(text: string): LooseNote {
  for (const [re, say] of PLAIN) {
    const m = re.exec(text);
    if (m) return say(m);
  }
  const prop = NOTE_NOUNS.find(([re]) => re.test(text))?.[1];
  return prop ? { text, prop } : { text };
}

/** A row needs a look while it has an issue that a change hasn't touched and the creator hasn't settled. */
export const needsLook = (notes: RowNote[] | undefined): boolean => !!notes?.some((n) => n.tone === 'issue' && !n.changed && !n.settled);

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
