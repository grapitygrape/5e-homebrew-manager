/**
 * convert/book-tables.ts — the PDF's tables in the book text.
 *
 * Markdown made from a PDF breaks roll tables: a "Title (1dN)" heading over
 * rows flattened into one paragraph, a d100 table's two roll columns side by
 * side, rows printed into the page art left out. The tables read from the
 * page layout (roll-tables.ts) replace them. A port of book.py's
 * `swap_titled_tables` (a titled table's blocks swapped for the PDF's dN
 * table when they agree), `roll_table_entry` and `place_roll_tables` (every
 * roll table put in the section named after it, or after the paragraph that
 * introduces it, what repeats its rows dropped). The toolkit's
 * `pdf_table_entry` and `pick_pdf_table`, which its pipeline never called,
 * aren't ported (decision 55).
 */
import { conv, type Block } from './book.ts';
import { stripMd } from './lines.ts';
import type { PdfDnTable } from './backgrounds.ts';
import type { RollTable } from './roll-tables.ts';
import type { TableEntry } from './table.ts';
import type { Tagger } from './tagger.ts';

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj =>
  !!x && typeof x === 'object' && !Array.isArray(x);

/**
 * A heading "Weather (1d20)" whose rows the markdown flattened or cut:
 * the blocks under it (to the next heading) become the PDF's dN table of the
 * same title printed on the chapter's pages (`pages`: its first and last
 * printed page; printed page = PDF page + `pageShift`). A markdown table that
 * disagrees with the PDF's (the reading-order text interleaves two-column
 * tables) is kept; with no PDF table, rows flattened into a paragraph ("1
 * **Name**. text 2 …") are split again. Each PDF table is used once.
 */
