// Generated copy of 5etools-rebuild src/feat/view.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/feat/view.ts — a feat as plain display data.
 *
 * Every output builds from a FeatView, so the rules for what a feat shows
 * live here once. Lines and entries keep their inline tags; each output
 * decides how to render them. Built to match upstream's feats page
 * (js/render-feats.js); scripts/feat-parity.ts checks it.
 */
import { sourceNotes, type FooterProps } from '../core/footer.ts';
import { prerequisiteText } from '../core/prerequisite.ts';
import type { Entry } from '../core/types.ts';
import {
  categoryText,
  fullEntries,
  prerequisiteLine,
  repeatableText,
  type FeatData,
  type FeatFormatOptions,
  type FeatStyle,
} from './format.ts';
import type { ResolvedFeat } from './resolve.ts';

export interface FeatView {
  name: string;
  source: string;
  page?: number;
  style: FeatStyle;
  // Plain facts, for data attributes and frontmatter.
  /** The category code as the data has it ("G", "EB", "KT:AMF"). */
  category?: string;
  /** "General Feat"; "" when uncategorised. */
  categoryText: string;
  repeatable: boolean;
  /** The record this one is a version of ("Magic Initiate; Cleric" of
   * "Magic Initiate"), as name and source. */
  versionOf?: { name: string; source: string };
  /** The italic line: "General Feat (Prerequisite: Level 4+, Strength or
   * Dexterity 13+)"; "" when none. */
  prerequisite: string;
  /** The prerequisites alone, without the lead-in: "Level 4+, Strength or
   * Dexterity 13+"; "" when none. */
  prerequisiteSummary: string;
  /** "{@b Repeatable:} Yes" (or the feat's note); "" when not shown. */
  repeatableLine: string;
  /** The feat's text with its ability score increases merged in. */
  entries: Entry[];
  /** "Reprinted as …", "Available in the SRD …" and the like. */
  sourceNotes: string[];
}

/** `feat`: one record from `resolveFeats` / `resolveBrewFeats` (or
 * upstream's loaded record). `categories`: a homebrew file's
 * `_meta.featCategories`. */
export function toFeatView(
  feat: ResolvedFeat | FeatData,
  opts: FeatFormatOptions,
): FeatView {
  const ft = feat as FeatData;
  const base =
    ft._versionBase_isVersion &&
    typeof ft._versionBase_name === 'string' &&
    typeof ft._versionBase_source === 'string'
      ? { name: ft._versionBase_name, source: ft._versionBase_source }
      : undefined;
  return {
    name: ft._displayName || ft.name,
    source: ft.source,
    page: ft.page,
    style: opts.style,
    ...(ft.category ? { category: ft.category } : {}),
    categoryText: categoryText(ft.category, opts.categories),
    repeatable: !!ft.repeatable,
    ...(base ? { versionOf: base } : {}),
    prerequisite: prerequisiteLine(ft, opts),
    prerequisiteSummary: prerequisiteText(ft.prerequisite, {
      style: opts.style,
      featCategories: opts.categories,
      isSkipPrefix: true,
    }),
    repeatableLine: repeatableText(ft),
    entries: fullEntries(ft),
    sourceNotes: sourceNotes(ft as FooterProps, { tag: 'feat' }),
  };
}
