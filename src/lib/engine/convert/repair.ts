/**
 * convert/repair.ts — fixes for entities a column or page break cut apart.
 *
 * A port of the Python toolkit's repair.py (repair_monsters, complete_from_pdf).
 * The markdown-level repairs live in 5e-markdown; these work on the parsed
 * entities, where the structure shows what was cut:
 *
 * 1. A list item followed by text that starts in lowercase is one item split
 *    by a break: joined.
 * 2. Doubled numbers: "5 5 ({@damage 2d4})" → "5 ({@damage 2d4})".
 * 3. Hyphenation left by line breaks ("suc-ceed"), joined when the joined word
 *    appears elsewhere in the book and the hyphenated form doesn't.
 * 4. Roll-table rows parsed as entries ("1: Magical Attack") folded into the
 *    entry that rolls them, as a list.
 * 5. A spellcasting header that swallowed its spell list: the list moves out.
 * 6. An entry that stops mid-sentence, completed from the PDF text.
 *
 * And three on the markdown's lines, before any stat block is read, for what
 * an export got wrong around a stat block:
 * - `splitGluedSections`: a section heading glued to the end of the spell
 *   list above it ("*sleep*  Reactions").
 * - `unheadStatFields`: a field line marked as a heading ("#### **AC** 17").
 * - `splitTrailingNames`: a creature's name put at the end of the prose line
 *   above its type line ("… an aquatic creature. Deep Knight").
 */
import { rstrip, strip } from './py.ts';
import type { Monster } from './statblock.ts';
import type { Tagger } from './tagger.ts';

type Log = [who: string, what: string][];

const SECTION_NAMES =
  '(?:Bonus Actions|Reactions|Legendary Actions|Lair Actions|Mythic Actions|Actions)';
const GLUED = new RegExp(`^(.*\\*)\\s+(${SECTION_NAMES})\\s*$`);
const SECTION_HEAD = new RegExp(`^(#+)\\s*\\**${SECTION_NAMES}\\**\\s*$`);

/**
 * A line ending in an italic name and then a stat block section's name
 * ("…, *finger of death*  Reactions") split into the line and that section's
 * heading, at the level of the section heading above it (default ####).
 * Returns the lines and the names split off.
 */
export function splitGluedSections(lines: string[]): {
  lines: string[];
  split: string[];
} {
  const out: string[] = [];
  const split: string[] = [];
  for (const line of lines) {
    const m = line.trimStart().startsWith('#') ? null : GLUED.exec(line);
    if (!m) {
      out.push(line);
      continue;
    }
    let level = '####';
    for (let j = out.length - 1; j >= Math.max(0, out.length - 80); j--) {
      const h = SECTION_HEAD.exec(out[j].trim());
      if (h) {
        level = h[1];
        break;
      }
    }
    out.push(m[1], '', `${level} ${m[2]}`);
    split.push(m[2]);
  }
  return { lines: out, split };
}
/** A stat block's field line an export marked as a heading. */
const HEADED_FIELD =
  /^#+\s*(\*\*(?:AC|Armor Class|HP|Hit Points|Speed|Skills|Senses|Saving Throws|Languages|Challenge|Damage (?:Resistances|Immunities|Vulnerabilities)|Condition Immunities)\*\*\s*\S.*)$/;

/** Field lines marked as headings, made plain lines again. Returns the lines and the ones fixed. */
export function unheadStatFields(lines: string[]): {
  lines: string[];
  fixed: string[];
} {
  const fixed: string[] = [];
  const out = lines.map((line) => {
    const m = HEADED_FIELD.exec(line.trim());
    if (!m) return line;
    fixed.push(m[1].replace(/\*/g, '').slice(0, 40));
    return m[1];
  });
  return { lines: out, fixed };
}

const SIZE_LINE =
  /^[*_]*(?:swarm of )?(?:tiny|small|medium|large|huge|gargantuan)\b[^.]*?[*_]*$/i;
