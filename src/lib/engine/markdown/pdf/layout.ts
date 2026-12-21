// Generated copy of 5e-markdown src/pdf/layout.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * pdf/layout.ts — a page's words as lines, in reading order.
 *
 * Words on one baseline make a line, built inside each column so a line never
 * runs across the gutter. The page is cut into strips wherever no word sits for
 * about two lines, and each strip finds its own gutter: a page often sets a
 * full-width block over a two-column stat block whose gutter is elsewhere, and
 * one gutter for the page finds none. Strips are read top to bottom; inside a
 * strip, a full-width line ends a band, and each band is read left column, then
 * right.
 */
import type { PdfWord } from './types.ts';

/** Where a line sits in its strip: left or right of the gutter, or across it ('F'). */
export type Column = 'L' | 'R' | 'F';

export interface Line {
  /** The line's words, left to right. */
  words: PdfWord[];
  /** The baseline, in points from the top of the page. */
  y1: number;
  col: Column;
  /** The line's strip of the page, counting from the top. */
  strip: number;
}

const fontName = (w: PdfWord): string => (w.font ?? '').split('+').pop()!;
/** Bold from the font's name. Semibold isn't: books set spell levels and boxed text in it. */
export const isBold = (w: PdfWord): boolean =>
  /(?<!semi)bold|black|heavy|ultra/i.test(fontName(w));
export const isItalic = (w: PdfWord): boolean =>
  /italic|oblique|ita$|it$|-it\b/i.test(fontName(w));

const half = (n: number): number => Math.round(n * 2) / 2;
const sizeOf = (w: PdfWord, body: number): number => w.size ?? body;

/** The size most of the words' characters are set in, to the half point. */
export function mainSize(words: Iterable<PdfWord>, fallback = 10): number {
  const chars = new Map<number, number>();
  for (const w of words) {
    const s = half(w.size ?? fallback);
    chars.set(s, (chars.get(s) ?? 0) + w.text.length);
  }
  let best = fallback;
  let most = 0;
  for (const [s, n] of chars)
    if (n > most) {
      best = s;
      most = n;
    }
  return best;
}

/** A word printed twice on about the same spot (how some books fake bold) is kept once. */
export function dedupe(words: PdfWord[]): PdfWord[] {
  const seen = new Map<string, PdfWord[]>();
  return words.filter((w) => {
    const same = seen.get(w.text) ?? [];
    const near = (o: PdfWord) =>
      Math.abs(o.x0 - w.x0) <= 1.5 && Math.abs(o.y1 - w.y1) <= 1.5;
    if (same.some(near)) return false;
    seen.set(w.text, [...same, w]);
    return true;
  });
}

/** Words grouped by baseline, top to bottom, each group left to right. */
export function baselines(words: PdfWord[], body: number): PdfWord[][] {
  const ws = [...words].sort((a, b) => a.y1 - b.y1 || a.x0 - b.x0);
  const lines: { y1: number; size: number; words: PdfWord[] }[] = [];
  for (const w of ws) {
    // the closest baseline within a share of the smaller size, so a big initial doesn't pull in the line below
    let near: (typeof lines)[number] | undefined;
    for (const l of lines) {
      const tol = Math.max(
        1.5,
        0.3 * Math.min(sizeOf(w, body), l.size, body * 1.5),
      );
      const d = Math.abs(l.y1 - w.y1);
      if (d <= tol && (!near || d < Math.abs(near.y1 - w.y1))) near = l;
    }
    if (near) near.words.push(w);
    else lines.push({ y1: w.y1, size: sizeOf(w, body), words: [w] });
  }
  return lines.map((l) => l.words.sort((a, b) => a.x0 - b.x0));
}

const SMALL_CAPS = /-SC\d*$|SmallCaps|PetiteCaps|AllCaps/i;

/**
 * Small caps as one word each. pdf.js splits a small-caps word where the glyph
 * size changes and gives the letters in either case ("vergourd",
 * "Horror sPirit"); the bigger glyphs are the capitals.
 */
function smallCaps(words: PdfWord[], body: number): PdfWord[] {
  const groups: PdfWord[][] = [];
  for (const w of words) {
    const g = groups.at(-1);
    const prev = g?.at(-1);
    const glued =
      prev &&
      SMALL_CAPS.test(fontName(w)) &&
      SMALL_CAPS.test(fontName(prev)) &&
      w.x0 - prev.x1 < 0.12 * sizeOf(w, body) &&
      /^\p{L}/u.test(w.text);
    if (glued) g!.push(w);
    else groups.push([w]);
  }
  return groups.map((g) => (g.length < 2 ? g[0] : capsWord(g, body)));
}

