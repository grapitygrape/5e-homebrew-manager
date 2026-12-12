// Generated copy of 5etools-rebuild src/traphazard/view.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/traphazard/view.ts — a trap or hazard as plain display data.
 *
 * Every output builds from a TrapHazardView. Upstream's page
 * (js/render-trapshazards.js) shows the name, the type and rating line in
 * italics (Renderer.traphazard.getSubtitle), the body
 * (Renderer.trap.getRenderedTrapBody / Renderer.hazard.getRenderedHazardBody)
 * and the source. scripts/traphazard-parity.ts checks it.
 */
import { durationText, type Duration } from '../core/duration.ts';
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import { joinConjunct } from '../core/join.ts';
import { ordinalForm } from '../core/proficiency.ts';
import { toTitleCase } from '../core/case.ts';
import type { Entry } from '../core/types.ts';
import type { ResolvedTrapHazard, TrapHazardProp } from './resolve.ts';

export type TrapHazardStyle = 'classic' | 'one';

/** A trap or hazard record: the loose shape both upstream's loaded
 * records and our ResolvedTrapHazard fit. */
export interface TrapHazardData {
  name: string;
  source: string;
  page?: number;
  __prop: TrapHazardProp;
  trapHazType?: string;
  rating?: TrapHazardRating[];
  entries?: Entry[];
  [k: string]: unknown;
}

export interface TrapHazardRating {
  tier?: number;
  level?: { min?: number; max?: number };
  threat?: string;
}

/** Entries and the depth upstream renders them at. */
export interface TrapHazardPart {
  entries: Entry[];
  depth: number;
}

