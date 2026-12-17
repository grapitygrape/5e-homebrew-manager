/**
 * convert/table.ts — markdown pipe tables as site table entries.
 *
 * A port of book.py's md_table/table_entry. Roll tables get a "dN" first
 * column and centred roll cells; a headerless numbered table gets a die
 * header from its highest roll; a sentence that carried on into a row with no
 * roll is joined back to its row.
 */
import { rollRange } from '../markdown/index.ts';
import type { Tagger } from './tagger.ts';

export interface TableEntry {
  type: 'table';
  caption?: string;
  /** Left out when every label is empty: a table the book prints without column labels. */
  colLabels?: string[];
  colStyles?: string[];
  rows: string[][];
}

/** Inline HTML marker leaves in text: page spans, superscripts, images; links become {@link}. */
export function cleanInline(s: string): string {
  return s
    .replace(/<span[^>]*><\/span>/g, '')
    .replace(/<sup>(.*?)<\/sup>/g, '$1')
    .replace(/<\/?sup>|<\/?sub>|<\/?br\/?>/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '{@link $1|$2}')
    .trim();
}

/** Pipe-table lines as rows of cells, separator rows and empty columns dropped. */
export function mdTable(lines: string[]): string[][] | null {
  const rows: string[][] = [];
  for (const l of lines) {
    const bare = l.replace(/\|/g, '').trim();
    // a separator has dashes; "| | |" is an empty header row (a table the book prints without labels)
    if (
      bare.includes('-') &&
      /^\|?\s*:?-{3,}/.test(`${bare}---`) &&
      [...bare].every((c) => '-: '.includes(c))
    )
      continue;
    rows.push(
      l
        .trim()
        .replace(/^\|+/, '')
        .replace(/\|+$/, '')
        .split('|')
        .map((c) => c.trim()),
    );
  }
  if (!rows.length) return null;
  const width = Math.max(...rows.map((r) => r.length));
  const full = rows.map((r) => [
    ...r,
    ...Array<string>(width - r.length).fill(''),
  ]);
  const keep = [...Array(width).keys()].filter((i) => full.some((r) => r[i]));
  return full.map((r) => keep.map((i) => r[i]));
}

const ROLL = /^\d+(?:\s*[-–]\s*\d+)?$/;
const DICE = [4, 6, 8, 10, 12, 20, 100];

