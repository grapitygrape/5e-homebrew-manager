// Generated copy, edits will be replaced.
/**
 * src/foundry/read/item-spells.ts — the spells an item lets its user cast.
 *
 * INTENT
 *   A wand, staff, ring or cloak that casts spells says which in
 *   `attachedSpells` (by how they're used: at will, so many a day, for so
 *   many charges) and says the rest in its text: the save DC or attack bonus
 *   it casts with, the level it casts at, whether more charges cast it
 *   higher, and whether casting takes a Bonus Action. This reads both into
 *   one list, so a writer (dnd5e's cast activities, say) only maps it.
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved item; output is data.
 *   - Text is read per string (an entry, a list item, a table row): a DC or
 *     "(level 2 version)" belongs to the spells named in the same string. A
 *     DC in a string that names no spell but talks of "spells" (a staff's
 *     "cast one of the spells (save DC 17) on the following table") covers
 *     every spell the item casts.
 *   - `notes` lists what the reader saw but couldn't turn into data.
 */
import type { Entity } from '../entity.ts';
import { readSpellCosts, spellKey } from './item-spell-costs.ts';
import {
  PER_ONE,
  readSpellLimits,
  unsaid,
  type SpellLimit,
} from './item-spell-limits.ts';
import { itemPassages } from './item-text.ts';
import { statedCharges, statedPeriod } from './item.ts';
import { sentences, strings, untag } from './text.ts';

/** How an item's spell is paid for. */
export type ItemSpellUse =
  | { kind: 'will' }
  /** Expends this many of the item's charges. */
  | { kind: 'charges'; cost: number }
  /**
   * So many uses, back at dawn (`day`), after a rest (`rest`) or never
   * (`limited`); each spell its own, or one pool the item's spells share.
   */
  | {
      kind: 'uses';
      uses: number;
      period: 'day' | 'rest' | 'limited';
      each: boolean;
      /** The charges its text has it take besides. */
      cost?: number;
      /** The item's charges are this spell's count, and nothing else's. */
      whole?: boolean;
      /** When its text says they come back, if not at dawn or after a rest. */
      back?: string;
    }
  /** Paid from a named resource the item keeps ("resource" spells). */
  | { kind: 'resource'; cost: number; resource: string };

export interface ItemSpell {
  name: string;
  /** The spell's source as the item names it (lowercase allowed); '' if none. */
  source: string;
  use: ItemSpellUse;
  /** The level it casts at, when the text says ("the level 2 version"). */
  level?: number;
  /** The save DC it casts with, when the text sets one. */
  dc?: number;
  /** The attack bonus it casts with, when the text sets one. */
  attack?: number;
  /**
   * Extra charges cast it higher ("increase the spell's level by 1 for each
   * additional charge"); `max` is the most charges one casting may take.
   */
  upcast?: { max?: number };
  /** How often its text says it can be cast, when nothing else pays. */
  limit?: SpellLimit;
  /** The sentence that limits it in words this couldn't tie to it, or whose
   * limit it is this couldn't tell. */
  unsaid?: string;
}

export interface ItemSpellsReading {
  spells: ItemSpell[];
  /** Casting from the item takes a Bonus Action (else an action). */
  bonusAction: boolean;
  /** A potion: it's cast by drinking it, which the rules version may time differently. */
  potion: boolean;
  notes: string[];
}

const SPELL_TAG = /\{@spell ([^}|]+)(?:\|([^}|]*))?[^}]*\}/gi;
const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "'").trim();

/** "fireball|xphb#5": a spell, its source, and the level the item casts it at. */
function ref(s: string): { name: string; source: string; level?: number } {
  const [head, at] = s.split('#');
  const [name, source = ''] = head.split('|');
  const level = Number(at);
  return {
    name: name.trim(),
    source: source.trim(),
    ...(at && Number.isInteger(level) && { level }),
  };
}

/**
 * The first save DC a string sets: "(save {@dc 15})", "save DC 15", "spell
 * save DC of 15", "a DC 15 Wisdom saving throw". A DC for an ability check
 * ("an Intelligence check ({@dc 10} …)") isn't one.
 */
