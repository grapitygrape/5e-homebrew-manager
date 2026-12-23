// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-held.ts — how much an item can hold or be used for,
 * where its text counts something other than charges or uses.
 *
 * INTENT
 *   dnd5e has one counter on an item, its uses, and a button that spends one
 *   the item doesn't have is refused. `heldByText` is for an item that has
 *   such a button (the file's side data brought it) and no number: "can store
 *   up to 50 levels of energy", "a full deck has 34 cards", "one of the
 *   mirror's twelve cells". Only then are such loose words worth trusting:
 *   something is known to be counted.
 *   `timePool` reads the one count of time the rules word alike: "used for a
 *   total of 10 minutes, … until you finish a long rest".
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved item; output is data, with the sentence.
 */
import type { Entity } from '../entity.ts';
import { count, statedPeriod } from './item.ts';
import { sentences, strings, untag } from './text.ts';

const N = String.raw`(?<n>\d+|[a-z]+(?:-[a-z]+)?)`;
/** One store, whatever is put in it. */
const HOLDS = [
  // "can absorb and store up to 50 levels of energy", "can hold only one
  // creature at a time".
  new RegExp(
    String.raw`\bcan (?:[a-z]+ and )?(?:store|hold|trap|absorb)s? (?:up to |only |a maximum of |at most )${N} (?:levels|creatures?|spells?|souls?|spirits?)\b`,
    'i',
  ),
  // "Once the stone has canceled 20 levels of spells, it burns out".
  new RegExp(
    String.raw`\bonce [^,.]*\bhas (?:absorbed|canceled|cancelled|stored) ${N} (?:levels|spells)\b[^,.]*,`,
    'i',
  ),
  // "in one of the mirror's twelve extradimensional cells".
  new RegExp(
    String.raw`\bone of (?:the|its|this)(?: [\w-]+['’]s)? ${N} (?:[a-z-]+ )?(?:cells|chambers|slots|sockets)\b`,
    'i',
  ),
];
const CARDS = new RegExp(String.raw`\b${N}[- ]cards?\b`, 'gi');

const TENS: Record<string, number> = {
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
};
/** "twelve", "twenty-two", "34". */
const number = (word: string): number => {
  const [tens, ones] = word.toLowerCase().split('-');
  const n = TENS[tens] ?? count(tens) ?? 0;
  return ones ? (n >= 20 ? n + (count(ones) ?? NaN) : NaN) : n;
};

export interface Held {
  max: number;
  quote: string;
}

const said = (rec: Entity): string[] =>
  strings(rec.entries ?? []).flatMap((s) => sentences(untag(s)));

/** The most its text says it holds of whatever its buttons spend; undefined
 * when it gives no number, or two. */
export function heldByText(rec: Entity): Held | undefined {
  const all = said(rec);
  if (/\bdeck\b/i.test(String(rec.name))) {
    // The largest it comes in; the number a player draws is smaller.
    const found = all.flatMap((quote) =>
      [...quote.matchAll(CARDS)].map((m) => ({
        max: number(m.groups!.n),
        quote,
      })),
    );
    const [most] = found.filter((f) => f.max > 1).sort((a, b) => b.max - a.max);
    return most;
  }
  const found = all.flatMap((quote) =>
    HOLDS.flatMap((rx) => {
      const n = rx.exec(quote)?.groups?.n;
      const max = n ? number(n) : NaN;
      return max > 0 ? [{ max, quote }] : [];
    }),
  );
  return new Set(found.map((f) => f.max)).size === 1 ? found[0] : undefined;
}

const POOL =
  /\bfor (?:up to )?a total of (?<n>\w+) (?<unit>minute|hour)s?\b.*\buntil (?<until>[^.]+)/i;

/** The time a property works before it needs a rest or a dawn, in seconds,
 * as dnd5e's own compendium counts it; undefined when the text gives none, or
 * several. */
export function timePool(
  rec: Entity,
): (Held & { period: string; words: string }) | undefined {
  const found = said(rec).flatMap((quote) => {
    const { n = '', unit = '', until = '' } = POOL.exec(quote)?.groups ?? {};
    const length = number(n);
    const period = statedPeriod(`until ${until}`);
    return length > 0 && period
      ? [
          {
            max: length * (/^h/i.test(unit) ? 3600 : 60),
            period,
            words: `${n} ${unit}${length > 1 ? 's' : ''}`,
            quote,
          },
        ]
      : [];
  });
  return found.length === 1 ? found[0] : undefined;
}
