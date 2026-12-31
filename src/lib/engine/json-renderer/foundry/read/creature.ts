// Generated copy, edits will be replaced.
/**
 * src/foundry/read/creature.ts — a site creature's statistics, as data.
 *
 * INTENT
 *   What every export format needs from a stat block's header: size, type
 *   and alignment, ability scores and the saves and skills it is proficient
 *   in, Armor Class, Hit Points, speeds, senses, damage and condition
 *   immunities, languages and Challenge Rating. Read once from the record's
 *   fields; a writer maps the reading to its own shape. Its traits and
 *   actions are read separately (one reading per feature).
 *
 * REUSE NOTES
 *   - Pure. Input is a resolved creature (`_copy` applied); output is data.
 *   - Abilities use the short codes 5etools and Foundry share (`dex`).
 *   - `notes` lists what the reader saw but couldn't turn into data.
 */
import { alignmentListToFull } from '../../core/alignment.ts';
import { toTitleCase } from '../../core/case.ts';
import { SKILL_ABILITY } from '../../core/copy.ts';
import { crToNumber, crToPb, CR_UNKNOWN } from '../../core/number.ts';
import type { Entity } from '../entity.ts';
import type { Ability } from './spell.ts';
import { strings, untag } from './text.ts';

export const ABILITIES: Ability[] = ['str', 'dex', 'con', 'int', 'wis', 'cha'];

export type MoveMode = 'walk' | 'fly' | 'swim' | 'climb' | 'burrow';
export type Sense = 'darkvision' | 'blindsight' | 'tremorsense' | 'truesight';

/** Damage types with what lets an attack past them ("nonmagical"). */
export interface DamageTraits {
  types: string[];
  /** "magical", "adamantine", "silvered": attacks of these get through. */
  bypasses: string[];
  /** Anything that isn't a plain type, as printed. */
  custom: string[];
}

export interface CreatureReading {
  name: string;
  source: string;
  page?: number;
  /** 5etools size codes, smallest first ("S", "M"). */
  size: string[];
  type: {
    /** "fey"; "" when the creature chooses among several. */
    value: string;
    /** The choices, when it has a choice. */
    choose: string[];
    /** "goblinoid", "demon": as written. */
    tags: string[];
    /** A swarm's member size code ("T"). */
    swarm?: string;
  };
  /** "Chaotic Neutral", "Unaligned": as dnd5e words it. */
  alignment: string;
  /** null when it has none or a custom one. */
  cr: number | null;
  /** The rating as printed, when it is more than a number: "4 (CR 3 without
   * legendary actions)", "19+". '' otherwise, and when it says there is none. */
  crText: string;
  /** Proficiency bonus, from the CR (2 when there's none). */
  pb: number;
  /** What dnd5e adds for it: nothing to a creature with no CR. One that goes
   * by its owner's bonus keeps `pb`, which its summon replaces. */
  pbNow: number;
  /** Its printed Passive Perception: `value`, and how many times its
   * proficiency bonus on top; `native` when it is 10 or so plus its own
   * Perception modifier. `text`: the line as printed, when it says more. */
  passive: { value: number; pb: number; native: boolean; text: string } | null;
  abilities: Record<Ability, number>;
  /** The save bonuses it prints. */
  saves: Partial<Record<Ability, number>>;
  /** Skill name ("stealth") → the bonus it prints. */
  skills: Record<string, number>;
  /** Initiative: 0, or 1 or 2 times its proficiency bonus added. */
  initiativeProficiency: number;
  ac: { value: number | null; natural: boolean; text: string };
  hp: { average: number | null; formula: string; special: string };
  speed: Partial<Record<MoveMode, number>> & { hover: boolean };
  senses: Partial<Record<Sense, number>> & { special: string[] };
  immune: DamageTraits;
  resist: DamageTraits;
  vulnerable: DamageTraits;
  conditionImmune: { conditions: string[]; custom: string[] };
  /** Language names it speaks ("Common", "Primordial (Auran)"). */
  languages: string[];
  /** Telepathy range in feet (or miles, with `units`). */
  telepathy?: { value: number; units: 'ft' | 'mi' };
  /** Languages it understands but can't speak (also in the notes). */
  understands: string[];
  /** Anything else its languages line says, as printed. */
  languageNotes: string[];
  /**
   * What it carries: `gear` (2024), else `attachedItems` (the items its
   * attacks use, 2014), the armor its Armor Class names and the items a
   * "Special Equipment" trait tags; each item's name, source and how many.
   */
  gear: { name: string; source: string; quantity: number }[];
  /** Legendary actions a round (0 for none). */
  legendaryActions: number;
  notes: string[];
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) ? n : null;
};

