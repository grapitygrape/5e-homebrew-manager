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
 *   - A sentence with anything else in it: temporary hit points, a bonus, a
 *     choice ("fire or cold"), a condition ("while underwater"), a second
 *     time. Every word has to be a benefit, its time or how it's taken.
 *   - A time that is rolled ("1d4 hours") or ends some other way.
 *   - A benefit that waits for something the sentences before it say (a
 *     failed save, a roll, a choice), or that the next one limits.
 *   - An item that gives several things for different times: its one button
 *     has one duration, so nothing is half written.
 *
 * WHEN THE RECORD GIVES THE BENEFIT
 *   A giant strength potion's record has the score and not the hour it lasts:
 *   `readLasts` finds that in the text, when it states one time and no other
 *   end.
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved item; output is data, with the sentences.
 *   - The benefits themselves are read by `takeBenefits` (item-standing.ts).
 */
import type { Entity } from '../entity.ts';
import { emptyStanding, takeBenefits, type Standing } from './item-standing.ts';
import { sentences, strings, untag } from './text.ts';

export interface Timed {
  lasts: { value: number; unit: 'round' | 'minute' | 'hour' | 'day' };
  gives: Standing;
}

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
const TIME = String.raw`for (?:the next )?(?<n>\d+|an?|${NUMBERS.join('|')}) (?<unit>round|minute|hour|day)s?`;
const ITEM = String.raw`(?:it|(?:the|this|these) [\w'’-]+(?: [\w'’-]+){0,2})`;
/** "When you drink this potion", "after imbibing it", "when consumed". */
const USED = String.raw`(?:(?:when|after|once|upon) (?:(?:you )?(?:drink|imbibe|consume|eat|quaff)(?:ing)? ${ITEM}|(?:drinking|imbibing|consuming|eating|quaffing) ${ITEM}|(?:drunk|imbibed|consumed|eaten|quaffed)|(?:you )?apply(?:ing)? ${ITEM} to (?:yourself|your (?:skin|body))))`;
const HAS = String.raw`you(?<has>(?: also)? (?:have|gain|are|become) .+?)`;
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
const JOINS = /^(?:[\s,]|\b(?:and|also|you|have|gain|are|become)\b)*$/i;
const VERBS = /\b(?:have|gain|are|become)\b/gi;

/** Before the benefit, it depends on more than being used. */
const DEPENDS =
  /\b(?:if|unless|choose|chosen|choice|rolls?|rolled|sav(?:e|ing throw)|on a (?:success|fail)\w*|targets?|another creature)\b/i;
/** Right after it, it doesn't always hold. */
const LIMITS =
  /^(?:this|these|the|such) (?:resistances?|immunit(?:y|ies)|advantage|benefits?|effects?|senses?)\b.*\b(?:only|doesn['’]t|don['’]t|does not|do not|unless|if|ends?)\b/i;
/** A benefit for a time, in whatever words. */
const TIMED_BENEFIT =
  /\b(?:resistan(?:t|ce)|immun(?:e|ity)|advantage|darkvision|blindsight|truesight|tremorsense)\b/i;
const ANY_TIME =
  /\bfor (?:up to )?(?:the (?:next |duration)|\d|an? |one |ten )|\buntil\b/i;

/** Any length of time, rolled ones too. */
const LENGTHS = new RegExp(
  String.raw`\bfor (?:up to )?(?:the next )?(?<n>\d*d\d+(?: ?[+-] ?\d+)?|\d+|an?|${NUMBERS.join('|')}) (?<unit>round|minute|hour|day|week|month|year)s?\b`,
  'gi',
);

const lastsOf = (n: string, unit: string): Timed['lasts'] => {
  const word = NUMBERS.indexOf(n.toLowerCase()) + 1;
  return {
    value: word || (/^an?$/i.test(n) ? 1 : Number(n)),
    unit: unit.toLowerCase() as Timed['lasts']['unit'],
  };
};

/** How long what the record gives lasts once the item is used, with the
 * sentence that says so; undefined when the text states no time, several, or
 * an end that isn't one. */
export function readLasts(
  rec: Entity,
): { lasts: Timed['lasts']; quote: string } | undefined {
  const all = strings(rec.entries ?? []).flatMap((s) => sentences(untag(s)));
  if (all.some((s) => /\buntil\b/i.test(s))) return undefined;
  const times = all.flatMap((quote) =>
    [...quote.matchAll(LENGTHS)].map((m) => ({ ...m.groups!, quote })),
  ) as { n: string; unit: string; quote: string }[];
  const [first] = times;
  if (
    !first ||
    !/^(?:round|minute|hour|day)$/i.test(first.unit) ||
    /d\d/i.test(first.n) ||
    !/\byour?\b/i.test(first.quote) ||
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
  const gives = emptyStanding();
  const spans = takeBenefits(has, gives);
  if (!spans.length) return undefined;
  let left = has;
  for (const [from, to] of spans)
    left = left.slice(0, from) + ' '.repeat(to - from) + left.slice(to);
  if (!JOINS.test(left)) return undefined;
  // "You gain resistance to …, and gain advantage … for 24 hours": the time
  // may be the last one's alone.
  if (!lead && (left.match(VERBS) ?? []).length > 1) return undefined;
  gives.quotes.push(s);
  return { lasts: lastsOf(n, unit), gives };
}

/** What using the item gives its user, and for how long; undefined when it
 * gives nothing for a time, or more than can be read. */
export function readTimed(rec: Entity): Timed | undefined {
  let out: Timed | undefined;
  let before = '';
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
      if (DEPENDS.test(all.slice(0, i).join(' '))) return undefined;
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
      }
    }
    before = untag(e);
  }
  return out;
}