function capsWord(pieces: PdfWord[], body: number): PdfWord {
  const word: PdfWord = {
    ...pieces[0],
    text: pieces.map((p) => p.text).join(''),
    x1: pieces.at(-1)!.x1,
  };
  const sizes = pieces.map((p) => sizeOf(p, body));
  const small = Math.min(...sizes);
  // one size gives no capitals to go by ("MuMMy"): the first letter as given, the rest lower case
  if (Math.max(...sizes) - small < 0.5)
    return { ...word, text: word.text[0] + word.text.slice(1).toLowerCase() };
  // a big piece is a capital and the small letters set with it ("Pu" in "Pu|MP|kin")
  const big = (p: PdfWord) => sizeOf(p, body) > small + 0.5;
  const text = pieces
    .map((p) =>
      big(p)
        ? p.text[0].toUpperCase() + p.text.slice(1).toLowerCase()
        : p.text.toLowerCase(),
    )
    .join('');
  // small caps are set at their capitals' size, so a small-caps heading ranks by it
  return { ...word, text, size: Math.max(...sizes) };
}

const buildLines = (words: PdfWord[], body: number): PdfWord[][] =>
  baselines(words, body).map((l) => smallCaps(l, body));

/**
 * The x of the gutter between two columns, or null for one column: the widest
 * empty run in the middle 40% of the page, judged on words no larger than
 * body size so a heading across the page doesn't hide it. A sidebar set
 * smaller counts as a column. Each side must hold at least 10% of those words:
 * a stat block beside a narrow column of text leaves the text a small share.
 */
export function gutter(
  words: PdfWord[],
  width: number,
  body: number,
  min = 12,
): number | null {
  const bodyWords = words.filter((w) => sizeOf(w, body) <= body + 1.5);
  if (bodyWords.length < min) return null;
  const lo = Math.floor(width * 0.3);
  const hi = Math.ceil(width * 0.7);
  const cover = new Array<number>(hi - lo + 1).fill(0);
  for (const w of bodyWords)
    for (
      let x = Math.max(lo, Math.ceil(w.x0));
      x <= Math.min(hi, Math.floor(w.x1));
      x++
    )
      cover[x - lo]++;
  // a word or two may cross it (a long word, a stray mark)
  const limit = Math.max(1, Math.floor(bodyWords.length * 0.01));
  let best: { from: number; to: number } | null = null;
  let start = -1;
  for (let i = 0; i <= cover.length; i++) {
    const empty = i < cover.length && cover[i] <= limit;
    if (empty && start < 0) start = i;
    if (!empty && start >= 0) {
      const run = { from: lo + start, to: lo + i - 1 };
      const len = run.to - run.from;
      const off = (r: { from: number; to: number }) =>
        Math.abs((r.from + r.to) / 2 - width / 2);
      // the longest, and nearer the middle when two are about as long
      if (
        len >= 4 &&
        (!best ||
          len > best.to - best.from + 2 ||
          (Math.abs(len - (best.to - best.from)) <= 2 && off(run) < off(best)))
      )
        best = run;
      start = -1;
    }
  }
  if (!best) return null;
  const g = (best.from + best.to) / 2;
  const left = bodyWords.filter((w) => w.x1 <= g).length;
  const right = bodyWords.filter((w) => w.x0 >= g).length;
  if (left < bodyWords.length * 0.1 || right < bodyWords.length * 0.1)
    return null;
  return g;
}

/** The page in horizontal strips, cut where no word sits for 2.2 body sizes. */
export function strips(words: PdfWord[], body: number): PdfWord[][] {
  const out: PdfWord[][] = [];
  let bottom = -Infinity;
  for (const w of [...words].sort((a, b) => a.y0 - b.y0)) {
    if (!out.length || w.y0 - bottom > body * 2.2) out.push([]);
    out.at(-1)!.push(w);
    bottom = Math.max(bottom, w.y1);
  }
  return out;
}

type Part = Omit<Line, 'strip'>;