const AC_LINE = /\b(?:Armor Class|AC)\**\s*\d/;
const TRAILING_NAME =
  /^(.*[.!?]["”’)]?)\s+((?:\p{Lu}[\p{L}'’-]+ ){0,3}\p{Lu}[\p{L}'’-]+)\s*$/u;

/** The next `n` non-blank lines from `i`, with their indexes. */
function nextLines(lines: string[], i: number, n: number): [number, string][] {
  const out: [number, string][] = [];
  for (let j = i; j < lines.length && out.length < n; j++)
    if (lines[j].trim()) out.push([j, lines[j].trim()]);
  return out;
}

/**
 * A prose line ending in a name, followed by a type line and an Armor Class
 * line, split into the prose and the name as a heading: at the level of the
 * last heading above that names a stat block, else one below the nearest
 * heading. Returns the lines and the names split off.
 */
export function splitTrailingNames(lines: string[]): {
  lines: string[];
  split: string[];
} {
  const out: string[] = [];
  const split: string[] = [];
  const statName = (j: number) => {
    const next = nextLines(out, j + 1, 1)[0];
    return next != null && SIZE_LINE.test(next[1]);
  };
  for (const [i, line] of lines.entries()) {
    const m = line.trimStart().startsWith('#')
      ? null
      : TRAILING_NAME.exec(line.trim());
    const [type, ...after] = m ? nextLines(lines, i + 1, 4) : [];
    if (
      !m ||
      !type ||
      !SIZE_LINE.test(type[1]) ||
      !after.some(([, l]) => AC_LINE.test(l))
    ) {
      out.push(line);
      continue;
    }
    let level = '';
    for (let j = out.length - 1; j >= Math.max(0, out.length - 400); j--) {
      const h = /^(#+)\s/.exec(out[j].trim());
      if (!h) continue;
      if (statName(j)) {
        level = h[1];
        break;
      }
      level ||= '#'.repeat(Math.min(6, h[1].length + 1));
    }
    out.push(m[1], '', `${level || '####'} ${m[2]}`);
    split.push(m[2]);
  }
  return { lines: out, split };
}
type Json = unknown;

const HYPH = /\b([A-Za-z]{2,})-([a-z]{2,})\b/g;

function wordCounts(corpus: string): Map<string, number> {
  const c = new Map<string, number>();
  for (const w of corpus.match(/[A-Za-z]+(?:-[A-Za-z]+)*/g) ?? [])
    c.set(w.toLowerCase(), (c.get(w.toLowerCase()) ?? 0) + 1);
  return c;
}

function fixStr(
  s: string,
  words: Map<string, number>,
  log: Log,
  who: string,
): string {
  const t = s.replace(/\b(\d+) \1 \(/g, '$1 (');
  if (t !== s) log.push([who, 'doubled number']);
  return t.replace(HYPH, (m, a: string, b: string) => {
    const joined = (a + b).toLowerCase();
    if (
      (words.get(joined) ?? 0) > 0 &&
      (words.get(m.toLowerCase()) ?? 0) <= 1
    ) {
      log.push([who, `hyphenation ${m}`]);
      return a + b;
    }
    return m;
  });
}

type ListItem = string | { entry?: string; [k: string]: Json };
type Obj = Record<string, Json>;
const isObj = (x: Json): x is Obj =>
  !!x && typeof x === 'object' && !Array.isArray(x);
const startsLower = (s: string) => /^[a-z]/.test(s);

function joinContinuations(entries: Json[], log: Log, who: string): Json[] {
  const out: Json[] = [];
  for (const e of entries) {
    const prev = out[out.length - 1];
    if (
      typeof e === 'string' &&
      startsLower(e) &&
      isObj(prev) &&
      prev.type === 'list' &&
      Array.isArray(prev.items) &&
      prev.items.length
    ) {
      const items = prev.items as ListItem[];
      const last = items[items.length - 1];
      if (isObj(last))
        last.entry = `${(last.entry as string) ?? ''} ${e}`.trim();
      else items[items.length - 1] = `${last} ${e}`;
      log.push([who, 'list continuation after list']);
      continue;
    }
    if (isObj(e) && e.type === 'list') {
      const items: ListItem[] = [];
      for (const it of (e.items as ListItem[]) ?? []) {
        if (typeof it === 'string' && startsLower(it) && items.length) {
          const p = items[items.length - 1];
          if (isObj(p)) p.entry = `${(p.entry as string) ?? ''} ${it}`.trim();
          else items[items.length - 1] = `${p} ${it}`;
          log.push([who, 'list continuation inside list']);
          continue;
        }
        items.push(it);
      }
      e.items = items;
    }
    if (isObj(e) && Array.isArray(e.entries))
      e.entries = joinContinuations(e.entries, log, who);
    out.push(e);
  }
  return out;
}

const WALK_KEYS = new Set([
  'entries',
  'entry',
  'items',
  'headerEntries',
  'footerEntries',
  'will',
  'daily',
]);
function walkStrings(x: Json, fn: (s: string) => string): Json {
  if (typeof x === 'string') return fn(x);
  if (Array.isArray(x)) return x.map((y) => walkStrings(y, fn));
  if (isObj(x))
    return Object.fromEntries(
      Object.entries(x).map(([k, v]) => [
        k,
        WALK_KEYS.has(k) ? walkStrings(v, fn) : v,
      ]),
    );
  return x;
}

const SC_INLINE =
  /:\s*((?:at will|\d+\/day(?: each)?)\s*:\s*(?:\{@spell [^}]+\}(?:,\s*)?)+)\s*$/i;

function fixSpellcasting(sc: Obj, log: Log, who: string): void {
  const hs = (sc.headerEntries as string[]) ?? [];
  if (!hs.length) return;
  const m = SC_INLINE.exec(hs[hs.length - 1]);
  if (!m) return;
  hs[hs.length - 1] = `${hs[hs.length - 1].slice(0, m.index)}:`;
  for (const part of m[1].matchAll(
    /(at will|\d+\/day(?: each)?)\s*:\s*((?:\{@spell [^}]+\}(?:,\s*)?)+)/gi,
  )) {
    const key = part[1].toLowerCase();
    const spells = part[2].match(/\{@spell [^}]+\}/g) ?? [];
    if (key === 'at will')
      sc.will = [...spells, ...((sc.will as string[]) ?? [])];
    else {
      const n = /\d+/.exec(key)![0] + (key.includes('each') ? 'e' : '');
      const daily = (sc.daily ??= {}) as Record<string, string[]>;
      daily[n] = [...spells, ...(daily[n] ?? [])];
    }
  }
  log.push([who, 'spell list moved out of the spellcasting header']);
}

const ROW = /^\d+(?:\s*[-–]\s*\d+)?(?::|\.|$)/;

function foldRows(entries: Obj[], log: Log, who: string): Obj[] {
  const out: Obj[] = [];
  for (const e of entries) {
    const name = isObj(e) ? ((e.name as string) ?? '') : '';
    if (
      name &&
      ROW.test(name) &&
      out.length &&
      !ROW.test((out[out.length - 1].name as string) ?? '')
    ) {
      const parent = out[out.length - 1];
      const ents = (parent.entries ??= []) as Json[];
      const last = ents[ents.length - 1];
      if (!(isObj(last) && last.type === 'list'))
        ents.push({ type: 'list', style: 'list-hang-notitle', items: [] });
      const text = ((e.entries as Json[]) ?? [])
        .filter((x): x is string => typeof x === 'string')
        .join(' ');
      ((ents[ents.length - 1] as Obj).items as Json[]).push({
        type: 'item',
        name: /[.!?]$/.test(name) ? name : `${name}.`,
        entry: text,
      });
      log.push([who, `table rows folded into ${parent.name}`]);
      continue;
    }
    out.push(e);
  }
  return out;
}

const SECTIONS = [
  'trait',
  'action',
  'bonus',
  'reaction',
  'legendary',
  'mythic',
];

/** Fixes 1–5 on every monster. Returns [creature, what] for the report. */
export function repairMonsters(monsters: Monster[], corpus: string): Log {
  const words = wordCounts(corpus);
  const log: Log = [];
  for (const m of monsters) {
    const who = m.name as string;
    for (const sec of SECTIONS) {
      if (Array.isArray(m[sec])) m[sec] = foldRows(m[sec] as Obj[], log, who);
      for (const e of (m[sec] as Obj[]) ?? []) {
        if (Array.isArray(e.entries)) {
          e.entries = joinContinuations(e.entries, log, who);
          e.entries = walkStrings(e.entries, (s) => fixStr(s, words, log, who));
        }
      }
    }
    for (const sc of (m.spellcasting as Obj[]) ?? [])
      fixSpellcasting(sc, log, who);
  }
  return log;
}

const ATK: Record<string, string> = {
  mw: 'Melee Weapon Attack:',
  rw: 'Ranged Weapon Attack:',
  'mw,rw': 'Melee or Ranged Weapon Attack:',
  ms: 'Melee Spell Attack:',
  rs: 'Ranged Spell Attack:',
};

/** Tagged text back to the printed wording, so it can be found in the PDF text. */
function plain(s: string): string {
  return s
    .replace(/\{@atk ([^}]*)\}/g, (_m, k: string) => ATK[k] ?? '')
    .replace(/\{@hit (\d+)\}/g, '+$1')
    .split('{@h}')
    .join('Hit: ')
    .replace(/\{@dc (\d+)\}/g, 'DC $1')
    .replace(/\{@\w+ ([^|}]*)(?:\|[^}]*)?\}/g, '$1')
    .replace(/\s+/g, ' ');
}

