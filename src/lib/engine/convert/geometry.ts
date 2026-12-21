/**
 * convert/geometry.ts — values read from where words sit on the PDF page.
 *
 * A port of pdfgeom.py's ability_scores / ability_table_2024. marker often
 * drops or scrambles the STR..CHA table of a stat block set in two columns;
 * the page still has it. The words come from the app's PDF reader
 * (5e-markdown PdfSource.pageWords), positions in points from the top-left.
 */
import type { PdfWord } from '../markdown/index.ts';

const ABIL = ['STR', 'DEX', 'CON', 'INT', 'WIS', 'CHA'];

/** [key, PDF page, printed HP] for each stat block to read. The HP picks the right block on a page with two. */
export type PageHit = [key: number, page: number, hp: string];
export type WordsOf = (page: number) => PdfWord[] | undefined;

const mid = (w: PdfWord) => (w.x0 + w.x1) / 2;

/** 2014 stat blocks: the score under each STR..CHA label below "Hit Points <hp>". */
export function abilityScores(
  words: WordsOf,
  hits: PageHit[],
): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (const [key, pno, hp] of hits) {
    for (const p of [pno, pno + 1, pno - 1]) {
      const ws = words(p);
      if (!ws) continue;
      const hpNum = /^\d+/.exec(hp ?? '')?.[0];
      const anchor = ws
        .slice(0, -2)
        .find(
          (w, i) =>
            w.text === 'Hit' &&
            ws[i + 1].text === 'Points' &&
            (!hpNum || ws[i + 2].text === hpNum),
        );
      if (!anchor) continue;
      const heads = ws.filter(
        (w) =>
          ABIL.includes(w.text) &&
          w.y0 > anchor.y0 &&
          Math.abs(w.x0 - anchor.x0) < 260,
      );
      const rows = new Map<number, PdfWord[]>();
      for (const w of heads) {
        const k = pyRound(w.y0 / 3);
        if (!rows.has(k)) rows.set(k, []);
        rows.get(k)!.push(w);
      }
      const row = [...rows]
        .sort((a, b) => a[0] - b[0])
        .map(([, r]) => r)
        .find((r) => new Set(r.map((w) => w.text)).size >= 5)
        ?.sort((a, b) => a.x0 - b.x0);
      if (!row) continue;
      const top = row[0].y0;
      const below = ws.filter((w) => top + 4 < w.y0 && w.y0 < top + 30);
      // a modifier's digit can come apart from its "(+" when the sign is set in another font
      const inBrackets = (w: PdfWord) =>
        below.some(
          (o) =>
            /[(+−-]$/.test(o.text) &&
            Math.abs(o.y0 - w.y0) < 2 &&
            Math.abs(o.x1 - w.x0) < 1,
        );
      const vals = below.filter(
        (w) => /^\d{1,2}$/.test(w.text) && !inBrackets(w),
      );
      const scores = row.map((h) => {
        const cx = mid(h);
        let best: PdfWord | undefined;
        for (const w of vals)
          if (!best || Math.abs(mid(w) - cx - 6) < Math.abs(mid(best) - cx - 6))
            best = w;
        return best && Math.abs(mid(best) - cx) < 25 ? Number(best.text) : null;
      });
      if (row.length === 6 && !scores.includes(null)) {
        out.set(key, scores as number[]);
        break;
      }
    }
  }
  return out;
}

/**
 * 2024 stat blocks: each of STR..CHA is followed on its row by the score, the
 * modifier and the save. `expect` (key → the scores the markdown has) picks
 * the right block when a neighbouring page has another with the same HP.
 * Returns key → [scores, saves].
 */
export function abilityTable2024(
  words: WordsOf,
  hits: PageHit[],
  expect: Map<number, number[]> = new Map(),
): Map<number, [number[], number[]]> {
  const out = new Map<number, [number[], number[]]>();
  const num = (t: string) => Number(t.replace(/[−–]/g, '-'));
  for (const [key, pno, hp] of hits) {
    for (const p of [pno, pno + 1, pno - 1]) {
      const ws = words(p);
      if (!ws) continue;
      const hpNum = /^\d+/.exec(hp ?? '')?.[0];
      const anchor = ws
        .slice(0, -1)
        .find(
          (w, i) =>
            (w.text === 'HP' || w.text === 'HP:') &&
            (!hpNum || ws[i + 1].text === hpNum),
        );
      if (!anchor) continue;
      // STR is the first one below the HP line in the same column; the rest sit on its row and the next, to its right
      // (a page with two stat blocks side by side has another STR..CHA table)
      const strs = ws.filter(
        (w) =>
          w.text === 'STR' &&
          anchor.y0 < w.y0 &&
          w.y0 < anchor.y0 + 120 &&
          Math.abs(w.x0 - anchor.x0) < 40,
      );
      if (!strs.length) continue;
      const st = strs.reduce((a, b) => (b.y0 < a.y0 ? b : a));
      const labels = new Map<string, PdfWord>([['STR', st]]);
      for (const w of ws) {
        if (
          ABIL.includes(w.text) &&
          w.text !== 'STR' &&
          st.y0 - 3 < w.y0 &&
          w.y0 < st.y0 + 30 &&
          st.x0 - 20 < w.x0 &&
          w.x0 < st.x0 + 260
        ) {
          const have = labels.get(w.text);
          if (!have || w.y0 < have.y0) labels.set(w.text, w);
        }
      }
      if (labels.size < 6) continue;
      const scores: number[] = [];
      const saves: number[] = [];
      for (const k of ABIL) {
        const h = labels.get(k)!;
        const right = [...labels.values()]
          .filter((l) => Math.abs(l.y0 - h.y0) < 3 && l.x0 > h.x0)
          .map((l) => l.x0);
        const nxt = right.length ? Math.min(...right) : h.x0 + 90;
        const row = ws
          .filter(
            (w) =>
              Math.abs(w.y0 - h.y0) < 3 &&
              h.x1 <= w.x0 &&
              w.x0 < nxt &&
              /^[+\-−–]?\d{1,2}$/.test(w.text),
          )
          .sort((a, b) => a.x0 - b.x0);
        if (row.length < 3) break;
        scores.push(num(row[0].text));
        saves.push(num(row[2].text));
      }
      if (scores.length === 6) {
        if (!out.has(key)) out.set(key, [scores, saves]);
        const want = expect.get(key);
        if (!want || want.every((v, i) => v === scores[i])) {
          out.set(key, [scores, saves]);
          break;
        }
      }
    }
  }
  return out;
}

/** Python's round(): half to even. */
function pyRound(x: number): number {
  const r = Math.round(x);
  return Math.abs(x % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}
