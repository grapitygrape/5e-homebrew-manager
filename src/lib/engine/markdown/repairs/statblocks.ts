// Generated copy of 5e-markdown src/repairs/statblocks.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * repairs/statblocks.ts — stat block and spell-list layout.
 *
 * Fixes the converter needs before it can split a stat block into entries:
 * entries glued onto one line, spell-level lines run together, "At-will"
 * spellings, footnotes stuck to a spell line. Notes don't need these; they
 * read fine either way, so the "notes" profile leaves them out.
 */
import type { RepairLog } from '../log.ts';
import { replaceCount } from '../text.ts';

/** "Cantrips (at will):", "At will:", "3/day each:", "1st level (4 slots):" */
const LEVEL = String.raw`(?:Cantrips \(at[ -]will\)|At[ -]will|\d+/day(?: each)?|\d(?:st|nd|rd|th)(?: [Ll]evel)? \(\d+ slots?\))`;

type Step = [step: string, what: string, rx: RegExp, to: string];

const STEPS: Step[] = [
  [
    'section-label-glued',
    'section label glued to its first entry',
    /^(Actions|Bonus Actions|Reactions|Legendary Actions)\s+(\*\*)/gm,
    '$1\n\n$2',
  ],
  [
    'entry-glued',
    'entry glued to the previous one',
    /(?<=[.!?)]) (\*\*[A-Z][^*\n]{1,60}?(?:\*\*\.|\.\*\*) ?(?:[A-Z]|\*Melee|\*Ranged))/g,
    '\n\n$1',
  ],
  [
    'spell-levels-glued',
    'spell levels glued on one line',
    /(\*)\s+(\d+\/day(?: each)?:|At will:)/g,
    '$1\n\n$2',
  ],
  [
    'quoted-entries',
    '"> " before stat block entries',
    /^>\s*(\*\*[^*]+\*\*\s*[.(])/gm,
    '$1',
  ],
  [
    'slot-lines-glued',
    'spell slot lines glued on one line',
    /(?<=[a-z)*]) (\d(?:st|nd|rd|th) (?:level )?\(\d+ slots?\):)/g,
    '\n\n$1',
  ],
  [
    'numbered-options',
    'numbered option split from its name',
    /^- (\d+)\.\s*\n+\*\*([^*\n]+?)\.?\*\*\.?/gm,
    '- **$1. $2.**',
  ],
  [
    'day-dash',
    '"1/day each -" written with a dash',
    /(\d+\/day(?: each)?) [-–—] /g,
    '$1: ',
  ],
  ['at-will', '"At-will" label', /\bAt-will\b/g, 'At will'],
  [
    'level-dash',
    'spell-level label followed by a dash',
    new RegExp(`(^|(?<=[a-z),.*:] ))(${LEVEL}) [-–—] (?=\\*?[a-z])`, 'gm'),
    '$1$2: ',
  ],
  [
    'level-glued',
    'spell-level label glued into a line',
    new RegExp(`(?<=[a-z),.*:]) +(${LEVEL}:)`, 'g'),
    '\n\n$1',
  ],
  [
    'footnote-glued',
    'footnote glued to a spell line',
    new RegExp(
      `^(${LEVEL}:[^\\n]*?\\S)\\s{2,}(\\\\?\\*[A-Za-z][^\\n]*)$`,
      'gm',
    ),
    '$1\n\n$2',
  ],
  [
    'spell-list-broken',
    'spell list broken after a comma',
    new RegExp(`^(${LEVEL}:[^\\n]*,)\\n\\n(?=[a-z*])`, 'gm'),
    '$1 ',
  ],
  ['area-key-typo', '"[4}" keyed-area typo', /\[(\d+)\}/g, '[$1]'],
  [
    'attack-emphasis',
    'attack name and attack label in one emphasis',
    /\*([A-Z][^*\n]{1,40}?)\.\s+((?:Melee or Ranged|Melee|Ranged) (?:Weapon|Spell) Attack:?)\*/g,
    '*$1.* *$2*',
  ],
];

/** Every stat block layout fix, in order. */
export function statblockLayout(md: string, log?: RepairLog): string {
  let out = md;
  for (const [step, what, rx, to] of STEPS) {
    let n: number;
    [out, n] = replaceCount(out, rx, to);
    log?.add(step, what, n);
  }
  return out;
}
