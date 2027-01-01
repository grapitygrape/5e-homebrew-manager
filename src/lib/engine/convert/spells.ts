/**
 * convert/spells.ts — spells from book markdown.
 *
 * A port of entities.py parse_spells. A spell is a heading followed (within
 * three lines) by its level line:
 *   *5th-level evocation*, *5th level blighted conjuration (ritual)*, *evocation cantrip*
 * then the labelled fields (**Casting Time:**, **Range:**, **Components:**,
 * **Duration:**), the description, *At Higher Levels.*, and the class list
 * (**Available for:** / Classes / Spell List). Any other short "Label:"
 * paragraph becomes a named entry ("Researching the Spell:").
 *
 * The importer metadata (savingThrow, damageInflict, areaTags, …) is read
 * from the text, since Foundry importers build activities from it.
 */
import {
  headingName,
  isHeading,
  isQuoteOrAttribution,
  pdfNameFinder,
  stripMd,
} from './lines.ts';
import { mdTable, tableEntry } from './table.ts';
import type { Edition } from './refs.ts';
import type { RecordNote } from './report.ts';
import type { Tagger } from './tagger.ts';

export const SCHOOLS: Record<string, string> = {
  abjuration: 'A',
  conjuration: 'C',
  divination: 'D',
  enchantment: 'E',
  evocation: 'V',
  illusion: 'I',
  necromancy: 'N',
  transmutation: 'T',
  psionic: 'P',
};
const SCHOOL = Object.keys(SCHOOLS).join('|');
// Some 2014-style books print the classes after it: "*2nd-level transmutation (Bard, Druid)*".
const LEVEL_RE = new RegExp(
  `^\\*(\\d)(?:st|nd|rd|th)[- ]level ((?:[a-z]+ )*?)(${SCHOOL})( \\(ritual\\))?(?:\\s*\\(([^)]*)\\))?\\*\\s*$|^\\*(${SCHOOL}) cantrip(?:\\s*\\(([^)]*)\\))?\\*\\s*$`,
  'i',
);
const classList = (s = ''): string[] =>
  s
    .split(/,| and /)
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
/** The 2024 level line: "*Level 3 Abjuration (Bard, Cleric)*", "*Evocation Cantrip (Wizard)*". */
const LEVEL_2024_RE = new RegExp(
  `^\\*(?:Level (\\d) (${SCHOOL})|(${SCHOOL}) Cantrip)\\s*(?:\\(([^)]*)\\))?\\*\\s*$`,
  'i',
);

/** A spell's level line: its level, subschool, school, ritual tag and the classes when it lists them. */
function readLevelLine(s: string): {
  level: number;
  sub: string;
  school: string;
  ritual?: string;
  classes: string[];
} | null {
  // marker can close the italics before the class list: "*Evocation cantrip* (Bard, Wizard)".
  s = s.replace(/\*\s*(\([^)]*\))\s*$/, ' $1*');
  const m = LEVEL_RE.exec(s);
  if (m)
    return m[1]
      ? {
          level: Number(m[1]),
          sub: m[2].trim(),
          school: m[3].toLowerCase(),
          ritual: m[4],
          classes: classList(m[5]),
        }
      : {
          level: 0,
          sub: '',
          school: m[6].toLowerCase(),
          classes: classList(m[7]),
        };
  const n = LEVEL_2024_RE.exec(s);
  if (!n) return null;
  return {
    level: n[1] ? Number(n[1]) : 0,
    sub: '',
    school: (n[2] ?? n[3]).toLowerCase(),
    classes: classList(n[4]),
  };
}
export const SPELL_CLASSES = [
  'artificer',
  'bard',
  'cleric',
  'druid',
  'paladin',
  'ranger',
  'sorcerer',
  'warlock',
  'wizard',
];
const ABILITIES = [
  'strength',
  'dexterity',
  'constitution',
  'intelligence',
  'wisdom',
  'charisma',
];
const DAMAGE = [
  'acid',
  'bludgeoning',
  'cold',
  'fire',
  'force',
  'lightning',
  'necrotic',
  'piercing',
  'poison',
  'psychic',
  'radiant',
  'slashing',
  'thunder',
];
const CONDITIONS = [
  'blinded',
  'charmed',
  'deafened',
  'exhaustion',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'unconscious',
];

