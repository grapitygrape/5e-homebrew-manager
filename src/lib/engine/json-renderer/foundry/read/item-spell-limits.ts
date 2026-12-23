// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-spell-limits.ts — how often an item's text says each
 * of its spells can be cast, where the record doesn't.
 *
 * INTENT
 *   "Once per day, you can cast {@spell web}", "cast {@spell web} five times
 *   per long rest", "cast {@spell web}. Once cast, it can't be cast again
 *   until the next dawn": a limit of that one spell, beside whatever else the
 *   item's own count is for. Several spells under one limit share it, unless
 *   the text says "each" or "that spell". What says more than this can tell is
 *   quoted instead (`unsaid`), so that no limited spell is free without a word.
 *
 * REUSE NOTES
 *   - Pure text work; `item-spells.ts` asks it only for spells neither the
 *     record nor a price in charges (`item-spell-costs.ts`) pays for.
 */
import type { Entity } from '../entity.ts';
import { FREE, marked, marksIn, spellKey, tagged } from './item-spell-costs.ts';
import {
  EACH_LIMITED,
  itemPassages,
  startsUse,
  type ItemPassage,
} from './item-text.ts';
import { ON_OUTCOME, statedLimit, type StatedLimit } from './item.ts';
import { sentences, untag } from './text.ts';

export interface SpellLimit extends StatedLimit {
  /** The words that set it. */
  quote: string;
  /** The spells that share it, when there are several. */
  shared?: string[];
}

const PER =
  /(?<!\bat least )\b(?:once|twice|thrice|(?:\w+|\d+) times|number of times equal to your proficiency bonus) (?:per|each|every|an?) (?:[\w-]+ ){0,2}?(?:day|dawn|dusk|week|month|year|rest)\b/gi;
/** What happens around a casting, not the item casting it. */
const AROUND =
  /\b(?:when(?:ever)?|if|after|before|while|once) (?:you |it |the \w+ )?(?:cast|casting|affected|targeted|under)\b[^,]*$/i;
/** Something used or cast before can't be again. */
const AGAIN =
  /\bagain\b|\bcan be (?:used|cast)\b[^.]*\btimes?\b|\bcan be (?:used|cast) (?:once|twice)\b|\bregain(?:s|ed)?\b[^.]*\buses?\b/i;
/** "Once a spell has been cast, … that spell again", "each of them". */
const EACH = /\b(?:that|the same) (?:spell|one)\b|\beach\b/i;
/** Two cast as one. */
const TOGETHER = /\bsimultaneously\b|\bat the same time\b/i;
/** What the item makes casts it, so the item's own use is another's. */
const COMMANDED = /\bcommand\w*\b[^.]*\bto cast\b/i;
/** Of the casting before it. */
const OF_IT =
  /\b(?:cast|spells?)\b|\b(?:this|the|its) (?:property|feature|ability|power|effect)\b|\b(?:used|do so|in this way|this way)\b/i;

const limitIn = (...said: string[]): StatedLimit | null => {
  const [, times = '', back] =
    /\b(once|twice) per (dawn|dusk)\b/i.exec(said[0]) ?? [];
  const prof =
    /\bequal to your proficiency bonus per (day|(?:long|short))\b/i.exec(
      said[0],
    )?.[1];
  if (prof)
    return {
      max: '@prof',
      period: { day: 'day', long: 'lr', short: 'sr' }[prof.toLowerCase()],
    };
  if (back)
    return { max: /^once$/i.test(times) ? 1 : 2, period: back.toLowerCase() };
  // "It can't be cast again", as if it were used.
  return statedLimit({
    name: '',
    source: '',
    entries: said.map((s) => s.replace(/\bbe cast\b/gi, 'be used')),
  } as Entity);
};
/** Casting a spell, or having its effect with no word of casting. */
const CASTS =
  /\bcast|\b(?:works?|functions?|acts?|behaves?) (?:as|like)\b|(?<!\bregain the )\beffects? of\b|\bas if\b|\bduplicat|\baffected by\b/i;

/** A passage's sentences, and the first of the paragraph after it (and after
 * a list under it) when that only says how often. */
