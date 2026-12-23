// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-spell-costs.ts — the charges an item's text says each
 * of its spells takes.
 *
 * INTENT
 *   `attachedSpells` often lists a staff's spells without their price, which
 *   only the text has: "{@spell web} (2 charges)", "expend 1 of its charges to
 *   cast either …", "expend 1 charge to cast one of the following spells:", a
 *   table's "Charge Cost" column. A price is given to a spell only when the
 *   words tie it to that one; anything else ("expend some of its charges to
 *   cast …", "1 or more" for several spells) is left unsaid, and the item
 *   notes that nothing spends its uses.
 *
 * REUSE NOTES
 *   - Pure text work; `item-spells.ts` joins it with the record's own data.
 *     A price in charges the record gives wins; its count by the day doesn't,
 *     unless the text gives that too.
 */
import type { Entity } from '../entity.ts';
import { itemPassages, type ItemPassage } from './item-text.ts';
import { count } from './item.ts';
import { sentences, strings, untag } from './text.ts';

export interface SpellCosts {
  /** By the spell's name (`spellKey`); 0 when the text says it's free. */
  each: Map<string, number>;
  /** Those that may take more: "expend 2 or more charges to cast …". */
  more: Set<string>;
  /** What any of them takes: "each use of the cube expends 1 charge". */
  all?: number;
}

const SPELL_TAG = /\{@spell ([^}|]+)(?:\|[^}]*)?\}/gi;
const N = '(\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten)';
/** "1 of its charges", "2 or more of the staff's charges", "1 to 5 charges". */
const PRICE = `(?:all (?:of (?:its|the) )?)?${N}( or \\w+| to \\w+)?\\s+(?:of (?:the |its |their |this |these |your )?(?:[\\w'’-]+ ){0,5}?)?charges?\\b(?! (?:per|for (?:each|every))\\b)`;
const PAY = '(?:expend|spend|us|consum)(?:e|s|es|ing)?';
/** A price before the casting: "expend 1 charge as an action to cast". */
const BEFORE = new RegExp(
  `(?:\\b${PAY}|\\bfor|\\bwith|,|\\bor|\\band)\\s+${PRICE}(?!\\))([^.;]{0,90}?)\\b(?:to|and|you(?: can)?)\\s+(?:[\\w'’]+ )?casts?\\b`,
  'gi',
);
/** A price after it: "cast {spell} by expending 2 charges, or {spell} for 3
 * charges". */
const AFTER = new RegExp(
  `(?:\\bcast(?:s|ing)?|\\bor|\\band)\\b([^.;]*?)(?:\\bby (?:expending|spending|using|consuming)|\\bfor|\\bat (?:the|a) cost of|,? (?:expending|spending|consuming)|\\bwhich (?:costs?|uses|expends|consumes|takes))\\s+${PRICE}(?!\\s+(?:to|you)\\b)`,
  'gi',
);
/** "Two charges of the staff may be expended to cast {spell}". */
const SPENT = new RegExp(
  `\\b${N}( or more)? charges?\\b[^.;]{0,30}? (?:may|can|must) be (?:spent|expended|used)([^.;]{0,30}?)\\bto casts?\\b`,
  'gi',
);
/** What a list's lead says each of its entries takes. */
const LEAD = new RegExp(`\\b${PAY}\\s+${PRICE}`, 'i');
/** "Casting a spell this way costs 1 charge", "each use of the cube expends 1
 * charge". */
