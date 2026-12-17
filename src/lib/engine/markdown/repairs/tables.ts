// Generated copy of 5e-markdown src/repairs/tables.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * repairs/tables.ts — tables marker splits or cuts short.
 *
 * - A two-column roll table set side by side on the page comes out as one
 *   4-column table with half of each row empty ("staggered").
 * - A roll table broken by a page break comes out as two tables, the second
 *   repeating the header (or with none).
 * - A long cell is cut at the end of its first line; the PDF's text layer
 *   still has the rest. When the cut falls in a hyphenated word, marker
 *   leaves a U+0002 where the hyphen was ("excommu\u0002").
 * - A cell's next line set as a row of its own, its label cells empty.
 */
import type { RepairLog } from '../log.ts';
import { normQuotes, normWs, stripInline } from '../text.ts';

/** The cells of a "| a | b |" row, trimmed. */
export function rowCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

const isRow = (line: string): boolean => {
  const t = line.trim();
  return t.startsWith('|') && t.endsWith('|') && t.length > 1;
};
const isSeparator = (cells: string[]): boolean =>
  cells.every((c) => c !== '' && /^[-:]+$/.test(c));

/** "1–7", "12", "00-03": a roll range, or null. */
export function rollRange(cell: string): [number, number] | null {
  const m = /^\s*(\d+)(?:\s*[-–]\s*(\d+))?\s*$/.exec(cell);
  return m ? [Number(m[1]), Number(m[2] ?? m[1])] : null;
}

function collapseStaggered(rows: string[]): string[] | null {
  if (rows.length < 4) return null;
  const data: [string, string][] = [];
  let leftOnly = 0;
  let rightOnly = 0;
  for (const line of rows) {
    const c = rowCells(line);
    if (c.length !== 4) return null;
    if (isSeparator(c)) continue;
    const left = !!(c[0] || c[1]);
    const right = !!(c[2] || c[3]);
    if (left && !right) {
      leftOnly++;
      data.push([c[0], c[1]]);
    } else if (!left && right) {
      rightOnly++;
      data.push([c[2], c[3]]);
    } else return null;
  }
  if (!leftOnly || !rightOnly) return null;
  const [first, ...rest] = data;
  return [
    `| ${first[0]} | ${first[1]} |`,
    '|---|---|',
    ...rest.map(([a, b]) => `| ${a} | ${b} |`),
  ];
}

/** Side-by-side halves of a roll table, as one 2-column table. */
export function collapseStaggeredTables(md: string, log?: RepairLog): string {
  const lines = md.split('\n');
  const out: string[] = [];
  let n = 0;
  for (let i = 0; i < lines.length;) {
    if (!isRow(lines[i])) {
      out.push(lines[i++]);
      continue;
    }
    const start = i;
    while (i < lines.length && isRow(lines[i])) i++;
    const block = lines.slice(start, i);
    const collapsed = collapseStaggered(block);
    if (collapsed) n++;
    out.push(...(collapsed ?? block));
  }
  log?.add(
    'staggered-tables',
    'side-by-side roll tables made one 2-column table',
    n,
  );
  return out.join('\n');
}

/** Lines that may sit between two halves of a table split by a page break. */
const BETWEEN =
  /^\s*$|^\s*<span id="page-\d+[^"]*"><\/span>\s*$|^\s*!\[[^\]]*\]\([^)]*\)\s*$/;

/**
 * A roll table split by a page break, joined: the second table has the same
 * number of columns and its first roll follows the first table's last roll.
 * A repeated header row on the second half is dropped.
 */
