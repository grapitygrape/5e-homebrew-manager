// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-light.ts — the light an item sheds, and when.
 *
 * INTENT
 *   A record's `light` gives how far an item's light reaches, not when it
 *   shines: a glowing spear always does, a torch once it's lit, a staff when
 *   its bearer wants it to. The text beside it says which. This reads both,
 *   so a writer can light up its bearer's token at the right time.
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved item; output is data.
 *   - `dim` is how far dim light reaches from the item, as 5etools has it.
 *     Where a record repeats the bright distance and the text gives dim
 *     light "for an additional 20 feet", the text's sum is taken.
 *   - Always shining takes the item, or a part of it, for what sheds the
 *     light, with no limit but having it and nothing beside it that lights
 *     it or puts it out. Else it's off until it's lit. The light of anything
 *     else (a sphere it
 *     makes, a halo you get, one result of a table) isn't the item's: noted,
 *     not read.
 *   - Several levels: the brightest for a lamp that burns oil (the others
 *     are its hood lowered), else the only one that always shines.
 */
import type { Entity } from '../entity.ts';
import { limitBefore } from './bonus-limit.ts';
import { sentences, strings, untag } from './text.ts';

export interface ItemLight {
  /** Feet of bright light, 0 for none. */
  bright: number;
  /** Feet dim light reaches, from the item. */
  dim: number;
  /** Shines in a cone, not all around. */
  cone: boolean;
  /** It always shines; else when, in the text's words ("while you wave the
   * pennant") or "when lit". */
  when: 'always' | (string & {});
  /** The action that lights it, '' when the text gives none. */
  by: 'action' | 'bonus' | '';
}

type Level = { bright: number; dim: number; cone: boolean };

const num = (v: unknown): number => (typeof v === 'number' && v > 0 ? v : 0);

function levels(rec: Entity): Level[] {
  const list = Array.isArray(rec.light) ? rec.light : [];
  return (list as Record<string, unknown>[]).map((l) => ({
    bright: num(l.bright),
    dim: Math.max(num(l.dim), num(l.bright)),
    cone: l.shape === 'cone',
  }));
}

/** The text's paragraphs as sentences, tables left out: a row is one result
 * of many. */
function paragraphs(node: unknown): string[][] {
  if (typeof node === 'string') return [sentences(untag(node))];
  if (Array.isArray(node)) return node.flatMap(paragraphs);
  const e = (node ?? {}) as Record<string, unknown>;
  if (e.type === 'table') return [];
  return ['entries', 'items', 'entry'].flatMap((k) =>
    k in e ? paragraphs(e[k]) : [],
  );
}

/** "Sheds bright light in a 20-foot radius", of a level's distance. */
const sheds = ({ bright, dim }: Level): RegExp =>
  new RegExp(
    `\\b${bright ? 'bright' : 'dim'} light\\b[^.;]{0,40}?\\b${bright || dim}[- ]f(?:oo|ee)t\\b`,
    'i',
  );
const ADDITIONAL =
  /\bdim light\b[^.;]{0,30}?\badditional (\d+)[- ]f(?:oo|ee)t/i;

/** Lit and put out, by whatever means: no light that always shines. */
const LIT =
  /\b(?:you can|lit|flames?|ignites?|extinguish(?:es|ed)?|douses?|burns?|burning|puts? out (?:the|its) light|goes dark|stops? (?:glowing|shining|shedding)|make (?:the|its) \w+ go dark|(?:light|glow|flames?|effect) (?:lasts?|fades?|remains?|ends?))\b|\b(?:cause|causing|command|speak)\b/i;

const ALWAYS = /\b(?:always|constantly|continually)\b/i;

/** What sheds it: the words before the verb. */
const VERB =
  /^(.*)\b(?:(?:sheds?|emits?|casts?|gives? off|produces?|radiates?)|shedding|emitting|casting|giving off|providing|producing|creating)\b/i;
/** Parts of an item that shine, and the fire and light on one. */
const PART = /\b(?:blade|head|tip|gem|etchings|veins|eye sockets|antenna)\b/i;
const ON_IT = /\b(?:flames?|glow|light)\b/i;

/** Whether words name the item: "it", or a word of its own or its base
 * item's name. */
