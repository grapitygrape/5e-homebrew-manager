/**
 * convert/draft-config.ts — a first draft of a book's config, with a note on
 * every guess for the creator to confirm.
 *
 * A book config (the toolkit's `book.json`) tells the converter what the book
 * is called, where its spells and backgrounds start and end, how its
 * printed page numbers relate to the PDF's, and which creatures are built from
 * other creatures. Build New Source drafts one from the book itself, shows the
 * notes ("must be unique on the site", "guessed from 154 printed page
 * numbers"), and the creator fixes what is wrong before converting.
 *
 * The port of the Python toolkit's `init_book.py` (its guesses and the config
 * it writes, whose `// CHECK` comments are the notes here). The files are read
 * by the caller: the markdown, the PDF's text (pages split by form feeds), its
 * bookmarks and its document information. Reading the PDF, finding the
 * markdown export and reading the site's link names are not part of this file.
 */
import {
  contentsAtDepth,
  headingLevels,
  markdownHeadings,
  markdownOutline,
} from './chapters.ts';
import { configDefault } from './config-check.ts';
import { headingName, stripMd } from './lines.ts';
import { CHANGE_LIST } from './modifications.ts';
import type { OutlineEntry } from './outline.ts';

/** The PDF's document information, as pdf.js `getMetadata().info` (or pypdf's metadata) gives it. */
export interface PdfInfo {
  title?: string | null;
  author?: string | null;
  /** The raw PDF date string ("D:20231221…"). */
  creationDate?: string | null;
}

export interface DraftInput {
  /** The book's markdown (the raw export when there is one). */
  markdown: string;
  /** The PDF's text, pages separated by form feeds ("\f"). */
  pdfText: string;
  /** The PDF's bookmarks (outline.json lines). */
  outline: OutlineEntry[];
  info?: PdfInfo;
  /** The PDF's file name without its extension: the title when the PDF has none. */
  fileName?: string;
  /**
   * Where the inputs are, as the config should name them (paths relative to
   * the config). The draft copies them; it never reads them.
   */
  paths?: {
    pdf?: string | null;
    markdown?: string | null;
    meta?: string | null;
    outline?: string;
    pdfText?: string | null;
    data?: string | null;
  };
  /** Whether the site data folder (`paths.data`) exists. Default true. */
  dataFound?: boolean;
  /** The site checkout for its schema and tag tests, when found; null when not. */
  site?: string | null;
  /** Appended to the title for the Foundry module's label, e.g. " (2nd printing)". Default none. */
  labelSuffix?: string;
}

export interface DraftSection {
  start: string;
  end: string | null;
}

export interface DraftBox {
  name: string;
  start: string;
  stop?: string;
  base?: string;
  sentence?: true;
}

export interface DraftVariantSet {
  heading: string;
  base: string;
  stop: string;
}

/** The config the converter reads (scripts/lib/book-input.ts, Build New Source), as the draft fills it. */
export interface BookConfig {
  book: {
    title: string;
    source: string;
    abbreviation: string;
    authors: string[];
    published?: string;
    type: 'adventure' | 'book';
    level?: { start: number; end: number } | null;
    edition: 'classic' | 'one';
  };
  inputs: {
    pdf: string | null;
    markdown: string | null;
    meta?: string;
    outline: string;
    pdfText: string | null;
    data: string | null;
  };
  pageOffset: number;
  cleanup: {
    glyphBullets: string[];
    fixes: [string, string, number | null, string][];
  };
  sections: {
    spells?: DraftSection;
    items?: DraftSection;
    backgrounds?: DraftSection;
    bookEnd?: string;
    tableOfContents?: string;
    /** Without bookmarks: the heading level of a chapter (null: the headings that read as chapters, else a level picked). */
    chapterLevel?: number | null;
    /** How many levels deep the contents go. */
    indexDepth?: number;
  };
  modifications: { boxes: DraftBox[] };
  variantSets: DraftVariantSet[];
  checks: { validate: boolean; site: string | null };
  foundry: { enabled: boolean; label: string; moduleDir: string | null };
}