/** A spell's labelled field; the colon inside the bold or after it ("**Range**: 120 feet"). */
const FIELD_LINE =
  /^\*\*(Casting Time|Range|Components|Duration)(?::\*\*|\*\*\s*:)\s*(.*)$/;
/** A bold label: a spell field, or its class list ("**Classes:** Bard"). */
const LABEL_START = /^\*\*[A-Z][\w ]*(?::\*\*|\*\*\s*:)/;

/** A site spell (the fields this converter writes). */
export interface SpellJson {
  name: string;
  source: string;
  page: number;
  level: number;
  school: string;
  subschools?: string[];
  time: { number: number; unit: string }[];
  range: Record<string, unknown>;
  components: Record<string, unknown>;
  duration: Record<string, unknown>[];
  entries: unknown[];
  entriesHigherLevel?: unknown[];
  meta?: { ritual: true };
  classes?: { fromClassList: { name: string; source: string }[] };
  savingThrow?: string[];
  spellAttack?: string[];
  damageInflict?: string[];
  conditionInflict?: string[];
  abilityCheck?: string[];
  areaTags?: string[];
}

export function spellTime(ct: string): SpellJson['time'] {
  const m = /(\d+)\s+(bonus action|action|reaction|minute|hour)s?/.exec(ct);
  return m
    ? [{ number: Number(m[1]), unit: m[2] === 'bonus action' ? 'bonus' : m[2] }]
    : [{ number: 1, unit: 'action' }];
}

