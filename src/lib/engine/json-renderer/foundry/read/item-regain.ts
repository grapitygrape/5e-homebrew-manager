// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-regain.ts — charges something other than time gives
 * back: "regains 1d4 expended charges after it spends 8 hours in embers",
 * "gains 1 charge whenever you hit with it".
 *
 * INTENT
 *   dnd5e brings uses back at a rest, a dawn or a turn, and nothing else. Its
 *   own compendia give the rest a button to press when it happens ("Restore
 *   Use", "Reset Progress"). This reads how many charges that button gives.
 *
 * WHAT IT LEAVES ALONE
 *   - A time dnd5e has: `statedRecovery` (item.ts) reads those.
 *   - What the bearer regains (a spell slot, a use of a feature), and a
 *     count the text works out from something else ("equal to the level").
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved item; output is data, with the sentence.
 */
import type { Entity } from '../entity.ts';
import { count, statedPeriod } from './item.ts';
import { sentences, strings, untag } from './text.ts';

export interface Regain {
  /** A number, a roll ("1d4 + 1"), or every charge spent. */
  amount: string | 'all';
  /** It gains charges, starting with none; it doesn't get spent ones back. */
  gains: boolean;
  quote: string;
}

const AMOUNT = String.raw`(?<n>\d+(?:d\d+(?: ?[+-] ?\d+)?)?|an?|one|two|three|four|five)`;
const WHAT = String.raw`(?:(?:expended|spent|used|lost|additional) )?(?:charges?|uses?(?= of this\b))`;
const BACK = [
  new RegExp(
    String.raw`\b(?:regains?|recovers?) (?:up to )?${AMOUNT}(?: of its)? ${WHAT}`,
    'i',
  ),
  /\b(?:regains?|recovers?) (?:all|any|its)(?: of)?(?: (?:its|the))? (?:(?:expended|spent|used|lost) )?charges?\b/i,
  /\brecharges? (?:fully|all (?:of )?its (?:\w+ )?charges)\b/i,
];
const MORE = new RegExp(
  String.raw`\bgains? ${AMOUNT} (?:additional )?charges?\b`,
  'i',
);
/** Said of whoever has it, or not so. */
const NOT_ITS_OWN =
  /\byou (?:can |may |also )?(?:regain|recover)s?\b(?! (?:its|the item's))|\b(?:can['’]t|cannot|doesn['’]t|does not|never|no longer) (?:\w+ )?(?:regain|recover|gain)\b|\bother than\b/i;
/** What it has at a later stage, not when something happens. */
const JUST_HAS = /^the [\w'-]+ gains \w+ charges?\.?$/i;
/** So many as something else says. */
const WORKED_OUT = /\bcharges? equal to\b|\bnumber of (?:\w+ )?charges\b/i;

/**
 * The charges its text gives back or adds when something happens, one for
 * each amount. None when a sentence gives them at a time dnd5e has, or when
 * it states more than two amounts: which is which is the model's to say.
 */
export function readRegains(rec: Entity): Regain[] {
  const out: Regain[] = [];
  for (const quote of strings(rec.entries ?? []).flatMap((s) =>
    sentences(untag(s)),
  )) {
    if ([NOT_ITS_OWN, WORKED_OUT, JUST_HAS].some((rx) => rx.test(quote)))
      continue;
    const back = BACK.map((rx) => rx.exec(quote)).find(Boolean);
    const more = back ? null : MORE.exec(quote);
    const m = back ?? more;
    if (!m) continue;
    // Its own words after it: "daily at dawn", "whenever you finish a long rest".
    const after = quote.slice(m.index);
    if (
      statedPeriod(after) &&
      !/\bonce (?:it|this)\b|\bafter it spends\b|\bat the moment\b/i.test(after)
    )
      continue;
    if (/\bstart of (?:each of )?your (?:next )?turns?\b/i.test(after))
      continue;
    const n = m.groups?.n;
    const amount = !n
      ? // "regains its charge": it has one.
        /\bits (?:\w+ )?charge$/i.test(m[0])
        ? '1'
        : 'all'
      : /\d/.test(n)
        ? n
        : String(/^an?$/i.test(n) ? 1 : count(n));
    const gains = !back;
    if (!out.some((r) => r.amount === amount && r.gains === gains))
      out.push({ amount, gains, quote });
  }
  return out.length > 2 ? [] : out;
}

/** Whether it starts with no charges and only gains them: "can hold up to 4
 * charges and gains 1 whenever …"; not when it has some when found. */
export const startsEmpty = (rec: Entity, regains: Regain[]): boolean => {
  const text = untag(strings(rec.entries ?? []).join(' '));
  if (/\bhas (?:0|no|zero) charges\b/i.test(text)) return regains.length > 0;
  return (
    regains.length > 0 &&
    regains.every((r) => r.gains) &&
    !/\bcharges? when (?:it(?:'s| is) )?found\b|\bregains?\b[^.]*\bcharges?\b|\bhas (?!up\b)\w+ charges\b/i.test(
      text,
    )
  );
};
