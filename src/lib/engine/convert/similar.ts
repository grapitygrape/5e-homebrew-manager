/**
 * convert/similar.ts — fuzzy name matching, as Python's difflib does it.
 *
 * The converter matches a misspelt or inflected creature name ("Bog Crawlers",
 * "Grave Warden") to the book's own name with difflib's ratio and a cutoff;
 * this is the same Ratcliff/Obershelp measure, so the TS port picks the same
 * names the Python toolkit did.
 */

function longestMatch(
  a: string,
  b: string,
  alo: number,
  ahi: number,
  blo: number,
  bhi: number,
): [number, number, number] {
  let best: [number, number, number] = [alo, blo, 0];
  let lens = new Map<number, number>();
  for (let i = alo; i < ahi; i++) {
    const next = new Map<number, number>();
    for (let j = blo; j < bhi; j++) {
      if (a[i] !== b[j]) continue;
      const k = (lens.get(j - 1) ?? 0) + 1;
      next.set(j, k);
      if (k > best[2]) best = [i - k + 1, j - k + 1, k];
    }
    lens = next;
  }
  return best;
}

function matchingChars(a: string, b: string): number {
  let total = 0;
  const queue: [number, number, number, number][] = [
    [0, a.length, 0, b.length],
  ];
  while (queue.length) {
    const [alo, ahi, blo, bhi] = queue.pop()!;
    const [i, j, k] = longestMatch(a, b, alo, ahi, blo, bhi);
    if (!k) continue;
    total += k;
    if (alo < i && blo < j) queue.push([alo, i, blo, j]);
    if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi]);
  }
  return total;
}

/** difflib.SequenceMatcher(None, a, b).ratio() for short strings (no autojunk). */
export function similarity(a: string, b: string): number {
  const t = a.length + b.length;
  return t ? (2 * matchingChars(a, b)) / t : 1;
}

/** difflib.get_close_matches(word, options, n, cutoff): best matches first. */
export function closeMatches(
  word: string,
  options: Iterable<string>,
  n = 3,
  cutoff = 0.6,
): string[] {
  const scored: [number, string][] = [];
  for (const o of options) {
    const r = similarity(o, word);
    if (r >= cutoff) scored.push([r, o]);
  }
  // difflib sorts by (score, string) descending.
  scored.sort(
    (x, y) => y[0] - x[0] || (y[1] > x[1] ? 1 : y[1] < x[1] ? -1 : 0),
  );
  return scored.slice(0, n).map(([, o]) => o);
}
