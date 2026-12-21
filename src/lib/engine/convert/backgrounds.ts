/**
 * convert/backgrounds.ts — the book's character backgrounds.
 *
 * A port of entities.py's parse_backgrounds (with _skills, _languages,
 * _tools, _md_rows) and hoist_preceding_text. A background starts at the
 * heading above its "Skill Proficiencies:" line. The proficiency lines become
 * structured skill, language and tool proficiencies (and stay as a list in
 * the text); each "Name (dN)" heading becomes a characteristics table; a
 * "Variant …" heading becomes a background of its own that copies its parent.
 * The text before the proficiencies is the background's description (fluff).
 *
 * The dN tables are taken from the PDF when the caller passes the tables read
 * from its pages (`pdfTables`, port unit C3); until then, and for a book
 * without a PDF, they are read from the markdown.
 */
import { entriesFrom } from './book.ts';
import { isHeading, isQuoteOrAttribution, stripMd } from './lines.ts';
import { mdTable } from './table.ts';
import type { Tagger } from './tagger.ts';

type Obj = Record<string, unknown>;

export interface BackgroundJson extends Obj {
  name: string;
  source: string;
  page: number;
}

export interface FluffJson {
  name: string;
  source: string;
  entries: unknown[];
}

/** A dN table read from the PDF: its title, die size, PDF page and rows ([roll, text]). */
export interface PdfDnTable {
  head: string;
  die: number;
  page: number;
  rows: [string, string][];
}

const SKILLS = [
  'acrobatics',
  'animal handling',
  'arcana',
  'athletics',
  'deception',
  'history',
  'insight',
  'intimidation',
  'investigation',
  'medicine',
  'nature',
  'perception',
  'performance',
  'persuasion',
  'religion',
  'sleight of hand',
  'stealth',
  'survival',
];
const LANGS: Record<string, string> = {
  common: 'common',
  dwarvish: 'dwarvish',
  elvish: 'elvish',
  elven: 'elvish',
  giant: 'giant',
  gnomish: 'gnomish',
  goblin: 'goblin',
  halfling: 'halfling',
  orc: 'orc',
  abyssal: 'abyssal',
  celestial: 'celestial',
  draconic: 'draconic',
  'deep speech': 'deep speech',
  infernal: 'infernal',
  primordial: 'primordial',
  sylvan: 'sylvan',
  undercommon: 'undercommon',
};
const NUMW: Record<string, number> = { one: 1, two: 2, three: 3, four: 4 };
const FIELDS = [
  'Skill Proficiencies',
  'Skill Proficiency',
  'Tool Proficiencies',
  'Tool Proficiency',
  'Languages',
  'Equipment',
];
/** The characteristics tables in the order a background prints them. */
const ORDER = ['defining event', 'personality trait', 'ideal', 'bond', 'flaw'];
const TABLE_STYLES = ['col-1 text-center', 'col-11'];

/** A list marker or bullet before a label ("- **• Skill Proficiencies:**"). */
const BULLET = /^(?:[-*+•·]\s*)+/;
const unbullet = (s: string) => stripMd(s).trim().replace(BULLET, '');

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (w: string) => new RegExp(`\\b${esc(w)}\\b`);

/** "Two of the following: Arcana, History" → { choose }, "Insight, Religion" → { insight, religion }. */
export function backgroundSkills(v: string): Obj[] | null {
  const v2 = v.toLowerCase();
  const m =
    /^(.*?)\s+and\s+(one|two) (?:choice )?(?:of|from) the following:?\s*(.*)$/.exec(
      v2,
    );
  if (m) {
    // "Investigation and one choice from the following: Stealth, Insight, or Perception"
    const fixed = SKILLS.filter((w) => m[1].includes(w));
    const opts = SKILLS.filter((w) => m[3].includes(w));
    return [
      {
        ...Object.fromEntries(fixed.map((w) => [w, true])),
        choose: { from: opts, count: NUMW[m[2]] },
      },
    ];
  }
  const head =
    /^(one|two|three|four)(?: of the following| choices? from the following)?:?\s*/.exec(
      v2,
    );
  const found = SKILLS.filter((w) => word(w).test(v2)).sort(
    (a, b) => v2.indexOf(a) - v2.indexOf(b),
  );
  if (head) return [{ choose: { from: found, count: NUMW[head[1]] } }];
  return found.length
    ? [Object.fromEntries(found.map((w) => [w, true]))]
    : null;
}