function linesOf(all: ItemPassage[], i: number): string[] {
  const text = untag(all[i].text);
  const next = all
    .slice(i + 1)
    .find((q) => !q.under || !text.includes(untag(q.under)));
  const more =
    next && !next.name && !startsUse(next.text) && !/\{@spell /i.test(next.text)
      ? sentences(next.text).slice(0, 1)
      : [];
  return [
    ...sentences(all[i].text),
    ...more.filter((s) => AGAIN.test(untag(s)) && OF_IT.test(untag(s))),
  ];
}

const passagesOf = (rec: Entity, spells: string[]): ItemPassage[] =>
  itemPassages(rec.entries).map((p) => ({
    ...p,
    text: tagged(p.text, spells),
  }));

/** @param spells  the names of the spells the record says it casts */
export function readSpellLimits(
  rec: Entity,
  spells: string[],
): Map<string, SpellLimit> {
  const out = new Map<string, SpellLimit>();
  const known = new Set(spells.map(spellKey));
  const set = (
    names: string[],
    limit: StatedLimit | null,
    quote: string,
    each: boolean,
  ) => {
    const own = [...new Set(names)].filter((n) => known.has(n));
    if (!limit || limit.period === 'turn' || TOGETHER.test(quote)) return;
    for (const n of own)
      if (!out.has(n))
        out.set(n, {
          ...limit,
          quote,
          ...(own.length > 1 && !each && { shared: own }),
        });
  };
  const passages = passagesOf(rec, spells);
  // "When one of these effects is used, it can't be used again until …": each
  // entry of the list it stands before or after.
  for (const [i, q] of passages.entries())
    for (const s of sentences(q.text).map((x) => untag(x).trim())) {
      if (!EACH_LIMITED.test(s)) continue;
      const text = untag(q.text);
      const start = passages.slice(0, i).findLastIndex((p) => !p.under) + 1;
      for (const p of passages.filter(
        (x, k) =>
          (x.under && text.includes(untag(x.under))) ||
          (!q.under && k >= start && k < i),
      ))
        set(marked(p.text).names, limitIn(s), s, false);
    }
  for (const i of passages.keys()) {
    /** The spells of the last casting, which "again" may be about. */
    let cast: string[] = [];
    const lines = linesOf(passages, i);
    for (const [at, s] of lines.entries()) {
      const { plain, names } = marked(s);
      const quote = untag(s).trim();
      // "If there is none in range, … it can't be used again": not each time.
      // Nor "roll a d8; on a roll of 3, it can't".
      if (
        ON_OUTCOME.test(plain) ||
        /^\W*if\b(?![^,]*\bcast)|\bon an? (?:roll\b|\d)/i.test(plain)
      )
        continue;
      const here = (from: number, to?: number) =>
        marksIn(plain.slice(from, to))
          .filter(
            (k) =>
              !AROUND.test(plain.slice(0, plain.indexOf(`\u0001${k}\u0002`))),
          )
          .map((k) => names[k]);
      if (AGAIN.test(plain) && !PER_ONE.test(plain)) {
        // "the suggestion property": by its name with no tag.
        const own = here(0).concat(
          [...known].filter((n) =>
            new RegExp(
              `\\bthe ${n.replace(/[^\w' ]/g, '.')} (?:property|power|feature|ability|spell|effect)\\b`,
              'i',
            ).test(plain),
          ),
        );
        const of = own.length ? own : OF_IT.test(plain) ? cast : [];
        // "It can be used four times. It regains all uses at dawn."
        const limit =
          limitIn(quote) ??
          limitIn(
            `${quote.replace(/\W+$/, '')} and ${untag(lines[at + 1] ?? '')}`,
          );
        set(of, limit, quote, EACH.test(plain));
        continue;
      }
      if (!names.length) {
        if (startsUse(s)) cast = [];
        continue;
      }
      const all = here(0);
      const pers = [...plain.matchAll(PER)];
      if (pers.length && !FREE.test(plain)) {
        const first = plain.search(/\u0001/);
        for (const [k, m] of pers.entries()) {
          const end = m.index + m[0].length;
          const lead = pers[0].index < first;
          const of = lead
            ? here(end, pers[k + 1]?.index)
            : here(k ? pers[k - 1].index : 0, m.index);
          const near = plain.slice(Math.max(0, m.index - 20), end + 6);
          set(
            of,
            limitIn(m[0]),
            quote,
            /\beach\b(?! day| long| short)/i.test(near),
          );
        }
      }
      // "While you see through {spell}, you can cast {spell}": the one cast.
      const verb = plain.search(/\bcast/i);
      const after = verb < 0 ? [] : here(verb);
      if (COMMANDED.test(plain) || FREE.test(plain)) cast = [];
      else if (CASTS.test(plain) && all.length)
        cast = after.length ? after : all;
    }
  }
  return out;
}
/** "Once per day", anywhere. */
export const PER_ONE = new RegExp(PER.source, 'i');

/** Words that make casting cost something or limit it. */
const LIMITS =
  /\b(?:expend|spend|cost|use)\w*\b[^.;]*?\bcharges?\b|\([^()]*\bcharges?\b[^()]*\)|\b(?:all|\d+|one|two|three|a) (?:\w+ )?charges?\b[^.;]*\bcast|\bagain\b[^.;]*\b(?:until|before|for)\b|\bcan be (?:used|cast)\b[^.;]*\b(?:times?|once|twice)\b|\bregains? (?:all|any)\b[^.;]*\buses?\b|\bup to \w+ times\b/i;

/** "Once per hour", a wait none of the readers times. */
const HOURLY = /\bonce (?:per|every|an) hour\b/i;
const limits = (s: string): boolean => {
  const words = untag(s);
  return (
    (LIMITS.test(words) || PER_ONE.test(words) || HOURLY.test(words)) &&
    !/\bonce (?:per|each|on each of your) (?:turn|round)s?\b/i.test(words)
  );
};

/** The sentence that limits a spell, or makes it cost something, in words the
 * readers couldn't tie to it; nothing for a cantrip or one cast at will. */
export function unsaid(
  rec: Entity,
  spell: string,
  spells: string[],
): string | undefined {
  const key = spellKey(spell);
  const passages = passagesOf(rec, spells);
  let named = false;
  for (const [i, p] of passages.entries()) {
    const lines = linesOf(passages, i);
    for (const [k, s] of lines.entries()) {
      const { plain, names } = marked(s);
      const at = names.indexOf(key);
      if (at < 0) continue;
      named = true;
      const mark = plain.indexOf(`\u0001${at}\u0002`);
      // "While you see by {it}, you can cast {another}".
      const verb = plain.search(/\bcast/i);
      if (
        AROUND.test(plain.slice(0, mark)) ||
        (verb > mark && marksIn(plain.slice(verb)).length)
      )
        continue;
      if (
        FREE.test(plain) ||
        /\u0002 cantrip|\bcantrips\b/i.test(plain.slice(mark))
      )
        continue;
      // "You can cast {it} from it or expend 1 charge to cast …".
      const own = /\bor (?:to )?(?:you can )?expend\b/i.test(plain.slice(mark))
        ? []
        : [s];
      // Its own sentence, what follows up to another thing to do, and what
      // stands over and under the list it is in.
      const rest = lines.slice(k + 1);
      const next = rest.findIndex((x) => /\{@spell /i.test(x) || startsUse(x));
      const over = [p.under, p.intro].filter((x): x is string => !!x);
      const after = over.length
        ? passages.slice(i + 1).find((q) => q.under !== p.under)
        : undefined;
      const about = [
        ...own,
        ...rest
          .slice(0, next < 0 ? undefined : next)
          .filter((x) => OF_IT.test(untag(x))),
        ...over.flatMap(sentences).filter((x) => !/\{@spell /i.test(x)),
        ...(after
          ? sentences(after.text)
              .slice(0, 1)
              .filter((x) => AGAIN.test(untag(x)))
          : []),
      ];
      if (over.some((x) => FREE.test(untag(x)))) continue;
      // Not "the {other spell} property can't be used again".
      const others = spells
        .filter((n) => spellKey(n) !== key)
        .map((n) => spellKey(n).replace(/[^\w' ]/g, '.'));
      const another = new RegExp(
        `\\bthe (?:${others.join('|') || '§'}) (?:property|power|feature|ability|spell|effect)\\b`,
        'i',
      );
      const said = about.find((x) => limits(x) && !another.test(untag(x)));
      if (said) return untag(said).trim();
    }
  }
  // One the text calls something else, in an item whose spells it limits.
  return named
    ? undefined
    : passages
        .flatMap((p) => sentences(p.text))
        .filter(
          (s) => /\bcast/i.test(untag(s)) && !FREE.test(untag(s)) && limits(s),
        )
        .map((s) => untag(s).trim())[0];
}