/**
 * The settings a config may leave out and what they then are, for those the
 * draft writes: a field left out of a hand-written config is the same as the
 * draft's when the draft wrote the default. The values come from the settings
 * table (`BOOK_CONFIG_FIELDS` in config-check.ts, the toolkit's bookconfig.py).
 */
export const BOOK_CONFIG_DEFAULTS: Readonly<Record<string, unknown>> =
  Object.fromEntries(
    [
      'book.edition',
      'inputs.outline',
      'pageOffset',
      'cleanup.glyphBullets',
      'cleanup.fixes',
      'modifications.boxes',
      'variantSets',
      'checks.validate',
      'foundry.enabled',
    ].map((k) => [k, configDefault(k)]),
  );

/** A guess to confirm: `field` is the config path it is about ("book.source", "sections"). */
export interface DraftNote {
  field: string;
  text: string;
  /** What the draft found but left out of the config (variant groups to use). */
  suggestions?: unknown[];
}

export interface DraftResult {
  config: BookConfig;
  notes: DraftNote[];
}

/** A heading line of the markdown: its line index, its level (count of leading #) and its text. */
export type HeadingText = [line: number, level: number, text: string];

/** Python's re.escape (3.7+): the characters it escapes. */
const PY_SPECIAL = new Set('()[]{}?*+-|^$\\.&~# \t\n\r\v\f');
export const pyEscape = (s: string): string =>
  [...s].map((c) => (PY_SPECIAL.has(c) ? '\\' + c : c)).join('');

/** `re.escape(t)` with its escaped spaces put back, as the toolkit writes a heading pattern. */
const escapeHeading = (t: string) => pyEscape(t).split('\\ ').join(' ');

