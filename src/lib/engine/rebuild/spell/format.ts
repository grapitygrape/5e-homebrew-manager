// Generated copy of 5etools-rebuild src/spell/format.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/spell/format.ts — the spell header lines (level and school,
 * casting time, range, components, duration) as text.
 *
 * Ported from upstream's Parser.sp*ToFull functions (js/parser.js), so the
 * wording matches the site. Output keeps 5etools inline tags (e.g.
 * `{@status Concentration}`) for whichever output renders it to resolve.
 *
 * Upstream has two styles: "one" (2024 wording, its default) and "classic"
 * (2014 wording, a site setting).
 */

import type { SpellFooterProps } from './footer.ts';
import type { SpellSourceProps } from './sources.ts';

export type SpellStyle = 'classic' | 'one';

export interface SpellTime {
  number?: number;
  unit: string;
  condition?: string;
  note?: string;
}

export interface SpellRange {
  type?: string;
  distance?: {
    type: string;
    amount?: number;
    amountSecondary?: number;
    typeSecondary?: string;
  };
}

export interface SpellComponents {
  v?: boolean;
  s?: boolean;
  m?:
    true | string | { text: string; cost?: number; consume?: boolean | string };
  r?: boolean;
}

export interface SpellDuration {
  type: 'instant' | 'timed' | 'permanent' | 'special';
  duration?: { type: string; amount: number; upTo?: boolean };
  concentration?: boolean;
  ends?: string[];
  condition?: string;
}

/** A spell as the data holds it. Official spells always have school, time,
 * range, duration and entries; homebrew may leave any of them out (a `_copy`
 * stub holds only what differs), so they're optional here. */
export interface SpellData extends SpellSourceProps, SpellFooterProps {
  name: string;
  source: string;
  page?: number;
  level?: number;
  school?: string;
  subschools?: string[];
  meta?: Record<string, boolean>;
  time?: SpellTime[];
  range?: SpellRange;
  components?: SpellComponents;
  duration?: SpellDuration[];
  entries?: unknown[];
  entriesHigherLevel?: unknown[];
}

const SCHOOLS: Record<string, string> = {
  A: 'Abjuration',
  C: 'Conjuration',
  D: 'Divination',
  E: 'Enchantment',
  I: 'Illusion',
  N: 'Necromancy',
  P: 'Psionic',
  T: 'Transmutation',
  V: 'Evocation',
};

const RANGE_NAMES: Record<string, string> = {
  special: 'Special',
  self: 'Self',
  sight: 'Sight',
  unlimited: 'Unlimited',
  plane: 'Unlimited on the same plane',
  touch: 'Touch',
};

const AREA_TYPES = new Set([
  'line',
  'cube',
  'cone',
  'emanation',
  'radius',
  'sphere',
  'hemisphere',
  'cylinder',
]);

const SINGULAR_UNITS: Record<string, string> = {
  inches: 'inch',
  feet: 'foot',
  yards: 'yard',
  miles: 'mile',
};

const END_TYPES: Record<string, string> = {
  dispel: 'dispelled',
  trigger: 'triggered',
  discharge: 'discharged',
};

// "one" style drops the "1" from these: "Action", not "1 Action".
const SHORTHAND_UNITS = new Set(['action', 'bonus', 'reaction', 'ritual']);

/** "V" → "Evocation"; unknown abbreviations pass through, as upstream. */
export const schoolName = (abv: string) => SCHOOLS[abv] ?? abv;
const singular = (unit: string) =>
  SINGULAR_UNITS[unit] ?? (unit.endsWith('s') ? unit.slice(0, -1) : unit);
const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function ordinal(n: number): string {
  const j = n % 10;
  const k = n % 100;
  if (j === 1 && k !== 11) return `${n}st`;
  if (j === 2 && k !== 12) return `${n}nd`;
  if (j === 3 && k !== 13) return `${n}rd`;
  return `${n}th`;
}

/** "a", "a or b", "a, b, or c" — upstream's Array.joinConjunct. */
export function joinConjunct(parts: string[], joiner: string, last: string) {
  if (parts.length <= 2) return parts.join(last);
  return `${parts.slice(0, -1).join(joiner)}${joiner.trim()}${last}${parts.at(-1)}`;
}

