// Generated copy, edits will be replaced.
/**
 * src/foundry/read/bonus-limit.ts — when an item's bonus to its bearer
 * counts, if its text says it doesn't always.
 *
 * INTENT
 *   A record's `bonusAc` or `bonusSavingThrow` is only a number; the text
 *   beside it may give that number "against ranged attacks", "until the
 *   start of your next turn", "if you are wearing no armor" or to one kind
 *   of saving throw. Written as a lasting bonus to everything, it would
 *   count when it shouldn't. This reads what the text ties it to.
 *
 *   `grantLimit` reads the same of what the fields `resist`, `immune`,
 *   `conditionImmune` and `modifySpeed` give: "a flying speed of 60 feet
 *   for 1 hour", "immunity to fire damage until the start of your next
 *   turn".
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved item.
 *   - Having the item is no limit: wearing, holding or carrying it, being
 *     near it, using it as a focus, or being of the class it is made for.
 *   - One sentence that gives the bonus with no limit settles it, and a
 *     bonus the text doesn't state has none.
 */
import type { Entity } from '../entity.ts';
import { sentences, strings, untag } from './text.ts';

/** What a bonus is added to, by the field that gives it. */
const TO = {
  ac: '(?:Armou?r Class|AC)',
  save: 'saving throws?',
  check: 'ability checks?',
  spellAttack: 'spell attack rolls?',
  spellDc: '(?:(?:spell )?save|saving throw) DCs?',
};
export type BonusKind = keyof typeof TO;

export type SaveKind = 'str' | 'dex' | 'con' | 'int' | 'wis' | 'cha' | 'death';

export interface BonusLimit {
  /** It counts only with no armor on, no shield held, or both. */
  armor?: false;
  shield?: false;
  /** Anything else it depends on, in the text's words ("against ranged
   * attacks"). */
  other?: string;
  /** Only these saving throws. */
  saves?: SaveKind[];
}

const ARE_NOT = "(?:aren['’]t|are not|not|don['’]t|do not)";
const NO_ARMOR = new RegExp(
  `\\b(?:no armou?r|unarmou?red|${ARE_NOT} wear(?:ing)?(?: any)? armou?r)\\b`,
  'i',
);
const NO_SHIELD = new RegExp(
  `\\b(?:no shield|no armou?r (?:or|and) (?:a )?shield|${ARE_NOT} (?:using|use|wielding|wield|holding|hold) a shield|armou?r or (?:use|wield|hold) a shield)\\b`,
  'i',
);

