/**
 * engine/foundry/differing-part.ts: two versions of a long text cut to the part
 * where they differ, for a list of differences. Pure.
 */

/** Words kept on each side of the part, to tell where in the text it is. */
const AROUND = 5;
/** Leaving out less than this isn't worth a "Show all". */
const WORTH = 40;

/** Both texts from the first word that differs to the last, with a few words around and "…" where something is left out; null when that's nearly all of it. */
export function differingPart(
  a: string,
  b: string,
): { a: string; b: string } | null {
  const [x, y] = [a, b].map((text) => text.match(/\S+\s*/g) ?? []);
  const alike = (i: number, j: number) => x[i].trimEnd() === y[j].trimEnd();
  const shorter = Math.min(x.length, y.length);
  let start = 0;
  while (start < shorter && alike(start, start)) start++;
  let end = 0;
  while (end < shorter - start && alike(x.length - 1 - end, y.length - 1 - end))
    end++;
  start = Math.max(0, start - AROUND);
  end = Math.max(0, end - AROUND);
  const left = [...x.slice(0, start), ...x.slice(x.length - end)].join('');
  if (left.length < WORTH) return null;
  const part = (words: string[]) =>
    `${start ? '…' : ''}${words
      .slice(start, words.length - end)
      .join('')
      .trim()}${end ? '…' : ''}`;
  return { a: part(x), b: part(y) };
}
