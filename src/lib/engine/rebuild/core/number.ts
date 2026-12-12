// Generated copy of 5etools-rebuild src/core/number.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/number.ts — numbers as upstream prints them (js/parser.js,
 * js/utils.js): vulgar fractions ("½"), plain fractions ("1/3") and
 * grouped decimals ("3,000").
 */

const VULGARS: Record<string, string> = {
  '125': '⅛',
  '2': '⅕',
  '25': '¼',
  '375': '⅜',
  '4': '⅖',
  '5': '½',
  '6': '⅗',
  '625': '⅝',
  '75': '¾',
  '8': '⅘',
  '875': '⅞',
};

const RECURRING: [number, string][] = [
  [1 / 3, '⅓'],
  [2 / 3, '⅔'],
  [1 / 6, '⅙'],
  [5 / 6, '⅚'],
];

/** Upstream's Parser.numberToVulgar: 1.5 → "1½", 0.25 → "¼", 2 → "2".
 * A fraction with no glyph falls back on `numberToFractional`, or with
 * `isFallbackOnFractional: false` gives null. */
export function numberToVulgar(n: number): string;
export function numberToVulgar(
  n: number,
  opts: { isFallbackOnFractional: boolean },
): string | null;
export function numberToVulgar(
  n: number,
  { isFallbackOnFractional = true } = {},
): string | null {
  const [int, frac] = `${n}`.replace(/^-/, '').split('.');
  if (frac === undefined) return String(n);
  const pre = `${n < 0 ? '-' : ''}${int === '0' ? '' : int}`;
  const glyph =
    VULGARS[frac] ??
    RECURRING.find(
      ([v]) => Number(`0.${frac}`).toFixed(2) === v.toFixed(2),
    )?.[1];
  if (glyph) return `${pre}${glyph}`;
  return isFallbackOnFractional ? numberToFractional(n) : null;
}

const gcd = (a: number, b: number): number =>
  b < Number.EPSILON ? a : gcd(b, Math.floor(a % b));

/** Upstream's Parser.numberToFractional: 0.5 → "1/2", 3 → "3". */
export function numberToFractional(n: number): string {
  const minus = n < 0;
  const abs = Math.abs(Number(n.toFixed(6)));
  if (!abs) return `${abs}`;
  let den = 10 ** (abs.toString().length - 2);
  let num = abs * den;
  const div = gcd(num, den);
  num = Math.floor(num / div);
  den = Math.floor(den / div);
  return `${minus ? '-' : ''}${den === 1 ? String(num) : `${num}/${den}`}`;
}

const FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 5 });

/** Upstream's toLocaleStringVe, in en-US: 3000 → "3,000". */
export const formatNumber = (n: number) => FORMAT.format(n);

// --- Words ---------------------------------------------------------------------

const ONES = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const TENS = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
];
const POST_DOT_WORDS: Record<string, string> = {
  '125': 'one-eighth',
  '2': 'one-fifth',
  '25': 'one-quarter',
  '375': 'three-eighths',
  '4': 'two-fifths',
  '5': 'one-half',
  '6': 'three-fifths',
  '625': 'five-eighths',
  '75': 'three-quarters',
  '8': 'four-fifths',
  '875': 'seven-eighths',
};
const RECURRING_WORDS: [number, string][] = [
  [1 / 3, 'one-third'],
  [2 / 3, 'two-thirds'],
  [1 / 6, 'one-sixth'],
  [5 / 6, 'five-sixths'],
];

const integerText = (n: number): string =>
  n < 20
    ? ONES[n]
    : n % 10
      ? `${TENS[Math.floor(n / 10)]}-${ONES[n % 10]}`
      : TENS[n / 10];

/** Parser.numberToText, cardinal: 3 → "three", 2.5 → "two and one-half". */
export function numberToText(n: number): string {
  if (Math.abs(n) >= 100) return `${n}`;
  const abs = Math.abs(n);
  const [pre, post] = `${abs}`.split('.');
  let out: string;
  if (!post) out = integerText(abs);
  else {
    const frac =
      POST_DOT_WORDS[post] ??
      RECURRING_WORDS.find(
        ([v]) => Number(`0.${post}`).toFixed(2) === v.toFixed(2),
      )?.[1];
    out = !frac
      ? `${abs}`
      : pre === '0'
        ? frac
        : `${integerText(Math.trunc(abs))} and ${frac}`;
  }
  return `${n < 0 ? 'negative ' : ''}${out}`;
}

/** Parser.getArticle: "an" before a vowel (digits read as words). */
export const getArticle = (s: string): string =>
  /^[aeiou]/i.test(`${s}`.replace(/\d+/g, (m) => numberToText(Number(m))))
    ? 'an'
    : 'a';