export interface TrapHazardView {
  name: string;
  source: string;
  page?: number;
  style: TrapHazardStyle;
  /** "trap" or "hazard": the tag that links to it. */
  prop: TrapHazardProp;
  versionOf?: { name: string; source: string };
  /** The italic line under the name ("Dangerous Complex Trap (Levels
   * 1–4)"); "" when none. */
  type: string;
  /** The body in page order: a classic trap's Trigger/Duration list then
   * its entries; a 2024 trap's entries then its Trigger, Effect,
   * Initiative, elements and Countermeasures. */
  parts: TrapHazardPart[];
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

/** Parser.TRAP_HAZARD_TYPE_TO_FULL. */
export const TRAP_HAZARD_TYPE_TO_FULL: Record<string, string> = {
  MECH: 'Mechanical Trap',
  MAG: 'Magical Trap',
  SMPL: 'Simple Trap',
  CMPX: 'Complex Trap',
  HAZ: 'Hazard',
  WTH: 'Weather',
  ENV: 'Environmental Hazard',
  WLD: 'Wilderness Hazard',
  GEN: 'Generic',
  EST: 'Eldritch Storm',
  TRP: 'Trap',
  HAUNT: 'Haunted Trap',
};

/** Parser.TRAP_INIT_TO_FULL. */
const TRAP_INIT_TO_FULL: Record<string, string> = {
  1: 'initiative count 10',
  2: 'initiative count 20',
  3: 'initiative count 20 and initiative count 10',
};

/** Renderer.trap.TRAP_TYPES_CLASSIC: these print their trigger as a list
 * before the entries. */
const TRAP_TYPES_CLASSIC = ['MECH', 'MAG', 'TRP', 'HAUNT'];

const TIER_TO_LEVEL_RANGE: Record<string, [number, number]> = {
  1: [1, 4],
  2: [5, 10],
  3: [11, 16],
  4: [17, 20],
};

/** Parser.tierToFullLevel: "1st–4th Level" (classic), "Levels 1–4". */
export function tierToFullLevel(
  tier: number | string,
  style: TrapHazardStyle,
): string {
  const range = TIER_TO_LEVEL_RANGE[tier];
  if (!range) return `Tier ${tier}`;
  return style === 'classic'
    ? `${range.map(ordinalForm).join('\u2013')} Level`
    : `Levels ${range.join('\u2013')}`;
}

/** Renderer.traphazard.getRenderedTrapHazardRatingPart. */
function ratingPart(r: TrapHazardRating, style: TrapHazardStyle): string {
  if (r.tier) return tierToFullLevel(r.tier, style);
  if (r.level?.min == null || r.level?.max == null) return '';
  const label = style === 'classic' ? 'level' : 'Levels';
  return `${label} ${r.level.min}${r.level.min !== r.level.max ? `\u2013${r.level.max}` : ''}`;
}

/** Renderer.traphazard.getSubtitle: "Dangerous Complex Trap (Levels
 * 1–4)", "Hazard"; "" for a generic one. */
export function trapHazardSubtitle(
  t: TrapHazardData,
  style: TrapHazardStyle,
): string {
  const type = t.trapHazType || 'HAZ';
  if (type === 'GEN') return '';
  const ptType = TRAP_HAZARD_TYPE_TO_FULL[type] ?? type;
  if (!t.rating?.length) return ptType;
  return joinConjunct(
    t.rating
      .map((r) => {
        const threatType = [r.threat ? toTitleCase(r.threat) : '', ptType]
          .filter(Boolean)
          .join(' ');
        const lt = ratingPart(r, style);
        return [threatType, lt ? `(${lt})` : ''].filter(Boolean).join(' ');
      })
      .filter(Boolean),
    ', ',
    ' or ',
  );
}

const named = (name: string, entries: unknown): Entry =>
  ({ type: 'entries', name, entries }) as Entry;

/** Renderer.trap.getTrapRenderableEntriesMeta and getRenderedTrapBody. */
function trapParts(
  t: TrapHazardData,
  style: TrapHazardStyle,
): TrapHazardPart[] {
  const entries: TrapHazardPart = { entries: t.entries ?? [], depth: 2 };
  if (TRAP_TYPES_CLASSIC.includes(t.trapHazType ?? '')) {
    const bonus = t.hauntBonus as string | undefined;
    const items = [
      t.trigger && { type: 'item', name: 'Trigger:', entries: t.trigger },
      t.duration && {
        type: 'item',
        name: 'Duration:',
        entries: [durationText(t.duration as Duration[], style)],
      },
      bonus && { type: 'item', name: 'Haunt Bonus:', entry: bonus },
      bonus &&
        !isNaN(Number(bonus)) && {
          type: 'item',
          name: 'Detection:',
          entry: `passive Wisdom ({@skill Perception}) score equals or exceeds ${10 + Number(bonus)}`,
        },
    ].filter(Boolean);
    return [
      ...(items.length
        ? [
            {
              entries: [
                { type: 'list', style: 'list-hang-notitle', items } as Entry,
              ],
              depth: 1,
            },
          ]
        : []),
      entries,
    ];
  }
  const attributes = [
    t.trigger && named('Trigger', t.trigger),
    t.effect && named('Effect', t.effect),
    t.initiative &&
      named('Initiative', [
        `The trap acts on ${TRAP_INIT_TO_FULL[t.initiative as number] ?? t.initiative}${t.initiativeNote ? ` (${t.initiativeNote})` : ''}.`,
      ]),
    t.eActive && named('Active Elements', t.eActive),
    t.eDynamic && named('Dynamic Elements', t.eDynamic),
    t.eConstant && named('Constant Elements', t.eConstant),
    t.countermeasures && named('Countermeasures', t.countermeasures),
  ].filter((e): e is Entry => !!e);
  return [
    entries,
    ...(attributes.length ? [{ entries: attributes, depth: 2 }] : []),
  ];
}

/** `ent`: one record from `resolveTrapsHazards` / `resolveBrewTrapsHazards`
 * (or upstream's loaded record). */
export function toTrapHazardView(
  ent: ResolvedTrapHazard | TrapHazardData,
  { style }: { style: TrapHazardStyle },
): TrapHazardView {
  const t = ent as TrapHazardData;
  const base =
    t._versionBase_isVersion &&
    typeof t._versionBase_name === 'string' &&
    typeof t._versionBase_source === 'string'
      ? { name: t._versionBase_name, source: t._versionBase_source }
      : undefined;
  return {
    name: t.name,
    source: t.source,
    page: t.page,
    style,
    prop: t.__prop,
    ...(base ? { versionOf: base } : {}),
    type: trapHazardSubtitle(t, style),
    parts:
      t.__prop === 'trap'
        ? trapParts(t, style)
        : [{ entries: t.entries ?? [], depth: 2 }],
    sourceNotes: sourceNotes(t as FooterProps, { tag: t.__prop }),
  };
}
