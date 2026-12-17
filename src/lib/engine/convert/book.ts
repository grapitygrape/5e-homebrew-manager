/**
 * convert/book.ts — markdown lines to site entries: the blocks of a stretch
 * of the book (paragraphs, lists, tables, quotes, headings) and the entries
 * they become.
 *
 * A port of book.py's tokenize, conv, para_entry, list_entry, continues_table,
 * last_text_holder and build_chapter, which the Python toolkit uses for book
 * text and, through mclib.entries_from, for the bodies of magic items. Its
 * kingdom_box (one setting's labelled location box as a hanging list) and
 * recipe_entries are left out on purpose (decision 50): such a box is an
 * ordinary paragraph, or an inset where the markdown marks one. A table read
 * from the PDF comes in as a `pdftable` block (book-tables.ts); the toolkit's
 * `chapter_pdf` list, which its pipeline never fills, isn't ported, nor its
 * `pick_pdf_table` (decision 55). chapters.ts calls buildChapter per chapter.
 */
import { rollRange } from '../markdown/index.ts';
import { norm, stripMd } from './lines.ts';
import { cleanInline, mdTable, tableEntry, type TableEntry } from './table.ts';
import type { Tagger } from './tagger.ts';

export type Block =
  | ['p', string]
  /** A heading: its level, its text and (from `tokenize`) its line. */
  | ['h', number, string, number?]
  | ['img', string]
  | ['table', string[][] | null]
  | ['list', string[]]
  | ['quote', string[]]
  | ['statblock', string, string?]
  /** A table read from the PDF in place of the markdown's (book-tables.ts swapTitledTables). */
  | ['pdftable', TableEntry];

/** Lines that become a stat block embed: start line → [end line, name, tag]. end === start keeps the lines; an empty name drops them without an embed. */
export type SkipSpans = Map<number, [number, string, string?]>;

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj =>
  !!x && typeof x === 'object' && !Array.isArray(x);

const LIST_LINE = /^\s*[-*•]\s+/;

/**
 * Blocks for lines [a, b). `heads` names the sections that open where the
 * markdown has no heading: at an embed's line, a heading of that name goes
 * before the embed (a bookmark on a stat block with no heading, decision
 * 65); at a line and a half (`i - 0.5`), before line `i` (a group whose own
 * title is lost, opened before its first member's heading).
 */