export function joinSplitRollTables(md: string, log?: RepairLog): string {
  const lines = md.split('\n');
  let n = 0;
  for (let i = 0; i < lines.length; i++) {
    if (!isRow(lines[i]) || (i + 1 < lines.length && isRow(lines[i + 1])))
      continue;
    // i is the last row of a table; find the next table across blank lines and page markers.
    let j = i + 1;
    while (j < lines.length && BETWEEN.test(lines[j]) && j - i <= 6) j++;
    if (j >= lines.length || !isRow(lines[j]) || j === i + 1) continue;
    let start = i;
    while (start > 0 && isRow(lines[start - 1])) start--;
    const head = rowCells(lines[start]);
    const last = rowCells(lines[i]);
    if (!/^d\d+$/i.test(head[0])) continue;
    let k = j;
    let next = rowCells(lines[k]);
    if (next.length !== head.length) continue;
    // A repeated header and its separator.
    const repeated =
      next.join('|').toLowerCase() === head.join('|').toLowerCase();
    if (repeated) k++;
    if (k < lines.length && isRow(lines[k]) && isSeparator(rowCells(lines[k])))
      k++;
    if (k >= lines.length || !isRow(lines[k])) continue;
    next = rowCells(lines[k]);
    const a = rollRange(last[0]);
    const b = rollRange(next[0]);
    if (!a || !b || b[0] !== a[1] + 1) continue;
    // Keep the page markers between the halves after the joined table.
    const between = lines.slice(i + 1, j).filter((l) => l.trim());
    lines.splice(i + 1, k - i - 1);
    let end = i + 1;
    while (end < lines.length && isRow(lines[end])) end++;
    if (between.length) lines.splice(end, 0, '', ...between);
    n++;
  }
  log?.add('split-roll-tables', 'roll tables split by a page break joined', n);
  return lines.join('\n');
}

/** marker's mark for a word hyphenated at the end of a line ("voic\u0002 es"). */
const BREAK = '\u0002';

/** A word marker split at a line-end hyphen, joined ("voic\u0002 es" → "voices"); needs no PDF. */
export function joinBreakHyphens(md: string, log?: RepairLog): string {
  let n = 0;
  const out = md.replace(/\u0002[ \t]+(?=\p{Ll})/gu, () => {
    n++;
    return '';
  });
  log?.add('break-hyphens', 'words split at a line-end hyphen joined', n);
  return out;
}

/** Text as the PDF-text search compares it: soft hyphens gone, plain quotes and dashes, single spaces. */
const flatText = (t: string): string =>
  t
    .replace(/­/g, '')
    .replace(/’/g, "'")
    .replace(/[–−]/g, '-')
    .replace(/\s+/g, ' ');
/** A cell's words without markdown emphasis or HTML. */
const plainCell = (c: string): string =>
  flatText(c.replace(/<[^>]+>/g, '').replace(/[*_]/g, ''));

/**
 * Table cells marker cut short, completed from the PDF's text.
 *
 * marker cuts a long cell to the width of the markdown column ("The target
 * takes 20d6 psychic damage on a failed save, or half as"). A cell that stops
 * mid-sentence is found in the PDF text (its last 60 characters, found once)
 * and extended up to where the next row's cell starts (or any of that row's
 * other cells: a label row isn't extended with the first row), or to the end
 * of the sentence for the last row; a bare number (after a sentence, when the
 * next row bounds it: "Speed is 0 until" goes on) or a "Title (1d6)" heading
 * ends it. In a dN table, one missing row between two rows is
 * recovered from the text between them.
 *
 * A cell cut inside a hyphenated word ("excommu" and marker's U+0002) is
 * completed the same way, the word joined. A row whose label cells are
 * empty and whose other cells each go on, in the PDF text, where the cell
 * above stops is that cell's next line: it is joined to the row above. A
 * header row that gets completed this way was the table's first row (column
 * labels don't run on as sentences): it becomes a row under an empty header.
 */