export function levelSchool(spell: SpellData, style: SpellStyle): string {
  const { level } = spell;
  // Homebrew may have no school ("1st-level", "Cantrip"), and a _copy stub
  // may have no level ("Evocation", or nothing).
  const school = spell.school ? schoolName(spell.school) : '';
  const words =
    level == null
      ? [school]
      : style === 'classic'
        ? level === 0
          ? [school, school ? 'cantrip' : 'Cantrip']
          : [`${ordinal(level)}-level`, school.toLowerCase()]
        : level === 0
          ? [school, 'Cantrip']
          : [`Level ${level}`, school];
  const out = words.filter(Boolean).join(' ');

  // "one" style moves ritual into the casting time instead.
  const meta = Object.keys(spell.meta ?? {})
    .filter((k) => spell.meta?.[k])
    .filter((k) => style === 'classic' || k !== 'ritual')
    .sort();
  const extra = [
    (spell.subschools ?? []).map(schoolName).join(', '),
    meta.join(', '),
  ]
    .filter(Boolean)
    .join('; ');
  if (!extra) return out;
  const paren = `(${style === 'classic' ? extra.toLowerCase() : extra})`;
  return out ? `${out} ${paren}` : paren;
}

export function castingTime(spell: SpellData, style: SpellStyle): string {
  const times = [...(spell.time ?? [])];
  if (style === 'one' && spell.meta?.ritual)
    times.push({ number: 1, unit: 'ritual' });

  const parts = times.map((t) => {
    const showNumber =
      !!t.number &&
      (style === 'classic' || t.number !== 1 || !SHORTHAND_UNITS.has(t.unit));
    const unitName = t.unit === 'bonus' ? 'bonus action' : t.unit;
    const unit =
      style === 'classic' || showNumber ? unitName : upperFirst(unitName);
    return [
      showNumber ? `${t.number} ` : '',
      unit,
      (t.number ?? 0) > 1 ? 's' : '',
      t.condition ? `, ${t.condition}` : '',
      t.note ? ` (${t.note})` : '',
    ].join('');
  });
  return joinConjunct(parts, ', ', ' or ');
}

/** `classicSource`: the spell's source is pre-2024 (src/core/sources.ts).
 * Such area spells keep the area in the range ("Self (15-foot cone)") in
 * both styles. */
export function range(
  spell: SpellData,
  style: SpellStyle,
  { classicSource }: { classicSource: boolean },
): string {
  const { type, distance } = spell.range ?? {};
  if (type === 'special') return RANGE_NAMES.special;

  if (type === 'point') {
    if (!distance) return '';
    if (RANGE_NAMES[distance.type]) return RANGE_NAMES[distance.type];
    // Homebrew sometimes puts the whole distance in the type ("5 feet").
    if (distance.amount == null) return distance.type;
    const unit =
      distance.amount === 1 ? singular(distance.type) : distance.type;
    return `${distance.amount} ${unit}`;
  }

  if (type && AREA_TYPES.has(type) && distance) {
    if (style === 'one' && !classicSource) return 'Self';
    const size = `${distance.amount}-${singular(distance.type)}`;
    if (type === 'sphere') return `Self (${size} radius)`;
    if (type === 'hemisphere') return `Self (${size}-radius hemisphere)`;
    if (type === 'cylinder') {
      const high =
        distance.amountSecondary != null && distance.typeSecondary != null
          ? `, ${distance.amountSecondary}-${singular(distance.typeSecondary)}-high`
          : '';
      return `Self (${size}-radius${high} cylinder)`;
    }
    return `Self (${size} ${type})`;
  }
  return '';
}

export function components(spell: SpellData): string {
  const c = spell.components;
  if (!c) return 'None';
  const out: string[] = [];
  if (c.v) out.push('V');
  if (c.s) out.push('S');
  if (c.m != null) {
    const text = typeof c.m === 'object' ? c.m.text : c.m;
    out.push(text === true ? 'M' : `M (${text})`);
  }
  if (c.r) out.push(spell.level == null ? 'R' : `R (${spell.level} gp)`);
  return out.join(', ') || 'None';
}

export function duration(spell: SpellData, style: SpellStyle): string {
  const concentration =
    style === 'classic'
      ? '{@status Concentration}'
      : '{@status Concentration|XPHB}';
  let hasSubOr = false;

  const durations = spell.duration ?? [];
  const parts = durations.map((d) => {
    const cond = d.condition ? ` (${d.condition})` : '';
    switch (d.type) {
      case 'special':
        return d.concentration ? concentration : `Special${cond}`;
      case 'instant':
        return `Instantaneous${cond}`;
      case 'timed': {
        const t = d.duration!;
        const unit = t.amount === 1 ? t.type : `${t.type}s`;
        const lead = d.concentration
          ? `${concentration}, up to `
          : t.upTo
            ? 'Up to '
            : '';
        return `${lead}${t.amount} ${unit}${cond}`;
      }
      case 'permanent': {
        if (!d.ends) return `Permanent${cond}`;
        const ends = d.ends.map((e) => END_TYPES[e] ?? e);
        hasSubOr ||= ends.length > 1;
        return `Until ${joinConjunct(ends, ', ', ' or ')}${cond}`;
      }
      default:
        return '';
    }
  });

  const joined = joinConjunct(parts, hasSubOr ? '; ' : ', ', ' or ');
  return durations.length > 1 ? `${joined} (see below)` : joined;
}
