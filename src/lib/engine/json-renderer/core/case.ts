// Generated copy, edits will be replaced.
/**
 * src/core/case.ts — upstream's string casing (js/utils.js): `uppercaseFirst`
 * and `StrUtil.toTitleCase`, exact ports.
 *
 * toTitleCase keeps upstream's quirk of title-casing inside tags after the
 * tag name: "{@item longsword|phb}" becomes "{@item Longsword|Phb}".
 */

export const uppercaseFirst = (s: string) =>
  s.charAt(0).toUpperCase() + s.slice(1);

// Minor words stay lowercase unless first or last.
const LOWER_WORDS =
  'a an the and but or for nor as at by for from in into near of on onto to with over von between per beyond among';
// Initialisms stay uppercase.
const UPPER_WORDS = 'Id Tv Dm Ok Npc Pc Tpk Wip Dc D&d Ac Hp';
const UPPER_WORDS_PLURAL = 'Ids Tvs Dms Oks Npcs Pcs Tpks Wips Dcs';

const RE_INITIAL = /(?<!{[@=])(\b\w+[^-—\s/|]*) */g;
const RE_COMPOUND_LOWER = /([a-z]-(?:Like|Kreen|Toa))/g;
const RE_POST_PUNCT = /([;:?!.])(\s*)(\S)/g;
const RE_LOWER = new RegExp(
  `\\s(${LOWER_WORDS.split(' ').join('|')})(?=\\s)`,
  'gi',
);
const RE_UPPER = new RegExp(`\\b(${UPPER_WORDS.split(' ').join('|')})\\b`, 'g');
const RE_UPPER_PLURAL = new RegExp(
  `\\b(${UPPER_WORDS_PLURAL.split(' ').join('|')})\\b`,
  'g',
);

export const toTitleCase = (s: string) =>
  s
    .replace(
      RE_INITIAL,
      (m) => m.charAt(0).toUpperCase() + m.slice(1).toLowerCase(),
    )
    .replace(RE_LOWER, (m) => m.toLowerCase())
    .replace(RE_UPPER, (m) => m.toUpperCase())
    .replace(
      RE_UPPER_PLURAL,
      (m) => `${m.slice(0, -1).toUpperCase()}${m.slice(-1).toLowerCase()}`,
    )
    .replace(RE_COMPOUND_LOWER, (m) => m.toLowerCase())
    .replace(RE_POST_PUNCT, (_, a, b, c) => `${a}${b}${c.toUpperCase()}`);

const IRREGULAR_PLURALS: Record<string, string> = Object.fromEntries(
  "aarakocra cactus:cacti child:children dao die:dice djinni:djinn drow duergar dwarf:dwarves efreeti:efreet el'tael eladrin elf:elves erinyes fey foot:feet foulspawn genasi goose:geese incubus:incubi ki kenku larva:larvae lizardfolk man:men merfolk merrow mouse:mice oni ox:oxen person:people sahuagin sheep slaad:slaadi succubus:succubi svirfneblin tael thri-kreen tooth:teeth undead wolf:wolves woman:women xorn yuan-ti"
    .split(' ')
    .map((w) => {
      const [one, many = one] = w.split(':');
      return [one, many];
    }),
);

/** The plural in the original's case, as upstream's StrUtil._getMatchedCase. */
function matchCase(original: string, other: string) {
  if (original.toLowerCase() === original) return other;
  if (original.toUpperCase() === original) return other.toUpperCase();
  if (toTitleCase(original) === original) return toTitleCase(other);
  return other;
}

/** Upstream's StrUtil.toPlural: "foot" → "feet", "Torch" → "Torches". */
export function toPlural(s: string): string {
  const plural =
    IRREGULAR_PLURALS[s.toLowerCase()] ??
    (/(s|x|z|ch|sh)$/i.test(s)
      ? `${s}es`
      : /[bcdfghjklmnpqrstvwxyz]y$/i.test(s)
        ? `${s.slice(0, -1)}ies`
        : `${s}s`);
  return matchCase(s, plural);
}

const IRREGULAR_SINGULARS: Record<string, string> = Object.fromEntries(
  Object.entries(IRREGULAR_PLURALS).map(([one, many]) => [many, one]),
);

/** Upstream's StrUtil.toSingle: "feet" → "foot", "Torches" → "Torch". */
export function toSingle(s: string): string {
  const irregular = IRREGULAR_SINGULARS[s.toLowerCase()];
  if (irregular) return matchCase(s, irregular);
  if (/(axe)s$/i.test(s)) return s.replace(/(axe)s$/i, '$1');
  if (/(s|x|z|ch|sh)es$/i.test(s)) return s.slice(0, -2);
  if (/[bcdfghjklmnpqrstvwxyz]ies$/i.test(s)) return `${s.slice(0, -3)}y`;
  return s.replace(/s$/i, '');
}