export function recoverTruncatedCells(
  md: string,
  pageText: string,
  log?: RepairLog,
  minLen = 25,
  maxAdd = 700,
): string {
  const flat = flatText(pageText.replace(/￾/g, ''));
  const lines = md.split('\n');
  const details: string[] = [];
  let cells = 0;
  let rowsAdded = 0;
  let headed = 0;
  for (let i = 0; i < lines.length;) {
    if (!isRow(lines[i])) {
      i++;
      continue;
    }
    const start = i;
    while (i < lines.length && isRow(lines[i])) i++;
    const block = lines.slice(start, i).map(rowCells);
    const head = block[0];
    const sep = block.length > 1 && isSeparator(block[1]) ? 1 : -1;
    // Data rows: everything but the separator. The header row counts as a row too (marker often makes the first data row the header).
    const rows = block.filter((_, k) => k !== sep);
    let touched = false;
    let headIsRow = false;

    // A dN table with one row missing between two rows.
    if (/^d\d+$/.test(head[0])) {
      const body = rows.slice(1);
      const spans = body.map((r) => rollRange(r[0]));
      if (spans.every(Boolean)) {
        for (let k = 0; k < body.length - 1; k++) {
          const [, hi] = spans[k]!;
          const [lo] = spans[k + 1]!;
          if (lo - hi !== 2) continue;
          const missing = hi + 1;
          const aKey = plainCell(body[k][body[k].length - 1]).slice(-40);
          const bKey = plainCell(body[k + 1][body[k + 1].length - 1]).slice(
            0,
            30,
          );
          const p = flat.indexOf(aKey);
          const q = p >= 0 ? flat.indexOf(bKey, p + 1) : -1;
          if (p < 0 || !(q - p > 0 && q - p < 600)) continue;
          let mid = flat.slice(p + aKey.length, q).trim();
          mid = ` ${mid} `
            .replace(new RegExp(`^\\s*${missing}\\s+|\\s+${lo}\\s*$`, 'g'), '')
            .trim();
          mid = mid
            .replace(new RegExp(`(?:^|\\s)${missing}(?=\\s)`, 'g'), ' ')
            .trim();
          if (!mid || mid.length >= 400) continue;
          const row = [
            String(missing),
            ...Array<string>(body[k].length - 2).fill(''),
            mid,
          ];
          body.splice(k + 1, 0, row);
          spans.splice(k + 1, 0, [missing, missing]);
          rowsAdded++;
          details.push(`row ${missing} recovered: "${mid.slice(0, 70)}"`);
        }
        rows.splice(1, rows.length - 1, ...body);
      }
    }

    // A cell's next line set as a row of its own (label cells empty): joined to the row above.
    const goesOn = (up: string | undefined, c: string): boolean => {
      // the cell above stops mid-sentence (a word, a comma) and this one goes on in lower case
      if (!up || !/[\p{L},;\u0002]$/u.test(up.trimEnd())) return false;
      if (!/^\p{Ll}/u.test(plainCell(c).trim())) return false;
      const broken = up.endsWith(BREAK);
      const key = plainCell(broken ? up.slice(0, -1) : up)
        .slice(-40)
        .trim();
      const start = plainCell(c).slice(0, 30).trim();
      if (key.length < 10 || !start) return false;
      return broken
        ? flat.includes(`${key}- ${start}`) || flat.includes(`${key}-${start}`)
        : flat.includes(`${key} ${start}`);
    };
    for (let ri = rows.length - 1; ri >= 1; ri--) {
      const r = rows[ri];
      const up = rows[ri - 1];
      if (r[0] || !r.some(Boolean)) continue;
      const filled = r.flatMap((c, k) => (c ? [k] : []));
      if (!filled.every((k) => goesOn(up[k], r[k]))) continue;
      for (const k of filled)
        up[k] = up[k].endsWith(BREAK)
          ? `${up[k].slice(0, -1)}${r[k]}`
          : `${up[k].trimEnd()} ${r[k]}`;
      rows.splice(ri, 1);
      touched = true;
      if (ri === 1 && sep >= 0) headIsRow = true;
      if (details.length < 25)
        details.push(`next line joined: "${r[filled[0]].slice(0, 50)}"`);
    }

    const ncol = Math.max(...rows.map((r) => r.length));
    for (let ci = 0; ci < ncol; ci++) {
      rows.forEach((r, ri) => {
        const c = r[ci];
        if (!c) return;
        const broken = c.endsWith(BREAK);
        const base = broken ? c.slice(0, -1) : c;
        const unbreak = () => {
          if (!broken) return;
          r[ci] = `${base}-`; // no PDF text for it: the hyphen the book prints
          touched = true;
        };
        if (base.length < minLen || /[.!?:)"”]\s*$/.test(base))
          return unbreak();
        const key = plainCell(base).slice(-60).trim();
        const p = flat.indexOf(key);
        if (p < 0 || flat.indexOf(key, p + 1) >= 0) return unbreak();
        let after = flat.slice(p + key.length, p + key.length + maxAdd);
        if (broken) after = after.replace(/^-\s*/, '');
        let next: string | null = null;
        const below = rows[ri + 1]?.[ci];
        if (below) {
          const nk = plainCell(below).slice(0, 30);
          const q = nk ? after.indexOf(nk) : -1;
          if (q >= 0) {
            next = after.slice(0, q);
            // the next row's other cells end it too (a label row's "Common" under it, a row's name)
            for (const [cj, other] of (rows[ri + 1] ?? []).entries()) {
              const ok = cj === ci ? '' : plainCell(other).slice(0, 30).trim();
              if (ok.length < 3) continue;
              const m = next.indexOf(ok);
              if (m >= 0 && (m === 0 || /\s/.test(next[m - 1])))
                next = next.slice(0, m);
            }
            if (/\s\d+(?:[-–]\d+)?\s*$/.test(next))
              next = next.replace(/\s+\S{1,6}\s*$/, ''); // the next row's number
            // words after the last full sentence are the next row's (a label marker lost)
            const last = /^(.*[.!?]["”']?)\s+[^.!?]*$/s.exec(next.trim());
            if (last) next = last[1];
          }
        }
        // Up to the next row: only a bare number after a sentence ends it (a row or page number), not one
        // inside it ("Speed is 0 until"). Up to the end of the sentence: any bare number (a page footer).
        const bounded = next != null;
        if (next == null) next = /^(.*?[.!?])(?:\s|$)/.exec(after)?.[1] ?? null;
        if (next) {
          const stop = (
            bounded
              ? /(?<=[.!?]["”']?)\s\d{1,3}\s|\s[A-Z][\w'’ ]{1,40} \((?:1)?d\d+\)/
              : /\s\d{1,3}\s|\s[A-Z][\w'’ ]{1,40} \((?:1)?d\d+\)/
          ).exec(` ${next} `);
          if (stop) next = ` ${next}`.slice(0, stop.index);
        }
        const add = next?.trim();
        if (!add) return unbreak();
        if (broken) {
          // The line after the hyphen may be another column's (pdftotext's reading order): the joined word
          // must be one the PDF prints whole elsewhere, or its second half no word of its own (it shows up
          // once on its own, after this hyphen).
          const tail = /\p{L}+$/u.exec(base)?.[0] ?? '';
          const head = /^\p{L}+/u.exec(add)?.[0] ?? '';
          const printed = (w: string) =>
            flat.match(new RegExp(`(?<!\\p{L})${w}(?!\\p{L})`, 'gu'))?.length ??
            0;
          if (!head || (printed(head) > 1 && !printed(tail + head)))
            return unbreak();
        }
        r[ci] = broken ? `${base}${add}` : `${c.trimEnd()} ${add}`;
        cells++;
        touched = true;
        if (ri === 0 && sep >= 0) headIsRow = true;
        if (details.length < 25)
          details.push(`"…${c.slice(-30)}" + "${add.slice(0, 70)}"`);
      });
    }
    if (!touched && !rowsAdded) continue;
    const out = rows.map((r) => `| ${r.join(' | ')} |`);
    if (sep >= 0) out.splice(1, 0, lines[start + 1]);
    // A header that ran on as a sentence was the first row: an empty header above it.
    if (headIsRow) {
      out.unshift(`|${' |'.repeat(rows[0].length)}`);
      headed++;
      // the separator now sits between the empty header and the old first row
      out.splice(1, 2, out[2], out[1]);
    }
    // Rewrite the block only where something changed, so untouched tables keep their spacing.
    const before = lines.slice(start, i);
    const changed =
      out.length !== before.length ||
      out.some(
        (l, k) => rowCells(l).join('|') !== rowCells(before[k]).join('|'),
      );
    if (changed) {
      lines.splice(start, i - start, ...out);
      i = start + out.length;
    }
  }
  log?.add(
    'truncated-cells',
    'table cells cut short completed from the PDF text',
    cells,
    details,
  );
  log?.add(
    'header-rows',
    'a header row that runs on as a sentence made the first row',
    headed,
  );
  log?.add(
    'missing-rows',
    'roll table rows marker dropped recovered from the PDF text',
    rowsAdded,
  );
  return lines.join('\n');
}