/** A pattern for a heading's own line, its markup kept ("### **Gravehound**"): the converter matches the line as written. */
const headingStart = (line: string): string => {
  const [, hashes, rest] = /^(#*\s*)(.*)$/.exec(line.trim())!;
  return '^' + hashes + escapeHeading(rest);
};

const countMatches = (text: string, rx: RegExp): number =>
  [...text.matchAll(rx)].length;

/** Counts in first-seen order; most common first, ties kept in that order (Python's Counter.most_common). */
function mostCommonN<T>(items: T[], n: number): [T, number][] {
  const counts = new Map<T, number>();
  for (const x of items) counts.set(x, (counts.get(x) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

/**
 * printed page - PDF page, from page numbers printed alone at the top or
 * bottom of a page (or after a running title). Returns the offset and how
 * many printed numbers voted for it; fewer than 5 is too few to trust (0).
 */
export function guessOffset(text: string): [offset: number, votes: number] {
  const diffs: number[] = [];
  const rx = /^(?:(?:.*\D\s)?(\d{1,3})|[-–—]\s*(\d{1,3})\s*[-–—])$/;
  text.split('\f').forEach((page, i) => {
    const lines = page
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l);
    for (const l of [...lines.slice(-3), ...lines.slice(0, 2)]) {
      const m = rx.exec(l);
      const n = m ? Number(m[1] ?? m[2]) : 0;
      if (n && n > 0 && n <= i + 30) diffs.push(n - (i + 1));
    }
  });
  const [top] = mostCommonN(diffs, 1);
  if (!top) return [0, 0];
  const [off, n] = top;
  return n >= 5 ? [off, n] : [0, n];
}

/** A title as a source id: "Tome of Tides" → "TomeOfTides". */
export function camel(title: string): string {
  const words = title.replace(/['’]/g, '').match(/[A-Za-z0-9]+/g) ?? [];
  return words.map((w) => w.slice(0, 1).toUpperCase() + w.slice(1)).join('');
}

const SMALL_WORDS = new Set([
  'of',
  'the',
  'and',
  'a',
  'an',
  'to',
  'in',
  'for',
  'on',
]);

/** A title's initials as an abbreviation, small words in lower case: "Tome of Tides" → "ToT" (at most 8). */
export function initials(title: string): string {
  return (title.match(/[A-Za-z0-9]+/g) ?? [])
    .map((w) =>
      SMALL_WORDS.has(w.toLowerCase())
        ? w[0].toLowerCase()
        : w[0].toUpperCase(),
    )
    .join('')
    .slice(0, 8);
}

/** The markdown's headings: line index, level and text without markup. */
export function headingTexts(lines: string[]): HeadingText[] {
  const out: HeadingText[] = [];
  lines.forEach((l, i) => {
    if (l.trimStart().startsWith('#')) {
      const t = l.replace(/<[^>]+>|[*_#]/g, '').trim();
      out.push([i, l.length - l.replace(/^#+/, '').length, t]);
    }
  });
  return out;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * The bookmark whose title matches `rx`, is a heading in the markdown, and
 * whose text up to the next bookmark at the same or a higher level shows
 * `proof` at least `minHits` times ("Skill Proficiencies" for backgrounds: an
 * adventure's "Background" section is a story, not a character background).
 * When several qualify, the one holding the most proof wins: a "Spells" list
 * with two "Casting Time" lines loses to the "Spell Descriptions" after it,
 * and a "Wondrous Item, Rare" heading (a type line marker set as a heading)
 * to the "Magic Items" chapter. On a tie the shortest wins (an appendix of
 * items and spells against its "Spells" part). The last section of a book
 * has no end (null).
 */
export function findSection(
  outline: OutlineEntry[],
  heads: HeadingText[],
  lines: string[],
  rx: RegExp,
  proof: RegExp,
  minHits = 2,
): DraftSection | null {
  const hpos = new Map<string, number>();
  for (const [i, , t] of heads) if (!hpos.has(norm(t))) hpos.set(norm(t), i);
  const titleRx = new RegExp(rx.source, 'i');
  const proofRx = new RegExp(proof.source, 'gim');
  let best: [number, number, DraftSection] | null = null;
  outline.forEach((o, k) => {
    if (!(titleRx.test(o.title) && hpos.has(norm(o.title)))) return;
    const a = hpos.get(norm(o.title))!;
    const end =
      outline
        .slice(k + 1)
        .find(
          (o2) =>
            o2.depth <= o.depth &&
            hpos.has(norm(o2.title)) &&
            hpos.get(norm(o2.title))! > a,
        )?.title ?? null;
    const b = end != null ? hpos.get(norm(end))! : lines.length;
    const hits = countMatches(lines.slice(a, b).join('\n'), proofRx);
    if (
      hits >= minHits &&
      (best == null || hits > best[0] || (hits === best[0] && b - a < best[1]))
    )
      best = [hits, b - a, { start: o.title, end }];
  });
  return best ? (best as [number, number, DraftSection])[2] : null;
}

/**
 * An adventure's level range from its first pages: "for 2nd- to 4th-level
 * characters", "characters of 5th level", "levels 1-3". Null when the book
 * doesn't say.
 */
export function guessLevel(
  text: string,
): { start: number; end: number } | null {
  const head = text.split('\f').slice(0, 10).join('\f').replace(/\s+/g, ' ');
  const o = String.raw`(\d+)(?:st|nd|rd|th)?`;
  for (const rx of [
    o + String.raw`\s*-?\s*(?:to|through|-|–)\s*` + o + '[- ]level',
    'levels? ' + o + String.raw`\s*(?:to|through|-|–)\s*` + o,
    o + '[- ]level (?:characters|party|adventurers|heroes)',
    'characters of ' + o + '[- ]level',
  ]) {
    const m = new RegExp(rx, 'i').exec(head);
    if (m) {
      const nums = m
        .slice(1)
        .filter((g) => g)
        .map(Number);
      if (nums.every((n) => n >= 1 && n <= 20))
        return { start: nums[0], end: nums[nums.length - 1] };
    }
  }
  return null;
}

/** "adventure", or "book" (rules, setting, bestiary): an adventure says who it is for in its first pages. */
export function guessType(text: string, lines: string[]): 'adventure' | 'book' {
  const pages = text.split('\f');
  // A stat block on most pages: a bestiary.
  if (countMatches(text, /Armor Class|\bAC\s+\d/g) > 0.3 * pages.length)
    return 'book';
  const head = pages.slice(0, 8).join('\f');
  if (
    /adventure for|\b\d+(?:st|nd|rd|th)[- ]level characters|characters of \d+(?:st|nd|rd|th)[- ]level|for (?:a party of )?\w+ to \w+ (?:player )?characters/i.test(
      head,
    )
  )
    return 'adventure';
  if (
    lines.some((l) =>
      /^#+\s*\**\s*(adventure (summary|background|hooks?|overview)|running (the|this) adventure)\b/i.test(
        l,
      ),
    )
  )
    return 'adventure';
  return 'book';
}

/**
 * "one" (2024 rules) when the stat blocks are the 2024 kind ("AC 15
 * Initiative +2 (12)", "CR 3 (XP 700; PB +2)") or the text uses 2024 attack
 * wording, else "classic" (2014).
 */
export function guessEdition(lines: string[]): 'classic' | 'one' {
  let fresh = 0;
  let old = 0;
  for (const l of lines) {
    if (
      /\bAC\**\s*\d+\s*\**Initiative\b/.test(l) ||
      /\bCR\**\s*[\d/]+\s*\(XP [\d,]+; PB/.test(l)
    )
      fresh++;
    if (/(Melee|Ranged) Attack Roll:\s*\+\d/.test(l)) fresh++;
    if (/Armor Class\**\s*\d|Challenge\**\s*[\d/]+\s*\(/.test(l)) old++;
    if (/(Melee|Ranged) (Weapon|Spell) Attack:/.test(l)) old++;
  }
  return fresh > old ? 'one' : 'classic';
}

/** Stat block section headings: never a creature's own heading. */
const BLOCK_LABELS = new Set([
  'actions',
  'bonus actions',
  'reactions',
  'legendary actions',
  'lair actions',
  'mythic actions',
  'traits',
  'regional effects',
]);

/**
 * A book without bookmarks whose contents would list more sections than this
 * at depth 2 gets depth 1 in the draft (decision 72): its headings likely
 * don't tell sections from what is in them (an export that writes every
 * heading at one level).
 */
export const MAX_CONTENTS = 200;

/** A box the draft suggested for a creature written as changes to another (its start is the change sentence). */
export const isChangeListBox = (b: { start: string }): boolean =>
  CHANGE_LIST.test(b.start.replace(/^\^/, '').replace(/\\(.)/g, '$1'));

/**
 * "X uses the game statistics of a …" and "… with the following changes"
 * boxes: one per creature name, under its own heading (level 3 or deeper)
 * when it has one, else from the sentence that names it. A heading followed
 * by a change list ("Replace the Giant Rat's Keen Smell trait with …",
 * decision 69) is a box too: named for the heading, starting at the change
 * sentence (as much of it as tells it from the others).
 */
/** A magic item's type and rarity line ("*Weapon (warhammer), Uncommon*"). */
const ITEM_TYPE_LINE =
  /^\W*(?:wondrous item|weapon|armor|potion|ring|rod|staff|wand|scroll)\b[^\n]{0,80}\b(?:common|uncommon|rare|very rare|legendary|artifact)\b/im;

/** What a change list changes: a creature's own ("the veteran's"), or a part of a stat block. */
const STAT_WORDS =
  /['’]s\s|\b(?:actions?|traits?|reactions?|multiattack|attacks?|armou?r class|hit points|speed|statistics|stat block|spells?|spellcasting|resistances?|immunit(?:y|ies)|senses|languages|skills?|saving throws?)\b/i;

/** Lines a short stat block of changes is made of: its type line, fields, sections, entries and pictures. */
const SHORT_BLOCK_LINE =
  /^$|^!\[|^\*[^*]+\*$|^\*\*[A-Z][A-Za-z ]+\*\*\s|^(?:#+\s*)?\**(?:Actions|Bonus Actions|Reactions|Legendary Actions)\**:?$|^\*{2,3}[^*]+(?:\*{2,3}\s*\.|\.\*{2,3})/i;

/**
 * "* Use the statistics of the noggin, with these modifications.": a note
 * under a heading marked with an asterisk, whose stat block holds only what
 * changes. The box runs from that heading to the first line that isn't part
 * of the stat block.
 */
function footnoteBox(lines: string[], i: number): DraftBox | null {
  if (!/^(?:<sup>\s*\\?\*+\s*<\/sup>|\\?\*(?!\*))/.test(lines[i].trim()))
    return null;
  const bm = /statistics of (?:an? |the )?\**([^*,.]+?)\**\s*,/i.exec(lines[i]);
  if (!bm) return null;
  for (let h = i - 1; h >= Math.max(0, i - 60); h--) {
    const raw = lines[h].trim();
    if (!raw.startsWith('#')) continue;
    const t = raw
      .replace(/<[^>]+>/g, '')
      .replace(/^#+\s*/, '')
      .replace(/^\*\*|\*\*$/g, '')
      .trim();
    if (!/\\?\*$/.test(t)) continue;
    let e = h + 1;
    while (e < i && SHORT_BLOCK_LINE.test(lines[e].trim())) e++;
    const ws = lines[e].trim().split(' ');
    let k = Math.min(6, ws.length);
    const unique = (p: string) =>
      lines.filter((x, j) => j !== e && x.trimStart().startsWith(p)).length ===
      0;
    while (k < ws.length && !unique(ws.slice(0, k).join(' '))) k++;
    return {
      name: t.replace(/\\?\*$/, '').trim(),
      start: headingStart(raw),
      stop: '^' + escapeHeading(ws.slice(0, k).join(' ')),
      base: bm[1].trim().replace(/\b\p{Ll}/gu, (c) => c.toUpperCase()),
    };
  }
  return null;
}

export function suggestBoxes(
  lines: string[],
  heads: HeadingText[],
): DraftBox[] {
  const boxes: DraftBox[] = [];
  const seen = new Set<string>();
  const nameRx =
    /^[^\p{L}\p{N}_]*(?:An? |The )?(\p{Lu}[\p{L}\p{N}_'’ -]{2,40}?) uses? the (?:game )?statistics/u;
  lines.forEach((l, i) => {
    const plainLine = stripMd(l);
    if (
      CHANGE_LIST.test(plainLine) &&
      // a statistic named in the change's own clause ("Replace the Giant Rat's Pack Tactics trait
      // with …"), not later in a sentence about something else ("Add more variety to …, and a skill …")
      STAT_WORDS.test(plainLine.split(/[,:;.]\s/)[0]) &&
      !/statistics (?:of|for)/i.test(plainLine)
    ) {
      const above = heads.filter(
        ([hi, , t]) => hi < i && !BLOCK_LABELS.has(t.toLowerCase()),
      );
      if (!above.length) return;
      const name = above[above.length - 1][2].replace(/^Variant:\s*/, '');
      // the sentence's start, word by word until no other line starts the same
      const ws = l.split(' ');
      let k = Math.min(6, ws.length);
      const unique = (p: string) =>
        lines.filter((x, j) => j !== i && x.startsWith(p)).length === 0;
      while (k < ws.length && !unique(ws.slice(0, k).join(' '))) k++;
      if (!seen.has(name)) {
        seen.add(name);
        boxes.push({
          name,
          start: '^' + escapeHeading(ws.slice(0, k).join(' ')),
        });
      }
      return;
    }
    if (!(
      /uses? the (?:game )?statistics of (?:a|an|the)\b/i.test(l) ||
      (/statistics of/i.test(l) &&
        /with (?:the following|these) (?:changes|modifications)/i.test(l))
    ))
      return;
    // a rule about copying ("Another creature can't use the game statistics of …") is no copy
    if (/\b(?:can['’]t|cannot) use the (?:game )?statistics/i.test(l)) return;
    const foot = footnoteBox(lines, i);
    if (foot) {
      if (!seen.has(foot.name)) {
        seen.add(foot.name);
        boxes.push(foot);
      }
      return;
    }
    // A box under its own creature heading (level 3 or deeper; a chapter heading names no creature).
    const above = heads.filter(
      ([hi, level, t]) =>
        hi <= i &&
        i - hi <= 12 &&
        !BLOCK_LABELS.has(t.toLowerCase()) &&
        level >= 3,
    );
    let box: DraftBox;
    let name: string;
    if (above.length) {
      const [hi, , t] = above[above.length - 1];
      // a magic item that "uses the statistics of a +1 warhammer" is no creature
      const first = lines.slice(hi + 1, i + 1).find((x) => x.trim());
      if (first && ITEM_TYPE_LINE.test(first.replace(/^#+\s*/, ''))) return;
      name = headingName(t.replace(/^Variant:\s*/, ''));
      box = { name, start: headingStart(lines[hi]) };
    } else {
      const plain = l.replace(/[*_]/g, '');
      const m = nameRx.exec(plain);
      if (!m) return;
      name = m[1].trim();
      // A creature's name, not a sentence ("Another creature can't use the game statistics …").
      if (
        !name
          .split(/\s+/)
          .filter((w) => w)
          .every(
            (w) => /^\p{Lu}/u.test(w) || ['of', 'the', 'de', 'von'].includes(w),
          ) ||
        /n't|\b(?:can|cannot|may|must)\b/.test(name)
      )
        return;
      box = {
        name,
        start: escapeHeading(plain.slice(0, m[0].length).trim()),
        sentence: true,
      };
    }
    if (!seen.has(name)) {
      seen.add(name);
      boxes.push(box);
    }
  });
  return boxes;
}

/** "Variant: …" headings with at least two headings under them: groups of variants of one creature. */
export function suggestVariantSets(heads: HeadingText[]): DraftVariantSet[] {
  const out: DraftVariantSet[] = [];
  heads.forEach(([, level, t], k) => {
    if (
      /^Variants?:/.test(t) &&
      k + 2 < heads.length &&
      heads[k + 1][1] > level &&
      heads[k + 2][1] > level
    )
      out.push({ heading: t, base: '?', stop: `^#{1,${level}} ` });
  });
  return out;
}

/** File-name tags left on a title: "(small)", "(print)", "(v2.1)". */
const TITLE_TAGS =
  /\s*\((?:small|print|web|screen|low[- ]?res|hi[- ]?res|compressed|v?\d[\d.]*)\)\s*$/i;

/** The book's title from the PDF's information, else its file name. */
export function draftTitle(info: PdfInfo | undefined, fileName = ''): string {
  const t = ((info?.title ?? '').trim() || fileName.replace(/_/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
  return t.replace(TITLE_TAGS, '');
}

/** The spells and backgrounds sections (magic items are found by their type lines, wherever they are): a bookmark that is a heading, proved by what its text holds. */
const SECTION_GUESSES: [
  keyof BookConfig['sections'],
  RegExp,
  RegExp,
  number,
][] = [
  ['spells', /\bspells\b|\bspell descriptions\b/, /Casting Time/, 2],
  ['backgrounds', /backgrounds?\b/, /Skill Proficienc/, 1],
];

/**
 * A first-draft book config from the book itself, and a note on every guess
 * (`init_book.py`'s CHECK comments) for the creator to confirm.
 */
export function draftBookConfig(input: DraftInput): DraftResult {
  const notes: DraftNote[] = [];
  const note = (field: string, text: string, suggestions?: unknown[]) =>
    notes.push(suggestions ? { field, text, suggestions } : { field, text });
  const { pdfText: text, outline } = input;
  const lines = input.markdown.replace(/\r\n/g, '\n').split('\n');
  const heads = headingTexts(lines);
  const title = draftTitle(input.info, input.fileName);
  const author = (input.info?.author ?? '').trim();
  const pd = /^D:(\d{4})(\d{2})(\d{2})/.exec(input.info?.creationDate ?? '');
  const published = pd ? `${pd[1]}-${pd[2]}-${pd[3]}` : undefined;
  const [off, votes] = guessOffset(text);
  const glyphs = mostCommonN(
    [...lines.join('\n').matchAll(/^\s*<sup>([a-z])<\/sup>/gm)].map(
      (m) => m[1],
    ),
    2,
  )
    .filter(([, n]) => n >= 10)
    .map(([g]) => g);
  const adventure = guessType(text, lines) === 'adventure';
  const sections: BookConfig['sections'] = {};
  // Without bookmarks the markdown's headings stand in for them.
  const marks: OutlineEntry[] = outline.length
    ? outline
    : heads.map(([, level, t]) => ({ title: t, page: 0, depth: level - 1 }));
  for (const [key, rx, proof, min] of SECTION_GUESSES) {
    const s = findSection(marks, heads, lines, rx, proof, min);
    if (s) (sections as Record<string, DraftSection>)[key] = s;
  }
  const end = heads.find(([, , t]) =>
    /^(open game license|ogl|legal)/i.test(t),
  );
  if (end) sections.bookEnd = end[2];
  const toc = heads.find(([, , t]) => /^(table of )?contents$/i.test(t));
  if (toc) sections.tableOfContents = toc[2];
  const DEPTHS =
    '1 chapters only, 2 also their sections, 3 also the subsections in those';
  if (!outline.length) {
    // no bookmarks: chapters from the markdown's own headings, for the creator to confirm
    const md = markdownOutline(lines);
    sections.chapterLevel = md.chapterLevel;
    sections.indexDepth =
      md.rule === 'named'
        ? md.outline.some((o) => o.level === 2)
          ? 2
          : 1
        : headingLevels(markdownHeadings(lines), {
            chapterLevel: md.chapterLevel,
          }).indexDepth;
    note(
      'sections.chapterLevel',
      md.rule === 'named'
        ? `no PDF bookmarks: a chapter starts at each of the ${md.chapters} headings that read as chapters ("Chapter 1", "Part II", "Appendix A"); set a level (count of #) to start one at every heading of that level instead; check the contents preview`
        : md.rule === 'level'
          ? `no PDF bookmarks: a chapter starts at each level-${md.chapterLevel} heading (${'#'.repeat(md.chapterLevel!)}), ${md.chapters} chapter(s); check the contents preview`
          : 'no PDF bookmarks, and no heading level repeats: the book is one section; set the level (count of #) of a chapter heading',
    );
    const n2 = contentsAtDepth(input.markdown, md.chapterLevel, 2).filter(
      (c) => c.depth === 2,
    ).length;
    if (n2 > MAX_CONTENTS) sections.indexDepth = 1;
    note(
      'sections.indexDepth',
      n2 > MAX_CONTENTS
        ? `how many levels the contents list: ${DEPTHS}; 1, because 2 would list ${n2} sections (more than ${MAX_CONTENTS}: the headings may not tell sections from what is in them); check the contents preview`
        : `how many levels the contents list: ${DEPTHS}; check the contents preview`,
    );
  } else {
    // the contents follow the bookmarks: sections at the second level, subsections at the third
    sections.indexDepth = 2;
    const levels = Math.max(...outline.map((o) => o.depth + 1));
    note(
      'sections.indexDepth',
      `how many levels the contents list: ${DEPTHS} (the PDF's bookmarks go ${levels} level${levels === 1 ? '' : 's'} deep); check the contents preview`,
    );
  }
  const boxes = suggestBoxes(lines, heads);
  const variants = suggestVariantSets(heads);
  const edition = guessEdition(lines);
  const paths = input.paths ?? {};

  const book: BookConfig['book'] = {
    title,
    source: camel(title),
    abbreviation: initials(title),
    authors: author ? [author] : [],
    type: adventure ? 'adventure' : 'book',
    edition,
  };
  note(
    'book.source',
    'must be unique on the site; add a suffix if the site already has this book (e.g. "...XYZ")',
  );
  note(
    'book.abbreviation',
    "the title's initials: the short name the site shows",
  );
  note('book.authors', 'publisher');
  if (published) {
    book.published = published;
    note(
      'book.published',
      'the date the PDF was made; use the release date if you know it',
    );
  }
  note(
    'book.type',
    '"adventure" (chapters, a story) or "book" (rules, bestiary, setting)',
  );
  if (adventure) {
    const level = guessLevel(text);
    book.level = level;
    note(
      'book.level',
      level
        ? "the adventure's character levels"
        : 'required for an adventure: {"start": 1, "end": 5}',
    );
  }
  note(
    'book.edition',
    '"classic" (2014 rules: Armor Class / Challenge stat blocks) or "one" (2024 rules: AC / Initiative / CR stat blocks)',
  );
  // Key order as the toolkit writes it: edition last.
  const { edition: ed, ...rest } = book;
  const orderedBook = { ...rest, edition: ed };

  const inputs: BookConfig['inputs'] = {
    pdf: paths.pdf ?? null,
    markdown: paths.markdown ?? null,
    ...(paths.meta ? { meta: paths.meta } : {}),
    outline: paths.outline ?? 'outline.json',
    pdfText: paths.pdfText ?? null,
    data: paths.data ?? null,
  };
  if (!paths.meta)
    note(
      'inputs.meta',
      'no _meta.json found: page numbers come from <span id="page-N"> markers in the markdown',
    );
  if (input.dataFound === false) note('inputs.data', 'folder not found');
  note(
    'pageOffset',
    votes >= 5
      ? `guessed from ${votes} printed page numbers; printed page = PDF page + pageOffset`
      : `could not tell from the printed page numbers (${votes} found); printed page = PDF page + pageOffset`,
  );
  note(
    'cleanup.fixes',
    'book-specific text fixes: ["find", "replace", expected count, "reason"]; add one for each misspelling the report finds',
  );
  note(
    'sections',
    'headings in the markdown that start and end each chapter (remove the ones this book lacks)',
  );
  const lists = boxes.filter(isChangeListBox).length;
  note(
    'modifications',
    `${boxes.length - lists} creature(s) built from another creature's statistics were found. Check each: "name" is what the creature is called; "stop" (a regex, default "^#") ends the box; "base" forces the SRD creature when the text is unclear; "inSection": true searches from modifications.section (a chapter with many boxes).`,
  );
  if (lists)
    note(
      'modifications',
      `${lists} creature(s) written as changes to another creature ("Replace the <creature>'s … with …") were found: each becomes a copy of the creature it names, with the traits and actions it names replaced, removed or added (their text from the bold entries after the changes). Check each "name" (the heading above the changes); "base" names the creature copied when the text is unclear.`,
    );
  if (variants.length)
    note(
      'variantSets',
      'variant groups found. To use one, set "base" to the creature the variants modify and move it into the list',
      variants.map((v) => ({ ...v, base: '<creature>' })),
    );
  else
    note(
      'variantSets',
      'no "Variant: …" heading with variants under it was found; a group of variants of one creature goes here as {"heading", "base", "stop"}',
    );
  const site = input.site ?? null;
  if (site == null)
    note('checks.site', 'the site checkout ("../5e") for its tag tests');
  const labelSuffix = input.labelSuffix ?? '';
  note('foundry.label', "the Foundry module's name");
  note(
    'foundry.moduleDir',
    "a Foundry modules folder to copy the files to (null: don't copy)",
  );

  const config: BookConfig = {
    book: orderedBook as BookConfig['book'],
    inputs,
    pageOffset: off,
    cleanup: { glyphBullets: glyphs, fixes: [] },
    sections,
    modifications: { boxes },
    variantSets: [],
    checks: { validate: true, site },
    foundry: { enabled: true, label: title + labelSuffix, moduleDir: null },
  };
  return { config, notes };
}