const HAS = '(?:wear|wield|hold|carry|us)(?:e|ing)?|attuned to';
/** Words that say no more than having the item, or who it is made for. */
const HAVING = [
  // "used as a spellcasting focus", before "using this staff".
  /\bus(?:e|ed|ing) (?:(?:it|(?:the|this)\b[ \w'’-]*?) )?as an? [\w ]*?focus\b(?: for (?:your )?[\w ]+ spells)?/gi,
  new RegExp(
    `\\b(?:${HAS})(?: (?:or|and) (?:${HAS}))? (?:(?:it|them)(?: as an? \\w+)?|(?:the|this|these|your|both)\\b(?:(?! (?:against|if|while|when|until|and|or|for|in|that|covered)\\b)[ \\w'’-])*(?: covered in [\\w ]+)?)`,
    'gi',
  ),
  /\b(?:it|(?:the|this)\b[ \w'’-]*?) (?:is (?:on your (?:person|skin)|attached|applied on your skin|within \d+ feet of you)|orbits your head)\b/gi,
  /\bin possession of (?:the|this) [\w'’-]+/gi,
  /\byou (?:are|aren['’]t|are not) an? [\w, ]+/gi,
  // A curse the item puts on whoever has it, one inside its bearer.
  /\bcursed\b|\binside your (?:body|chest)\b/gi,
  /\bha(?:ve|ving) it on your person\b/gi,
  // Awake enough for it to matter.
  /\b(?:conscious|(?:not|aren['’]t) incapacitated)\b/gi,
];
/** "Attuned to both the crown and the ring": more than this item. */
const TWO_ITEMS = /\bboth (?:the|this) [\w' -]+? and \w+/i;
/** What the sentence before sets off: no words to name a limit by. */
const USED = 'when you use it';
const TRIGGERED = /^(?:when|if|once) you do(?: so)?$/i;
const LINKS =
  /\b(?:while|when|if|and|or|also|you['’]re|you|are|being|at the same time|as long as|in this way|in (?:either|each) hand|on|a|wear(?:ing)?|using|use|wield|hold|do|don['’]t|aren['’]t|not|no|shield|armou?r)\b|[,.;:\s]/gi;

/** Every sentence of the text with what introduces it ("While raging, you
 * gain the following benefits:") and whether it is a table's: one result
 * of many. */
function* said(
  node: unknown,
  intro = '',
  table = false,
): Generator<{ text: string; intro: string; table: boolean }> {
  if (typeof node === 'string')
    for (const text of sentences(untag(node))) yield { text, intro, table };
  else if (Array.isArray(node)) {
    let before = '';
    for (const n of node) {
      const list = !!n && typeof n === 'object' && !(n as Entity).name;
      yield* said(n, list && before ? before : intro, table);
      before =
        typeof n === 'string' && /:\s*$/.test(n)
          ? (sentences(untag(n)).pop() ?? '')
          : '';
    }
  } else if (node && typeof node === 'object') {
    const e = node as Record<string, unknown>;
    if (e.type === 'table')
      for (const s of strings(e)) yield* said(s, intro, true);
    else
      for (const k of ['entries', 'items', 'entry'])
        yield* said(e[k], intro, table);
  }
}

const IN_STATE = /\(\w+\)$/;
const STATE =
  /\b(?:(?:it|(?:the|this)\b[ \w'’-]*?) (?:is in|reaches) |in )(?:its|an?|the) \w+ state\b/gi;

/** What a limit says beyond having the item, armor and shields aside. */
function beyond(clause: string, name: string): string {
  if (TWO_ITEMS.test(clause) || TRIGGERED.test(clause.trim())) return clause;
  let left = clause.replace(NO_SHIELD, ' ').replace(NO_ARMOR, ' ');
  // Its own name ("while holding Brinefang"). A version of it in one state
  // ("… (Dormant)") has what its record gives, whatever state the text says
  // gave it first ("when the ring reaches an awakened state").
  const own = name.replace(/\s*\(.*/, '');
  if (own)
    left = left.split(new RegExp(own.replace(/\W/g, '\\$&'), 'i')).join('it');
  if (IN_STATE.test(name)) left = left.replace(STATE, ' ');
  for (const rx of HAVING) left = left.replace(rx, ' ');
  return left.replace(LINKS, '');
}

const LEAD =
  /^\W*(?:(?:in addition|additionally|also|however), )?((?:while|when|if|as long as|once|until|during|for (?:the (?:next|duration)|that|its|this|\d+|one|an?)\b)[^,]*),/i;
/** Doing something to get it ("you can use an action to gain"). */
const DOING =
  /\b(?:as an?|(?:use|take|using|taking) (?:an?|your)) (?:(?:bonus|magic|utilize) )?(?:re)?action\b|\bduring which time\b/i;
/** A limit after the bonus, up to what the sentence goes on to give. */
const MORE =
  /^,? ?(?:you make )?((?:against|versus|while|when|if|as long as|until|for (?:each|every|\d+|one))\b(?:(?! and (?!(?:wear|wield|hold|us|carry)|(?:is|are|no|not|you are|other|if|while)\b))[^,;.])*)/i;
/** The other things the same bonus is added to ("AC and saving throws"). */
const ALSO_TO =
  /^(?:,? (?:and|or) (?:to )?(?:your |all |the )?(?:Armou?r Class|AC|ability checks|(?:\w+ )?saving throws|attack rolls|spell attack rolls|(?:spell )?save DC))+/i;

/** The limit in the words before and after a stated bonus, or null. */
function limitIn(
  before: string[],
  after: string,
  name: string,
): BonusLimit | null {
  const clauses = before.flatMap((b) => LEAD.exec(b)?.[1] ?? []);
  let rest = after.replace(ALSO_TO, '');
  for (let m = MORE.exec(rest); m; m = MORE.exec(rest)) {
    clauses.push(m[1]);
    rest = rest.slice(m[0].length);
  }
  const other = clauses
    .filter((c) => beyond(c, name))
    .map((c) => (TRIGGERED.test(c.trim()) ? USED : c.trim()));
  if (!other.length && before.some((b) => DOING.test(b))) other.push(USED);
  if (other.length) return { other: other.join(', ') };
  const armor = clauses.some((c) => NO_ARMOR.test(c));
  const shield = clauses.some((c) => NO_SHIELD.test(c));
  return armor || shield
    ? { ...(armor && { armor: false }), ...(shield && { shield: false }) }
    : null;
}

/** What the words that lead up to something tie it to, beyond having the
 * item: "While you wave the pennant, …", or null. */
export const limitBefore = (rec: Entity, before: string): string | null => {
  const clause = LEAD.exec(before)?.[1].trim();
  return clause && beyond(clause, String(rec.name ?? '')) ? clause : null;
};

const SAVES: [SaveKind, string][] = [
  ['str', 'Strength'],
  ['dex', 'Dexterity'],
  ['con', 'Constitution'],
  ['int', 'Intelligence'],
  ['wis', 'Wisdom'],
  ['cha', 'Charisma'],
  ['death', 'death'],
];
/** The saving throws a stated bonus names ("+1 bonus to Intelligence saving
 * throws"), none when it names no ability. */
function namedSaves(stated: string): SaveKind[] {
  const names = SAVES.map(([, n]) => n).join('|');
  const m = new RegExp(
    `((?:(?:${names})(?:, (?:and )?| and | or )?)+) saving throws?$`,
    'i',
  ).exec(stated);
  return m
    ? SAVES.filter(([, n]) => new RegExp(n, 'i').test(m[1])).map(([k]) => k)
    : [];
}

/**
 * What the text ties a bonus of `n` to, or null when it always counts (or
 * the text doesn't state it).
 */
export function bonusLimit(
  rec: Entity,
  to: BonusKind,
  n: number,
): BonusLimit | null {
  const states = new RegExp(
    `\\+${Math.abs(n)} bonus (?:to|on) (?:(?!\\b(?:against|you|advantage)\\b)[ ,\\w'’-]){0,60}?${TO[to]}\\b`,
    'i',
  );
  return settle(rec, states, (stated) => {
    const saves = to === 'save' ? namedSaves(stated) : [];
    return saves.length ? { saves } : {};
  });
}

/** "If you already have a flying speed, …" gives none. */
const HAD = /^\W*if you (?:already )?ha(?:ve|d) [^,]*$/i;

/** "You lose the flying speed" when it ends: nor does that. */
const LOST = /\blos(?:e|es|ing) (?:the|this|your|its|that)\s+$/i;

/** One place the text states something, and what it ties it to. */
export interface Statement {
  /** What `states` matched. */
  match: RegExpExecArray;
  /** The sentence. */
  text: string;
  /** One result of a table's many. */
  table: boolean;
  limit: BonusLimit | null;
}

/** Every sentence of the text that states something, with its limit. */
export function statements(rec: Entity, states: RegExp): Statement[] {
  const name = String(rec.name ?? '');
  // A deck does what the card drawn from it says.
  const deck = /\{@card /.test(JSON.stringify(rec.entries ?? ''));
  return [...said(rec.entries)].flatMap(({ text, intro, table }) => {
    const match = states.exec(text);
    const lead = match && text.slice(0, match.index);
    if (!match || HAD.test(lead!) || LOST.test(lead!)) return [];
    const limit = deck
      ? { other: 'by a card drawn from it' }
      : limitIn(
          [intro, text.slice(0, match.index)],
          text.slice(match.index + match[0].length),
          name,
        );
    return [{ match, text, table, limit }];
  });
}

/** The statement that settles a limit: one with none, else the first; one
 * on a table only when no other is made. */
export function settled<T extends { table: boolean; limit: BonusLimit | null }>(
  found: T[],
): T | undefined {
  const own = found.filter((f) => !f.table);
  if (own.length) return own.find((f) => !f.limit) ?? own[0];
  return found.length
    ? { ...found[0], limit: { other: 'by a result on its table' } }
    : undefined;
}

/** The limit the text puts on what `states` finds, or null when it puts
 * none (or doesn't state it). `more` reads the statement itself. */
const settle = (
  rec: Entity,
  states: RegExp,
  more: (stated: string) => BonusLimit = () => ({}),
): BonusLimit | null =>
  settled(
    statements(rec, states).map((s) => {
      const limit = { ...s.limit, ...more(s.match[0]) };
      return { ...s, limit: Object.keys(limit).length ? limit : null };
    }),
  )?.limit ?? null;

/** What a record's fields give its bearer besides bonuses. */
export type GrantKind =
  'resist' | 'immune' | 'vulnerable' | 'conditionImmune' | 'speed';

const WORDS: Record<Exclude<GrantKind, 'speed'>, string> = {
  resist: 'resistan(?:ce|t)',
  immune: 'immun(?:ity|e)',
  vulnerable: 'vulnerab(?:ility|le)',
  conditionImmune: 'immun(?:ity|e)',
};
const TYPES =
  'acid|bludgeoning|cold|fire|force|lightning|necrotic|piercing|poison|psychic|radiant|slashing|thunder';
const CHANGED_SPEED =
  'doubles? your (?:walking |movement )?speed|your (?:walking |movement )?speeds? (?:is doubled|doubles|becomes|increases?|is increased)(?: (?:by|to))?(?: \\d+ feet)?|bonus to your (?:walking )?speeds?';
const SPEED: Record<string, string> = {
  walk: CHANGED_SPEED,
  '*': CHANGED_SPEED,
  fly: 'fly(?:ing)?',
  swim: 'swim(?:ming)?',
  climb: 'climb(?:ing)?',
  burrow: 'burrow(?:ing)?',
};

/** The words that give `what` (a damage type, a condition, a speed). */
function given(kind: GrantKind, what: string): RegExp {
  if (kind === 'speed') {
    const s = SPEED[what] ?? what;
    return new RegExp(
      /^(?:walk|\*)$/.test(what)
        ? `\\b(?:${s})`
        : `\\b${s} speed(?: of \\d+ feet| equal to (?:your|twice your) [\\w ]*?speed)?`,
      'i',
    );
  }
  const list = `(?:to|against) (?:(?:being|any|all|the|both|and|or|nonmagical|${TYPES}|\\w+ed),? )*?`;
  const stated = `\\b${WORDS[kind]} ${list}${what}\\b(?:,? (?:and |or )?(?:${TYPES}|\\w+ed)\\b)*(?: (?:damage|conditions?))?(?: from nonmagical \\w+)?`;
  return new RegExp(
    kind === 'conditionImmune'
      ? `${stated}|\\b(?:can['’]t|cannot) be (?:\\w+,? (?:or )?)*?${what}\\b(?:,? or \\w+ed)*`
      : stated,
    'i',
  );
}

/**
 * What the text ties a resistance, an immunity or a speed the record's
 * fields give to, as `bonusLimit` does.
 */
export const grantLimit = (
  rec: Entity,
  kind: GrantKind,
  what: string,
): BonusLimit | null => settle(rec, given(kind, what));

/**
 * Whether the text gives one of several damage types, not all of them:
 * "resistance to a damage type of your choice", "to acid, cold or fire
 * damage (your choice)". False when it gives one of them outright.
 */
export function oneOfTypes(
  rec: Entity,
  kind: 'resist' | 'immune' | 'vulnerable',
  types: string[],
): boolean {
  if (types.length < 2) return false;
  const one = new RegExp(
    `\\b${WORDS[kind]} (?:to|against) (?:one of\\b|(?:an?|one|the|that|this|its)\\b[^.]{0,60}?\\btype\\b|(?:(?:${TYPES}),? )+or (?:${TYPES})\\b)`,
    'i',
  );
  const texts = [...said(rec.entries)].map((s) => s.text);
  return (
    texts.some((t) => one.test(t)) &&
    !texts.some(
      (t) => types.some((type) => given(kind, type).test(t)) && !one.test(t),
    )
  );
}
