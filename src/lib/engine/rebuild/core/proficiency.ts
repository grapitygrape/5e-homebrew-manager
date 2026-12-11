// Generated copy of 5etools-rebuild src/core/proficiency.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/proficiency.ts — proficiency lists in upstream's wording: skills
 * (Parser.skillProficienciesToFull), armor, weapons and tools
 * (Renderer.class.getRendered*Profs). Classes use them today; backgrounds
 * and species will too.
 *
 * Each returns a tagged string ("{@filter light armor|items|type=light
 * armor}, {@item shield|XPHB|Shields}"), so every output renders the same
 * words. `style` is the page's: "classic" lists with commas, "one" joins
 * with "and"/"or" and title-cases.
 */
import { toTitleCase, uppercaseFirst } from './case.ts';

export type ProfStyle = 'classic' | 'one';

import { joinConjunct } from './join.ts';
import { ascSortLower } from './sort.ts';

export { joinConjunct };

/** Parser.getOrdinalForm: 1 → "1st". */
export function ordinalForm(n: number | string): string {
  const i = Number(n);
  if (isNaN(i)) return '';
  const j = i % 10;
  const k = i % 100;
  if (j === 1 && k !== 11) return `${i}st`;
  if (j === 2 && k !== 12) return `${i}nd`;
  if (j === 3 && k !== 13) return `${i}rd`;
  return `${i}th`;
}

/** Parser.SKILL_TO_ATB_ABV's keys, in its order. */
export const SKILLS = [
  'athletics',
  'acrobatics',
  'sleight of hand',
  'stealth',
  'arcana',
  'history',
  'investigation',
  'nature',
  'religion',
  'animal handling',
  'insight',
  'medicine',
  'perception',
  'survival',
  'deception',
  'intimidation',
  'performance',
  'persuasion',
];

export type SkillProf = Record<string, unknown> & {
  any?: number;
  choose?: { from: string[]; count?: number };
};

/** A skill by uid ("athletics", "athletics|xphb"): a source-less PHB skill
 * links to the style's own book. */
function skillTag(uid: string, style: ProfStyle) {
  const [name, source] = uid.split('|').map((s) => s.trim());
  const src = uid.includes('|')
    ? source || 'PHB'
    : style === 'classic'
      ? 'PHB'
      : 'XPHB';
  return `{@skill ${toTitleCase(name)}|${src}}`;
}

/** Parser.skillProficienciesToFull: "{@skill Athletics|PHB}; and choose 2
 * from …", options joined by an italic "or". */
export function skillProficienciesToFull(
  skills: SkillProf[],
  style: ProfStyle,
): string {
  return skills
    .map((raw) => {
      let prof = raw;
      if (prof.any) {
        prof = { ...prof, choose: { from: SKILLS, count: prof.any } };
        delete prof.any;
      }
      const keys = Object.keys(prof).sort(ascSortLower);
      const ixChoose = keys.indexOf('choose');
      if (ixChoose >= 0) keys.splice(ixChoose, 1);
      const base = keys.filter((k) => prof[k]).map((k) => skillTag(k, style));

      let choose = '';
      if (ixChoose >= 0) {
        const ch = prof.choose!;
        const count = ch.count ?? 1;
        if (ch.from.length === 18)
          choose =
            style === 'classic'
              ? `choose any ${count === 1 ? 'skill' : ch.count}`
              : `{@i Choose any ${ch.count} ${count === 1 ? 'skill' : 'skills'}} (see {@book chapter 1|XPHB|1|Skill List})`;
        else
          choose =
            style === 'classic'
              ? `choose ${count} from ${joinConjunct(
                  ch.from.map((s) => skillTag(s, style)),
                  ', ',
                  ' and ',
                )}`
              : `{@i Choose ${count}:} ${joinConjunct(
                  ch.from.map((s) => skillTag(s, style)),
                  ', ',
                  ' or ',
                )}`;
      }
      const joined = joinConjunct(base, ', ', ' and ');
      if (base.length && choose) return `${joined}; and ${choose}`;
      return base.length ? joined : choose || undefined;
    })
    .join(' {@i or} ');
}

/** Renderer.class.getRenderedSkillProfs: the list, capitalised, with a
 * full stop. */
export const skillProfsText = (skills: SkillProf[], style: ProfStyle) =>
  `${uppercaseFirst(skillProficienciesToFull(skills, style))}.`;

/** Simple/martial weapons or light/medium/heavy armor as item-list
 * filters: "light armor, medium armor" (classic), "Light and Medium
 * armor" (one). */
function categoryFilters(
  list: string[],
  noun: 'armor' | 'weapons',
  filterType: (k: string) => string,
  style: ProfStyle,
) {
  return list.map(
    (k, i, arr) =>
      `{@filter ${style === 'classic' ? k : toTitleCase(k)}${style === 'classic' || i === arr.length - 1 ? ` ${noun}` : ''}|items|type=${filterType(k)}}`,
  );
}

export type ArmorProf = string | { proficiency?: string; full?: string };

/** Renderer.class.getRenderedArmorProfs. `shield` always prints the 2024
 * "Shields" link: upstream's classic branch drops its own return, and we
 * keep that for parity. */
export function armorProfsText(list: ArmorProf[], style: ProfStyle): string {
  const isCategory = (a: ArmorProf) =>
    typeof a === 'string' && ['light', 'medium', 'heavy'].includes(a);
  const armor = categoryFilters(
    list.filter(isCategory) as string[],
    'armor',
    (a) => `${a} armor`,
    style,
  );
  const other = list
    .filter((a) => !isCategory(a))
    .map((a) => {
      if (typeof a === 'object' && a?.full) return a.full;
      if (a === 'shield') return '{@item shield|XPHB|Shields}';
      return typeof a === 'string' ? a : String(a?.proficiency ?? '');
    });
  if (style === 'classic') return [...armor, ...other].join(', ');
  return joinConjunct(
    [joinConjunct(armor, ', ', ' and '), ...other].filter(Boolean),
    ', ',
    ' and ',
  );
}

export type WeaponProf = string | { proficiency: string; optional?: boolean };

/** Renderer.class.getRenderedWeaponProfs; an optional proficiency carries
 * upstream's "Optional Proficiency" tooltip. */
export function weaponProfsText(list: WeaponProf[], style: ProfStyle): string {
  const isCategory = (w: WeaponProf) =>
    typeof w === 'string' && ['simple', 'martial'].includes(w);
  const parts = [
    ...categoryFilters(
      list.filter(isCategory) as string[],
      'weapons',
      (w) => `${w} weapon`,
      style,
    ),
    ...list
      .filter((w) => !isCategory(w))
      .map((w) =>
        typeof w === 'object'
          ? w.optional
            ? `{@tip ${w.proficiency}|Optional Proficiency}`
            : String(w.proficiency ?? '')
          : w,
      ),
  ];
  return style === 'classic'
    ? parts.join(', ')
    : joinConjunct(parts, ', ', ' and ');
}

/** Renderer.class.getRenderedToolProfs. */
export const toolProfsText = (list: unknown[], style: ProfStyle) => {
  const parts = list.map((t) =>
    typeof t === 'string'
      ? t
      : String((t as { proficiency?: string })?.proficiency ?? ''),
  );
  return style === 'classic'
    ? parts.join(', ')
    : joinConjunct(parts, ', ', ' and ');
};
