// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-timed.ts — what using an item up gives its user for a
 * while, when only its text says so.
 *
 * INTENT
 *   A potion's whole point is often one sentence: "When you drink this potion,
 *   you gain Resistance to Fire damage for 1 hour." 5etools has fields for
 *   what an item always gives and none for how long, so that phrase is read
 *   here, and the item's button applies it for that time.
 *
 * WHAT IT LEAVES ALONE (the manager's intake asks a model)
 *   - A sentence with anything else in it: temporary hit points, a bonus to
 *     Armor Class or attacks, a choice ("fire or cold"), a condition ("while
 *     underwater"), a second time. Every word has to be a benefit, its time
 *     or how it's taken.
 *   - A time that is rolled ("1d4 hours") or ends some other way.
 *   - A benefit that waits for something the sentences before it say (a
 *     failed save, a roll, a choice), or that the next one limits.
 *   - An item that gives several things for different times: its one button
 *     has one duration, so nothing is half written.
 *
 * WHAT A BUTTON GIVES
 *   An item that isn't used up says the same of what it can do: "As a bonus
 *   action, you can gain a flying speed of 30 feet for 10 minutes".
 *   `readUseTimed` reads that from the sentence a button was built from, and
 *   the one after it ("For the duration, you …").
 *
 * WHEN THE RECORD GIVES THE BENEFIT
 *   A giant strength potion's record has the score and not the hour it lasts:
 *   `readLasts` finds that in the text, when it states one time and no other
 *   end.
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved item; output is data, with the sentences.
 *   - The benefits themselves are read by `takeBenefits` (item-standing.ts);
 *     speeds, a score and a bonus to saves by `takeForATime` here. Those have
 *     fields in 5etools, so reading them for what an item always gives would
 *     count them twice.
 */
import type { Entity } from '../entity.ts';
import type { Ability, ItemBonuses, SpeedMode } from './item-bonuses.ts';
import {
  emptyStanding,
  takeBenefits,
  type Span,
  type Standing,
} from './item-standing.ts';
import { sentences, strings, untag } from './text.ts';

/** Speeds, scores and saves it gives, as the record's fields would. */
type TimedBonuses = Pick<
  ItemBonuses,
  | 'speedSet'
  | 'speedEqual'
  | 'speedAdd'
  | 'abilitySet'
  | 'save'
  | 'limits'
  | 'hover'
>;

export interface Timed {
  lasts: { value: number; unit: 'round' | 'minute' | 'hour' | 'day' };
  gives: Standing;
  bonuses: TimedBonuses;
}

const emptyBonuses = (): TimedBonuses => ({
  speedSet: {},
  speedEqual: {},
  speedAdd: {},
  abilitySet: {},
  limits: {},
});

const NUMBERS = [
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
];
/** "for 1 hour", "for the next 8 hours", "for the next hour". */
const TIME = String.raw`for (?:(?:the next )?(?<n>\d+|an?|${NUMBERS.join('|')})|the next) (?<unit>round|minute|hour|day)s?`;
const ITEM = String.raw`(?:it|(?:the|this|these) [\w'’-]+(?: [\w'’-]+){0,2})`;
/** "When you drink this potion", "after imbibing it", "when consumed". */
const USED = String.raw`(?:(?:when|after|once|upon) (?:(?:you )?(?:drink|imbibe|consume|eat|quaff)(?:ing)? ${ITEM}|(?:drinking|imbibing|consuming|eating|quaffing) ${ITEM}|(?:drunk|imbibed|consumed|eaten|quaffed)|(?:you )?apply(?:ing)? ${ITEM} to (?:yourself|your (?:skin|body))))`;
const HAS = String.raw`(?:you(?= )|(?=your ))(?<has>(?: also)? (?:have|gain|are|become) .+?|your .+?)`;
/** The time first ("For 1 hour, you have …"), or last. */
const LEADS = new RegExp(
  String.raw`^(?:${USED},? )?${TIME}(?: ${USED})?,? ${HAS}\.?$`,
  'i',
);
const TRAILS = new RegExp(
  String.raw`^(?:${USED},? )?${HAS} ${TIME}(?: ${USED})?\.?$`,
  'i',
);
/** What may be left of a sentence once its benefits are taken out. */
const JOINS =
  /^(?:[\s,]|\b(?:and|also|you|have|gain|are|become|can breathe under ?water)\b)*$/i;
const VERBS = /\b(?:have|gain|are|become)\b/gi;

/** Before the benefit, it depends on more than being used. */
const DEPENDS =
  /\b(?:if|unless|choose|chosen|choice|rolls?|rolled|sav(?:e|ing throw)|on a (?:success|fail)\w*|targets?|another creature)\b/i;
/** Right after it, it doesn't always hold. */
const LIMITS =
  /^(?:this|these|the|such) (?:resistances?|immunit(?:y|ies)|advantage|benefits?|effects?|senses?|speed|bonus)\b.*\b(?:only|doesn['’]t|don['’]t|does not|do not|unless|if|ends?)\b|\binstead\b/i;
/** Said in an earlier paragraph: what follows is one of several. */
const PICKED =
  /\b(?:choose|chosen|choice|one of (?:the|its|these|two|three|four|five|six))\b/i;
/** A benefit for a time, in whatever words. */
const TIMED_BENEFIT =
  /\b(?:resistan(?:t|ce)|immun(?:e|ity)|advantage|darkvision|blindsight|truesight|tremorsense|(?:fly|swim|climb|burrow)(?:m?ing)? speed|speed (?:increases|is (?:increased|doubled)))\b/i;
const ANY_TIME =
  /\bfor (?:up to )?(?:the (?:next |duration)|\d|an? |one |ten )|\buntil\b/i;

/** Any length of time, rolled ones too. */
const LENGTHS = new RegExp(
  String.raw`\b(?:for|lasts) (?:up to )?(?:(?:the next )?(?<n>\d*d\d+(?: ?[+-] ?\d+)?|\d+|an?|${NUMBERS.join('|')})|the next) (?<unit>round|minute|hour|day|week|month|year)s?\b`,
  'gi',
);

const lastsOf = (n: string | undefined, unit: string): Timed['lasts'] => {
  const word = NUMBERS.indexOf(String(n).toLowerCase()) + 1;
  return {
    value: word || (!n || /^an?$/i.test(n) ? 1 : Number(n)),
    unit: unit.toLowerCase() as Timed['lasts']['unit'],
  };
};

/** The time is that of what the drinker has: "you gain … for 1 hour", "the
 * effect lasts for 1 hour", "the drinker has … for 1 hour". */
const WHOSE =
  /\byour?\b|\b(?:effects?|benefits?|ability) (?:of (?:the|this) [\w ]+ )?lasts?\b|\b(?:drinker|imbiber|(?:creature|humanoid) (?:that|who) (?:drinks|consumes|imbibes) \w+(?: \w+){0,2}|affected creature) (?:has|gains|is|becomes)\b/i;
/** The time of something else: what a failed save, or having used it, does. */
const HARMS =
  /\bsav(?:e|ing throws?)\b.*\bor\b|\b(?:is|are|be|become|becomes) (?:poisoned|stunned|paralyzed|blinded|incapacitated|unconscious)\b/i;

const OWN = String.raw`your (?:(?:walking|normal|movement|current) )*speed`;
const SCORES = 'Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma';
/** It ends there, or goes on to something else it gives; not to a limit on
 * it ("against …", "while …"). */
const ENDS = String.raw`(?=\s*(?:$|[.,;]|and\b))`;
const SPEED_IN = new RegExp(
  String.raw`\b(?:an? +)?(?<mode>fly|swim|climb|burrow)(?:m?ing)? speed (?:of (?<feet>\d+) (?:feet|ft\.?)|equal to ${OWN})(?<hover>,? and (?:you )?can hover|,? and the ability to hover| \(hover\))?${ENDS}`,
  'gi',
);
const FASTER_IN = new RegExp(
  String.raw`\byour (?<a>walking |walk |movement )?speed (?:increases |is increased )?by (?<feet>\d+) feet${ENDS}|\ban? \+?(?<more>\d+)[ -]?(?:foot|feet|ft\.?) bonus to your (?<b>walking |movement |maximum )?speed${ENDS}`,
  'gi',
);
const SCORE_IN = new RegExp(
  String.raw`\byour (?<name>${SCORES})(?: score)? (?:becomes |changes to |increases to |is |to )(?<n>\d+)${ENDS}`,
  'gi',
);
const SAVES_IN = new RegExp(
  String.raw`\ba \+(?<n>\d+) bonus to (?:all |your )?(?:(?<name>${SCORES}) )?saving throws${ENDS}`,
  'gi',
);
const abilityOf = (name: string) => name.slice(0, 3).toLowerCase() as Ability;

/** Adds everything `has` gives for a time, and says where each was read. */
function takeForATime(
  has: string,
  gives: Standing,
  bonuses: TimedBonuses,
): Span[] {
  const spans = takeBenefits(has, gives);
  const each = (rx: RegExp, take: (g: Record<string, string>) => void) => {
    for (const m of has.matchAll(rx)) {
      take(m.groups!);
      spans.push([m.index, m.index + m[0].length]);
    }
  };
  each(SPEED_IN, ({ mode, feet, hover }) => {
    const m = mode.toLowerCase() as SpeedMode;
    if (feet) bonuses.speedSet[m] = Number(feet);
    else bonuses.speedEqual[m] = 'walk';
    if (hover && m === 'fly') bonuses.hover = true;
  });
  each(FASTER_IN, ({ a, b, feet, more }) => {
    const mode = /^walk/i.test(a ?? b ?? '') ? 'walk' : '*';
    bonuses.speedAdd[mode] = Number(feet ?? more);
  });
  each(SCORE_IN, ({ name, n }) => {
    bonuses.abilitySet[abilityOf(name)] = Number(n);
  });
  each(SAVES_IN, ({ name, n }) => {
    bonuses.save = Number(n);
    if (name) bonuses.limits.save = { saves: [abilityOf(name)] };
  });
  return spans;
}

/** What `has` gives, when every word of it is a benefit or joins two;
 * `left`: what isn't a benefit. */
function givenIn(
  has: string,
): (Pick<Timed, 'gives' | 'bonuses'> & { left: string }) | undefined {
  const gives = emptyStanding();
  const bonuses = emptyBonuses();
  const spans = takeForATime(has, gives, bonuses);
  if (!spans.length) return undefined;
  let left = has;
  for (const [from, to] of spans)
    left = left.slice(0, from) + ' '.repeat(to - from) + left.slice(to);
  return JOINS.test(left) ? { gives, bonuses, left } : undefined;
}

/** How long what the record gives lasts once the item is used, with the
 * sentence that says so; undefined when the text states no time, several, or
 * an end that isn't one. */
export function readLasts(
  rec: Entity,
): { lasts: Timed['lasts']; quote: string } | undefined {
  const all = strings(rec.entries ?? []).flatMap((s) => sentences(untag(s)));
  if (all.some((s) => /\buntil\b/i.test(s))) return undefined;
  const times = all.flatMap((quote) =>
    HARMS.test(quote)
      ? []
      : [...quote.matchAll(LENGTHS)].map((m) => ({ ...m.groups!, quote })),
  ) as { n?: string; unit: string; quote: string }[];
  const [first] = times;
  if (
    !first ||
    !/^(?:round|minute|hour|day)$/i.test(first.unit) ||
    /d\d/i.test(first.n ?? '') ||
    !WHOSE.test(first.quote) ||
    // "It takes 1 minute …", "while you concentrate for up to 1 hour".
    /\bfor up to\b/i.test(first.quote)
  )
    return undefined;
  const lasts = lastsOf(first.n, first.unit);
  return times.every((t) => {
    const o = lastsOf(t.n, t.unit);
    return o.value === lasts.value && o.unit === lasts.unit;
  })
    ? { lasts, quote: first.quote }
    : undefined;
}

/** What a sentence gives for a time, or undefined when it says more. */
function timedIn(s: string): Timed | undefined {
  const lead = LEADS.exec(s);
  const m = lead ?? TRAILS.exec(s);
  if (!m?.groups) return undefined;
  const { n, unit, has } = m.groups;
  const given = givenIn(has);
  if (!given) return undefined;
  const { gives, bonuses, left } = given;
  // "You gain resistance to …, and gain advantage … for 24 hours": the time
  // may be the last one's alone.
  if (!lead && (left.match(VERBS) ?? []).length > 1) return undefined;
  gives.quotes.push(s);
  return { lasts: lastsOf(n, unit), gives, bonuses };
}

function addBonuses(to: TimedBonuses, from: TimedBonuses): void {
  for (const k of ['speedSet', 'speedEqual', 'speedAdd', 'abilitySet'] as const)
    Object.assign(to[k], from[k]);
  if (from.save != null) {
    to.save = from.save;
    to.limits = from.limits;
  }
  if (from.hover) to.hover = true;
}

/** What using the item gives its user, and for how long; undefined when it
 * gives nothing for a time, or more than can be read. */
export function readTimed(rec: Entity): Timed | undefined {
  let out: Timed | undefined;
  let before = '';
  let picked = false;
  for (const e of Array.isArray(rec.entries) ? rec.entries : []) {
    if (typeof e !== 'string') {
      // A list or section may give more, for its own time.
      const told = sentences(untag(JSON.stringify(e)));
      if (told.some((s) => TIMED_BENEFIT.test(s) && ANY_TIME.test(s)))
        return undefined;
      continue;
    }
    // "… one of the following:"
    if (/:\s*$/.test(before)) return undefined;
    const all = sentences(untag(e));
    for (const [i, s] of all.entries()) {
      const timed = timedIn(s);
      if (!timed) {
        if (TIMED_BENEFIT.test(s) && ANY_TIME.test(s)) return undefined;
        continue;
      }
      if (picked || DEPENDS.test(all.slice(0, i).join(' '))) return undefined;
      if (LIMITS.test(all[i + 1] ?? '')) return undefined;
      if (!out) out = timed;
      else {
        const { value, unit } = out.lasts;
        if (value !== timed.lasts.value || unit !== timed.lasts.unit)
          return undefined;
        const { senses, advantage, ...lists } = timed.gives;
        Object.assign(out.gives.senses, senses);
        for (const [k, v] of Object.entries(lists))
          out.gives[k as keyof typeof lists].push(...v);
        out.gives.advantage.saves.push(...advantage.saves);
        out.gives.advantage.checks.push(...advantage.checks);
        out.gives.advantage.skills.push(...advantage.skills);
        out.gives.advantage.initiative ||= advantage.initiative;
        addBonuses(out.bonuses, timed.bonuses);
      }
    }
    picked ||= PICKED.test(all.join(' '));
    before = untag(e);
  }
  return out;
}

/** "… you can use an action to gain X for 1 hour", "gaining X for 1 hour",
 * "to make yourself X for 1 hour": the words before it, and what it gives. */
const USE_GIVES = String.raw`^(?<lead>.*?)\b(?:you (?:can )?)?(?:magically |also )?(?:gain(?:s|ing)?|have|becom(?:e|ing)|(?:mak|giv|grant)(?:e|es|ing) (?:you|yourself)|grants? you|(?:to )?increas(?:e|ing)) (?<has>.+?)`;
const USE_TIMED = new RegExp(String.raw`${USE_GIVES},? ${TIME}\.?$`, 'i');
const USE_UNTIMED = new RegExp(String.raw`${USE_GIVES}\.?$`, 'i');
/** "For the duration, you …", "The wings give you …", after a sentence with
 * the time. */
const MEANWHILE =
  /^(?:(?:for the duration|during (?:this|that) time|while (?:this|the) effect (?:lasts|is active)),? (?:you (?:have|gain|are) |(?=your ))|(?:the|these) (?:\w+ )?(?:give|grant)s? you )(?<has>.+?)\.?$/i;
/** "For 1 hour, you …", "You gain … for 1 hour", as the next sentence. */
const NEXT = [
  new RegExp(
    String.raw`^${TIME},? (?:you (?:have|gain|are|become) |(?=your ))(?<has>.+?)\.?$`,
    'i',
  ),
  new RegExp(
    String.raw`^you (?:have|gain|are|become) (?<has>.+?) ${TIME}\.?$`,
    'i',
  ),
];
/** "This effect lasts for 10 minutes", alone. */
const EFFECT_LASTS = new RegExp(
  String.raw`^(?:this|these|the) (?:effects?|benefits?|bonus|speed) lasts? ${TIME}(?: and [^.]*\bagain\b[^.]*)?\.?$`,
  'i',
);
const TIMES = new RegExp(String.raw`\b${TIME}`, 'gi');
/** Before the benefit: it waits for something, or is someone else's. */
const NOT_ITS_USER =
  /\b(?:if|unless|whenever|until|choose|choice|or|targets?|creatures?|ally|allies|willing|concentrat\w+|rolls?|saving throws?|can['’]t|cannot|when(?! (?:you (?:use|expend)|activated)))\b/i;
/** A later sentence that gives more while it lasts. */
const MORE =
  /^(?:if you already have|for the duration|during (?:this|that) time|while (?:this|the|you) )/i;

/**
 * What pressing a button gives whoever uses the item, for a time, from the
 * sentence the button was built from (`quote`) or the one after it. `more`:
 * what the same paragraph gives meanwhile that isn't read.
 */
export function readUseTimed(
  rec: Entity,
  quote: string,
): (Timed & { more: string[] }) | undefined {
  const q = quote.trim();
  const para = strings(rec.entries ?? [])
    .map(untag)
    .find((s) => s.includes(q));
  if (!para) return undefined;
  const all = sentences(para);
  const at = all.findIndex((s) => q.includes(s) || s.includes(q));
  const s = all[at];
  const next = all[at + 1] ?? '';
  if (!s) return undefined;
  const found = (
    has: string,
    time: Record<string, string> | undefined,
    quotes: string[],
  ) => {
    const given = time && givenIn(` ${has}`);
    if (!given) return undefined;
    const after = all.slice(at + quotes.length);
    if (LIMITS.test(after[0] ?? '')) return undefined;
    given.gives.quotes.push(...quotes);
    return {
      lasts: lastsOf(time.n, time.unit),
      gives: given.gives,
      bonuses: given.bonuses,
      more: after.filter((x) => MORE.test(x) && TIMED_BENEFIT.test(x)),
    };
  };
  const own = USE_TIMED.exec(s)?.groups;
  if (own && NOT_ITS_USER.test(own.lead)) return undefined;
  const gained = own && found(own.has, own, [s]);
  if (gained) return gained;
  // "… to gain the power of flight for 10 minutes": the next one says what.
  if (NOT_ITS_USER.test(s)) return undefined;
  const then = NEXT.map((rx) => rx.exec(next)).find(Boolean)?.groups;
  if (then) return found(then.has, then, [s, next]);
  const times = [...s.matchAll(TIMES)];
  if (times.length === 1) {
    const has = MEANWHILE.exec(next)?.groups?.has;
    return has ? found(has, times[0].groups, [s, next]) : undefined;
  }
  const lasts = EFFECT_LASTS.exec(next)?.groups;
  const gives = lasts && USE_UNTIMED.exec(s)?.groups;
  return gives ? found(gives.has, lasts, [s, next]) : undefined;
}