export function tokenize(
  L: string[],
  a: number,
  b: number,
  skip: SkipSpans = new Map(),
  heads?: Map<number, string>,
): Block[] {
  const out: Block[] = [];
  const para: string[] = [];
  const emitted = new Set<number>();
  const flush = () => {
    if (para.length) out.push(['p', para.map((x) => x.trim()).join(' ')]);
    para.length = 0;
  };
  let i = a;
  while (i < b) {
    // a section that opens just before this line (a group whose own title is lost)
    const pre = heads?.get(i - 0.5);
    if (pre && !emitted.has(i - 0.5)) {
      flush();
      out.push(['h', 0, pre, i - 0.5]);
      emitted.add(i - 0.5);
    }
    const sp = skip.get(i);
    if (sp && !emitted.has(i)) {
      flush();
      const [end, name, tag] = sp;
      const head = name ? heads?.get(i) : undefined;
      if (head) out.push(['h', 0, head, i]);
      // an empty name leaves the lines out without an embed (the embed is elsewhere)
      if (name) out.push(tag ? ['statblock', name, tag] : ['statblock', name]);
      emitted.add(i);
      if (end > i) i = end;
      continue;
    }
    const l = L[i];
    const s = l.trim();
    if (!s) {
      flush();
      i++;
      continue;
    }
    if (s.startsWith('![')) {
      flush();
      out.push(['img', /\(([^)]*)\)/.exec(s)?.[1] ?? '']);
      i++;
      continue;
    }
    if (s.startsWith('#')) {
      flush();
      const lvl = s.length - s.replace(/^#+/, '').length;
      out.push(['h', lvl, cleanInline(s.replace(/^#+/, '').trim()), i]);
      i++;
      continue;
    }
    if (s.startsWith('|')) {
      flush();
      let j = i;
      while (j < b && L[j].trim().startsWith('|')) j++;
      out.push(['table', mdTable(L.slice(i, j))]);
      i = j;
      continue;
    }
    if (LIST_LINE.test(l) && !s.startsWith('**')) {
      flush();
      const items: string[] = [];
      while (i < b && LIST_LINE.test(L[i]) && !L[i].trim().startsWith('**')) {
        const ind = L[i].length - L[i].trimStart().length;
        const txt = L[i].replace(LIST_LINE, '').trim();
        // marker nests the wrapped continuation of an item
        if (ind >= 2 && items.length) items[items.length - 1] += ` ${txt}`;
        else items.push(txt);
        i++;
        while (i < b && !L[i].trim()) {
          i++;
          if (i < b && !LIST_LINE.test(L[i])) {
            i--;
            break;
          }
        }
      }
      out.push(['list', items]);
      continue;
    }
    if (s.startsWith('>')) {
      flush();
      const q: string[] = [];
      while (
        i < b &&
        (L[i].trim().startsWith('>') ||
          (!L[i].trim() && i + 1 < b && L[i + 1].trim().startsWith('>')))
      ) {
        if (L[i].trim()) q.push(L[i].trim().replace(/^>+/, '').trim());
        i++;
      }
      out.push(['quote', q.filter(Boolean)]);
      continue;
    }
    para.push(s);
    i++;
  }
  flush();
  return out;
}

/** Inline markup cleaned, then site tags added (book.py `conv`). */
export function conv(s: string, tagger: Tagger): string {
  return tagger.convert(cleanInline(s));
}

const BOLD_LEAD = /^\*\*\*?([^*]{1,80}?)\*?\*\*\*?\s*([.:!?]?)\s*(.*)$/;
const ENDS_PUNCT = /[.:!?]$/;

/** A paragraph: a bold lead-in ("**Name.** text") becomes a named entry. */
export function paraEntry(s: string, tagger: Tagger): string | Obj {
  const m = BOLD_LEAD.exec(s);
  if (m) {
    const name = m[1].trim();
    if ((ENDS_PUNCT.test(name) || m[2]) && m[3])
      return {
        type: 'entries',
        name: name.replace(/[.:]+$/, ''),
        entries: [tagger.convert(cleanInline(m[3]))],
      };
  }
  return tagger.convert(cleanInline(s));
}

/** A list: an item with a bold lead-in becomes a named item. */
export function listEntry(items: string[], tagger: Tagger): Obj {
  return {
    type: 'list',
    items: items.map((it) => {
      const m = BOLD_LEAD.exec(it);
      if (m && (ENDS_PUNCT.test(m[1].trim()) || m[2]) && m[3])
        return {
          type: 'item',
          name: `${cleanInline(m[1])
            .trim()
            .replace(/[.:]+$/, '')}.`,
          entry: tagger.convert(cleanInline(m[3])),
        };
      return tagger.convert(cleanInline(it));
    }),
  };
}

/** The last plain paragraph in document order (skipping stat blocks and images), as [list, index]. */
export function lastTextHolder(e: unknown): [unknown[], number] | null {
  if (!isObj(e) || !Array.isArray(e.entries)) return null;
  const ents = e.entries as unknown[];
  for (let i = ents.length - 1; i >= 0; i--) {
    const x = ents[i];
    if (typeof x === 'string') return [ents, i];
    if (isObj(x) && (x.type === 'entries' || x.type === 'section')) {
      const r = lastTextHolder(x);
      if (r) return r;
      continue;
    }
    if (
      isObj(x) &&
      (x.type === 'statblock' ||
        x.type === 'image' ||
        x.style === 'list-hang-notitle')
    )
      continue;
    return null;
  }
  return null;
}

/** A dice table that carries on `prev`: same column labels, and its first roll follows prev's last. */
export function continuesTable(prev: unknown, t: TableEntry): boolean {
  if (
    !isObj(prev) ||
    prev.type !== 'table' ||
    JSON.stringify(prev.colLabels) !== JSON.stringify(t.colLabels) ||
    !/^d\d+$/.test(String(t.colLabels?.[0] ?? '')) ||
    !(prev.rows as string[][])?.length ||
    !t.rows?.length
  )
    return false;
  const rows = prev.rows as string[][];
  const a = rollRange(String(rows[rows.length - 1][0]));
  const b = rollRange(String(t.rows[0][0]));
  return !!(a && b && b[0] === a[1] + 1);
}

export interface ChapterContext {
  tagger: Tagger;
  source: string;
  /** Normalized headings that open a level-1 subsection (the toolkit's rule: every heading of that title). */
  l1?: Set<string>;
  /** The lines of the headings that open a level-1 subsection; when given, used instead of `l1`. */
  l1Lines?: Set<number>;
  /**
   * The lines of the headings that open a subsection inside the level-1 one
   * (the PDF's third-level bookmarks, decision 64): it holds the headings
   * after it up to the next of these or of `l1Lines`.
   */
  l2Lines?: Set<number>;
  /** Collects the subsections opened at `l2Lines` (with a PDF, the contents at depth 3 list only these: decision 71). */
  subsections?: WeakSet<object>;
  /** Normalized headings to leave out. */
  skipHeadings?: Set<string>;
  /** Images found: [chapter, subsection, path]. */
  images?: [string, string | undefined, string][];
  /** Notes for the report. */
  warn?: string[];
}

/**
 * Blocks as a section: headings open subsections (level 1 at `l1Lines`, else
 * for `l1` titles; inside them level 2 at `l2Lines`), every other heading an
 * entry under the nearest of those, empty subsections dropped.
 */
/** Whether a heading names a stat block: the same name, or its plural by -s, -es or -ies (`norm` keys). */
function namesBlock(heading: string, block: string): boolean {
  return (
    heading === block ||
    heading === `${block}s` ||
    heading === `${block}es` ||
    (block.endsWith('y') && heading === `${block.slice(0, -1)}ies`)
  );
}

export function buildChapter(
  name: string,
  blocks: Block[],
  ctx: ChapterContext,
): { type: 'section'; name: string; entries: unknown[] } {
  const { tagger } = ctx;
  const warn = ctx.warn ?? [];
  const c = (s: string) => conv(s, tagger);
  const root = { type: 'section' as const, name, entries: [] as unknown[] };
  let l1: Obj | null = null;
  /** A subsection opened at `l2Lines`. */
  let sub: Obj | null = null;
  /** The entry of a heading that opens neither. */
  let l2: Obj | null = null;
  const target = () => ((l2 ?? sub ?? l1 ?? root) as Obj).entries as unknown[];
  const isQuoteText = (x: unknown) =>
    typeof x === 'string' && (x.startsWith('"') || x.startsWith('“'));

  for (const blk of blocks) {
    const kind = blk[0];
    const lastText = String(kind === 'h' ? blk[2] : blk[blk.length - 1]);
    // "d6 Hooks" headings over a table the markdown flattened: the PDF table replaces it in book text (C5c)
    if (
      (kind === 'h' || kind === 'p') &&
      /^d\d+ (Hook|Book|Event|Trap|Effect)s?$/.test(stripMd(lastText).trim())
    )
      continue;
    if (kind === 'h') {
      const txt = stripMd(blk[2]).trim();
      const n = norm(txt);
      if (!n || (n === norm(name) && !l1 && !sub && !l2)) continue;
      if (ctx.skipHeadings?.has(n)) continue;
      const opens = ctx.l1Lines
        ? blk[3] != null && ctx.l1Lines.has(blk[3])
        : !!ctx.l1?.has(n);
      const opensSub = blk[3] != null && !!ctx.l2Lines?.has(blk[3]);
      const tidy = (t: string) =>
        t
          .replaceAll(' – ', ': ')
          .replace(/\s+/g, ' ')
          .replaceAll('Lair :', 'Lair:');
      // A stat block of this name just before its section's (or subsection's) heading (the markdown
      // put the block first) opens it: it is on that section's page, not the end of the one before.
      // So does one before a group's heading named for it in the plural ("Bog Imps" after the bog imp).
      const prev = target();
      const last = prev[prev.length - 1];
      const own =
        isObj(last) &&
        last.type === 'statblock' &&
        namesBlock(n, norm(String(last.name)))
          ? [prev.pop()]
          : [];
      // the toolkit's rule (headings by title): a lair heading opens a level-1 subsection; by
      // bookmark lines, a lair heading that isn't bookmarked stays in its creature's section
      if (opens || (!ctx.l1Lines && txt.toLowerCase().startsWith('lair'))) {
        l1 = { type: 'entries', name: tidy(txt), entries: own };
        root.entries.push(l1);
        sub = null;
        l2 = null;
      } else if (opensSub) {
        sub = { type: 'entries', name: tidy(txt), entries: own };
        ctx.subsections?.add(sub);
        ((l1 ?? root) as Obj & { entries: unknown[] }).entries.push(sub);
        l2 = null;
      } else {
        l2 = { type: 'entries', name: txt, entries: own };
        ((sub ?? l1 ?? root) as Obj & { entries: unknown[] }).entries.push(l2);
      }
      continue;
    }
    if (kind === 'statblock') {
      target().push({
        type: 'statblock',
        tag: blk[2] ?? 'creature',
        name: blk[1],
        source: ctx.source,
      });
      continue;
    }
    if (kind === 'pdftable') {
      target().push(blk[1]);
      continue;
    }
    if (kind === 'img') {
      ctx.images?.push([name, l1?.name as string | undefined, blk[1]]);
      continue;
    }
    if (kind === 'p') {
      const s = blk[1];
      // attribution line for the quote before it: "- Someone -"
      const am = /^[-–]\s*(.+?)\s*[-–]$/.exec(s);
      const t = target();
      if (am && t.length && isQuoteText(t[t.length - 1])) {
        const q = t.pop() as string;
        t.push({
          type: 'quote',
          entries: [q.replace(/^["“” ]+|["“” ]+$/g, '')],
          by: c(am[1]),
        });
        continue;
      }
      const prev = t[t.length - 1];
      // a paragraph split by a column or page break, an image or a heading: rejoin it
      if (/^\p{Ll}/u.test(s) || '(,;'.includes(s[0])) {
        const holder = lastTextHolder(root);
        if (holder) {
          const [lst, idx] = holder;
          if (!/[.!?:)”"’]\}?$/.test(lst[idx] as string)) {
            lst[idx] = `${lst[idx]} ${c(s)}`;
            warn.push(
              `${name}: rejoined split paragraph: ...'${s.slice(0, 40)}'`,
            );
            continue;
          }
        }
      }
      if (
        isObj(prev) &&
        prev.type === 'list' &&
        prev.style !== 'list-hang-notitle' &&
        /^\p{Ll}/u.test(s)
      ) {
        const items = prev.items as unknown[];
        const it = items[items.length - 1];
        if (isObj(it)) it.entry = `${it.entry} ${c(s)}`;
        else items[items.length - 1] = `${it} ${c(s)}`;
        continue;
      }
      t.push(paraEntry(s, tagger));
      continue;
    }
    if (kind === 'list') {
      const t = target();
      const items = blk[1];
      if (
        items.length === 1 &&
        /[-–]\s*$/.test(items[0]) &&
        t.length &&
        isQuoteText(t[t.length - 1])
      ) {
        const q = t.pop() as string;
        t.push({
          type: 'quote',
          entries: [q.replace(/^["“” ]+|["“” ]+$/g, '')],
          by: c(
            items[0]
              .replace(/<[^>]+>/g, '')
              .trim()
              .replace(/^[ \-–]+|[ \-–]+$/g, ''),
          ),
        });
        continue;
      }
      t.push(listEntry(items, tagger));
      continue;
    }
    if (kind === 'quote') {
      const q = blk[1];
      target().push(
        q.length > 1
          ? { type: 'inset', entries: q.map((x) => paraEntry(x, tagger)) }
          : paraEntry(q[0], tagger),
      );
      continue;
    }
    if (kind === 'table') {
      const te = tableEntry(blk[1], tagger, undefined, warn);
      if (te) {
        const t = target();
        const prev = t[t.length - 1];
        if (continuesTable(prev, te)) {
          (prev as TableEntry).rows.push(...te.rows);
          warn.push(
            `joined a dice table continued after a page break: ${JSON.stringify((te.colLabels ?? []).slice(0, 2))}`,
          );
        } else t.push(te);
      }
    }
  }
  // drop empty subsections, twice as the Python does (the second pass catches ones emptied by the first)
  const prune = (e: unknown): unknown => {
    if (isObj(e) && Array.isArray(e.entries))
      e.entries = (e.entries as unknown[])
        .filter(
          (x) =>
            !(
              isObj(x) &&
              x.type === 'entries' &&
              !(x.entries as unknown[])?.length
            ),
        )
        .map(prune);
    return e;
  };
  const prune2 = (e: unknown): unknown => {
    if (isObj(e) && Array.isArray(e.entries)) {
      e.entries = (e.entries as unknown[]).map(prune2);
      e.entries = (e.entries as unknown[]).filter(
        (x) =>
          !(
            isObj(x) &&
            x.type === 'entries' &&
            !(x.entries as unknown[])?.length
          ),
      );
    }
    return e;
  };
  return prune2(prune(root)) as typeof root;
}

/** An entity's body as entries (mclib.entries_from): the lines' blocks built as a section named after it. */
export function entriesFrom(
  L: string[],
  a: number,
  b: number,
  ctx: ChapterContext & { name?: string; skip?: SkipSpans },
): unknown[] {
  return buildChapter(ctx.name ?? 'x', tokenize(L, a, b, ctx.skip), ctx)
    .entries;
}