/**
 * A strip's lines, each column's built on its own: words left of the gutter,
 * right of it, and across it. A line across it takes in the column lines on its
 * baseline within a word space of it, and a left and a right line that meet
 * across the gutter with only a word space between them (a centred title) are
 * one line.
 */
function columnLines(words: PdfWord[], g: number | null, body: number): Part[] {
  const lines = (ws: PdfWord[], col: Column): Part[] =>
    buildLines(ws, body).map((l) => ({ col, y1: l[0].y1, words: l }));
  if (g == null) return lines(words, 'F');
  const L = lines(words.filter((w) => w.x1 <= g + 1), 'L');
  const R = lines(words.filter((w) => w.x0 >= g - 1 && w.x1 > g + 1), 'R');
  const F = lines(words.filter((w) => w.x1 > g + 1 && w.x0 < g - 1), 'F');
  const space = (a: PdfWord, b: PdfWord) =>
    Math.max(body * 0.9, 0.5 * Math.min(sizeOf(a, body), sizeOf(b, body)));
  const sameLine = (a: Part, b: Part) =>
    Math.abs(a.y1 - b.y1) <=
    Math.max(
      1.5,
      0.3 * Math.min(sizeOf(a.words[0], body), sizeOf(b.words[0], body)),
    );
  const meet = (a: Part, b: Part) =>
    sameLine(a, b) &&
    b.words[0].x0 - a.words.at(-1)!.x1 < space(a.words.at(-1)!, b.words[0]);
  const used = new Set<Part>();
  for (const f of F) {
    for (const l of L)
      if (!used.has(l) && meet(l, f)) {
        f.words.unshift(...l.words);
        used.add(l);
      }
    for (const r of R)
      if (!used.has(r) && meet(f, r)) {
        f.words.push(...r.words);
        used.add(r);
      }
  }
  for (const l of L) {
    if (used.has(l)) continue;
    const r = R.find((r) => !used.has(r) && meet(l, r));
    if (!r) continue;
    F.push({ col: 'F', y1: l.y1, words: [...l.words, ...r.words] });
    used.add(l);
    used.add(r);
  }
  return [...L, ...R, ...F].filter((p) => !used.has(p));
}

/** A drop cap (one letter, twice body size or more) goes back on the first word beside its top. */
function dropCaps(lines: Line[], body: number): Line[] {
  for (const s of lines) {
    const cap = s.words[0];
    if (!cap || !/^\p{L}$/u.test(cap.text) || sizeOf(cap, 0) < body * 2)
      continue;
    const beside = lines
      .filter(
        (t) =>
          t !== s &&
          t.col === s.col &&
          t.words.length &&
          t.words[0].x0 >= cap.x1 - 2 &&
          t.words[0].x0 <= cap.x1 + body * 4 &&
          t.y1 >= cap.y0 - 2 &&
          t.y1 <= cap.y1 + 2,
      )
      .sort((a, b) => a.y1 - b.y1)[0];
    if (!beside) continue;
    s.words = s.words.slice(1);
    beside.words = [
      { ...beside.words[0], text: cap.text + beside.words[0].text },
      ...beside.words.slice(1),
    ];
  }
  return lines.filter((l) => l.words.length);
}

/** Strip by strip; in a strip, full-width lines end a band and each band is read left, then right. */
function readingOrder(lines: Line[]): Line[] {
  const sorted = [...lines].sort((a, b) => a.strip - b.strip || a.y1 - b.y1);
  const out: Line[] = [];
  let band: Line[] = [];
  const flush = () => {
    out.push(
      ...band.filter((l) => l.col === 'L'),
      ...band.filter((l) => l.col === 'R'),
    );
    band = [];
  };
  let strip = sorted[0]?.strip ?? 0;
  for (const l of sorted) {
    if (l.strip !== strip) {
      flush();
      strip = l.strip;
    }
    if (l.col === 'F') {
      flush();
      out.push(l);
    } else band.push(l);
  }
  flush();
  return out;
}

/**
 * A page's lines in reading order. `words` are the page's words with running
 * headers already taken out; `body` is the book's body size.
 */
export function layoutPage(
  words: PdfWord[],
  width: number,
  body: number,
): Line[] {
  const lines = strips(words, body).flatMap((ws, strip) =>
    columnLines(ws, gutter(ws, width, body), body).map((p) => ({
      ...p,
      strip,
    })),
  );
  return readingOrder(dropCaps(lines, body));
}
