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
import { crToNumber, crToPb, CR_UNKNOWN } from '../../core/number.ts';
import type { Entity } from '../entity.ts';
import type { Ability } from './spell.ts';
import { untag } from './text.ts';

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
  /** Proficiency bonus, from the CR (2 when there's none). */
  pb: number;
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
  /** Anything else its languages line says, as printed. */
  languageNotes: string[];
  /** What it carries ("gear"): each item's name, source and how many. */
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
    value: num(o.ac),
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

function readLanguages(list: unknown) {
  const languages: string[] = [];
  const languageNotes: string[] = [];
  let telepathy: CreatureReading['telepathy'];
  for (const raw of Array.isArray(list) ? list : []) {
    for (const part of untag(String(raw)).split(';')) {
      const s = part.trim();
      if (!s) continue;
      const t = TELEPATHY.exec(s);
      if (t) {
        telepathy = {
          value: Number(t[1]),
          units: /^f/i.test(t[2]) ? 'ft' : 'mi',
        };
        if (t[3].trim()) languageNotes.push(s);
      } else if (/^[A-Z][\w' ]*(?: \([A-Z][\w, ]*\))?$/.test(s) || s === 'all')
        languages.push(s);
      else languageNotes.push(s);
    }
  }
  return { languages, languageNotes, telepathy };
}

/** A creature's statistics. */
export function readCreature(rec: Entity): CreatureReading {
  const notes: string[] = [];
  const abilities = Object.fromEntries(
    ABILITIES.map((a) => [a, num(rec[a]) ?? 10]),
  ) as Record<Ability, number>;
  const crRaw = rec.cr;
  const crN = crRaw == null ? null : crToNumber(crRaw);
  const cr = crN == null || crN >= CR_UNKNOWN || crN > 100 ? null : crN;
  const pb = crToPb(crRaw) || 2;
  const saves: CreatureReading['saves'] = {};
  for (const [k, v] of Object.entries(
    (rec.save ?? {}) as Record<string, unknown>,
  )) {
    const n = num(String(v).replace(/^\+/, ''));
    if (n != null && (ABILITIES as string[]).includes(k))
      saves[k as Ability] = n;
    else notes.push(`save ${k} ${String(v)}`);
  }
  const skills: Record<string, number> = {};
  for (const [k, v] of Object.entries(
    (rec.skill ?? {}) as Record<string, unknown>,
  )) {
    const n = num(String(v).replace(/^\+/, ''));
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
    size: ((rec.size as string[]) ?? []).filter((s) => typeof s === 'string'),
    type: readType(rec.type),
    alignment: align?.length ? toTitleCase(alignmentListToFull(align)) : '',
    cr,
    pb,
    abilities,
    saves,
    skills,
    initiativeProficiency,
    ac: readAc(rec.ac),
    hp: {
      average: num(hp.average),
      formula: String(hp.formula ?? ''),
      special: hp.special != null ? untag(String(hp.special)) : '',
    },
    speed: readSpeed(rec.speed, notes),
    senses: readSenses(rec.senses),
    immune: readDamage(rec.immune, 'immune'),
    resist: readDamage(rec.resist, 'resist'),
    vulnerable: readDamage(rec.vulnerable, 'vulnerable'),
    conditionImmune: readConditionImmune(rec.conditionImmune),
    ...readLanguages(rec.languages),
    gear: (Array.isArray(rec.gear) ? rec.gear : []).flatMap((g) => {
      const ref =
        typeof g === 'string'
          ? g
          : String((g as Record<string, unknown> | null)?.item ?? '');
      const [name, source] = ref.split('|');
      if (!name?.trim()) return [];
      const q =
        typeof g === 'object' && g
          ? num((g as Record<string, unknown>).quantity)
          : null;
      return [
        {
          name: name.trim(),
          source: (source || 'PHB').trim(),
          quantity: q ?? 1,
        },
      ];
    }),
    legendaryActions: Array.isArray(rec.legendary)
      ? (num(rec.legendaryActions) ?? 3)
      : 0,
    notes,
  };
}