export function tableEntry(
  rowsIn: string[][] | null,
  tagger: Tagger,
  caption?: string,
  warn?: string[],
): TableEntry | null {
  if (!rowsIn || rowsIn.length < 2) return null;
  // An empty header row over numbered rows: a headerless roll table (its die header is made below).
  const isRoll = (r: string[]) =>
    !r.length || !r.some(Boolean) || ROLL.test((r[0] ?? '').trim());
  if (rowsIn[0].every((c) => !c.trim()) && rowsIn.slice(1).every(isRoll))
    rowsIn = rowsIn.slice(1);
  if (rowsIn.length < 2) return null;
  const conv = (s: string) => tagger.convert(cleanInline(s));
  let head = rowsIn[0];
  let body = rowsIn.slice(1);
  // A headerless numbered table (marker put the separator under the first data row): "| 1 | The target takes … |"
  if (
    ROLL.test(head[0].trim() || 'x') &&
    body.every(
      (r) => !r.length || !r.some(Boolean) || ROLL.test((r[0] ?? '').trim()),
    )
  ) {
    const top = Math.max(
      ...rowsIn
        .filter((r) => r.length && (r[0] ?? '').trim())
        .map((r) =>
          Number(
            (r[0] ?? '0')
              .trim()
              .split(/\s*[-–]\s*/)
              .pop() || 0,
          ),
        ),
    );
    const n = DICE.includes(top) ? top : rowsIn.length;
    head = [
      DICE.includes(n) ? `d${n}` : '#',
      ...Array<string>(head.length - 1).fill(''),
    ];
    body = rowsIn;
  }
  // "d6 Hook" glued header
  if (
    head.length >= 1 &&
    /^d\d+\s+\w+/.test(head[0]) &&
    (head.length === 1 || !head[1])
  ) {
    const [, d, h] = /^(\S+)\s+([\s\S]*)$/.exec(head[0])!;
    head = [d, h, ...head.slice(2)];
  }
  const t: TableEntry = { type: 'table', colLabels: [], rows: [] };
  if (caption) t.caption = caption;
  t.colLabels = head.map(conv);
  const die = /^d\d+$/.test(head[0]);
  const styles = head.map((_, i) =>
    die && i === 0 ? 'col-2 text-center' : '',
  );
  if (styles.some(Boolean)) t.colStyles = styles;
  // Roll cells "1 - 7" → "1-7": the site's dice-table test reads ranges without spaces.
  body = body.map((r) =>
    r.length
      ? [
          (r[0] ?? '').trim().replace(/^(\d+)\s*[-–]\s*(\d+)$/, '$1-$2'),
          ...r.slice(1),
        ]
      : r,
  );
  t.rows = body.map((r) => r.map(conv));
  if (die && head.length >= 2) {
    const fixed: string[][] = [];
    let renumbered = false;
    const nextRoll = (k: number) => {
      const x = body.slice(k + 1).find((r) => r.length && (r[0] ?? '').trim());
      return x ? rollRange(x[0]) : null;
    };
    body.forEach((r, k) => {
      if (!r.some(Boolean)) return;
      const c0 = r[0].trim();
      const prv = fixed.length ? rollRange(fixed[fixed.length - 1][0]) : null;
      const nxt = nextRoll(k);
      if (ROLL.test(c0)) {
        // "| 10 | Barkskin spell …" between 75-76 and 77-78: a number from the previous row's sentence
        const cur = rollRange(c0);
        const last = fixed[fixed.length - 1];
        if (
          prv &&
          nxt &&
          cur &&
          cur[0] !== prv[1] + 1 &&
          nxt[0] === prv[1] + 1 &&
          last.length === r.length
        ) {
          fixed[fixed.length - 1] = [
            last[0],
            ...last
              .slice(1)
              .map((x, j) =>
                `${x} ${j === 0 ? `${c0} ` : ''}${r[j + 1]}`.trim(),
              ),
          ];
          return;
        }
        fixed.push(r);
        return;
      }
      const first =
        r
          .slice(1)
          .map((x) => x.trim())
          .find(Boolean) ?? '';
      const last = fixed.length
        ? (fixed[fixed.length - 1]
            .slice(1)
            .map((x) => x.trim())
            .reverse()
            .find(Boolean) ?? '')
        : '';
      if (
        !c0 &&
        fixed.length &&
        r.length === fixed[fixed.length - 1].length &&
        ((/^[a-z0-9(]/.test(first) && !/[.!?)"”]$/.test(last)) ||
          (prv && nxt && nxt[0] === prv[1] + 1))
      ) {
        // A row's sentence carried on to a line with no roll.
        const prev = fixed[fixed.length - 1];
        fixed[fixed.length - 1] = [
          prev[0],
          ...prev.slice(1).map((x, j) => `${x} ${r[j + 1]}`.trim()),
        ];
        return;
      }
      renumbered = true;
      const m = /^(\d+)\s+(.*)$/.exec(c0);
      const num = m ? m[1] : String(fixed.length + 1);
      const rest = m ? m[2] : c0;
      fixed.push([
        num,
        `${rest} ${r.slice(1).join(' ')}`.trim().replace(/\s+\.\s*/g, '. '),
      ]);
    });
    const same =
      fixed.length === body.length &&
      fixed.every(
        (r, i) =>
          r.length === body[i].length && r.every((c, j) => c === body[i][j]),
      );
    if (!same) {
      t.rows = fixed.map((r) => r.map(conv));
      if (renumbered) {
        warn?.push(`renumbered md d-table ${JSON.stringify(head.slice(0, 2))}`);
        t.colLabels = [conv(head[0]), conv(head[1])];
        t.colStyles = ['col-2 text-center', 'col-10'];
      }
    }
  }
  // An empty header row ("| | |"): the book prints no column labels.
  if (t.colLabels?.every((c) => !c)) delete t.colLabels;
  return t;
}