export function swapTitledTables(
  blocks: Block[],
  pdfTables: PdfDnTable[],
  pages: [number, number],
  pageShift: number,
  tagger: Tagger,
  log?: string[],
): Block[] {
  const out: Block[] = [];
  const used = new Set<PdfDnTable>();
  let i = 0;
  while (i < blocks.length) {
    const b = blocks[i];
    if (b[0] === 'h') {
      const m = /^(.*?)\s*\((?:1)?d(\d+)\)\s*$/.exec(stripMd(b[2]).trim());
      if (m) {
        const die = Number(m[2]);
        let cand = pdfTables.filter(
          (t) =>
            !used.has(t) &&
            t.head.toLowerCase() === m[1].toLowerCase().replaceAll('’', "'") &&
            t.die === die &&
            pages[0] - 1 <= t.page + pageShift &&
            t.page + pageShift <= pages[1] + 1,
        );
        let j = i + 1;
        while (
          j < blocks.length &&
          ['p', 'table', 'list'].includes(blocks[j][0])
        )
          j++;
        const between = blocks.slice(i + 1, j);
        const mdTbl = between.find((x) => x[0] === 'table')?.[1] as
          string[][] | null | undefined;
        if (cand.length && mdTbl) {
          // the reading-order text interleaves two-column tables; only trust it when it agrees with the markdown rows
          const pre = (x: string) =>
            stripMd(x)
              .toLowerCase()
              .replace(/[^a-z]/g, '')
              .slice(0, 18);
          const mdRows = mdTbl.filter(
            (r) =>
              r.length && /^\d+(?:\s*[-–]\s*\d+)?$/.test((r[0] ?? '').trim()),
          );
          const rows = cand[0].rows;
          let agree = 0;
          for (let k = 0; k < Math.min(rows.length, mdRows.length); k++) {
            const v = pre(rows[k][1]);
            if (
              v &&
              pre(mdRows[k].slice(1).join(' ')).startsWith(v.slice(0, 12))
            )
              agree++;
          }
          if (mdRows.length === rows.length && agree < 0.8 * mdRows.length) {
            log?.push(
              `table '${cand[0].head}': PDF text disagrees with the markdown (${agree}/${mdRows.length} rows), kept the markdown`,
            );
            cand = [];
          }
        }
        if (!cand.length && !mdTbl) {
          // flattened rows in the markdown: "1 **Name**. text 2 **Name**. text ..."
          const txt = between
            .map((x) => (x[0] === 'p' ? x[1] : (x[1] as string[]).join(' ')))
            .join(' ');
          const parts = txt.split(
            /(?:(?<=^)|(?<=[.!?)"”*] ))(\d+(?:\s*[-–]\s*\d+)?) (?=\S)/,
          );
          const rows: [string, string][] = [];
          for (let q = 1; q < parts.length - 1; q += 2)
            rows.push([parts[q].replaceAll('–', '-'), parts[q + 1].trim()]);
          const nums = rows.map((r) => Number(r[0].split('-').at(-1)));
          if (
            rows.length &&
            nums.every((n, k) => k === 0 || nums[k - 1] <= n) &&
            nums.at(-1) === die &&
            Number(rows[0][0].split('-')[0]) === 1
          ) {
            const preTxt = parts[0].trim();
            out.push(b);
            if (preTxt) out.push(['p', preTxt]);
            out.push([
              'pdftable',
              {
                type: 'table',
                colLabels: [`d${m[2]}`, m[1]],
                colStyles: ['col-2 text-center', 'col-10'],
                rows: rows.map(([k, v]) => [k, conv(v, tagger)]),
              },
            ]);
            log?.push(
              `table '${m[1]} (d${m[2]})' rebuilt from flattened markdown rows (${rows.length} rows)`,
            );
            i = j;
            continue;
          }
        }
        if (cand.length) {
          const t = cand[0];
          used.add(t);
          out.push(b);
          // an intro sentence between the title and row 1 is read into row 1: keep it as a paragraph instead
          const rows = t.rows.map((r) => [...r]);
          for (const x of between) {
            if (x[0] !== 'p') continue;
            const pp = stripMd(x[1]).trim();
            if (
              (pp &&
                stripMd(rows[0][1])
                  .replaceAll('’', "'")
                  .startsWith(pp.replaceAll('’', "'").slice(0, 40).slice(2))) ||
              (pp && rows[0][1].slice(0, 60).includes(pp.slice(2, 40)))
            ) {
              const k0 = rows[0][1].indexOf(pp.slice(-25));
              if (k0 >= 0) rows[0][1] = rows[0][1].slice(k0 + 25).trim();
              out.push(['p', x[1]]);
            }
          }
          out.push([
            'pdftable',
            {
              type: 'table',
              colLabels: [`d${t.die}`, t.head],
              colStyles: ['col-2 text-center', 'col-10'],
              rows: rows.map(([k, v]) => [k, conv(v, tagger)]),
            },
          ]);
          log?.push(
            `table '${t.head} (d${t.die})' from the PDF p${t.page} (${j - i - 1} markdown blocks replaced)`,
          );
          i = j;
          continue;
        }
      }
    }
    out.push(b);
    i++;
  }
  return out;
}

/** A roll table's title without its die: "Lost Cellars (1d20)" is "Lost Cellars". */
const withoutDie = (title: string): string =>
  title.replace(/\s*\((?:1)?d\d+\)\s*$/, '');

/** Whether a table rolls `die` ("d20"): its first column says so, or is a bare roll column over numbers. */
function rollsDie(t: unknown, die: string): t is Obj {
  if (!isObj(t) || t.type !== 'table' || !Array.isArray(t.colLabels))
    return false;
  const first = plain(t.colLabels[0] ?? '');
  if (new RegExp(`^(?:1 ?)?${die}\\b`).test(first)) return true;
  return (
    /^(?:roll|result|die|dice)?$/.test(first) &&
    ((t.rows as unknown[][]) ?? []).every(
      (r) =>
        Array.isArray(r) && /^\d+(?:\s*[-–]\s*\d+)?$/.test(String(r[0]).trim()),
    )
  );
}

/**
 * Takes the die off a heading over its roll table ("Lost Cellars (1d20)"):
 * it is the table's first column's label, as the official books write it. A
 * heading with nothing under it but the table becomes the table's caption;
 * one with text too stays a heading. Returns the titles changed.
 */
export function dieOffHeadings(data: unknown[]): string[] {
  const done: string[] = [];
  const walk = (list: unknown[]) => {
    list.forEach((x, i) => {
      if (!isObj(x)) return;
      const inner = Array.isArray(x.entries) ? (x.entries as unknown[]) : [];
      const die =
        x.type === 'entries' && typeof x.name === 'string'
          ? /\((?:1)?(d\d+)\)\s*$/.exec(x.name)?.[1]
          : undefined;
      const tables = die ? inner.filter((t) => rollsDie(t, die)) : [];
      if (die && tables.length) {
        const title = withoutDie(String(x.name));
        for (const t of tables as Obj[]) {
          const labels = t.colLabels as unknown[];
          // a d100 numbered from 00 keeps its own roll ("{@dice 1d100-1|d100}")
          if (!String(labels[0]).startsWith('{@')) labels[0] = die;
        }
        done.push(title);
        const t = inner[0] as Obj;
        if (inner.length === 1 && !t.caption) {
          const { type, ...rest } = t;
          list[i] = { type, caption: title, ...rest };
          return;
        }
        x.name = title;
      }
      for (const k of KIDS) if (Array.isArray(x[k])) walk(x[k] as unknown[]);
    });
  };
  walk(data);
  return done;
}

/** A row's text with its name as a bold lead-in ("**Lucky Find!** You …"). */
function rowText(r: RollTable['rows'][number]): string {
  if (!r.name) return r.text;
  const nm = '!?.'.includes(r.name.at(-1)!) ? r.name : `${r.name}.`;
  return `**${nm}** ${r.text}`.trim();
}

/** A roll table read from the page layout as a site table; a d100 table numbered from "00" rolls 1d100-1. */
export function rollTableEntry(
  t: RollTable,
  convert?: (s: string) => string,
): TableEntry {
  const w = t.die === 100 ? 2 : 1;
  const f = (n: number) => (t.zero ? String(n).padStart(2, '0') : String(n));
  const label = (lo: number, hi: number) =>
    lo === hi ? f(lo) : `${f(lo)}-${hi === 100 && !t.zero ? '00' : f(hi)}`;
  const rows = t.rows.map((r) => {
    const text = rowText(r);
    return [label(r.lo, r.hi), convert ? convert(text) : text];
  });
  return {
    type: 'table',
    colLabels: [
      t.zero ? '{@dice 1d100-1|d100}' : `d${t.die}`,
      // "Title (d20)", or a header row "d20 Encounter": the die is the first column's
      t.head
        .replace(/\s*\((?:1)?d\d+\)$/, '')
        .replace(new RegExp(`^d${t.die}\\s+(?=\\S)`), ''),
    ],
    colStyles: [`col-${w} text-center`, `col-${12 - w}`],
    rows,
  };
}

/** Text for comparing: tags to their text, lowercase letters and digits, single spaces. */
function plain(s: unknown): string {
  return String(s)
    .replace(/\{@\w+ ([^}|]*)(?:\|[^}]*)?\}/g, '$1')
    .toLowerCase()
    .replaceAll('’', "'")
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Every string inside an entry: a table's cells and labels, the entries and items of the rest. */
function cells(x: unknown): string[] {
  if (typeof x === 'string') return [x];
  if (Array.isArray(x)) return x.flatMap(cells);
  if (isObj(x)) {
    if (x.type === 'table')
      return [
        ...((x.rows as unknown[][]) ?? []),
        (x.colLabels as unknown[]) ?? [],
      ].flatMap((r) => r.filter((c): c is string => typeof c === 'string'));
    return (['entries', 'items'] as const).flatMap((k) =>
      Array.isArray(x[k]) ? (x[k] as unknown[]).flatMap(cells) : [],
    );
  }
  return [];
}

/** The objects inside a section, the section first (through entries and items). */
function cellObjs(sec: Obj): Obj[] {
  const out: Obj[] = [];
  const w = (x: unknown) => {
    if (!isObj(x)) return;
    out.push(x);
    for (const k of ['entries', 'items'])
      if (Array.isArray(x[k])) for (const e of x[k] as unknown[]) w(e);
  };
  w(sec);
  return out;
}

const KIDS = ['entries', 'items', 'data'] as const;

/**
 * Rows the page layout read short (a column cut a line in two), put back
 * from the markdown paragraphs the table replaces (rows run together): each
 * row's text there runs from its first words to the next row's. Kept when it
 * has more words and holds every word of the PDF's row. A markdown table's
 * cells aren't used: joined, they mix the columns. Returns how many rows were
 * kept.
 */
export function fullerRows(
  neu: TableEntry,
  t: RollTable,
  replaced: string[],
): number {
  const joined = replaced.join(' ');
  const sep = '[^\\p{L}\\p{N}]+';
  const startOf = (r: RollTable['rows'][number], from: number) => {
    const ws = plain(r.name || r.text)
      .split(' ')
      .filter(Boolean)
      .slice(0, 4);
    if (!ws.length) return -1;
    const re = new RegExp(
      ws.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(sep),
      'giu',
    );
    re.lastIndex = from;
    return re.exec(joined)?.index ?? -1;
  };
  const starts: number[] = [];
  let from = 0;
  for (const r of t.rows) {
    const s = startOf(r, from);
    starts.push(s);
    if (s >= 0) from = s + 1;
  }
  let kept = 0;
  t.rows.forEach((r, k) => {
    const s = starts[k];
    if (s < 0) return;
    // back to the start of a tag the row opens with ("{@b Name.}")
    const open = /\{@\w+ $/.exec(joined.slice(Math.max(0, s - 12), s));
    const a = open ? s - open[0].length : s;
    const next = starts.slice(k + 1).find((x) => x > s);
    const seg = joined
      .slice(a, next ?? joined.length)
      // the next row's number, the tag its title opens with, or both
      .replace(/\s*(?:\b\d+(?:\s*[-–]\s*\d+)?\s*)?(?:\{@\w+\s*)?$/, '')
      .trim();
    const pdfWords = plain(rowText(r)).split(' ').filter(Boolean);
    const mdWords = plain(seg).split(' ').filter(Boolean);
    const have = new Set(mdWords);
    if (
      mdWords.length > pdfWords.length &&
      pdfWords.every((w) => have.has(w))
    ) {
      neu.rows[k][1] = seg;
      kept++;
    }
  });
  return kept;
}

/**
 * Put every roll table read from the page layout into the book text,
 * replacing what the markdown made of it: a table whose header row is really
 * row 1, a two-roll-column table flattened side by side, rows run together
 * into one paragraph, or nothing at all (a table printed into the page art).
 * - The section is the one named "Head (dN)" / "Head"; a section that already
 *   holds a table with the same rolls and the same row texts is left alone.
 * - Text that repeats the rows (3+ row texts) is removed from the whole book
 *   first; the table goes where the first removed piece was, else after the
 *   section's introducing line (ending in ":" or naming a table), else at
 *   its end; with no such section, after the paragraph that introduces it
 *   ("roll … on the table below"), captioned.
 * - Tables that live in an entity (`elsewhere`: backgrounds, items, spells)
 *   are skipped.
 * Returns the tables placed; `log` says where each went.
 */
export function placeRollTables(
  data: unknown[],
  tables: RollTable[],
  opts: {
    convert?: (s: string) => string;
    log?: string[];
    elsewhere?: unknown[];
  } = {},
): RollTable[] {
  const log = opts.log ?? [];
  const placed: RollTable[] = [];
  const made = new Set<unknown>();
  const other = new Set(cells(opts.elsewhere ?? []).map(plain));
  for (const t of tables) {
    const keys = t.rows
      .map((r) => plain((r.name ? `${r.name} ` : '') + r.text).slice(0, 40))
      .filter((k) => k.length > 6);
    const inOther = keys.filter((k) =>
      [...other].some((o) => o.includes(k.slice(0, 25))),
    ).length;
    if (inOther >= Math.min(3, keys.length)) continue; // an entity's table (a background's Personality Trait)
    const neu = rollTableEntry(t, opts.convert) as TableEntry & Obj;
    made.add(neu);
    const head = plain(t.head);
    // 1. sections by name, one whose name carries the die first
    const secs: Obj[] = [];
    const find = (x: unknown) => {
      if (isObj(x)) {
        const nm = plain(x.name ?? '');
        if (
          ['entries', 'section', 'inset'].includes(String(x.type)) &&
          (nm === head || nm.replace(/ 1?d\d+$/, '') === head)
        )
          secs.push(x);
        for (const k of KIDS) if (Array.isArray(x[k])) find(x[k]);
      } else if (Array.isArray(x)) for (const e of x) find(e);
    };
    find(data);
    const dieRe = new RegExp(`\\(1?d${t.die}\\)`);
    secs.sort(
      (a, b) =>
        (dieRe.test(String(a.name ?? '')) ? 0 : 1) -
        (dieRe.test(String(b.name ?? '')) ? 0 : 1),
    );
    // 2. already right?
    const goodTable = (x: Obj) => {
      if (x.type !== 'table') return false;
      const lab = plain(((x.colLabels as unknown[]) ?? [''])[0] ?? '');
      const rows = (x.rows as unknown[][]) ?? [];
      if (
        !new RegExp(`^(?:(1)?d${t.die}|dice 1d100 1 d100)$`).test(lab) ||
        rows.length !== t.rows.length
      )
        return false;
      const txt = new Set(
        rows.map((r) =>
          plain(
            r
              .slice(1)
              .filter((c) => typeof c === 'string')
              .join(' '),
          ).slice(0, 25),
        ),
      );
      return keys.every((k) => txt.has(k.slice(0, 25)));
    };
    const good = secs.length ? cellObjs(secs[0]).find(goodTable) : undefined;
    if (good) {
      // A row the markdown cut short (it stops where the PDF's row goes on) takes the PDF's text.
      const rows = good.rows as unknown[][];
      let cut = 0;
      for (const r of t.rows) {
        const full = rowText(r);
        const pf = plain(full);
        const row = rows.find((x) =>
          plain(x.slice(1).join(' ')).startsWith(pf.slice(0, 25)),
        );
        if (!row || row.length < 2) continue;
        const have = plain(row.slice(1).join(' '));
        if (pf.length > have.length + 3 && pf.startsWith(have)) {
          row.splice(
            1,
            row.length - 1,
            opts.convert ? opts.convert(full) : full,
          );
          cut++;
        }
      }
      log.push(
        `roll table ${t.head} (d${t.die}, p${t.page}): the book text already has it${cut ? `, ${cut} cut-off row(s) completed from the PDF` : ''}`,
      );
      continue;
    }
    // 3. remove what repeats the rows
    const ours = new Set(neu.rows.map((r) => plain(r[0])));
    const rowsPlain = t.rows
      .map((r) => plain(`${r.lo} ${r.name} ${r.text}`))
      .join(' ');
    let inSection = true;
    const removedAt: [unknown[], number][] = [];
    const removed: string[] = [];
    const removedText: string[] = [];
    const prune = (lst: unknown[]) => {
      let i = 0;
      while (i < lst.length) {
        const x = lst[i];
        const joined = cells(x).map(plain).join(' ');
        let hits = keys.filter((k) => joined.includes(k.slice(0, 25))).length;
        const ws = joined.split(/\s+/).filter(Boolean);
        const sh: string[] = [];
        for (let j = 0; j < ws.length - 3; j++)
          sh.push(ws.slice(j, j + 4).join(' '));
        const cover = sh.length
          ? sh.filter((g) => rowsPlain.includes(g)).length / sh.length
          : 0;
        if (
          typeof x === 'string' &&
          ws.length >= 6 &&
          cover >= 0.7 &&
          inSection
        )
          hits = Math.max(hits, keys.length); // a run of row text, whatever row it starts with
        let small =
          typeof x === 'string' ||
          (isObj(x) &&
            ['table', 'list'].includes(String(x.type)) &&
            !made.has(x));
        if (isObj(x) && x.type === 'table' && small) {
          // a table is this one only if its roll labels are too (two tables may share row names)
          const labs = new Set(
            [
              ...((x.rows as unknown[][]) ?? []),
              (x.colLabels as unknown[]) ?? [],
            ].flatMap((r) =>
              r
                .slice(0, 3)
                .filter(
                  (c): c is string =>
                    typeof c === 'string' && /^[\d\s–-]+$/.test(c),
                )
                .map(plain),
            ),
          );
          small =
            [...labs].filter((l) => ours.has(l)).length >=
            Math.floor(ours.size / 2);
        }
        if (
          small &&
          hits >= Math.min(3, keys.length) &&
          (typeof x === 'string' || hits >= Math.floor(keys.length / 2))
        ) {
          removedAt.push([lst, i]);
          removed.push(joined.slice(0, 90));
          if (typeof x === 'string') removedText.push(x);
          lst.splice(i, 1);
          continue;
        }
        if (isObj(x))
          for (const k of KIDS)
            if (Array.isArray(x[k])) prune(x[k] as unknown[]);
        i++;
      }
    };
    if (secs.length) prune(secs[0].entries as unknown[]);
    const inside = removedAt.length;
    inSection = !secs.length;
    prune(data);
    const fuller = fullerRows(neu, t, removedText);
    let where: string;
    if (inside || (removedAt.length && !secs.length)) {
      // where the section's own copy was
      const [lst, i] = removedAt[0];
      lst.splice(i, 0, neu);
      where = `replaced ${removed.join(' | ')}`;
    } else if (secs.length) {
      const ents = secs[0].entries as unknown[];
      const spot = ents.findIndex(
        (e) =>
          typeof e === 'string' &&
          (e.trimEnd().endsWith(':') || /\btable\b/.test(e)),
      );
      if (removed.length)
        log.push(
          `roll table ${t.head}: dropped stray copies outside its section: ${removed.join(' | ')}`,
        );
      if (spot >= 0) {
        ents.splice(spot + 1, 0, neu);
        where = `after the introduction in ${secs[0].name}`;
      } else {
        ents.push(neu);
        where = `appended to ${secs[0].name}`;
      }
    } else {
      let spot: [unknown[], number] | null = null;
      const word = head
        .split(' ')[0]
        .slice(0, 6)
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const intro = (x: unknown) => {
        if (spot) return;
        if (isObj(x)) {
          for (const k of KIDS) {
            const v = x[k];
            if (!Array.isArray(v)) continue;
            for (let j = 0; j < v.length; j++) {
              const e = v[j];
              if (
                typeof e === 'string' &&
                /table below/i.test(e) &&
                new RegExp(`\\b${word}`).test(plain(e))
              ) {
                spot = [v, j + 1];
                return;
              }
              intro(e);
            }
          }
        } else if (Array.isArray(x)) for (const e of x) intro(e);
      };
      intro({ entries: data });
      if (!spot) {
        log.push(
          `roll table ${t.head} (d${t.die}, p${t.page}): no place found`,
        );
        continue;
      }
      neu.caption = withoutDie(t.head);
      const [v, j] = spot as [unknown[], number];
      v.splice(j, 0, neu);
      where = 'after its introduction';
    }
    if (t.art) where += ', its rows are page art (in the needs)';
    if (t.gaps.length) where += `, rows [${t.gaps.join(', ')}] not printed`;
    if (fuller)
      where += `, ${fuller} row(s) kept from the markdown (the page layout read them short)`;
    log.push(`roll table ${t.head} (d${t.die}, p${t.page}): ${where}`);
    placed.push(t);
  }
  return placed;
}