export function spellRange(rg: string, warn: string[]): SpellJson['range'] {
  const r = rg
    .toLowerCase()
    .trim()
    .replace(/^[ .]+|[ .]+$/g, '');
  if (r === 'touch' || r === 'self')
    return { type: 'point', distance: { type: r } };
  let m =
    /^self \((\d+)[- ](?:foot|feet)[- ](radius|cone|line|cube|sphere|emanation)/.exec(
      r,
    );
  if (m)
    return { type: m[2], distance: { type: 'feet', amount: Number(m[1]) } };
  m = /^(\d+)\s*(feet|foot|miles?)/.exec(r);
  if (m)
    return {
      type: 'point',
      distance: {
        type: m[2].startsWith('mile') ? 'miles' : 'feet',
        amount: Number(m[1]),
      },
    };
  if (r === 'sight' || r === 'unlimited')
    return { type: 'point', distance: { type: r } };
  if (r === 'special') return { type: 'special' };
  warn.push(`range ${JSON.stringify(rg)}`);
  return { type: 'special' };
}

export function spellComponents(
  csIn: string,
  warn: string[],
): SpellJson['components'] {
  let cs = csIn;
  const comp: Record<string, unknown> = {};
  if (/\(.*\)/.test(cs) && !/\bM\b/.test(cs)) {
    warn.push(
      `components ${JSON.stringify(cs)}: material text without "M" (source misprint), M added`,
    );
    cs = cs.replace(/\s*\(/, ', M (');
  }
  for (const c of cs.replace(/\(.*\)/g, '').matchAll(/\b([VSM])\b/g))
    comp[c[1].toLowerCase()] = true;
  const mm = /M \((.*)\)\s*$/.exec(cs);
  if (mm) {
    const text = mm[1].trim();
    const m: Record<string, unknown> = { text };
    // Every priced component counts ("500 gp worth of fluids and a geode worth 5,000 gp"); "250 gold" is gp too.
    const costs = [
      ...text.matchAll(/([\d,]+)\s*(?:gp\b|gold\b(?: pieces?)?)/g),
    ].map((x) => Number(x[1].replace(/,/g, '')));
    if (costs.length) m.cost = costs.reduce((a, b) => a + b, 0) * 100;
    if (text.toLowerCase().includes('consume')) m.consume = true;
    comp.m = Object.keys(m).length > 1 ? m : text;
  }
  return comp;
}

export function spellDuration(
  du: string,
  warn: string[],
): SpellJson['duration'] {
  const d = du.replace(/^[ .]+|[ .]+$/g, '');
  let m = /^(Concentration, )?up to (\d+) (minute|hour|round|day)s?/i.exec(d);
  if (m) {
    const type = m[3].toLowerCase();
    const amount = Number(m[2]);
    return [
      m[1]
        ? { type: 'timed', duration: { type, amount }, concentration: true }
        : { type: 'timed', duration: { type, amount, upTo: true } },
    ];
  }
  if (d.toLowerCase().startsWith('instant')) return [{ type: 'instant' }];
  if (d.toLowerCase().includes('dispelled'))
    return [
      {
        type: 'permanent',
        ends: [
          'dispel',
          ...(d.toLowerCase().includes('trigger') ? ['trigger'] : []),
        ],
      },
    ];
  m = /^(\d+) (minute|hour|round|day)s?/i.exec(d);
  if (m)
    return [
      {
        type: 'timed',
        duration: { type: m[2].toLowerCase(), amount: Number(m[1]) },
      },
    ];
  warn.push(`duration ${JSON.stringify(du)}`);
  return [{ type: 'special' }];
}

/** The entries as Python's json.dumps writes them (", " and ": " separators): the text the tag tests read. */
function pyJson(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(pyJson).join(', ')}]`;
  if (x && typeof x === 'object')
    return `{${Object.entries(x)
      .map(([k, v]) => `${JSON.stringify(k)}: ${pyJson(v)}`)
      .join(', ')}}`;
  return JSON.stringify(x) ?? 'null';
}

/**
 * The importer metadata, read from the text: savingThrow, spellAttack,
 * damageInflict, conditionInflict, abilityCheck, areaTags. Without
 * savingThrow an importer makes a save spell a bare damage roll.
 */
export function spellTags(sp: SpellJson): void {
  let t = pyJson([...sp.entries, ...(sp.entriesHigherLevel ?? [])]);
  t = t.replace(/\{@\w+ ([^|}]*)(?:\|[^}]*)?\}/g, '$1');
  const has = (rx: string) => new RegExp(rx, 'i').test(t);
  const sv = ABILITIES.filter((a) => has(`${a} saving throw`));
  if (sv.length) sp.savingThrow = sv;
  const sa = [
    ...(/ranged spell attack/i.test(t) ? ['R'] : []),
    ...(/melee spell attack/i.test(t) ? ['M'] : []),
  ];
  if (sa.length) sp.spellAttack = sa;
  // "immune to necrotic damage" deals none
  const tDmg = t.replace(
    /(?:immun\w*|resistan\w*|vulnerab\w*) to [^.]*?damage/gi,
    ' ',
  );
  const di = DAMAGE.filter((d) =>
    new RegExp(
      `\\b${d}\\b damage|\\bdamage type to [^.]*\\b${d}\\b|\\b\\d+d\\d+ ${d}\\b`,
      'i',
    ).test(tDmg),
  );
  if (di.length) sp.damageInflict = di;
  const ci = CONDITIONS.filter(
    (c) => has(`\\b${c}\\b`) && !has(`immun\\w* to (?:the )?${c}`),
  );
  if (ci.length) sp.conditionInflict = ci;
  const ac = ABILITIES.filter((a) =>
    has(`${a} \\((?:[A-Z][a-z]+)\\) check|${a} check`),
  );
  if (ac.length) sp.abilityCheck = ac;
  const area: string[] = [];
  for (const [word, tag] of [
    ['sphere', 'S'],
    ['cone', 'N'],
    ['line', 'L'],
    ['cube', 'C'],
    ['cylinder', 'Y'],
    ['radius', 'R'],
    ['emanation', 'R'],
  ]) {
    if (
      new RegExp(`\\d+-foot[- ](?:radius )?${word}`).test(t) ||
      (word === 'radius' && /\d+-foot radius/.test(t))
    )
      area.push(tag);
  }
  if (/each creature|every creature|creatures within/i.test(t) && !area.length)
    area.push('MT');
  if (area.length) sp.areaTags = [...new Set(area)].sort();
}

export interface ParseSpellsOptions {
  source: string;
  /** A 2024 book ('one') links its class lists to the 2024 classes. */
  edition?: Edition;
  /** The printed page of a line. */
  pageOf: (line: number) => number;
  tagger: Tagger;
  /** Spell name → class list, overriding the book's. */
  classOverride?: Record<string, string[]>;
  /** The PDF's text, for a class list marker dropped. */
  pdfText?: string;
  /** Collects each spell's printed classes that aren't official, by spell name: a build lists the ones its book defines. */
  otherClasses?: Map<string, string[]>;
  /** Problems for the report. */
  warn?: string[];
  /** Those of `warn` about one spell, said on that spell: each with the warning it stands for. */
  notes?: { warning: string; note: RecordNote }[];
}

/** The book a class's spell list links to: the artificer has its own. */
function classSource(cls: string, edition: Edition = 'classic'): string {
  if (cls === 'artificer') return edition === 'one' ? 'EFA' : 'TCE';
  return edition === 'one' ? 'XPHB' : 'PHB';
}

export interface ParsedSpells {
  spells: SpellJson[];
  /** Heading line → [end line, spell name], so the book text can embed the spell instead of repeating it. */
  spans: Map<number, [number, string]>;
}

/** A spell's name from the PDF's text, by its level line at `k` (`pdfNameFinder`). */
function pdfNames(L: string[], pdfText?: string): (k: number, b: number) => string | null {
  const find = pdfNameFinder(pdfText);
  return (k, b) => {
    // The spell's first line of text after its fields, as the PDF starts it.
    for (let i = k + 1; i < Math.min(k + 16, b); i++) {
      const t = L[i].trim();
      if (t && !FIELD_LINE.test(t) && !LABEL_START.test(t) && !readLevelLine(t)) return find(L[k], t);
    }
    return null;
  };
}

/** Spells between lines a and b. */
export function parseSpells(
  L: string[],
  a: number,
  b: number,
  opts: ParseSpellsOptions,
): ParsedSpells {
  const { tagger, source } = opts;
  const warn = opts.warn ?? [];
  const spells: SpellJson[] = [];
  const spans = new Map<number, [number, string]>();
  // A spell's own lines an export marked as headings ("## **Classes:** Inventor") don't start a spell.
  const unhead = (s: string): string => s.trim().replace(/^#+\s*/, '');
  const ownLine = (s: string): boolean =>
    isHeading(s) &&
    (LABEL_START.test(unhead(s)) || readLevelLine(unhead(s)) != null);
  const isHead = (s: string): boolean => isHeading(s) && !ownLine(s);
  /** A spell named by a heading at `i`, read from its level line: a level line right after the heading. */
  const levelLineAfter = (
    i: number,
  ): [number, ReturnType<typeof readLevelLine>] | null => {
    if (virtual.has(i)) return [i, readLevelLine(unhead(L[i]))];
    for (let k = i + 1; k < Math.min(i + 4, b); k++)
      if (L[k].trim()) return [k, readLevelLine(unhead(L[k]))];
    return null;
  };
  /** Level lines with no heading of their own, by line: the name the PDF's text gives them. */
  const virtual = new Map<number, string>();

  // A chapter heading printed across the top of a page comes after the page's first spells in reading order, so
  // marker sets it below them: a run of spells right above the section's heading belongs to the section.
  let start = a;
  for (;;) {
    let h = start - 1;
    while (h >= 0 && !isHeading(L[h])) h--;
    if (h < 0 || !isHead(L[h]) || !levelLineAfter(h)?.[1]) break;
    start = h;
  }
  const heads: number[] = [];
  for (let i = start; i < b; i++) if (isHead(L[i])) heads.push(i);
  // The section's own heading ("# Spell Descriptions") right above a spell whose heading marker lost is no
  // spell's name. Only when it is shallower than the level most spells are named at, as a section found by
  // its spells (no config) can start at the first spell itself; and away from the section's start only when
  // the PDF's text names that spell otherwise.
  const depth = (i: number) =>
    virtual.has(i) ? named : L[i].trim().match(/^#+/)![0].length;
  const counts = new Map<number, number>();
  for (const i of heads)
    if (levelLineAfter(i)?.[1])
      counts.set(depth(i), (counts.get(depth(i)) ?? 0) + 1);
  const named = [...counts].sort((x, y) => y[1] - x[1])[0]?.[0] ?? 0;
  const nameOf = (i: number): string =>
    virtual.get(i) ?? headingName(stripMd(L[i]));
  const fromPdf = pdfNames(L, opts.pdfText);
  const skipped = new Set<number>();
  const claimed = new Set<number>();
  for (const i of heads) {
    const lv = levelLineAfter(i);
    if (!lv?.[1]) continue;
    if (depth(i) < named) {
      const other = fromPdf(lv[0], b);
      if (i === a || (other && other.toLowerCase() !== nameOf(i).toLowerCase())) {
        skipped.add(i);
        continue;
      }
    }
    claimed.add(lv[0]);
  }
  // A level line no heading claims is a spell whose heading marker lost: the PDF's text names it, when it can.
  for (let k = start; k < b; k++) {
    if (claimed.has(k) || !readLevelLine(unhead(L[k]))) continue;
    const name = fromPdf(k, b);
    if (name) virtual.set(k, name);
  }
  heads.push(...virtual.keys());
  heads.sort((x, y) => x - y);

  heads.forEach((i, hi) => {
    if (skipped.has(i)) return;
    const found = levelLineAfter(i);
    const j = found ? found[0] : null;
    const m = found ? found[1] : null;
    if (!m || j == null) return;
    const name = nameOf(i);
    const { level, sub, school, ritual } = m;
    const say = (warning: string, text: string): void => {
      warn.push(warning);
      opts.notes?.push({
        warning,
        note: { prop: 'spell', name, text, tone: 'issue', page: opts.pageOf(i) },
      });
    };
    // A value the readers don't know: the spell says "Special" for it.
    const unread = (read: (own: string[]) => unknown, field: string, value = ''): unknown => {
      const own: string[] = [];
      const out = read(own);
      for (const w of own)
        say(
          `${name}: ${w}`,
          `its ${field}, “${value.trim()}”, wasn't understood, so it says “Special” instead`,
        );
      return out;
    };
    // A second level line before the next heading is the next spell, its heading lost: it isn't this spell's text.
    const next = hi + 1 < heads.length ? heads[hi + 1] : b;
    let end = next;
    for (let k = j + 1; k < next; k++)
      if (readLevelLine(unhead(L[k]))) {
        end = k;
        // About the next spell, not this one: worded so it isn't put on this spell's record.
        say(
          `the spell after ${name} has no heading, so it is left as book text`,
          "the spell after this one has no heading in your text, so its name is missing: check that it's in the file under its own name",
        );
        break;
      }

    // Values broken across lines (an unbalanced parenthesis) are joined.
    const raw = L.slice(j + 1, end).map((s) =>
      ownLine(s) ? unhead(s) : s.trim(),
    );
    const lines: string[] = [];
    raw.forEach((s, k) => {
      if (!s || isQuoteOrAttribution(raw, k)) return;
      const last = lines[lines.length - 1];
      if (
        last !== undefined &&
        (last.match(/\(/g)?.length ?? 0) > (last.match(/\)/g)?.length ?? 0)
      )
        lines[lines.length - 1] = `${last} ${s}`;
      else lines.push(s);
    });
    // Fields run together on one line ("... damage **Range:** Self") are split.
    for (let k = lines.length - 1; k >= 0; k--) {
      const parts = lines[k].split(
        /\s+(?=\*\*(?:Casting Time|Range|Components|Duration)(?::\*\*|\*\*\s*:))/,
      );
      if (parts.length > 1 && LABEL_START.test(parts[0]))
        lines.splice(k, 1, ...parts);
    }

    const fields: Record<string, string> = {};
    const body: string[] = [];
    const higher: string[] = [];
    let classes: string[] = m.classes;
    const extra: unknown[] = [];
    for (const s of lines) {
      const fm = FIELD_LINE.exec(s);
      if (fm) {
        fields[fm[1]] = fm[2].trim();
        continue;
      }
      const hm = /^\**At Higher Levels\.\**\s*(.*)$/.exec(s);
      if (hm) {
        higher.push(hm[1]);
        continue;
      }
      const cm =
        /^\**(?:Available for|Classes|Spell Lists?)\**\s*:\**\s*(.*)$/i.exec(s);
      if (cm) {
        classes = cm[1]
          .split(/,| and /)
          .map((c) => c.trim().toLowerCase())
          .filter(Boolean);
        continue;
      }
      const lm = /^\**([A-Z][A-Za-z ]{3,40}?)\**\s*:\s*\**\s*(.+)$/.exec(s);
      if (
        lm &&
        !/[.!?]/.test(lm[1]) &&
        lm[1] !== 'Note' &&
        lm[1].split(/\s+/).length <= 5
      ) {
        extra.push({
          type: 'entries',
          name: lm[1].trim(),
          entries: [tagger.convert(lm[2])],
        });
        continue;
      }
      body.push(s);
    }

    const entries: unknown[] = [];
    let list: string[] = [];
    const table: string[] = [];
    const flushTable = () => {
      if (!table.length) return;
      entries.push(tableEntry(mdTable(table), tagger, undefined, warn));
      table.length = 0;
    };
    for (const s of body) {
      if (s.startsWith('|')) {
        table.push(s);
        continue;
      }
      flushTable();
      if (s.startsWith('- ')) {
        list.push(tagger.convert(s.slice(2)));
        continue;
      }
      if (list.length) {
        entries.push({ type: 'list', items: list });
        list = [];
      }
      const em = /^\*([^*]+)\.\*\s*(.*)$/.exec(s);
      entries.push(
        em
          ? { type: 'entries', name: em[1], entries: [tagger.convert(em[2])] }
          : tagger.convert(s),
      );
    }
    flushTable();
    if (list.length) entries.push({ type: 'list', items: list });

    const sp: SpellJson = {
      name,
      source,
      page: opts.pageOf(i),
      level,
      school: SCHOOLS[school],
    } as SpellJson;
    if (sub) sp.subschools = [sub];
    Object.assign(sp, {
      time: spellTime(fields['Casting Time'] ?? ''),
      range: unread((own) => spellRange(fields.Range ?? '', own), 'range', fields.Range),
      components: spellComponents(fields.Components ?? '', warn),
      duration: unread((own) => spellDuration(fields.Duration ?? '', own), 'duration', fields.Duration),
      entries: [...entries, ...extra],
    });
    if (ritual) sp.meta = { ritual: true };
    if (higher.length)
      sp.entriesHigherLevel = [
        {
          type: 'entries',
          name: 'At Higher Levels',
          entries: higher.map((h) => tagger.convert(h)),
        },
      ];
    // After entriesHigherLevel, so its text counts. (The Python version read the tags before setting it.)
    spellTags(sp);

    if (!classes.length && opts.pdfText) {
      // marker dropped the line: take it from the PDF text between this spell's name and the next
      const pdf = opts.pdfText;
      const p = pdf.indexOf(`\n${name}\n`);
      if (p >= 0) {
        const m2 = /Available for:\s*([a-z ,\n]+)/.exec(pdf.slice(p, p + 4000));
        const nextNames = heads
          .slice(hi + 1, hi + 2)
          .map((h) => pdf.indexOf(`\n${stripMd(L[h]).trim()}\n`, p + 1))
          .filter((q) => q > 0);
        const nxt = nextNames.length ? Math.min(...nextNames) : p + 4000;
        if (m2 && p + m2.index < nxt) {
          classes = m2[1]
            .split(/,|\n| and /)
            .map((c) => c.trim().toLowerCase())
            .filter((c) => SPELL_CLASSES.includes(c));
          warn.push(
            `${name}: classes from the PDF text (${classes.join(', ')})`,
          );
        }
      }
    }
    // Only official classes: a list naming only the book's own (an "Inventor") is left out, not written empty.
    const cls = (opts.classOverride?.[name] ?? classes).filter((c) =>
      SPELL_CLASSES.includes(c),
    );
    const other = (opts.classOverride?.[name] ?? classes)
      .map((c) => c.replace(/[*_.]/g, '').trim())
      .filter((c) => c && !SPELL_CLASSES.includes(c));
    if (other.length) opts.otherClasses?.set(name, other);
    if (cls.length) {
      sp.classes = {
        fromClassList: cls.map((c) => ({
          name: c[0].toUpperCase() + c.slice(1),
          source: classSource(c, opts.edition),
        })),
      };
    }
    for (const k of ['Casting Time', 'Range', 'Components', 'Duration'])
      if (!(k in fields)) warn.push(`${name}: no ${k}`);
    spells.push(sp);
    spans.set(i, [end, name]);
  });
  return { spells, spans };
}
