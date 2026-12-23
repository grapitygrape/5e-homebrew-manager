// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-standing.ts — what an item's bearer simply has, when
 * only its text says so.
 *
 * INTENT
 *   5etools has fields for some of what an item gives (`resist`,
 *   `bonusSavingThrow`) and none for the rest: senses, advantage on a kind of
 *   check or save, languages; and a creator may leave the fields out. The
 *   rules word a lasting benefit one way, "While wearing this ring, you have
 *   Darkvision with a range of 60 feet and Advantage on Dexterity (Stealth)
 *   checks", so that phrase is read.
 *
 * WHAT IT LEAVES ALONE
 *   - Anything with a condition of its own ("while underwater", "from
 *     nonmagical attacks", "checks that rely on sight", "when you are hit"),
 *     a choice ("fire or cold"), or for a time.
 *   - A named section, which may be a power to use or a later stage of the
 *     item; a list under "you gain the following benefits:" is read.
 *   - Armor Class and other bonuses: the record's fields have those, and
 *     reading them again would count them twice.
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved item; output is data, with the sentences.
 *   - `takeBenefits` reads the benefits in one sentence; `item-timed.ts` uses it
 *     for those that last a while ("For 1 hour, you have …").
 */
import type { Entity } from '../entity.ts';
import { DAMAGE_TYPES } from './dice.ts';
import { isOtherForm } from './item-text.ts';
import { sentences, untag } from './text.ts';

export type Sense = 'blindsight' | 'darkvision' | 'tremorsense' | 'truesight';
type Ability = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha';

export interface Standing {
  /** Senses, by how far they reach in feet. */
  senses: Partial<Record<Sense, number>>;
  resist: string[];
  immune: string[];
  conditionImmune: string[];
  /** Advantage on every roll of a kind. */
  advantage: {
    saves: (Ability | 'death' | 'concentration')[];
    checks: Ability[];
    /** Skills by name, in lower case: "sleight of hand". */
    skills: string[];
    initiative: boolean;
  };
  /** Languages by name, in lower case. */
  languages: string[];
  /** The sentences that say it. */
  quotes: string[];
}

const list = (names: readonly string[], joined: string) =>
  `(?:${names.join('|')})(?:(?:,\\s*(?:${joined}\\s+)?|\\s+${joined}\\s+)(?:${names.join('|')}))*`;
const CONDITIONS = [
  'blinded',
  'charmed',
  'deafened',
  'frightened',
  'grappled',
  'incapacitated',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'unconscious',
];
const ABILITIES = [
  'Strength',
  'Dexterity',
  'Constitution',
  'Intelligence',
  'Wisdom',
  'Charisma',
];
/** Languages a book of rules names; a creator's own isn't one dnd5e has. */
const LANGUAGES = [
  'Common Sign Language',
  'Common',
  'Draconic',
  'Dwarvish',
  'Elvish',
  'Giant',
  'Gnomish',
  'Goblin',
  'Halfling',
  'Orc',
  'Abyssal',
  'Celestial',
  'Deep Speech',
  'Druidic',
  'Infernal',
  'Primordial',
  'Aquan',
  'Auran',
  'Ignan',
  'Terran',
  'Sylvan',
  'Undercommon',
];

const HAS_IT =
  "(?:(?:you(?:'re| are)\\s+)?(?:(?:attuned to and\\s+)?(?:wearing|holding|carrying)|attuned to)|you\\s+(?:wear|hold|carry))";
/** The item by a plain name: "this ring", "these magic bracers", "it"; not
 * one in a state ("the wreath in its dormant state"). */
const ITEM =
  "(?:it|(?:the|this|these|your)(?:\\s+(?!in\\b|with\\b|while\\b|and\\b)[\\w'-]+){1,4}?)";
/** "While wearing this ring, you have …", "You have … while you wear this
 * armor": what comes after "you". */
const STANDING = [
  new RegExp(
    `^while\\s+${HAS_IT}\\s+${ITEM},?\\s+you(\\s+(?:also\\s+)?(?:have|gain|are|can)|'re)(\\s+.+)$`,
    'i',
  ),
  new RegExp(
    `^you(\\s+(?:also\\s+)?(?:have|gain|are|can)|'re)(\\s+.+?)\\s+while\\s+${HAS_IT}\\s+${ITEM}\\.?$`,
    'i',
  ),
];
/** "While you wear the cloak, you gain the following benefits:". */
const LISTED = new RegExp(
  `^while\\s+${HAS_IT}\\s+${ITEM},?\\s+you\\s+(?:also\\s+)?(?:have|gain)\\s+the\\s+following\\s+(?:benefits|properties)\\s*[:.]?$`,
  'i',
);
/** What may follow a benefit: the end, or the next one; not a limit on it
 * ("from nonmagical attacks", "while underwater", "for 1 hour"). */
const ENDS =
  '(?=[.;]?$|,?\\s+(?:and|as(?!\\s+long)|or\\s+if\\s+you\\s+already)\\b|,\\s+(?!(?:while|if|when|unless|until|except|provided|as\\s+long\\s+as|for|but|during|within|made|that)\\b))';
const SENSE_IN = new RegExp(
  `\\b(blindsight|darkvision|tremorsense|truesight)\\s+(?:(?:out\\s+to|with|within|to)\\s+)?(?:an?\\s+(?:range|radius)\\s+of\\s+)?(\\d+)\\s+feet\\b${ENDS}`,
  'gi',
);
const CONDITION_LIST = list(CONDITIONS, '(?:and|or)');
/** "fire and cold damage", "fire damage, cold damage, and acid damage", and
 * perhaps "and the poisoned condition"; "fire or cold damage" is a choice. */
const DAMAGE_IN = new RegExp(
  `\\b(resistance|resistant|immunity|immune)\\s+to\\s+(${list(
    DAMAGE_TYPES.map((t) => `${t}(?:\\s+damage)?`),
    'and',
  )})(?<=damage)(?:\\s+and\\s+(?:to\\s+)?the\\s+(${CONDITION_LIST})\\s+conditions?)?${ENDS}`,
  'gi',
);
const CONDITION_IN = new RegExp(
  `\\b(?:immunity|immune)\\s+to\\s+(?:the\\s+(${CONDITION_LIST})\\s+conditions?|being\\s+(${CONDITION_LIST}))${ENDS}`,
  'gi',
);
const NAMED_CHECK = `(?:${ABILITIES.join('|')})\\s+\\([A-Z][\\w ]+\\)`;
const CHECKS = `(${list([NAMED_CHECK, ...ABILITIES], '(?:and|or)')})\\s+checks`;
const SAVES = `(${list([...ABILITIES, 'death'], '(?:and|or)')})\\s+saving\\s+throws`;
const ROLLS = `(?:all\\s+)?(?:${CHECKS}|${SAVES}|initiative(?:\\s+(?:rolls|checks))?)`;
/** "advantage on Dexterity (Stealth) checks and Dexterity saving throws". */
const ADVANTAGE_IN = new RegExp(
  `\\badvantage\\s+on\\s+(${ROLLS}(?:(?:,\\s*(?:and\\s+)?|\\s+and\\s+)${ROLLS})*)(?:\\s+you\\s+make)?${ENDS}`,
  'gi',
);
const CONCENTRATION_IN =
  /\badvantage\s+on\s+constitution\s+saving\s+throws\s+(?:that\s+)?(?:you\s+)?(?:make\s+|made\s+)?to\s+maintain\s+(?:your\s+)?concentration\b(?:\s+on\s+(?:a\s+)?spells?\b)?/gi;
const LANGUAGES_IN = new RegExp(
  `\\bcan\\s+(?:also\\s+)?speak\\b(?:,?\\s*(?:and\\s+)?(?:read|write|understand)\\b)*,?\\s+(?:the\\s+)?(${list(LANGUAGES, '(?:and|or)')})(?:\\s+languages?)?${ENDS}`,
  'gi',
);
/** Words before a benefit that make it one the bearer has to earn: "you gain
 * a +1 bonus to AC, and when you are hit you have resistance to …", or give
 * something else ("and your equipment is immune to acid damage"). */
const EARNED =
  /\b(?:when|whenever|if|unless|until|once|after|while|is|are(?!\s*$)|dis(?=advantage))\b/i;

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/\s+damage\b/g, '')
    .split(/,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+/);
