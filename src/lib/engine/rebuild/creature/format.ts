// Generated copy of 5etools-rebuild src/creature/format.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/creature/format.ts — a creature's header lines in upstream's wording:
 * size, type and alignment; AC, initiative, HP, speed; ability scores;
 * saves, skills, tools, damage and condition immunities, gear, senses,
 * languages; challenge rating and proficiency bonus.
 *
 * Ports of upstream's Renderer.monster and the Parser functions its bestiary
 * page calls (js/render.js, js/parser.js), returning tagged strings: where
 * upstream renders a tag to HTML, these keep the tag for core to parse.
 */
import { toPlural, toTitleCase, uppercaseFirst } from '../core/case.ts';
import { inlineText } from '../core/doc.ts';
import { alignmentListToFull } from '../core/alignment.ts';
import { fullCondImm, fullImmRes, type ImmResValue } from '../core/immres.ts';
import {
  CR_CUSTOM,
  CR_UNKNOWN,
  crToNumber,
  crToPb,
  crToXp,
  crToXpNumber,
  formatNumber,
  numberToText,
} from '../core/number.ts';
import { parseInline } from '../core/tags.ts';
import { joinConjunct } from '../core/join.ts';
import { ascSort, ascSortLower } from '../core/sort.ts';
import { sizeText, typeText } from '../core/creature-type.ts';
import { speedText } from '../core/speed.ts';
import type { FooterProps } from '../core/footer.ts';
import type { Entry } from '../core/types.ts';

export type CreatureStyle = 'classic' | 'one';

type Obj = Record<string, unknown>;

/** A creature as the data (or the resolver) has it. Loose on purpose: a
 * resolved record carries the loader's own fields too. */
export interface CreatureData extends FooterProps {
  name: string;
  source: string;
  page?: number;
  [key: string]: unknown;
}

// --- upstream's small helpers -------------------------------------------------

// Moved to core (races use them too); re-exported for existing callers.
export { ascSort, ascSortLower, joinConjunct, sizeText, speedText, typeText };

export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;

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