// --- Challenge rating (js/parser.js) -------------------------------------------
// Shared by the creature renderer and `_copy`'s creature modes (src/core/copy.ts).

/** Upstream's VeCt.CR_CUSTOM and VeCt.CR_UNKNOWN: what crToNumber gives for
 * a CR that isn't a number, and for none. */
export const CR_CUSTOM = 100000;
export const CR_UNKNOWN = 100001;

/** Upstream's Parser.crToNumber. */
export function crToNumber(cr: unknown): number {
  if (cr === 'Unknown' || cr === '—' || cr == null) return CR_UNKNOWN;
  if (typeof cr === 'object' && (cr as Record<string, unknown>).cr)
    return crToNumber((cr as Record<string, unknown>).cr);
  if (typeof cr !== 'string') return CR_CUSTOM;
  const parts = cr.trim().split('/').filter(Boolean);
  if (!parts.length || parts.length >= 3) return CR_CUSTOM;
  if (isNaN(Number(parts[0]))) return CR_CUSTOM;
  if (parts.length === 2) {
    if (isNaN(Number(parts[1]))) return CR_CUSTOM;
    return Number(parts[0]) / Number(parts[1]);
  }
  return Number(parts[0]);
}

/** Parser.crToPb: null for a custom CR, 0 for an unknown one. */
export function crToPb(cr: unknown): number | null {
  const n = crToNumber(cr);
  if (n === CR_UNKNOWN) return 0;
  if (n === CR_CUSTOM || n < 0) return null;
  if (n < 5) return 2;
  return Math.ceil(n / 4) + 1;
}

const XP_BY_CR: Record<string, number> = {
  '0': 10,
  '1/8': 25,
  '1/4': 50,
  '1/2': 100,
  '1': 200,
  '2': 450,
  '3': 700,
  '4': 1100,
  '5': 1800,
  '6': 2300,
  '7': 2900,
  '8': 3900,
  '9': 5000,
  '10': 5900,
  '11': 7200,
  '12': 8400,
  '13': 10000,
  '14': 11500,
  '15': 13000,
  '16': 15000,
  '17': 18000,
  '18': 20000,
  '19': 22000,
  '20': 25000,
  '21': 33000,
  '22': 41000,
  '23': 50000,
  '24': 62000,
  '25': 75000,
  '26': 90000,
  '27': 105000,
  '28': 120000,
  '29': 135000,
  '30': 155000,
};

/** Parser.crToXpNumber. */
export function crToXpNumber(cr: unknown): number | null {
  if (
    cr != null &&
    typeof cr === 'object' &&
    (cr as Record<string, unknown>).xp
  )
    return (cr as Record<string, unknown>).xp as number;
  const c =
    cr && typeof cr === 'object'
      ? ((cr as Record<string, unknown>).cr ?? cr)
      : cr;
  if (c === 'Unknown' || c == null) return null;
  return XP_BY_CR[c as string] ?? null;
}

/** Parser.crToXp. */
export function crToXp(cr: unknown): string {
  if (
    cr != null &&
    typeof cr === 'object' &&
    (cr as Record<string, unknown>).xp
  )
    return formatNumber((cr as Record<string, unknown>).xp as number);
  const c = cr ? ((cr as Record<string, unknown>).cr ?? cr) : null;
  if (c === 'Unknown' || c == null || !XP_BY_CR[c as string]) return 'Unknown';
  if (c === '0') return '10';
  return formatNumber(XP_BY_CR[c as string]);
}

/** Parser.vulgarToNumber: "4½" → 4.5, "3" → 3. */
export function vulgarToNumber(str: string | number): number {
  const m = /^(?<num>\d+)?(?<vulgar>[⅛¼⅜½⅝¾⅞⅓⅔⅙⅚])?$/.exec(String(str).trim());
  const glyphs: Record<string, number> = {
    '⅛': 0.125,
    '¼': 0.25,
    '⅜': 0.375,
    '½': 0.5,
    '⅝': 0.625,
    '¾': 0.75,
    '⅞': 0.875,
    '⅓': 1 / 3,
    '⅔': 2 / 3,
    '⅙': 1 / 6,
    '⅚': 5 / 6,
  };
  const { num = '0', vulgar = '' } = m?.groups ?? {};
  return Number(num) + (glyphs[vulgar] ?? 0);
}

/** Parser.weightToFull: pounds as "1 ton, 500 lb.". */
export function weightToFull(lbs: number): string {
  const tons = Math.floor(lbs / 2000);
  const rest = lbs - 2000 * tons;
  return [
    tons ? `${tons} ton${tons === 1 ? '' : 's'}` : null,
    rest ? `${rest} lb.` : null,
  ]
    .filter(Boolean)
    .join(', ');
}
