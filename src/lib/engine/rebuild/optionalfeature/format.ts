// Generated copy of 5etools-rebuild src/optionalfeature/format.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/optionalfeature/format.ts — optional feature wording upstream builds in
 * code: the feature type names, the "Cost:" line and the "earlier version"
 * note (Renderer.optionalfeature, Parser.optFeatureTypeToFull, and the
 * page's own tidying of `featureType` in js/filter-optionalfeatures.js).
 */
import { toPlural } from '../core/case.ts';
import { ascSortLower } from '../creature/format.ts';

/** Parser.OPT_FEATURE_TYPE_TO_FULL. */
export const OPT_FEATURE_TYPE_TO_FULL: Record<string, string> = {
  AI: 'Artificer Infusion',
  ED: 'Elemental Discipline',
  EI: 'Eldritch Invocation',
  MM: 'Metamagic',
  MV: 'Maneuver',
  'MV:B': 'Maneuver, Battle Master',
  'MV:C2-UA': 'Maneuver, Cavalier V2 (UA)',
  'AS:V1-UA': 'Arcane Shot, V1 (UA)',
  'AS:V2-UA': 'Arcane Shot, V2 (UA)',
  AS: 'Arcane Shot',
  OTH: 'Other',
  'FS:F': 'Fighting Style; Fighter',
  'FS:B': 'Fighting Style; Bard',
  'FS:P': 'Fighting Style; Paladin',
  'FS:R': 'Fighting Style; Ranger',
  PB: 'Pact Boon',
  OR: 'Onomancy Resonant',
  RN: 'Rune Knight Rune',
  AF: 'Alchemical Formula',
  TT: "Traveler's Trick",
  RP: 'Renown Perk',
};

/** Parser.optFeatureTypeToFull: the site's name, else `extra`'s (a
 * homebrew file's `_meta.optionalFeatureTypes`), else the code itself. */
export const optFeatureTypeToFull = (
  type: string,
  extra?: Record<string, string>,
): string => OPT_FEATURE_TYPE_TO_FULL[type] ?? extra?.[type] ?? type;

/** The record's feature types as the page holds them
 * (PageFilterOptionalFeatures.mutateForFilters): a string made a list, none
 * made ["OTH"], sorted by full name. */
export function featureTypes(
  featureType: unknown,
  extra?: Record<string, string>,
): string[] {
  const list = Array.isArray(featureType)
    ? [...(featureType as string[])]
    : featureType
      ? [String(featureType)]
      : ['OTH'];
  return list.sort((a, b) =>
    ascSortLower(
      optFeatureTypeToFull(a, extra),
      optFeatureTypeToFull(b, extra),
    ),
  );
}

/** MiscUtil.findCommonPrefix with word boundaries: the words every string
 * starts with, split on single spaces; with a trailing space unless it is
 * the whole of the longest string. */
export function commonPrefixWords(strs: string[]): string {
  if (!strs.length) return '';
  const lenMax = Math.max(...strs.map((s) => s.length));
  let prefix: string[] | null = null;
  for (const tks of strs.map((s) => s.split(' '))) {
    if (!prefix) {
      prefix = tks;
      continue;
    }
    prefix = prefix.slice(0, Math.min(tks.length, prefix.length));
    const at = prefix.findIndex((t, i) => t !== tks[i]);
    if (at >= 0) prefix = prefix.slice(0, at);
  }
  if (!prefix?.length) return '';
  const out = prefix.join(' ');
  return out.length === lenMax ? out : `${out} `;
}

/** Renderer.optionalfeature.getTypeText: "Fighting Style; Bard/Fighter".
 * `types` as `featureTypes` gives them. */
export function typeText(
  types: string[],
  extra?: Record<string, string>,
): string {
  const full = types.map((t) => optFeatureTypeToFull(t, extra));
  const prefix = full.length > 1 ? commonPrefixWords(full) : '';
  return [
    prefix.trim() || null,
    full.map((f) => f.substring(prefix.length)).join('/'),
  ]
    .filter(Boolean)
    .join(' ');
}

/** Renderer.optionalfeature.getCostEntry: "{@i Cost: 2 Sorcery Points}"
 * (null without `consumes.name`). */
export function costEntry(ent: Record<string, unknown>): string | null {
  const consumes = ent.consumes as
    | { name?: string; amount?: number; amountMin?: number; amountMax?: number }
    | undefined;
  if (!consumes?.name) return null;
  const words = consumes.name
    .split(' ')
    .map((s) => s.trim())
    .filter(Boolean);
  const max = consumes.amountMax ?? consumes.amount;
  if (max != null && max !== 1)
    words[words.length - 1] = toPlural(words.at(-1)!);
  const unit = ` ${words.join(' ')}`;
  if (consumes.amountMin != null && consumes.amountMax != null)
    return `{@i Cost: ${consumes.amountMin}–${consumes.amountMax}${unit}}`;
  return `{@i Cost: ${consumes.amount ?? 1}${unit}}`;
}

/** Renderer.optionalfeature.getPreviouslyPrintedEntry: "An earlier version
 * of this Eldritch Invocation is available in …" (null without
 * `previousVersion`). `sourceFull` names a source (Parser.sourceJsonToFull;
 * default the id). */
export function previouslyPrintedEntry(
  ent: Record<string, unknown>,
  {
    types,
    extra,
    sourceFull = (s) => s,
  }: {
    types: string[];
    extra?: Record<string, string>;
    sourceFull?: (source: string) => string;
  },
): string | null {
  const prev = ent.previousVersion as
    { name: string; source: string } | undefined;
  if (!prev) return null;
  const kind = types.map((t) => optFeatureTypeToFull(t, extra)).join('/');
  return `{@i An earlier version of this ${kind} is available in }${sourceFull(prev.source)} {@i as {@optfeature ${prev.name}|${prev.source}}.}`;
}
