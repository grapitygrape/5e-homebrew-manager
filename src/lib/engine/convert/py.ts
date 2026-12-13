/**
 * convert/py.ts — the few Python string behaviours the port relies on, so the
 * TS reads like the Python it was ported from and gives the same results.
 */

/** str.strip(chars) */
export function strip(s: string, chars = ' \t\n\r\f\v'): string {
  return rstrip(lstrip(s, chars), chars);
}

/** str.lstrip(chars) */
export function lstrip(s: string, chars = ' \t\n\r\f\v'): string {
  let b = 0;
  while (b < s.length && chars.includes(s[b])) b++;
  return s.slice(b);
}

/** str.rstrip(chars) */
export function rstrip(s: string, chars = ' \t\n\r\f\v'): string {
  let e = s.length;
  while (e > 0 && chars.includes(s[e - 1])) e--;
  return s.slice(0, e);
}

/** str.title(): a capital after every non-letter, lowercase elsewhere. */
export function title(s: string): string {
  let out = '';
  let prevLetter = false;
  for (const ch of s) {
    const letter = ch.toLowerCase() !== ch.toUpperCase();
    out += letter ? (prevLetter ? ch.toLowerCase() : ch.toUpperCase()) : ch;
    prevLetter = letter;
  }
  return out;
}

/** str.capitalize(): first character upper, the rest lower. */
export const capitalize = (s: string): string =>
  s.slice(0, 1).toUpperCase() + s.slice(1).toLowerCase();

/** Python's floor division for the ability modifier: (score - 10) // 2. */
export const abilityMod = (score: number): number =>
  Math.floor((score - 10) / 2);

/** "{:+d}" */
export const signed = (n: number): string => (n >= 0 ? `+${n}` : String(n));

/** re.split with one capturing group: the pieces with the separators between them. */
export function splitKeep(s: string, rx: RegExp): string[] {
  return s.split(
    new RegExp(rx.source, rx.flags.includes('g') ? rx.flags : `${rx.flags}g`),
  );
}

/** collections.Counter(...).most_common(1) */
export function mostCommon(items: string[]): [string, number] | null {
  const counts = new Map<string, number>();
  for (const x of items) counts.set(x, (counts.get(x) ?? 0) + 1);
  let best: [string, number] | null = null;
  for (const [k, n] of counts) if (!best || n > best[1]) best = [k, n];
  return best;
}