/** "Two of your choice" → anyStandard; named languages; "Elvish or Giant" → one of them. */
export function backgroundLanguages(v: string): Obj[] | null {
  const v2 = v.toLowerCase();
  const m =
    /^(?:any )?(one|two|three)(?: (?:other )?languages?)? of your choice/.exec(
      v2,
    );
  if (m) return [{ anyStandard: NUMW[m[1]] }];
  const found = Object.keys(LANGS)
    .filter((w) => word(w).test(v2))
    .map((w) => LANGS[w]);
  if (v2.includes(' or ') && found.length >= 2)
    return found.map((f) => ({ [f]: true }));
  return found.length
    ? [Object.fromEntries(found.map((f) => [f, true]))]
    : null;
}

/** Tools: a list of tools, "either A or B" as a choice, "one other set of artisan's tools". */
export function backgroundTools(v: string): Obj[] | null {
  const v2 = v.toLowerCase().replaceAll('’', "'");
  const items = v2
    .replace(/^either\s+/, '')
    .split(/,| or | and /)
    .map((x) => x.replace(/^[ .]+|[ .]+$/g, ''))
    .filter(Boolean)
    .map((x) => x.replace(/s' supplies/g, "'s supplies"));
  if (v2.startsWith('either') || (v2.includes(' or ') && !v2.includes(',')))
    return items.length > 1 ? [{ choose: { from: items } }] : null;
  const out: Obj = {};
  for (const x of items) {
    if (/^one other set of artisan/.test(x)) out.anyArtisansTool = 1;
    else out[x] = true;
  }
  return Object.keys(out).length ? [out] : null;
}

/**
 * dN rows from the markdown: a pipe table, a flattened "1 **A.** text 2 **B.**
 * text" paragraph, or bare sentences (the numbers were lost).
 */
export function mdDnRows(lines: string[], tagger: Tagger): [string, string][] {
  const tbl = lines.filter((l) => l.trim().startsWith('|'));
  if (tbl.length) {
    const rows = mdTable(tbl) ?? [];
    return rows
      .filter((r) => r.length && /^\d+$/.test(r[0].trim()))
      .map((r) => [
        r[0].trim(),
        tagger.convert(r.slice(1).filter(Boolean).join(' ').trim()),
      ]);
  }
  const txt = lines
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('|'))
    .join(' ');
  const parts = txt.split(/(?:(?<=^)|(?<=[.!?)"”] ))(\d+) (?=\S)/);
  if (parts.length >= 3) {
    const rows: [string, string][] = [];
    for (let i = 1; i < parts.length - 1; i += 2)
      rows.push([parts[i], tagger.convert(parts[i + 1].trim())]);
    if (rows.every((r, i) => Number(r[0]) === i + 1)) return rows;
  }
  return txt
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s, i) => [String(i + 1), tagger.convert(s)]);
}

export interface ParseBackgroundsOptions {
  source: string;
  pageOf: (line: number) => number;
  tagger: Tagger;
  /** The dN tables read from the PDF (C3); none: tables come from the markdown. */
  pdfTables?: PdfDnTable[];
  /** Printed page = PDF page + pageOffset, to match PDF tables to the background's pages. */
  pageOffset?: number;
  warn?: string[];
}

export interface ParsedBackgrounds {
  backgrounds: BackgroundJson[];
  fluff: FluffJson[];
  /** Heading line → [end line, name], so the book text can embed the background. */
  spans: Map<number, [number, string]>;
}

/** Backgrounds between lines a and b. */
export function parseBackgrounds(
  L: string[],
  a: number,
  b: number,
  opts: ParseBackgroundsOptions,
): ParsedBackgrounds {
  const { source, tagger } = opts;
  const warn = opts.warn ?? [];
  const pdfTables = opts.pdfTables ?? [];
  const shift = opts.pageOffset ?? 0;
  const ctx = { tagger, source, warn };

  const starts: [number, number][] = [];
  for (let i = a; i < b; i++) {
    if (!/^\**Skill Proficienc/.test(unbullet(L[i]))) continue;
    let j = i - 1;
    while (
      j > a &&
      !(
        isHeading(L[j]) && !/Skill|Feature|Tool|Languages|\(1?d\d+\)/.test(L[j])
      )
    )
      j--;
    starts.push([j, i]);
  }

  const out: BackgroundJson[] = [];
  const fluff: FluffJson[] = [];
  const spans = new Map<number, [number, string]>();
  const used = new Set<PdfDnTable>();
  const lab = FIELDS.join('|');
  const isReq = (l: string) => /^\*Requirements?:/.test(l.trim());

  starts.forEach(([h, sk], k) => {
    const nm = stripMd(L[h]).trim();
    const end = k + 1 < starts.length ? starts[k + 1][0] : b;
    const heads: number[] = [];
    for (let i = sk; i < end; i++) if (isHeading(L[i])) heads.push(i);
    const firstHead = heads.length ? heads[0] : end;
    // the proficiency block: label lines, values may wrap onto the next line
    const flat = L.slice(sk, firstHead)
      .filter((l) => l.trim())
      .map(unbullet)
      .join(' ');
    const fields: Record<string, string> = {};
    for (const fm of flat.matchAll(
      new RegExp(`(${lab})\\s*:\\s*(.*?)(?=(?:${lab})\\s*:|$)`, 'g'),
    ))
      fields[fm[1].replace('Proficiency', 'Proficiencies')] = fm[2].replace(
        /^[ .]+|[ .]+$/g,
        '',
      );
    const bg: BackgroundJson = { name: nm, source, page: opts.pageOf(h) };
    let req: string | undefined;
    for (let x = h + 1; x < sk; x++)
      if (isReq(L[x])) {
        req = stripMd(L[x]).trim();
        break;
      }
    const sp = fields['Skill Proficiencies']
      ? backgroundSkills(fields['Skill Proficiencies'])
      : null;
    if (sp) bg.skillProficiencies = sp;
    const lp = fields.Languages ? backgroundLanguages(fields.Languages) : null;
    if (lp) bg.languageProficiencies = lp;
    const tp = fields['Tool Proficiencies']
      ? backgroundTools(fields['Tool Proficiencies'])
      : null;
    if (tp) bg.toolProficiencies = tp;
    const items = [
      'Skill Proficiencies',
      'Tool Proficiencies',
      'Languages',
      'Equipment',
    ]
      .filter((l) => fields[l])
      .map((l) => ({
        type: 'item',
        name: `${l}:`,
        entry: tagger.convert(fields[l]),
      }));
    const ents: Obj[] = [{ type: 'list', style: 'list-hang-notitle', items }];
    if (req)
      ents.unshift({
        type: 'entries',
        name: 'Requirement',
        entries: [tagger.convert(req.replace(/^Requirements?:\s*/, ''))],
      });

    const pgLo = opts.pageOf(h);
    const pgHi = end > h ? opts.pageOf(end - 1) : opts.pageOf(h);
    let variant: [string, unknown[]] | null = null;
    heads.forEach((hh, hi) => {
      const he = hi + 1 < heads.length ? heads[hi + 1] : end;
      const title = stripMd(L[hh]).trim();
      const body: string[] = [];
      for (let x = hh + 1; x < he; x++)
        if (!isQuoteOrAttribution(L, x)) body.push(L[x]);
      const tm = /^(.*?)\s*\((?:1)?d(\d+)\)$/.exec(title);
      if (tm) {
        const die = Number(tm[2]);
        const key = tm[1].replaceAll('’', "'").toLowerCase();
        const t = pdfTables.find(
          (t) =>
            t.head.replaceAll('’', "'").toLowerCase() === key &&
            t.die === die &&
            pgLo - 1 <= t.page + shift &&
            t.page + shift <= pgHi + 1 &&
            !used.has(t),
        );
        let rows: [string, string][];
        if (t) {
          used.add(t);
          rows = t.rows.map(([r0, r1]) => [r0, tagger.convert(r1)]);
        } else {
          rows = mdDnRows(body, tagger);
          warn.push(
            `${nm}: "${title}" from the markdown (${rows.length} rows)`,
          );
        }
        if (rows.length !== die)
          warn.push(`${nm}: "${title}" has ${rows.length} rows`);
        ents.push({
          type: 'table',
          colLabels: [`d${tm[2]}`, tm[1]],
          colStyles: TABLE_STYLES,
          rows,
        });
        return;
      }
      if (/^variant\b/i.test(title)) {
        variant = [
          title
            .replace(
              new RegExp(`^variant\\s*(?:${esc(nm)})?\\s*:\\s*`, 'i'),
              '',
            )
            .trim(),
          entriesFrom(body, 0, body.length, { ...ctx, name: nm }),
        ];
        return;
      }
      const e: Obj = {
        type: 'entries',
        name: title,
        entries: entriesFrom(body, 0, body.length, { ...ctx, name: nm }),
      };
      if (title.toLowerCase().startsWith('feature'))
        e.data = { isFeature: true };
      ents.push(e);
    });
    const il: string[] = [];
    for (let x = h + 1; x < sk; x++)
      if (!isReq(L[x]) && !isQuoteOrAttribution(L, x)) il.push(L[x]);
    const intro = entriesFrom(il, 0, il.length, { ...ctx, name: nm });

    // Tables whose heading the markdown lost ("Personality Trait (1d8)" flattened into a paragraph):
    // the PDF tables printed on this background's pages that no heading claimed.
    const have = new Set(
      ents
        .filter((e) => e.type === 'table')
        .map((e) => String((e.colLabels as string[])[1]).toLowerCase()),
    );
    for (const t of pdfTables.filter(
      (t) =>
        !used.has(t) &&
        pgLo <= t.page + shift &&
        t.page + shift <= pgHi &&
        !have.has(t.head.toLowerCase()) &&
        ORDER.includes(t.head.toLowerCase()),
    )) {
      if (have.has(t.head.toLowerCase())) continue;
      used.add(t);
      const tb = {
        type: 'table',
        colLabels: [`d${t.die}`, t.head],
        colStyles: TABLE_STYLES,
        rows: t.rows.map(([r0, r1]) => [r0, tagger.convert(r1)]),
      };
      const rank = ORDER.indexOf(t.head.toLowerCase());
      let pos = ents.findIndex(
        (e) =>
          e.type === 'table' &&
          ORDER.includes(String((e.colLabels as string[])[1]).toLowerCase()) &&
          ORDER.indexOf(String((e.colLabels as string[])[1]).toLowerCase()) >
            rank,
      );
      if (pos < 0) pos = ents.length;
      ents.splice(pos, 0, tb);
      have.add(t.head.toLowerCase());
      warn.push(
        `${nm}: "${t.head}" table added from the PDF (no markdown heading)`,
      );
    }
    bg.entries = ents;
    if (intro.length) {
      fluff.push({ name: nm, source, entries: intro });
      bg.hasFluff = true;
    }
    out.push(bg);
    spans.set(h, [end, nm]);
    if (variant) {
      const [vname, vents] = variant as [string, unknown[]];
      const vn = `Variant ${nm} (${vname})`;
      out.push({
        name: vn,
        source,
        page: bg.page,
        _copy: { name: nm, source },
        hasFluff: true,
      });
      fluff.push({ name: vn, source, entries: vents });
    }
  });
  return { backgrounds: out, fluff, spans };
}

/**
 * Paragraphs the markdown put inside an entity that the PDF prints before the
 * entity's own heading (a chapter's opening paragraph after the first
 * background's feature). They are taken out and returned, for the book text to
 * put at the start of the chapter. Positions are compared in the
 * whitespace-collapsed PDF text; the first few characters are skipped (a drop
 * cap prints apart from its word).
 */
export function hoistPrecedingText(
  ents: Obj[],
  pdfText: string,
  log?: string[],
): unknown[] {
  const norm = (s: string) =>
    s
      .replace(/\{@\w+ ([^}|]*)(?:\|[^}]*)?\}/g, '$1')
      .replace(/[’‘]/g, "'")
      .replace(/[“”]/g, '"')
      .replace(/\s+/g, ' ')
      .trim();
  const flat = norm(pdfText.replace(/-\n(?=[a-z])/g, ''));
  const out: unknown[] = [];
  for (const e of ents) {
    const name = String(e.name);
    const m = new RegExp(`(?:^|\\n)${esc(name)}\\n`).exec(pdfText);
    if (!m) continue;
    const p =
      m.index > 60
        ? flat.indexOf(norm(pdfText.slice(0, m.index + 1)).slice(-60)) + 60
        : 0;
    const walk = (lst: unknown[]) => {
      let i = 0;
      while (i < lst.length) {
        const x = lst[i];
        if (typeof x === 'string' && x.length > 80) {
          const q = flat.indexOf(norm(x).slice(5, 60));
          if (q >= 0 && q < p && p - q < 4000) {
            out.push(lst.splice(i, 1)[0]);
            log?.push(
              `${name}: moved out a paragraph the book prints before it: ${norm(x).slice(0, 60)}`,
            );
            continue;
          }
        } else if (x && typeof x === 'object' && !Array.isArray(x)) {
          for (const k of ['entries', 'items']) {
            const v = (x as Obj)[k];
            if (Array.isArray(v)) walk(v);
          }
        }
        i++;
      }
    };
    walk((e.entries as unknown[]) ?? []);
  }
  return out;
}