const abilityKey = (name: string) => name.slice(0, 3).toLowerCase() as Ability;

/** "While holding the scepter, …" of a sword that can become one. */
const inOtherForm = (sentence: string, rec: Entity): boolean => {
  const named = new RegExp(
    `\\bwhile\\s+${HAS_IT}\\s+(${ITEM})(?:,|\\s+you\\b|\\.?$)`,
    'i',
  ).exec(sentence)?.[1];
  return !!named && isOtherForm(named, rec);
};

/** The sentences that say what the bearer has: the item's own paragraphs,
 * and the entries of a list one of them leads into. */
function* said(rec: Entity): Generator<{ quote: string; has: string }> {
  let listed = false;
  for (const e of Array.isArray(rec.entries) ? rec.entries : []) {
    if (typeof e === 'string') {
      const all = sentences(untag(e));
      for (const quote of all) {
        const m = STANDING.map((rx) => rx.exec(quote)).find(Boolean);
        if (m && !inOtherForm(quote, rec))
          yield { quote, has: `${m[1]}${m[2]}` };
      }
      listed = LISTED.test(all.at(-1) ?? '') && !inOtherForm(all.at(-1)!, rec);
      continue;
    }
    const items = (e as { items?: unknown[] } | null)?.items;
    if (listed && Array.isArray(items))
      for (const i of items) {
        if (typeof i !== 'string') continue;
        const all = sentences(untag(i));
        // More than the benefit: a use, or a limit on it.
        const m = /^you(\s+(?:have|gain|are|can)|'re)(\s+.+)$/i.exec(all[0]);
        if (m && all.length === 1) yield { quote: all[0], has: m[1] + m[2] };
      }
    listed = false;
  }
}

/** Where in a sentence something was read: from, to. */
export type Span = [from: number, to: number];

export const emptyStanding = (): Standing => ({
  senses: {},
  resist: [],
  immune: [],
  conditionImmune: [],
  advantage: { saves: [], checks: [], skills: [], initiative: false },
  languages: [],
  quotes: [],
});

/** Adds to `out` every benefit in what a sentence says the bearer has (" have
 * Darkvision out to 60 feet and …"), and says where each was read. */
export function takeBenefits(
  has: string,
  out: Standing,
  defenses = true,
): Span[] {
  const given = (rx: RegExp) =>
    [...has.matchAll(rx)].filter((m) => {
      // Something they can do comes first, unless it is to speak a language.
      const before = has
        .slice(0, m.index)
        .replace(LANGUAGES_IN, '')
        // "you are immune to … and have resistance to …".
        .replace(/^\s+(?:also\s+)?are\b/, '');
      return !EARNED.test(before) && !/\bcan\b/i.test(before);
    });
  const spans: Span[] = [];
  const each = (rx: RegExp, take: (m: RegExpExecArray) => void) => {
    for (const m of given(rx)) {
      take(m);
      // "Resistance to poison damage and the poisoned condition": dnd5e has no
      // resistance to a condition, so that part isn't read.
      const tail = /^resist.*?(\s+and\s+(?:to\s+)?the\s+.*)$/i.exec(m[0])?.[1];
      spans.push([m.index, m.index + m[0].length - (tail?.length ?? 0)]);
    }
  };
  each(SENSE_IN, (m) => {
    out.senses[m[1].toLowerCase() as Sense] = Number(m[2]);
  });
  if (defenses) {
    each(DAMAGE_IN, (m) => {
      const resists = /^r/i.test(m[1]);
      out[resists ? 'resist' : 'immune'].push(...words(m[2]));
      if (m[3] && !resists) out.conditionImmune.push(...words(m[3]));
    });
    each(CONDITION_IN, (m) => out.conditionImmune.push(...words(m[1] ?? m[2])));
  }
  each(ADVANTAGE_IN, ([, rolls]) => {
    for (const m of rolls.matchAll(new RegExp(CHECKS, 'gi')))
      for (const c of m[1].matchAll(
        new RegExp(`${NAMED_CHECK}|${ABILITIES.join('|')}`, 'gi'),
      )) {
        const skill = /\(([^)]+)\)/.exec(c[0])?.[1];
        if (skill) out.advantage.skills.push(skill.toLowerCase());
        else out.advantage.checks.push(abilityKey(c[0]));
      }
    for (const m of rolls.matchAll(new RegExp(SAVES, 'gi')))
      for (const w of words(m[1]))
        out.advantage.saves.push(w === 'death' ? w : abilityKey(w));
    if (/\binitiative\b/i.test(rolls)) out.advantage.initiative = true;
  });
  each(CONCENTRATION_IN, () => out.advantage.saves.push('concentration'));
  each(LANGUAGES_IN, (m) => out.languages.push(...words(m[1])));
  return spans;
}

/** What the text says the bearer has for as long as they have the item.
 * `defenses`: whether resistances and immunities are wanted (the record has
 * no field for them). */
export function readStanding(
  rec: Entity,
  { defenses = true }: { defenses?: boolean } = {},
): Standing {
  const out = emptyStanding();
  for (const { quote, has } of said(rec))
    if (takeBenefits(has, out, defenses).length) out.quotes.push(quote);
  return out;
}