function names(words: string, rec: Entity): boolean {
  const own =
    `${String(rec.name ?? '')} ${String(rec.baseItem ?? '').split('|')[0]} weapon armor item`
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((w) => w.length > 2 && !['the', 'and', 'for'].includes(w));
  // "The sword" of a shortsword, "the candle" of some candles.
  const said = words.toLowerCase().split(/[^a-z]+/);
  return said.some(
    (w) =>
      w === 'it' ||
      (w.length > 3 && own.some((o) => o.replace(/s$/, '').endsWith(w))) ||
      own.includes(w),
  );
}

/** A blade or a head that isn't always there. */
const COMES = /\binto existence\b/i;
/** Where it shines, if not everywhere: "In freezing temperatures, …". That
 * it does in the dark is no limit. */
const WHERE = /^\W*(in (?!addition\b|the dark|dark|dim)[^,]*),/i;

/** When a level shines, or null when the text gives it to something else or
 * doesn't give it. */
function shines(rec: Entity, level: Level): string | null {
  const paras = paragraphs(rec.entries);
  for (const para of paras) {
    const s = para.find((x) => sheds(level).test(x));
    if (!s) continue;
    const before = s.slice(0, sheds(level).exec(s)!.index);
    // "…, shedding bright light": who did what comes first in the sentence.
    const subject = (VERB.exec(before)?.[1] ?? before)
      .replace(
        /^\W*(?:while|when|if|as long as|for|until|during|once)\b[^,]*,/i,
        '',
      )
      .trim();
    // "It shoots a bullet, which emits bright light": the bullet does;
    // "traced with veins of fire that shed dim light": the item does.
    const which = /((?:\S+ ){1,4})(?:which|that)$/i.exec(subject)?.[1];
    if (which && !PART.test(which) && !ON_IT.test(which)) return null;
    const itself = names(subject, rec) || PART.test(subject);
    if (!itself && !ON_IT.test(subject)) return null;
    const limit = limitBefore(rec, before) ?? WHERE.exec(before)?.[1];
    if (limit) return limit;
    const always =
      itself &&
      (ALWAYS.test(before) || !para.some((x) => LIT.test(x))) &&
      !paras.flat().some((x) => COMES.test(x));
    return always ? 'always' : 'when lit';
  }
  return null;
}

const ACTION = /\b(bonus )?action\b(?! (?:required|rolls?))/gi;
/** "You can extinguish or ignite its light as an action." */
const LIGHTS = /\b(?:ignite|open|light it)\b/i;

/** The action that lights it: the last one the text names up to the light,
 * or one just after it that says so. */
function litBy(rec: Entity, level: Level): ItemLight['by'] {
  const paras = paragraphs(rec.entries);
  const at = paras.findIndex((p) => p.some((s) => sheds(level).test(s)));
  if (at < 0) return '';
  const para = paras[at];
  const until = para.findIndex((s) => sheds(level).test(s)) + 1;
  const last = (texts: string[]) =>
    [...texts.join(' ').matchAll(ACTION)].pop()?.[1];
  for (const texts of [
    para.slice(0, until),
    para.slice(until).filter((s) => LIGHTS.test(s)),
    ...paras.slice(0, at).reverse(),
  ])
    if (texts.join(' ').search(ACTION) >= 0)
      return last(texts) ? 'bonus' : 'action';
  return '';
}

/** The light the item itself sheds, or null when there is none to tell; a
 * record with some that can't be told gets a note. */
export function readItemLight(rec: Entity, notes: string[]): ItemLight | null {
  const all = levels(rec).filter((l) => l.dim);
  if (!all.length) return null;
  const oil = /\bburns?\b[^.]{0,60}\boil\b/i.test(
    untag(strings(rec.entries ?? []).join(' ')),
  );
  const told = all.map((level) => ({ level, when: shines(rec, level) }));
  const always = told.filter((t) => t.when === 'always');
  const one =
    all.length === 1 || oil ? told[0] : always.length === 1 ? always[0] : null;
  if (!one?.when) {
    notes.push(
      one
        ? "its light is left out: the text doesn't say that the item itself sheds it"
        : 'its light is left out: it sheds more than one, by what its bearer does',
    );
    return null;
  }
  const { level, when } = one;
  const more = strings(rec.entries ?? [])
    .flatMap((t) => sentences(untag(t)))
    .filter((s) => sheds(level).test(s))
    .map((s) => ADDITIONAL.exec(s)?.[1])
    .find(Boolean);
  return {
    ...level,
    ...(level.dim === level.bright &&
      more && { dim: level.bright + Number(more) }),
    when,
    by: when === 'always' ? '' : litBy(rec, level),
  };
}