const abilityMod = (score: number) => Math.floor((score - 10) / 2);

/** A number alone where words go (`special: "63"`). */
const alone = (v: unknown): number | null =>
  /^\s*\d+\s*$/.test(String(v ?? '')) ? Number(v) : null;

/** "+4 plus PB", "4+PB", "PB+4", "+PB", "+2 plus PB × 2". */
const WITH_PB =
  /^\s*(?:([+−–-]?\s*\d+)?\s*(?:\+|plus)?\s*PB(?:\s*[×x]\s*(\d))?|PB\s*(?:\+|plus)\s*(\d+))\s*,?\s*$/i;

/**
 * A save's or skill's printed bonus as one number. A companion's has its
 * owner's proficiency bonus beside it, which is the creature's own here:
 * the number for it is what makes it proficient. "+PB" alone adds to `mod`.
 */
function printedBonus(v: unknown, mod: number, pb: number): number | null {
  const m = typeof v === 'string' ? WITH_PB.exec(v) : null;
  if (!m) return num(String(v).replace(/^\+/, ''));
  const given = (m[1] ?? m[3])?.replace(/\s+/g, '').replace(/^[−–]/, '-');
  return (given == null ? mod : Number(given)) + pb * Number(m[2] ?? 1);
}

/**
 * The saves or skills whose printed bonus says more than a number the sheet
 * can hold ("+5 (+7 in forest)", "thieves' tools +6"), as printed.
 */