function dcIn(text: string): number | undefined {
  const plain = untag(text);
  const m =
    /\bsave[^.()]{0,12}\{@dc (\d+)/i.exec(text) ??
    /\bsave DC (?:of |is )?(\d+)/i.exec(plain) ??
    /\bDC (\d+) \w+ saving throw/i.exec(plain);
  return m ? Number(m[1]) : undefined;
}

/** The first attack bonus a string sets: "{@hit 5}", "+5 to hit". */
function attackIn(text: string): number | undefined {
  const m =
    /\{@hit ([+-]?\d+)/i.exec(text) ??
    /(?:^|\s)([+-]\d+) to hit\b/i.exec(untag(text)) ??
    /spell attack (?:bonus|modifier) (?:of |is )?([+-]?\d+)/i.exec(untag(text));
  return m ? Number(m[1]) : undefined;
}

const NOT_ITS_OWN =
  /using your (?:own )?(?:spell save DC|spellcasting ability)/i;

/** Whether an item's text ties a cost or a limit to one of its spells, beside
 * what its record says. */
export function textPays(rec: Entity, spell: string): boolean {
  const names = [rec.attachedSpells].flatMap(function all(x): string[] {
    return typeof x === 'string'
      ? [ref(x).name]
      : x && typeof x === 'object'
        ? Object.values(x).flatMap(all)
        : [];
  });
  const key = spellKey(spell);
  return (
    !!readSpellCosts(rec, names).each.get(key) ||
    readSpellLimits(rec, names).has(key)
  );
}

export function readItemSpells(rec: Entity): ItemSpellsReading {
  const notes: string[] = [];
  const spells: ItemSpell[] = [];
  const att = rec.attachedSpells as unknown;
  const potion = /^P(\||$)/.test(String(rec.type ?? ''));
  if (!att) return { spells, bonusAction: false, potion, notes };

  const charged = rec.charges != null || !!statedCharges(rec);
  // Spells the record lists as at will stay so unless the text names their
  // own price; "other" ones take what any of the item's spells do.
  const fromWill = new Set<ItemSpell>();
  const add = (s: string, use: ItemSpellUse) => {
    const r = ref(s);
    const had = spells.find((x) => norm(x.name) === norm(r.name));
    if (had) return had;
    const spell: ItemSpell = { ...r, use };
    spells.push(spell);
    return spell;
  };
  if (Array.isArray(att)) for (const s of att) add(String(s), { kind: 'will' });
  else if (typeof att === 'object') {
    const a = att as Record<string, unknown>;
    const lists = (v: unknown) =>
      Object.entries((v ?? {}) as Record<string, string[]>);
    const PERIOD = { daily: 'day', rest: 'rest', limited: 'limited' } as const;
    for (const key of ['daily', 'rest', 'limited'] as const)
      for (const [k, names] of lists(a[key])) {
        const each = k.endsWith('e');
        for (const s of names)
          add(s, {
            kind: 'uses',
            uses: parseInt(k, 10),
            period: PERIOD[key],
            each,
          });
      }
    for (const [k, names] of lists(a.charges))
      for (const s of names) add(s, { kind: 'charges', cost: Number(k) });
    for (const [k, names] of lists(a.resource))
      for (const s of names)
        add(s, {
          kind: 'resource',
          cost: Number(k),
          resource: String(a.resourceName ?? ''),
        });
    for (const key of ['will', 'ritual', 'other'])
      for (const s of (a[key] ?? []) as string[]) {
        const spell = add(s, { kind: 'will' });
        if (key === 'will') fromWill.add(spell);
      }
    if (a.ritual) notes.push('ritual spells are cast as at will');
  }

  const costs = readSpellCosts(
    rec,
    spells.map((s) => s.name),
  );
  // What the text says about each spell, string by string.
  const texts = strings(rec.entries ?? []).concat(
    // A table row is one string per cell; read the row as one.
    rowTexts(rec.entries),
  );
  let itemDc: number | undefined;
  let itemAttack: number | undefined;
  let bonusAction = false;
  for (const t of texts) {
    const tags = [...t.matchAll(SPELL_TAG)];
    const named = tags.map((m) => norm(m[1]));
    const plain = untag(t);
    if (/\bcast\b/i.test(plain) && /as a Bonus Action/i.test(plain))
      bonusAction = true;
    // "Using your spell save DC": the item sets none of its own.
    const own = !NOT_ITS_OWN.test(plain);
    const dc = own ? dcIn(t) : undefined;
    const attack = own ? attackIn(t) : undefined;
    if (!named.length) {
      if (/\bspells?\b/i.test(plain)) {
        itemDc ??= dc;
        itemAttack ??= attack;
      }
      continue;
    }
    // More charges cast higher what was cast just before, not all it casts.
    let last = named;
    const higher = new Set<string>();
    for (const one of sentences(t)) {
      const here = [...one.matchAll(SPELL_TAG)].map((m) => norm(m[1]));
      if (here.length) last = here;
      if (UPCAST.test(untag(one))) for (const n of last) higher.add(n);
    }
    const upcasts = higher.size > 0;
    for (const s of spells) {
      const i = named.indexOf(norm(s.name));
      if (i < 0) continue;
      if (dc != null) s.dc ??= dc;
      if (attack != null) s.attack ??= attack;
      // What follows this spell's tag, up to the next spell's:
      // "{@spell fireball} (5th-level version, 5 charges)".
      const at = tags[i].index! + tags[i][0].length;
      const seg = untag(t.slice(at, tags[i + 1]?.index ?? t.length));
      const version =
        AFTER_LEVEL.exec(seg) ??
        (named.length === 1
          ? new RegExp(`\\b${LEVEL}`, 'i').exec(plain)
          : null);
      if (version) s.level ??= Number(version[1] ?? version[2]);
      if (
        higher.has(norm(s.name)) ||
        (upcasts && costs.more.has(spellKey(s.name)))
      ) {
        const max = /no more than (\d+) charges/i.exec(plain);
        s.upcast = max ? { max: Number(max[1]) } : {};
      }
      // "1 charge per spell level (maximum 4 …)", "(1 charge per spell
      // level, up to 4th)": a charge a level, from the spell's own.
      const perLevel = PER_LEVEL.exec(named.length === 1 ? plain : seg);
      if (perLevel) {
        s.use = { kind: 'charges', cost: Number(perLevel[1]) };
        const max = perLevel[2] ?? perLevel[3];
        s.upcast = max ? { max: Number(max) } : {};
      }
    }
  }
  backAt(rec, spells);
  for (const s of spells) {
    const cost =
      costs.each.get(spellKey(s.name)) ?? (fromWill.has(s) ? 0 : costs.all);
    if (s.use.kind === 'will' && charged && cost)
      s.use = { kind: 'charges', cost };
    if (s.dc == null && itemDc != null) s.dc = itemDc;
    if (s.attack == null && itemAttack != null) s.attack = itemAttack;
  }
  const names = spells.map((s) => s.name);
  const limits = readSpellLimits(rec, names);
  // Counted by the day in the record, and priced in charges by the text: the
  // charges are what limit it, with its own count only where the text has one.
  for (const s of spells) {
    if (s.use.kind !== 'uses' || rec.charges == null) continue;
    const key = spellKey(s.name);
    const cost = costs.each.get(key) ?? costs.all;
    const own = limits.has(key) || OFTEN.test(unsaid(rec, s.name, names) ?? '');
    if (cost != null && !own) s.use = { kind: 'charges', cost };
    else if (cost) s.use.cost = cost;
    else if (spells.length === 1 && s.use.uses === Number(rec.charges))
      s.use.whole = true;
  }
  for (const s of spells) {
    if (s.use.kind !== 'will') continue;
    const limit = limits.get(spellKey(s.name));
    const free = costs.each.get(spellKey(s.name)) === 0;
    const quote = limit || free ? undefined : unsaid(rec, s.name, names);
    if (limit) s.limit = limit;
    // One the record has at will is, unless it is "once per month".
    if (quote && (!fromWill.has(s) || PER_ONE.test(quote))) s.unsaid = quote;
  }
  return { spells, bonusAction, potion, notes };
}

/** "level 2 version", "3rd-level version", "3rd-level spell", "at 3rd level". */
const LEVEL =
  '(?:level (\\d) version|(\\d)(?:st|nd|rd|th)[- ]level (?:version|spell))';
/** A level right after a spell: "(level 2 version)", "(2nd level)", "at 5th level". */
const AFTER_LEVEL =
  /^\s*\(?(?:the |at |as a )?(?:level (\d)\b|(\d)(?:st|nd|rd|th)[- ]level\b)/i;
const PER_LEVEL =
  /(\d+) charges? per spell level(?:[^)]*?maximum (\d+)|, up to (\d)(?:st|nd|rd|th)\b)?/i;
/** Extra charges cast it higher, in either rules version's words. */
const UPCAST =
  /increase the (?:spell(?:'s| slot)|slot) level by (?:1|one) for each additional charge/i;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** How often, beside a price in charges. */
const OFTEN = /\bagain\b|\b(?:once|twice|times) (?:per|each|every|an?)\b/i;

/** A sentence that says when something can be done again. */
const AGAIN =
  /\bagain\b[^.]*\b(?:until|before)\b|\bbefore\b[^.]*\bagain\b|\bregain(?:s|ed)?\b[^.]*\b(?:uses?|ability|property)\b|\bonce (?:per|every|each) (?:short|long)\b/i;

/**
 * Gives the spells the record counts by the day or the rest what their text
 * says of when they come back ("until the next dusk", "until you finish a
 * long rest"): the first such sentence after the spell in its own part of
 * the text, else the one time the whole text gives.
 */
function backAt(rec: Entity, spells: ItemSpell[]): void {
  const passages = itemPassages(rec.entries).map((p) => sentences(p.text));
  const said = (lines: string[]) =>
    lines
      .map(untag)
      .filter((s) => AGAIN.test(s))
      .map(statedPeriod);
  const all = new Set(passages.flatMap(said));
  for (const s of spells) {
    if (s.use.kind !== 'uses' || s.use.period === 'limited') continue;
    const names = (t: string) =>
      [...t.matchAll(SPELL_TAG)].some((m) => norm(m[1]) === norm(s.name));
    const near = passages
      .filter((lines) => lines.some(names))
      .map((lines) => said(lines.slice(lines.findIndex(names))))
      .filter((found) => found.length)
      .map(([first]) => first);
    const back = near.length
      ? new Set(near).size === 1 && near[0]
      : all.size === 1 && [...all][0];
    if (back) s.use.back = back;
  }
}

/** Each table row's cells joined into one string, so a row reads as a whole. */
function rowTexts(node: unknown): string[] {
  const out: string[] = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) n.forEach(walk);
    else if (n && typeof n === 'object') {
      const o = n as Record<string, unknown>;
      if (o.type === 'table' && Array.isArray(o.rows))
        for (const row of o.rows as unknown[])
          if (Array.isArray(row)) out.push(strings(row).join(' — '));
      for (const key of ['entries', 'items', 'entry'])
        if (key in o) walk(o[key]);
    }
  };
  walk(node);
  return out;
}
