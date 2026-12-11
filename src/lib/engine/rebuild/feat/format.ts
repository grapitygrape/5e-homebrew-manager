// Generated copy of 5etools-rebuild src/feat/format.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/feat/format.ts — the feats page's lines in upstream's wording, as
 * tagged strings.
 *
 * Ported from js/render-feats.js (_RenderFeatsImplBase) and js/render.js:
 * Renderer.feat (getJoinedCategoryPrerequisites, initFullEntries,
 * _mergeAbilityIncrease_getText), Renderer.utils.getRepeatableEntry and
 * getRepeatableHtml, and core's prerequisite port
 * (Renderer.utils.prerequisite, src/core/prerequisite.ts).
 */
import { attAbvToFull } from '../core/ability.ts';
import {
  featCategoryToFull,
  prerequisiteText,
  type Prerequisite,
} from '../core/prerequisite.ts';
import { joinConjunct } from '../core/proficiency.ts';
import type { Entry, EntryObject } from '../core/types.ts';

export type FeatStyle = 'classic' | 'one';

/** A feat record: the loose shape both upstream's loaded records and our
 * ResolvedFeat fit. */
export interface FeatData {
  name: string;
  source: string;
  page?: number;
  _displayName?: string;
  category?: string;
  prerequisite?: Prerequisite[];
  ability?: AbilityIncrease[];
  repeatable?: boolean;
  repeatableNote?: string;
  repeatableHidden?: boolean;
  entries?: Entry[];
  [k: string]: unknown;
}

/** One `ability` object: fixed increases (`str: 1`), a choice, a cap. */
export interface AbilityIncrease {
  max?: number;
  hidden?: boolean;
  choose?: {
    from?: string[];
    amount?: number;
    count?: number;
    entry?: string;
    weighted?: { from: string[]; weights: number[] };
  };
  [ability: string]: unknown;
}

export interface FeatFormatOptions {
  style: FeatStyle;
  /** Feat category names beyond the site's: a homebrew file's
   * `_meta.featCategories` (code → name). */
  categories?: Record<string, string>;
}

/** "General Feat", "Fighting Style Replacement (Paladin)" (no " Feat"),
 * a homebrew code's own name, or "". */
export function categoryText(
  category: string | undefined,
  categories?: Record<string, string>,
): string {
  if (!category) return '';
  const full = featCategoryToFull(category, categories);
  return ['FS:P', 'FS:R'].includes(category) ? full : `${full} Feat`;
}

/** The italic line under the name: Renderer.feat.getJoinedCategoryPrerequisites
 * with the prerequisite in the page's style: "General Feat (Prerequisite:
 * Level 4+)". "" when the feat has neither. */
export function prerequisiteLine(
  feat: FeatData,
  { style, categories }: FeatFormatOptions,
): string {
  const cat = categoryText(feat.category, categories);
  const pre = prerequisiteText(feat.prerequisite, {
    style,
    featCategories: categories,
  });
  return cat && pre ? `${cat} (${pre})` : cat || pre;
}

/** Renderer.utils.getRepeatableHtml: "{@b Repeatable:} Yes", the
 * `repeatableNote`, or "" (not repeatable, or `repeatableHidden`). */
export function repeatableText(feat: FeatData): string {
  if (feat.repeatableHidden || !feat.repeatable) return '';
  return `{@b Repeatable:} ${feat.repeatableNote || 'Yes'}`;
}

/** Renderer.feat._mergeAbilityIncrease_getText: one `ability` object in
 * words. A choice's `count` is ignored, as upstream does. */
export function abilityIncreaseText(ab: AbilityIncrease): string {
  const max = ab.max ?? 20;
  const choose = ab.choose;
  if (!choose)
    return Object.keys(ab)
      .filter((k) => k !== 'max')
      .map(
        (k) =>
          `Increase your ${attAbvToFull(k)} score by ${ab[k]}, to a maximum of ${max}.`,
      )
      .join(' ');
  if (choose.weighted) {
    const weights = joinConjunct(
      choose.weighted.weights.map(
        (adj, i) =>
          `${i === 0 ? 'an' : 'another'} ability score to ${adj > 0 ? 'increase' : 'decrease'} by ${Math.abs(adj)}`,
      ),
      ', ',
      ' and ',
    );
    if (choose.weighted.from.length === 6) return `Choose ${weights}.`;
    const abs = joinConjunct(
      choose.weighted.from.map(attAbvToFull),
      ', ',
      ' and ',
    );
    return `Choose ${weights} from among ${abs}.`;
  }
  const from = choose.from ?? [];
  if (from.length === 6)
    // Upstream renders `entry` to HTML here; it's plain text in all data,
    // and a tagged string renders the same words.
    return (
      choose.entry ??
      `Increase one ability score of your choice by ${choose.amount ?? 1}, to a maximum of ${max}.`
    );
  return `Increase your ${joinConjunct(from.map(attAbvToFull), ', ', ' or ')} by ${choose.amount ?? 1}, to a maximum of ${max}.`;
}

/** Renderer.feat.initFullEntries: the feat's entries with its (shown)
 * ability increases merged in, without changing the record:
 * - into the first list, as "Ability Score Increase." items when every
 *   item is an `item` (FTD and later), else as plain items;
 * - else as an "Ability Score Increase" entry before the first
 *   `type: "entries"` entry;
 * - else as paragraphs at the top (upstream also reports the data as
 *   malformed). */
export function fullEntries(feat: FeatData): Entry[] {
  const entries = feat.entries ?? [];
  const shown = (feat.ability ?? []).filter((a) => !a.hidden);
  if (!shown.length) return entries;
  const out = structuredClone(entries) as Entry[];
  const texts = shown.map(abilityIncreaseText);
  const isObj = (e: Entry): e is EntryObject =>
    !!e && typeof e === 'object' && !Array.isArray(e);
  const list = out.find((e) => isObj(e) && e.type === 'list') as
    (EntryObject & { items: Entry[] }) | undefined;
  if (list) {
    const isItems = list.items.every((e) => isObj(e) && e.type === 'item');
    // Each unshifted in turn, so the last ability ends up first.
    for (const t of texts)
      list.items.unshift(
        isItems
          ? { type: 'item', name: 'Ability Score Increase.', entry: t }
          : t,
      );
    return out;
  }
  const ix = out.findIndex((e) => isObj(e) && e.type === 'entries');
  if (ix >= 0) {
    out.splice(ix, 0, {
      type: 'entries',
      name: 'Ability Score Increase',
      entries: texts,
    });
    return out;
  }
  for (const t of texts) out.unshift(t);
  return out;
}