/**
 * Whether completed text ran into a stat block section's heading ("Actions",
 * "Bonus Actions", "Traits"…). pdf.js reads a heading set in small capitals
 * in odd letter cases ("Bonus acTions"), so the letters are compared without
 * case; a heading word written all in lowercase ("can't take reactions") is
 * prose, as it was for the toolkit.
 */
function namesSection(text: string): boolean {
  for (const m of text.matchAll(/\b(?:actions|reactions|traits)\b/gi))
    if (m[0] !== m[0].toLowerCase()) return true;
  return false;
}

/**
 * An entry that stops mid-sentence ("… range 30/120 ft.,") lost its tail at a
 * break. The cut-off text is found in the PDF text (once only) and the words
 * up to the end of the sentence appended. `pdfText` separates pages with form
 * feeds; with `pdfPages` (name → PDF page) the search is limited to that page
 * ±1, which keeps repeated wording unique. Works on monsters and on any other
 * entity's entries.
 */
export function completeFromPdf(
  entities: Monster[],
  pdfText: string,
  tagger: Tagger,
  pdfPages?: Map<string, number>,
  maxAdd = 160,
): string[] {
  const norm = (t: string) =>
    t.replace(/’/g, "'").replace(/[–−]/g, '-').replace(/\s+/g, ' ');
  const pages = pdfText.split('\f');
  const whole = norm(pdfText);
  const log: string[] = [];
  const names = new Set<string>();
  const flatFor = (name: string) => {
    const pg = pdfPages?.get(name);
    return pg
      ? norm(pages.slice(Math.max(0, pg - 2), pg + 1).join(' '))
      : whole;
  };

  const fix = (lst: Json[], who: string, flat: string) => {
    lst.forEach((e, i) => {
      if (typeof e !== 'string' || /[.!?:)"”]\s*$/.test(e)) return;
      const key = plain(e).slice(-90).trim();
      const p = flat.indexOf(key);
      if (p < 0 || flat.indexOf(key, p + 1) >= 0) {
        log.push(
          `${who}: cut off mid-sentence; ${p < 0 ? 'not found in the PDF text' : 'ambiguous in the PDF text'}: "...${key.slice(-40)}"`,
        );
        return;
      }
      const rest = flat.slice(p + key.length, p + key.length + maxAdd);
      const m = /^(.*?[.!?])(?:\s|$)(?!Hit:|Miss:)/.exec(rest); // an attack runs on through "one target. Hit: ..."
      if (!m) return;
      const add = m[1].trim();
      if (namesSection(add) || names.has(rstrip(add, '.').toLowerCase())) {
        // ran on into the next section, or the next entry's name
        log.push(
          `${who}: cut off mid-sentence; the PDF text runs on into the next section: "...${key.slice(-40)}"`,
        );
        return;
      }
      const conv = tagger.convert(add).replace(/(^|\. )Hit: /g, '$1{@h}');
      lst[i] = `${e.trimEnd()} ${conv}`;
      log.push(
        `${who}: completed "...${e.slice(-30)}" + "${add.trim().slice(0, 80)}"`,
      );
    });
  };

  for (const m of entities) {
    const name = m.name as string;
    if (!SECTIONS.some((k) => k in m)) {
      // any other entity (item, spell, background): every "entries" list
      const flat = flatFor(name);
      const walk = (x: Json) => {
        if (isObj(x)) {
          if (Array.isArray(x.entries)) fix(x.entries, name, flat);
          for (const [k, v] of Object.entries(x)) {
            if (k !== 'entries' || !Array.isArray(v)) walk(v);
            else v.forEach(walk);
          }
        } else if (Array.isArray(x)) x.forEach(walk);
      };
      walk(m);
      continue;
    }
    const flat = flatFor(name);
    names.clear();
    for (const k of [...SECTIONS, 'spellcasting'])
      for (const e of (m[k] as Obj[]) ?? [])
        names.add(
          strip(String(e.name ?? '').split(' (')[0], ' .').toLowerCase(),
        );
    for (const k of SECTIONS)
      for (const ent of (m[k] as Obj[]) ?? [])
        fix(
          (ent.entries as Json[]) ?? [],
          `${name}/${ent.name ?? 'None'}`,
          flat,
        );
  }
  return log;
}