/** UiUtil.intToBonus, pretty: 2 → "+2", -1 → "−1". */
const intToBonus = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n)}`;

export const abilityMod = (score: number) => Math.floor((score - 10) / 2);
const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** Renderer.stripTags, near enough for sorting names. */
const stripTags = (s: string) => inlineText(parseInline(s));

// --- size, type, alignment ----------------------------------------------------

/** The italic line: "Large Dragon (Chromatic), Chaotic Evil";
 * Renderer.monster.getTypeAlignmentPart. */
export function sizeTypeAlignment(mon: CreatureData): string {
  const t = typeText(mon.type);
  const typeObj = mon.type as Obj | undefined;
  const ptType = [typeObj?.typeHidden ? '' : t.text, str(mon.typeNote)]
    .filter(Boolean)
    .join(' ');
  return [
    mon.level != null ? `${ordinalForm(mon.level as number)}-level` : '',
    t.sidekick ? `${t.sidekick};` : '',
    sizeText(mon.size),
    str(mon.sizeNote),
    [
      ptType,
      mon.alignment
        ? `${str(mon.alignmentPrefix)}${toTitleCase(alignmentListToFull(mon.alignment as unknown[]))}`
        : '',
    ]
      .filter(Boolean)
      .join(ptType.includes(',') ? '; ' : ', '),
  ]
    .filter(Boolean)
    .join(' ');
}

const str = (v: unknown) => (v == null ? '' : String(v));

// --- AC, initiative, HP, speed ----------------------------------------------

type AcPart =
  | string
  | number
  | {
      ac?: number;
      from?: string[];
      condition?: string;
      braces?: boolean;
      special?: string;
    };

/** Parser.acToFull: "15 ({@item natural armor})", "12 (15 with {@spell mage armor})". */
export function acText(ac: unknown): string {
  if (ac == null) return '—';
  if (typeof ac === 'string') return ac;
  const list = ac as AcPart[];
  let out = '';
  let inBraces = false;
  for (let i = 0; i < list.length; i++) {
    const cur = list[i];
    const nxt = list[i + 1];
    const nxtBraces = !!nxt && typeof nxt === 'object' && !!nxt.braces;
    if (typeof cur === 'object' && cur.special != null) {
      inBraces = false;
      out += cur.special;
    } else if (typeof cur === 'object' && cur.ac) {
      if (!inBraces && cur.braces) {
        out += '(';
        inBraces = true;
      }
      out += cur.ac;
      if (cur.from) {
        out += cur.braces ? ' (' : inBraces ? '; ' : ' (';
        inBraces = true;
        out += cur.from.join(', ');
        if (cur.braces) out += ')';
        else if (!nxtBraces) {
          out += ')';
          inBraces = false;
        }
      }
      if (cur.condition) out += ` ${cur.condition}`;
      if (inBraces && !nxtBraces) {
        out += ')';
        inBraces = false;
      }
    } else out += cur;
    if (nxt) {
      if (nxtBraces) {
        out += inBraces ? '; ' : ' (';
        inBraces = true;
      } else out += ', ';
    }
  }
  if (inBraces) out += ')';
  return out.trim();
}

/** Renderer.monster.getInitiativeBonusNumber. */
function initiativeBonus(mon: CreatureData): number | null | undefined {
  const init = mon.initiative as number | Obj | undefined;
  const dex = mon.dex as number | Obj | undefined;
  if (init == null && (dex == null || (dex as Obj).special)) return null;
  if (init == null) return abilityMod(dex as number);
  if (typeof init === 'number') return init;
  if (typeof init !== 'object') return null;
  if (typeof init.initiative === 'number') return init.initiative;
  if (dex == null) return undefined;
  const prof =
    init.proficiency && crToNumber(mon.cr) < CR_CUSTOM
      ? (init.proficiency as number) * (crToPb(mon.cr) ?? 0)
      : 0;
  return abilityMod(dex as number) + prof;
}

/** "{@initiative 7} (17)", or "—" when there's no number. */
export function initiativeText(mon: CreatureData): string {
  const bonus = initiativeBonus(mon);
  if (bonus == null) return '—';
  const init = mon.initiative as Obj | number | undefined;
  const advantage =
    init && typeof init === 'object'
      ? init.advantageMode === 'adv'
        ? 5
        : init.advantageMode === 'dis'
          ? -5
          : 0
      : 0;
  return `{@initiative ${bonus}} (${10 + bonus + advantage})`;
}

interface Hp {
  average?: number;
  formula?: string;
  special?: string;
  isTemporary?: boolean;
}

/** Renderer.monster.getRenderedHp: "45 ({@dice 6d10 + 12|6d10 + 12|Hit Points})". */
export function hpText(hp: Hp | undefined): string {
  if (hp == null) return '—';
  if (hp.special != null) return hp.special;
  if (/^\d+d1$/.exec(hp.formula ?? '')) return String(hp.average);
  return `${hp.average} ({@dice ${hp.formula}|${hp.formula}|Hit Points})`;
}

/** A homebrew resource's value, as Renderer.monster.getRenderedResource. */
export function resourceText(res: {
  name: string;
  value?: number;
  formula?: string;
}): string {
  if (!res.formula) return `${res.value}`;
  return `${res.value} ({@dice ${res.formula}|${res.formula}|${res.name}})`;
}

// --- ability scores -------------------------------------------------------------

export interface AbilityCell {
  /** "STR" (classic) or "Str" (one). */
  abv: string;
  /** Classic: "{@ability str 10}"; one: "10". */
  score: string;
  /** One only: "{@ability str 10|+0}" and "{@savingThrow str 2}". */
  mod?: string;
  save?: string;
}

/** Renderer.monster.getAbilityScoresRenderableEntriesMeta, laid out as each
 * style's page shows it: the cells, and "{@b Str., Dex.} …" lines for
 * scores that are text. */
export function abilityScores(
  mon: CreatureData,
  style: CreatureStyle,
): { cells: AbilityCell[]; special: string[] } {
  const save = mon.save as Record<string, string> | undefined;
  const bySpecial = new Map<string, string[]>();
  const infos = ABILITIES.map((abv) => {
    const score = mon[abv] as number | { special: string } | undefined;
    const isSpecial = score != null && typeof score !== 'number';
    const isNumeric = typeof score === 'number';
    if (isSpecial) {
      const key = score.special;
      bySpecial.set(key, [...(bySpecial.get(key) ?? []), abv]);
    }
    const roller = (bonus: boolean) =>
      score == null
        ? '—'
        : `{@ability ${abv} ${score}${bonus ? `|${signed(abilityMod(score as number))}` : ''}}`;
    return {
      abv,
      isSpecial,
      entry: isSpecial ? score.special : roller(false),
      score: isNumeric ? `${score}` : '–',
      mod: isNumeric ? roller(true) : '–',
      save:
        save?.[abv] != null
          ? `{@savingThrow ${abv} ${save[abv]}}`
          : isNumeric
            ? `{@savingThrow ${abv} ${abilityMod(score)}}`
            : '–',
    };
  });
  const special = infos
    .filter((i) => i.isSpecial && bySpecial.get(i.entry)![0] === i.abv)
    .map(
      (i) =>
        `{@b ${bySpecial
          .get(i.entry)!
          .map((a) =>
            style === 'classic' ? a.toUpperCase() : `${uppercaseFirst(a)}.`,
          )
          .join(', ')}} ${i.entry}`,
    );
  if (style === 'classic')
    return {
      cells: infos
        .filter((i) => !i.isSpecial)
        .map((i) => ({ abv: i.abv.toUpperCase(), score: i.entry })),
      special,
    };
  if (infos.every((i) => i.isSpecial)) return { cells: [], special };
  return {
    cells: infos.map((i) => ({
      abv: toTitleCase(i.abv),
      score: i.score,
      mod: i.mod,
      save: i.save,
    })),
    special,
  };
}

// --- saves, skills, tools ---------------------------------------------------------

const ATT_ORDER = (a: string, b: string) =>
  a === 'special' && b === 'special'
    ? 0
    : a === 'special'
      ? 1
      : b === 'special'
        ? -1
        : ABILITIES.indexOf(a as never) - ABILITIES.indexOf(b as never);

/** Renderer.monster.getSave: "Dex {@savingThrow dex 5}", or the special text. */
export const saveText = (attr: string, mod: string) =>
  attr === 'special'
    ? mod
    : `${uppercaseFirst(attr)} {@savingThrow ${attr} ${mod}}`;

/** Every save, as the classic page's "Saving Throws" line. */
export function savesText(mon: CreatureData): string {
  const save = (mon.save ?? {}) as Record<string, string>;
  return Object.keys(save)
    .sort(ATT_ORDER)
    .map((k) => saveText(k, save[k]))
    .join(', ');
}

function skillList(
  obj: Record<string, unknown>,
  keys: string[],
  withOr = false,
) {
  const parts = [...keys].sort(ascSortLower).map((k) => {
    const [name, source] = k.split('|').map((s) => s.trim());
    const uid = source ? `${toTitleCase(name)}|${source}` : toTitleCase(name);
    return `{@skill ${uid}} {@skillCheck ${name.replace(/ /g, '_')} ${obj[k]}}`;
  });
  return withOr ? joinConjunct(parts, ', ', ' or ') : parts.join(', ');
}

/** Renderer.monster.getSkillsString. */
export function skillsText(mon: CreatureData): string {
  const skill = mon.skill as Record<string, unknown> | undefined;
  if (!skill) return '';
  const keys = Object.keys(skill);
  const custom: string[] = keys.filter((k) => k === 'other' || k === 'special');
  const base = skillList(
    skill,
    keys.filter((k) => !custom.includes(k)),
  );
  if (!custom.length) return base;
  const out: string[] = [base];
  if (skill.other)
    out.push(
      (skill.other as Obj[])
        .map((o) => {
          if (!o.oneOf)
            throw new Error(`Unhandled monster "other" skill properties!`);
          const oneOf = o.oneOf as Record<string, unknown>;
          return `plus one of the following: ${skillList(oneOf, Object.keys(oneOf), true)}`;
        })
        // Upstream pushes the array itself, which joins with ",".
        .join(','),
    );
  if (skill.special) out.push(String(skill.special));
  return out.filter(Boolean).join(', ');
}

const TOOLS_CLASSIC: Record<string, false | undefined> = {
  vehicles: false,
  'vehicles (air)': false,
  'vehicles (land)': false,
  'vehicles (water)': false,
  'vehicles (space)': false,
};
const TOOLS_ONE: Record<string, { name: string }> = {
  'playing card set': { name: 'Playing Cards' },
};

/** Renderer.monster.getToolsString. */
export function toolsText(mon: CreatureData, style: CreatureStyle): string {
  const tool = mon.tool as Record<string, unknown> | undefined;
  if (!tool) return '';
  return Object.entries(tool)
    .map(([uid, bonus]) => {
      if (uid.includes('|')) {
        const [name, source] = uid.split('|').map((s) => s.trim());
        const t = toTitleCase(name);
        return `{@item ${t}|${source}} {@d20 ${bonus}||${t}}`;
      }
      const mapping: false | { name: string } | undefined =
        TOOLS_CLASSIC[uid] ?? TOOLS_ONE[uid];
      const t = toTitleCase(uid);
      if (mapping === false) return `${t} {@d20 ${bonus}||${t}}`;
      const name = toTitleCase(mapping?.name ?? t);
      const source = style === 'one' ? 'XPHB' : 'PHB';
      return `{@item ${name}|${source}} {@d20 ${bonus}||${name}}`;
    })
    .join(', ');
}

// --- immunities, gear -----------------------------------------------------------

const imm = (mon: CreatureData, prop: string) =>
  mon[prop] as ImmResValue[] | undefined;

export const vulnerableText = (mon: CreatureData, style: CreatureStyle) =>
  fullImmRes(imm(mon, 'vulnerable'), { isTitleCase: style !== 'classic' });
export const resistText = (mon: CreatureData, style: CreatureStyle) =>
  fullImmRes(imm(mon, 'resist'), { isTitleCase: style !== 'classic' });

/** The "one" page's single "Immunities" line, damage then conditions. */
export function immunitiesCombined(mon: CreatureData): string {
  return [
    fullImmRes(imm(mon, 'immune'), { isTitleCase: true }),
    fullCondImm(imm(mon, 'conditionImmune'), { isTitleCase: true }),
  ]
    .filter(Boolean)
    .join('; ');
}

/** Renderer.monster.getGearPart: "{@item Chain Mail|XPHB}, two {@item Dagger|XPHB|daggers}". */
export function gearText(mon: CreatureData): string {
  const list = (
    (mon.gear as unknown[] | undefined)?.length ? mon.gear : mon.attachedItems
  ) as (string | Obj)[] | undefined;
  if (!list?.length) return '';
  return list
    .map((ref) => {
      const uid = typeof ref === 'string' ? ref : String(ref.item);
      const quantity =
        (typeof ref === 'object' && (ref.quantity as number)) || 1;
      const displayName =
        typeof ref === 'object' ? (ref.displayName as string) : undefined;
      const [rawName, rawSource] = uid.split('|').map((s) => s.trim());
      const name = toTitleCase(rawName);
      const source = rawSource || 'PHB';
      // DataUtil.proxy.getUid leaves out the tag's default source.
      const uidTitle =
        source.toLowerCase() === 'phb' ? name : `${name}|${source}`;
      if (quantity === 1)
        return `{@item ${uidTitle}${displayName ? `|${displayName}` : ''}}`;
      return `${numberToText(quantity)} {@item ${uidTitle}|${displayName || toPlural(name)}}`;
    })
    .join(', ');
}

// --- senses, languages ------------------------------------------------------------

const SENSES_CLASSIC = [
  ['blindsight', 'PHB'],
  ['darkvision', 'PHB'],
  ['tremorsense', 'MM'],
  ['truesight', 'PHB'],
];
const SENSES_ONE = SENSES_CLASSIC.map(([name]) => [name, 'XPHB']);

/** Plain text and whole tags, in order (Renderer.splitByTags). */
function splitTags(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '{' && s[i + 1] === '@') {
      if (depth === 0) {
        out.push(s.slice(start, i));
        start = i;
      }
      depth++;
      i++;
    } else if (s[i] === '}' && depth > 0 && --depth === 0) {
      out.push(s.slice(start, i + 1));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out;
}

/** Renderer.utils.getSensesEntry: senses tagged, "blind" as a condition. */
export function sensesEntry(senses: unknown, style: CreatureStyle): string {
  const titleCase = style !== 'classic';
  const list =
    (typeof senses === 'string' ? [senses] : (senses as string[])) ?? [];
  const tag = (s: string) => {
    for (const [name, source] of style === 'classic'
      ? SENSES_CLASSIC
      : SENSES_ONE)
      s = s.replace(
        new RegExp(`\\b(${name})\\b`, 'gi'),
        (m) => `{@sense ${titleCase ? toTitleCase(m) : m}|${source}}`,
      );
    return s;
  };
  return list
    .map((s) =>
      splitTags(s)
        .map((seg) => (seg.startsWith('{@') ? seg : tag(seg)))
        .join(''),
    )
    .join(', ')
    .replace(
      /(^| |\()(blind|blinded)(\)| |$)/gi,
      (_, a, b, c) =>
        `${a}{@condition ${titleCase ? 'Blinded' : 'blinded'}||${b}}${c}`,
    );
}

/** Renderer.monster.getSensesPart: senses, then passive Perception. */
export function sensesText(mon: CreatureData, style: CreatureStyle): string {
  const wis = mon.wis;
  const passive =
    mon.passive ?? (typeof wis === 'number' ? 10 + abilityMod(wis) : null);
  return [
    mon.senses ? sensesEntry(mon.senses, style) : '',
    passive != null
      ? `${style === 'classic' ? 'passive' : 'Passive'} Perception ${passive}`
      : mon.senses
        ? '—'
        : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/** Renderer.monster.getRenderedLanguages; "—" when none. */
export function languagesText(mon: CreatureData, style: CreatureStyle): string {
  const langs =
    typeof mon.languages === 'string'
      ? [mon.languages]
      : (mon.languages as string[] | undefined);
  if (!langs?.length) return '—';
  const out = langs.join(', ');
  return style === 'classic' ? out : uppercaseFirst(out);
}

// --- challenge rating, proficiency bonus --------------------------------------------

export const hasMythic = (mon: CreatureData) =>
  !!(
    (mon.mythic as unknown[] | undefined)?.length ||
    (mon.spellcasting as Obj[] | undefined)?.some(
      (s) => s.displayAs === 'mythic',
    )
  );

/** Renderer.monster.getPbPart: "+2", the pbNote, or "" for a custom CR. */
export function pbText(mon: CreatureData): string {
  if (!mon.pbNote && crToNumber(mon.cr) >= CR_CUSTOM) return '';
  return (mon.pbNote as string | undefined) ?? intToBonus(crToPb(mon.cr) ?? 0);
}

function classicCr({
  cr = null,
  xp = null,
  xpMythic = null,
  isMythic = false,
}: {
  cr?: unknown;
  xp?: number | null;
  xpMythic?: number | null;
  isMythic?: boolean;
}): string | null {
  if (cr == null && xp == null) return null;
  xp ??= crToNumber(cr) < CR_CUSTOM ? crToXpNumber(cr) : null;
  xpMythic ??=
    xp != null && isMythic
      ? crToXpNumber(cr) != null
        ? crToXpNumber(cr)! * 2
        : null
      : null;
  const xps = joinConjunct(
    [
      xp != null ? `${formatNumber(xp)} XP` : null,
      xpMythic != null
        ? `${formatNumber(xpMythic)} XP as a mythic encounter`
        : null,
    ].filter((x): x is string => !!x),
    ', ',
    ', or ',
    true,
  );
  if (cr == null && !xps) return null;
  if (cr == null) return `(${xps})`;
  if (crToNumber(cr) >= CR_CUSTOM) return `${cr}${xps ? ` (${xps})` : ''}`;
  return `${cr} (${xps})`;
}

/** Renderer.monster.getChallengeRatingPart, with the classic page's "—"
 * for an unknown CR. */
export function challengeText(mon: CreatureData, style: CreatureStyle): string {
  const cr = mon.cr as string | Obj | undefined;
  const isMythic = hasMythic(mon);
  if (style === 'classic') {
    if (crToNumber(cr) >= CR_UNKNOWN) return '—';
    if (typeof cr === 'string') return classicCr({ cr, isMythic }) ?? 'null';
    const o = cr as Obj;
    const n = (k: string) => (o[k] as number | undefined) ?? null;
    const stack = [
      classicCr({ cr: o.cr, xp: n('xp'), xpMythic: n('xpMythic'), isMythic }),
    ];
    if (o.lair || o.xpLair)
      stack.push(
        `${classicCr({ cr: o.lair, xp: n('xpLair') })} when encountered in lair`,
      );
    if (o.coven || o.xpCoven)
      stack.push(
        `${classicCr({ cr: o.coven, xp: n('xpCoven') })} when part of a coven`,
      );
    return joinConjunct(
      stack.filter((s): s is string => !!s),
      ', ',
      ' or ',
    );
  }

  const o = cr && typeof cr === 'object' ? cr : undefined;
  const crBase = (o?.cr ?? cr) as string | undefined;
  const xpBase =
    (o?.xp as number | undefined) ??
    (crToNumber(crBase) < CR_CUSTOM ? crToXpNumber(crBase) : 0);
  const xps: string[] =
    crToNumber(cr) >= CR_CUSTOM
      ? [String(xpBase)]
      : [
          xpBase ? formatNumber(xpBase) : null,
          isMythic
            ? `${formatNumber((o?.xpMythic as number | undefined) ?? (xpBase ?? 0) * 2)} as a mythic encounter`
            : null,
        ].filter((x): x is string => !!x);
  if (o) {
    if (o.lair || o.xpLair)
      xps.push(
        `${(o.xpLair ? formatNumber(o.xpLair as number) : null) || crToXp(o.lair)} in lair`,
      );
    if (o.coven || o.xpCoven)
      xps.push(
        `${(o.xpCoven ? formatNumber(o.xpCoven as number) : null) || crToXp(o.coven)} when part of a coven`,
      );
  }
  const pb = pbText(mon);
  const parens = [
    xps.length ? `XP ${joinConjunct(xps, ', ', ', or ', true)}` : '',
    pb ? `PB ${pb}` : '',
  ]
    .filter(Boolean)
    .join('; ');
  return `${crBase || 'None'}${parens ? ` (${parens})` : ''}`;
}

// --- the footer -------------------------------------------------------------------

const ENVIRONMENT_NAMES: Record<string, string> = {
  'planar, feywild': 'Planar (Feywild)',
  'planar, shadowfell': 'Planar (Shadowfell)',
  'planar, water': 'Planar (Elemental Plane of Water)',
  'planar, earth': 'Planar (Elemental Plane of Earth)',
  'planar, fire': 'Planar (Elemental Plane of Fire)',
  'planar, air': 'Planar (Elemental Plane of Air)',
  'planar, ooze': 'Planar (Para-elemental Plane of Ooze)',
  'planar, magma': 'Planar (Para-elemental Plane of Magma)',
  'planar, ash': 'Planar (Para-elemental Plane of Ash)',
  'planar, ice': 'Planar (Para-elemental Plane of Ice)',
  'planar, elemental chaos': 'Planar (Elemental Chaos)',
  'planar, ethereal': 'Planar (Ethereal Plane)',
  'planar, astral': 'Planar (Astral Plane)',
  'planar, arborea': 'Planar (Arborea)',
  'planar, arcadia': 'Planar (Arcadia)',
  'planar, beastlands': 'Planar (Beastlands)',
  'planar, bytopia': 'Planar (Bytopia)',
  'planar, elysium': 'Planar (Elysium)',
  'planar, mount celestia': 'Planar (Mount Celestia)',
  'planar, ysgard': 'Planar (Ysgard)',
  'planar, abyss': 'Planar (Abyss)',
  'planar, acheron': 'Planar (Acheron)',
  'planar, carceri': 'Planar (Carceri)',
  'planar, gehenna': 'Planar (Gehenna)',
  'planar, hades': 'Planar (Hades)',
  'planar, nine hells': 'Planar (Nine Hells)',
  'planar, pandemonium': 'Planar (Pandemonium)',
  'planar, limbo': 'Planar (Limbo)',
  'planar, mechanus': 'Planar (Mechanus)',
  'planar, outlands': 'Planar (Outlands)',
  'planar, emerald dream': 'Planar (Emerald Dream)',
  'planar, twisting nether': 'Planar (Twisting Nether)',
  'planar, transitive': 'Planar (Transitive Planes)',
  'planar, elemental': 'Planar (Elemental Planes)',
  'planar, inner': 'Planar (Inner Planes)',
  'planar, upper': 'Planar (Upper Planes)',
  'planar, lower': 'Planar (Lower Planes)',
};

/** Renderer.monster.getRenderedEnvironment: filter links, sorted. */
export function environmentText(mon: CreatureData): string {
  const envs = mon.environment as string[] | undefined;
  if (!envs?.length) return '';
  return envs
    .map(
      (env) =>
        `{@filter ${ENVIRONMENT_NAMES[env] || toTitleCase(env)}|bestiary|environment=${env}|preserve}`,
    )
    .sort(ascSortLower)
    .join(', ');
}

const TREASURE_TYPES = ['arcana', 'armaments', 'implements', 'relics'];

/** Renderer.monster.getRenderedTreasure. */
export function treasureText(mon: CreatureData): string {
  const list = mon.treasure as string[] | undefined;
  if (!list?.length) return '';
  return list
    .map((t) =>
      TREASURE_TYPES.includes(t)
        ? `{@table Random Magic Items - ${toTitleCase(t)}|XDMG|${toTitleCase(t)}}`
        : toTitleCase(t),
    )
    .sort(ascSortLower)
    .join(', ');
}

// --- names ------------------------------------------------------------------------

/** Renderer.monster.getShortName: "the dragon", "The Dragon", "Strahd". */
export function shortName(
  mon: CreatureData,
  { isTitleCase = false, isSentenceCase = false } = {},
): string {
  const named = !!mon.isNamedCreature;
  const prefix = named ? '' : isTitleCase || isSentenceCase ? 'The ' : 'the ';
  const short = mon.shortName as string | boolean | undefined;
  if (short === true) return `${prefix}${mon.name}`;
  if (short)
    return `${prefix}${!prefix && isTitleCase ? toTitleCase(short) : named ? short : short.toLowerCase()}`;
  const base = mon.name
    .split(',')[0]
    .replace(/(?:adult|ancient|young) \w+ (dragon|dracolich)/gi, '$1');
  return `${prefix}${named ? base.split(' ')[0] : base.toLowerCase()}`;
}

/** Renderer.monster.getLegendaryActionIntroEntry. */
export function legendaryIntro(
  mon: CreatureData,
  style: CreatureStyle,
): Entry[] {
  if (mon.legendaryHeader) return mon.legendaryHeader as Entry[];
  const uses = (mon.legendaryActions as number | undefined) || 3;
  const lair = (mon.legendaryActionsLair as number | undefined) || uses;
  const title = shortName(mon, { isTitleCase: true });
  const their = mon.isNamedCreature ? 'their' : 'its';
  const condition = mon.legendaryActionsLairCondition as string | undefined;
  if (style === 'classic')
    return [
      `${title} can take ${uses} legendary action${uses > 1 ? 's' : ''}${lair !== uses ? ` (or ${lair} when ${condition || `in ${their} lair`})` : ''}, choosing from the options below. Only one legendary action can be used at a time and only at the end of another creature's turn. ${title} regains spent legendary actions at the start of ${their} turn.`,
    ];
  return [
    `{@note Legendary Action Uses: ${uses}${lair !== uses ? ` (${lair} ${condition || 'in Lair'})` : ''}. Immediately after another creature's turn, ${shortName(mon)} can expend a use to take one of the following actions. ${title} regains all expended uses at the start of each of ${their} turns.}`,
  ];
}

export { stripTags };
// Ported once, in core; still exported here for callers of this module.
export { alignmentListToFull, crToNumber, crToPb, numberToText };