const ANY = new RegExp(
  `(?:\\beach use of (?:the|this) [\\w'’ -]{1,30}?|\\bcast(?:ing)? (?:a|any|each|either|one)(?: of (?:the|these|those))?(?: spells?)?\\b[^.;]{0,40}?|\\beach (?:spell|casting)\\b[^.;]{0,30}?)\\s(?:costs?|expends?|uses?|consumes?|requires?|takes?)\\s+${PRICE}`,
  'i',
);
/** "Expend 1 charge and cast any of the spells in the table." */
const FROM_LIST =
  /\bcast (?:one|any|either) of the (?:[\w'’-]+ )?spells\b[^.;]*?\b(?:tables?|list(?:ed)?|below)\b/i;
const ONE_OF = /\bcast (?:one|any|either) of the following\b/i;
/** "Doing so expends 2 charges", of the spell cast just before. */
const SO = new RegExp(
  `^\\W*(?:doing so|this|casting (?:it|the spell|this spell)(?: (?:in )?this way)?)\\s+(?:costs?|expends?|uses|consumes|requires|takes)\\s+${PRICE}`,
  'i',
);
/** "For 1 charge, you cast the level 2 version of the spell." */
const LEAST = new RegExp(`^\\W*for ${N} charges?,? you (?:can )?cast\\b`, 'i');
export const FREE =
  /\bat will\b|\bwithout (?:using|expending|spending|consuming) (?:any|a|its)\b[^.;]{0,20}?\bcharges?\b|\b(?:expend(?:s|ing)?|us(?:es|ing)) no charges\b/i;
/** The first price in the brackets behind a spell: "(5th-level version, 5
 * charges)", "(no charges, or 1 charge to cast at 5th level)". */
const BRACKETS = new RegExp(
  `\\b(no|zero|0|${N.slice(1, -1)})( or more)? charges?\\b`,
  'i',
);
const PER_LEVEL = /\bcharges? (?:per|for each) (?:spell )?level\b/i;

const amount = (said: string): number | undefined =>
  /^(?:no|zero|0)$/i.test(said)
    ? 0
    : /^an?$/i.test(said)
      ? 1
      : (count(said) ?? undefined);

/** A spell's name to compare by, without a wizard's in front of it: the SRD
 * prints "acid arrow" where other books name the wizard who made it. */
export const spellKey = (name: string): string => {
  const n = name.toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ').trim();
  return n.replace(/^[a-z]+'s? (?=\S+ \S)/, '');
};

/** A text with each spell's tag as a numbered mark, so that a price can be
 * tied to the spells around it, and their names. */
export function marked(text: string): { plain: string; names: string[] } {
  const names: string[] = [];
  const plain = untag(
    text.replace(SPELL_TAG, (_, name: string) => {
      names.push(spellKey(name));
      return `\u0001${names.length - 1}\u0002`;
    }),
  );
  return { plain, names };
}
export const marksIn = (plain: string): number[] =>
  [...plain.matchAll(/\u0001(\d+)\u0002/g)].map((m) => Number(m[1]));

/** What a sentence before a list says each spell in it takes. */
function leadPrice(p: ItemPassage): number | undefined {
  for (const lead of [p.under, p.intro]) {
    if (!lead || /\{@spell /i.test(lead)) continue;
    const said = sentences(untag(lead)).pop() ?? '';
    if (!/\bfollowing\b|:\s*$/i.test(said)) continue;
    if (FREE.test(said)) return 0;
    const m = LEAD.exec(said);
    if (m) return m[2] ? undefined : amount(m[1]);
  }
  return undefined;
}

function readPassage(p: ItemPassage, { each, more }: SpellCosts): void {
  const set = (name: string, cost: number | undefined) => {
    if (cost != null && !each.has(name)) each.set(name, cost);
  };
  /** The spells of the sentence before, still without a price. */
  let open: string[] = [];
  for (const s of sentences(p.text)) {
    const { plain, names } = marked(s);
    if (!names.length) {
      const so = SO.exec(plain) ?? LEAST.exec(plain);
      if (so && !so[2]) for (const n of open) set(n, amount(so[1]));
      if (so) open = [];
      continue;
    }
    // "(2 charges)" right behind the spell, or "web: 2 charges".
    let bracketed = false;
    for (const i of marksIn(plain)) {
      const behind = plain.slice(
        plain.indexOf(`\u0001${i}\u0002`) + 2 + `${i}`.length,
      );
      const said =
        /^\*?(?: (?:spell|cantrip)s?)?(?: (?:at|as an?) \w+[- ]level(?: spell)?)?(?:\s*\((?![^()]*\bcharge)[^()]*\))?\*?\s*\(([^()]*)\)/i.exec(
          behind,
        )?.[1] ?? /^\s*[:–—-]\s*(\w+ charges?)\b/i.exec(behind)?.[1];
      const m = said && BRACKETS.exec(said);
      if (!m) continue;
      bracketed = true;
      if (m[2]) more.add(names[i]);
      if (!PER_LEVEL.test(said)) set(names[i], amount(m[1]));
    }
    // "expend 1 charge to cast A or B, or 2 charges to cast C".
    const before = [BEFORE, SPENT]
      .flatMap((of) => [...plain.matchAll(of)])
      .sort((a, b) => a.index - b.index);
    for (const [i, m] of before.entries()) {
      const to = marksIn(
        plain.slice(m.index + m[0].length, before[i + 1]?.index),
      );
      // "1 or more" is what one spell takes at the least; of several, each
      // may take its own.
      if (!m[2] || (to.length === 1 && !bracketed))
        for (const k of to) {
          set(names[k], amount(m[1]));
          if (m[2]) more.add(names[k]);
        }
    }
    for (const m of plain.matchAll(AFTER)) {
      const of = marksIn(m[1]);
      if (!m[3] || of.length === 1)
        for (const k of of) set(names[k], amount(m[2]));
    }
    const unpaid = names.filter((n) => !each.has(n));
    if (FREE.test(plain)) for (const n of unpaid) set(n, 0);
    // Its own heading's price, or the one of the list it is in.
    else if (!bracketed && (/\bcast/i.test(plain) || /^\W*\u0001/.test(plain)))
      for (const n of unpaid) set(n, p.cost ?? leadPrice(p));
    open = bracketed ? [] : names.filter((n) => !each.has(n));
  }
}

/** A table with a column of charges: each row's spells take what it says. */
function readTables(node: unknown, each: Map<string, number>): void {
  if (Array.isArray(node)) {
    for (const n of node) readTables(n, each);
    return;
  }
  if (!node || typeof node !== 'object') return;
  const o = node as Record<string, unknown>;
  if (o.type === 'table' && Array.isArray(o.rows)) {
    const at = ((o.colLabels ?? []) as unknown[]).findIndex((l) =>
      /\bcharges?\b|\bcost\b/i.test(untag(String(l))),
    );
    for (const row of at < 0 ? [] : (o.rows as unknown[])) {
      if (!Array.isArray(row)) continue;
      const said = untag(
        strings([row[at]]).join(' ') || String(row[at]),
      ).trim();
      const m = /^(\d+|no|none|—|–|-)(?: charges?)?$/i.exec(said);
      if (!m) continue;
      const { names } = marked(
        strings(row.filter((_, i) => i !== at)).join(' '),
      );
      for (const n of names)
        if (!each.has(n)) each.set(n, /^\d/.test(m[1]) ? Number(m[1]) : 0);
    }
  }
  for (const key of ['entries', 'items', 'entry']) readTables(o[key], each);
}

/** A text whose spells have no tags, with the names the record gives as if they
 * had: "expend 1 charge to cast hex". */
export function tagged(text: string, spells: string[]): string {
  if (/\{@spell /i.test(text) || !spells.length) return text;
  const names = spells
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .sort((a, b) => b.length - a.length);
  return text.replace(
    new RegExp(`(\\{@[^{}]*\\})|\\b(${names.join('|')})\\b`, 'gi'),
    (all, tag?: string) => (tag ? all : `{@spell ${all}}`),
  );
}

/** "By expending one charge, you may cast A. By expending 5, you can cast B":
 * the second one's charges too. */
const inCharges = (text: string): string =>
  /\bcharges?\b/i.test(text)
    ? text.replace(
        new RegExp(`\\b(${PAY}) ${N}(?=,? (?:to cast|you)\\b)`, 'gi'),
        '$& charges',
      )
    : text;

/** @param spells  the names of the spells the record says it casts */
export function readSpellCosts(rec: Entity, spells: string[]): SpellCosts {
  const each = new Map<string, number>();
  const costs: SpellCosts = { each, more: new Set() };
  readTables(rec.entries, each);
  const passages = itemPassages(rec.entries).map((p) => ({
    ...p,
    text: inCharges(tagged(p.text, spells)),
  }));
  for (const p of passages) readPassage(p, costs);
  for (const [i, p] of passages.entries())
    for (const s of sentences(p.text)) {
      const { plain, names } = marked(s);
      const m = ANY.exec(plain);
      if (m && !m[2]) return { ...costs, all: amount(m[1]) };
      const list = !names.length && FROM_LIST.test(plain) && LEAD.exec(plain);
      if (list && !list[2]) return { ...costs, all: amount(list[1]) };
      // "expend 1 of its charges to cast one of the following spells", in
      // paragraphs of their own.
      const lead = !names.length && ONE_OF.test(plain) && LEAD.exec(plain);
      if (lead && !lead[2])
        for (const q of passages.slice(i + 1))
          for (const name of marked(q.text).names)
            if (!each.has(name)) each.set(name, amount(lead[1])!);
    }
  return costs;
}