export function bonusesInWords(raw: unknown): string {
  return Object.entries((raw ?? {}) as Record<string, unknown>)
    .filter(
      ([, v]) =>
        typeof v === 'string' &&
        /[a-z]/i.test(v.replace(/\{@\w+ /g, '')) &&
        !WITH_PB.test(v),
    )
    .map(([k, v]) =>
      k === 'special'
        ? String(v)
        : `${k[0].toUpperCase()}${k.slice(1)} ${String(v)}`,
    )
    .join('; ');
}

/** What stands for "no rating" where a rating goes. */
const NO_CR = /^(?:unknown|none|varies|n\/a|[—–-]|\?+)?$/i;

/** A Challenge Rating: a number, one with a comment behind it ("4 (CR 3
 * without legendary actions)"), or words only a reader can settle. */
function readCr(raw: unknown): { cr: number | null; text: string } {
  const printed = String(
    (raw && typeof raw === 'object' ? (raw as { cr?: unknown }).cr : raw) ?? '',
  ).trim();
  const n = printed ? crToNumber(printed) : CR_UNKNOWN;
  if (n <= 100) return { cr: n, text: '' };
  if (NO_CR.test(printed)) return { cr: null, text: '' };
  const m = /^(\d+(?:\/\d+)?)\s*\(/.exec(printed);
  return { cr: m ? crToNumber(m[1]) : null, text: untag(printed) };
}

/** What a rating says when no number can be read from it ("19+", "equal to
 * your level"); '' when there is one, or it says there is none. */
export function ratingInWords(raw: unknown): string {
  const { cr, text } = readCr(raw);
  return cr == null ? text : '';
}

/** "11 plus PB", "12 + PB × 2", "10 + (PB × 2)", "11 + twice PB". */
const PASSIVE_PB =
  /^(\d+)\s*(?:\+|plus)\s*\(?\s*(twice\s+)?PB(?:\s*[×x]\s*(\d))?\s*\)?$/i;

function readPassive(v: unknown, notes: string[]): CreatureReading['passive'] {
  if (v == null || v === '') return null;
  const s = untag(String(v)).trim();
  const pb = PASSIVE_PB.exec(s);
  if (pb)
    return {
      value: Number(pb[1]),
      pb: pb[2] ? 2 : Number(pb[3] ?? 1),
      native: false,
      text: '',
    };
  const own = /^(\d+)\s*(?:\+|plus)\s*(?:your )?Perception modifier$/i.exec(s);
  if (own) return { value: Number(own[1]), pb: 0, native: true, text: '' };
  // A number, with or without a comment: "15 (20 when relying on smell)".
  const n = /^(\d+)(\s*\(.*)?$/.exec(s);
  if (n)
    return { value: Number(n[1]), pb: 0, native: false, text: n[2] ? s : '' };
  notes.push(`Passive Perception: ${s}`);
  return null;
}

/** The proficiency bonus it states as a number ("+4 (due to the oak)"). */
const statedPb = (rec: Entity): number | null =>
  num(/^\s*\+?(\d+)/.exec(String(rec.pbNote ?? ''))?.[1]);

/** Whether it goes by the proficiency bonus of whoever it belongs to. */
const ownersPb = (rec: Entity): boolean =>
  statedPb(rec) == null &&
  (rec.pbNote != null ||
    /\bPB\b|\byour proficiency bonus/i.test(JSON.stringify(rec)));

function readType(t: unknown): CreatureReading['type'] {
  if (typeof t === 'string') return { value: t, choose: [], tags: [] };
  const o = (t ?? {}) as Record<string, unknown>;
  const inner = o.type;
  const choose =
    inner && typeof inner === 'object'
      ? (((inner as Record<string, unknown>).choose as string[]) ?? [])
      : [];
  const tags = ((o.tags as unknown[]) ?? []).map((x) =>
    typeof x === 'string'
      ? x
      : String((x as Record<string, unknown>).prefix ?? '') +
        ' ' +
        String((x as Record<string, unknown>).tag ?? ''),
  );
  return {
    value: typeof inner === 'string' ? inner : '',
    choose,
    tags: tags.map((x) => x.trim()).filter(Boolean),
    ...(typeof o.swarmSize === 'string' && { swarm: o.swarmSize }),
  };
}

function readAc(ac: unknown): CreatureReading['ac'] {
  const first = Array.isArray(ac) ? ac[0] : ac;
  if (typeof first === 'number')
    return { value: first, natural: false, text: '' };
  const o = (first ?? {}) as Record<string, unknown>;
  const from = ((o.from as unknown[]) ?? []).map((f) => untag(String(f)));
  return {
    value: num(o.ac) ?? alone(o.special),
    natural: from.some((f) => /natural armor/i.test(f)),
    text: from.join(', '),
  };
}

function readSpeed(speed: unknown, notes: string[]): CreatureReading['speed'] {
  const o = (speed ?? {}) as Record<string, unknown>;
  const out: CreatureReading['speed'] = { hover: !!o.canHover };
  for (const mode of ['walk', 'fly', 'swim', 'climb', 'burrow'] as const) {
    const v = o[mode];
    if (v == null) continue;
    if (typeof v === 'object') {
      const s = v as Record<string, unknown>;
      const n = num(s.number);
      if (n != null) out[mode] = n;
      if (/hover/i.test(String(s.condition ?? ''))) out.hover = true;
      else if (s.condition)
        notes.push(`${mode} speed ${untag(String(s.condition))}`);
    } else if (v === true) {
      // "equal to its walking speed"
      if (out.walk != null) out[mode] = out.walk;
    } else {
      const n = num(v);
      if (n != null) out[mode] = n;
    }
  }
  if (o.alternate) notes.push('alternate speeds');
  return out;
}

const SENSE =
  /^(darkvision|blindsight|tremorsense|truesight)\s+(\d+)\s*ft\.?\s*(.*)$/i;

function readSenses(senses: unknown): CreatureReading['senses'] {
  const out: CreatureReading['senses'] = { special: [] };
  for (const raw of Array.isArray(senses) ? senses : []) {
    const s = untag(String(raw)).trim();
    const m = SENSE.exec(s);
    if (m) {
      out[m[1].toLowerCase() as Sense] = Number(m[2]);
      if (m[3].trim()) out.special.push(s);
    } else out.special.push(s);
  }
  return out;
}

/** "nonmagical" and the metals an attack must be made of. */
function bypassesOf(note: string): string[] {
  const out: string[] = [];
  if (/nonmagical/i.test(note)) out.push('magical');
  if (/adamantine/i.test(note)) out.push('adamantine');
  if (/silvered/i.test(note)) out.push('silvered');
  return out;
}

function readDamage(list: unknown, key: string): DamageTraits {
  const out: DamageTraits = { types: [], bypasses: [], custom: [] };
  for (const x of Array.isArray(list) ? list : []) {
    if (typeof x === 'string') {
      out.types.push(x.toLowerCase());
      continue;
    }
    const o = (x ?? {}) as Record<string, unknown>;
    if (o.special) {
      out.custom.push(untag(String(o.special)));
      continue;
    }
    const inner = o[key];
    const types = Array.isArray(inner)
      ? inner.filter((t): t is string => typeof t === 'string')
      : [];
    const note = untag(
      [o.preNote, o.note].filter((n) => n != null).join(' '),
    ).trim();
    const by = bypassesOf(note);
    // A group with a note: the types it names, and what gets past them.
    if (by.length && types.length === (inner as unknown[]).length) {
      out.types.push(...types.map((t) => t.toLowerCase()));
      for (const b of by) if (!out.bypasses.includes(b)) out.bypasses.push(b);
    } else
      out.custom.push(
        [o.preNote, types.join(', '), o.note]
          .filter(Boolean)
          .map((s) => untag(String(s)))
          .join(' '),
      );
  }
  return out;
}

function readConditionImmune(
  list: unknown,
): CreatureReading['conditionImmune'] {
  const out = { conditions: [] as string[], custom: [] as string[] };
  for (const x of Array.isArray(list) ? list : []) {
    if (typeof x === 'string') out.conditions.push(x.toLowerCase());
    else {
      const o = (x ?? {}) as Record<string, unknown>;
      if (o.special) out.custom.push(untag(String(o.special)));
      else
        out.custom.push(
          [
            ((o.conditionImmune as string[]) ?? []).join(', '),
            o.note ? untag(String(o.note)) : '',
          ]
            .filter(Boolean)
            .join(' '),
        );
    }
  }
  return out;
}

const TELEPATHY = /^telepathy\s+(\d+)\s*(ft|feet|mile|miles|mi)\.?(.*)$/i;
const LANGUAGE = /^[A-Z][\w' ]*(?: \([A-Z][\w, ]*\))?$/;
/** "understands Common and Elvish (plus one other language) but can't speak (them)". */
const UNDERSTANDS =
  /^understands (.+?)(?: plus [^,]+?)?(?: but (?:can't|can’t|cannot|doesn't|does not) speak(?: it| them)?)?$/i;
/** A language's name alone: "Deep Speech". */
const NAME = /^[A-Z][\w']*(?: [A-Z][\w']*)?$/;
/** "Common (can't speak in bear form)": a language with a note. */
const WITH_NOTE = /^([A-Z][\w' ]*) \(([a-z][^)]*)\)$/;

function readLanguages(list: unknown) {
  const languages: string[] = [];
  const languageNotes: string[] = [];
  const understands: string[] = [];
  let telepathy: CreatureReading['telepathy'];
  // One "understands …, …, and … but can't speak" split at its commas
  // (["understands Celestial", "Common", "and Sylvan but can't speak"]).
  const parts: string[] = [];
  let open = false;
  for (const raw of Array.isArray(list) ? list : []) {
    const s = untag(String(raw));
    if (open) parts[parts.length - 1] += `, ${s}`;
    else parts.push(s);
    const last = parts.at(-1)!.split(';').at(-1)!.trim();
    open = /^understands\b/i.test(last) && !/\bspeak/i.test(last);
  }
  if (open) parts.push(...parts.pop()!.split(', '));
  for (const raw of parts) {
    for (const part of raw.split(';')) {
      const s = part.trim();
      if (!s) continue;
      const t = TELEPATHY.exec(s);
      if (t) {
        telepathy = {
          value: Number(t[1]),
          units: /^f/i.test(t[2]) ? 'ft' : 'mi',
        };
        if (t[3].trim()) languageNotes.push(s);
      } else if (LANGUAGE.test(s) || s === 'all') languages.push(s);
      else {
        // It understands them but can't speak them, or speaks one only in
        // some form: the languages, with the line kept as printed.
        const u = UNDERSTANDS.exec(s);
        const names = u ? u[1].split(/,\s*(?:and\s+)?|\s+and\s+/) : [];
        const n = WITH_NOTE.exec(s);
        if (names.length && names.every((x) => NAME.test(x.trim())))
          understands.push(...names.map((x) => x.trim()));
        else if (n) languages.push(n[1]);
        languageNotes.push(s);
      }
    }
  }
  return { languages, understands, languageNotes, telepathy };
}

/**
 * Hit Points: the average and formula, or what `special` says. "95 (7d12 +
 * 49) plus 95 (7d12 + 49) per player character" (a boss that scales with
 * the party; some books write "+" for "plus") is 95 and its formula for one;
 * `special` keeps the rest.
 */
function readHp(hp: Record<string, unknown>): CreatureReading['hp'] {
  const bare = hp.average == null ? alone(hp.special) : null;
  if (bare != null)
    return { average: bare, formula: String(hp.formula ?? ''), special: '' };
  const special = hp.special != null ? untag(String(hp.special)) : '';
  const scaled =
    /^\s*(\d+)\s*\((\d+d\d+(?:\s*[+-]\s*\d+)?)\)\s+(?:plus\b|\+)[^.]*\bper\b/i.exec(
      special,
    );
  if (hp.average == null && scaled)
    return {
      average: Number(scaled[1]),
      formula: scaled[2],
      special,
    };
  return {
    average: num(hp.average),
    formula: String(hp.formula ?? ''),
    special,
  };
}

/** `{@item name|source|text}` tags: each item's name and source. */
const ITEM_TAG = /\{@item ([^}|]+)(?:\|([^}|]*))?[^}]*\}/gi;

/** What a creature carries (see `CreatureReading.gear`), each item once. */
function readGear(rec: Entity): CreatureReading['gear'] {
  const out: CreatureReading['gear'] = [];
  const add = (name: string, source: string, quantity = 1) => {
    const n = name.trim();
    if (!n || out.some((g) => g.name.toLowerCase() === n.toLowerCase())) return;
    out.push({ name: n, source: source.trim(), quantity });
  };
  const ref = (g: unknown) =>
    typeof g === 'string'
      ? g
      : String((g as Record<string, unknown> | null)?.item ?? '');
  for (const g of Array.isArray(rec.gear) ? rec.gear : []) {
    const [name, source] = ref(g).split('|');
    const q =
      typeof g === 'object' && g
        ? num((g as Record<string, unknown>).quantity)
        : null;
    add(name ?? '', source || 'PHB', q ?? 1);
  }
  for (const g of Array.isArray(rec.attachedItems) ? rec.attachedItems : []) {
    const [name, source] = ref(g).split('|');
    add(name ?? '', source || 'DMG');
  }
  // "{@item chain mail|phb}, {@item shield|phb}" in its Armor Class.
  for (const ac of [rec.ac ?? []].flat())
    for (const f of ((ac as Record<string, unknown>)?.from as unknown[]) ?? [])
      for (const m of String(f).matchAll(ITEM_TAG)) add(m[1], m[2] || 'DMG');
  // "She wears an {@item amulet of …} and wields a {@item +3 rapier}."
  for (const t of Array.isArray(rec.trait) ? rec.trait : []) {
    const o = (t ?? {}) as Record<string, unknown>;
    if (!/^(?:special )?equipment$/i.test(String(o.name ?? '').trim()))
      continue;
    for (const s of strings(o.entries ?? []))
      for (const m of s.matchAll(ITEM_TAG)) add(m[1], m[2] || 'DMG');
  }
  return out;
}

/** A creature's statistics. `givenCr`: the rating its side data gives, where
 * the printed one is words. */
export function readCreature(rec: Entity, givenCr?: number): CreatureReading {
  const notes: string[] = [];
  const abilities = Object.fromEntries(
    ABILITIES.map((a) => [a, num(rec[a]) ?? 10]),
  ) as Record<Ability, number>;
  const { cr: printedCr, text: crText } = readCr(rec.cr);
  const cr = givenCr ?? printedCr;
  const pb = (cr != null ? crToPb(String(cr)) : statedPb(rec)) || 2;
  const saves: CreatureReading['saves'] = {};
  for (const [k, v] of Object.entries(
    (rec.save ?? {}) as Record<string, unknown>,
  )) {
    const n = (ABILITIES as string[]).includes(k)
      ? printedBonus(v, abilityMod(abilities[k as Ability]), pb)
      : null;
    if (n != null) saves[k as Ability] = n;
    else notes.push(`save ${k} ${String(v)}`);
  }
  const skills: Record<string, number> = {};
  for (const [k, v] of Object.entries(
    (rec.skill ?? {}) as Record<string, unknown>,
  )) {
    const ability = SKILL_ABILITY[
      k.toLowerCase() as keyof typeof SKILL_ABILITY
    ] as Ability | undefined;
    const n = printedBonus(v, ability ? abilityMod(abilities[ability]) : 0, pb);
    if (n != null) skills[k.toLowerCase()] = n;
    else notes.push(`skill ${k} ${typeof v === 'string' ? v : 'with choices'}`);
  }
  const init = rec.initiative as Record<string, unknown> | number | undefined;
  const initiativeProficiency =
    init && typeof init === 'object' ? (num(init.proficiency) ?? 0) : 0;
  if (typeof init === 'number' && init !== abilityMod(abilities.dex))
    notes.push(`initiative ${init}`);
  const hp = (rec.hp ?? {}) as Record<string, unknown>;
  const align = rec.alignment as unknown[] | undefined;
  return {
    name: String(rec.name ?? ''),
    source: String(rec.source ?? ''),
    ...(typeof rec.page === 'number' && { page: rec.page }),
    // A size may be one string where the schema wants a list (a version's
    // `size: "T"`); upstream's renderer reads both.
    size: [rec.size ?? []].flat().filter((s) => typeof s === 'string'),
    type: readType(rec.type),
    alignment: align?.length ? toTitleCase(alignmentListToFull(align)) : '',
    cr,
    crText,
    pb,
    pbNow: cr == null && !ownersPb(rec) ? 0 : pb,
    passive: readPassive(rec.passive, notes),
    abilities,
    saves,
    skills,
    initiativeProficiency,
    ac: readAc(rec.ac),
    hp: readHp(hp),
    speed: readSpeed(rec.speed, notes),
    senses: readSenses(rec.senses),
    immune: readDamage(rec.immune, 'immune'),
    resist: readDamage(rec.resist, 'resist'),
    vulnerable: readDamage(rec.vulnerable, 'vulnerable'),
    conditionImmune: readConditionImmune(rec.conditionImmune),
    ...readLanguages(rec.languages),
    gear: readGear(rec),
    legendaryActions: Array.isArray(rec.legendary)
      ? (num(rec.legendaryActions) ?? 3)
      : 0,
    notes,
  };
}
