/**
 * engine/foundry/catalog.ts — filtering and describing the Browse Foundry list.
 *
 * The rows come from the bridge module's own `scripts/lib/catalog.js`; this
 * adds what only the manager's page needs: the filters, the choices each
 * filter offers with counts, and a row's one-line description. The tree the
 * page draws them in is catalog-tree.ts. Pure, so it's tested without a world.
 */
import type { CatalogRow, CatalogSource } from './types.ts';

export interface CatalogFilter {
  /** A compendium or world directory (`CatalogSource.collection`), '' for any. */
  pack: string;
  /** Words that must all appear in the name. */
  query: string;
  /** Document type ("Item", "Actor"…), '' for any. */
  doc: string;
  /** The document's own type ("spell", "npc"…), '' for any. */
  type: string;
  /** Its subtype (weapon category, creature type…), '' for any. */
  sub: string;
  /** A package id, '' for any. */
  pkg: string;
  /** "2014", "2024", or '' for any. */
  rules: string;
  rarity: string;
  school: string;
  /** Spell or character level, or a creature's CR, inclusive; null for no bound. */
  min: number | null;
  max: number | null;
}

export const EMPTY_FILTER: CatalogFilter = {
  pack: '',
  query: '',
  doc: '',
  type: '',
  sub: '',
  pkg: '',
  rules: '',
  rarity: '',
  school: '',
  min: null,
  max: null,
};

/** What a row is ranked by for min/max: a creature's CR, else its level. */
export const rank = (row: CatalogRow): number | undefined =>
  row.doc === 'Actor' && row.type === 'npc' ? row.cr : row.level;

/** Whether one row passes every filter but `skip` (so a facet counts its own choices). */
function passes(
  row: CatalogRow,
  f: CatalogFilter,
  words: string[],
  sources: Record<string, CatalogSource>,
  skip?: keyof CatalogFilter,
): boolean {
  const is = (key: keyof CatalogFilter, value: string | undefined) =>
    key === skip || !f[key] || f[key] === (value ?? '');
  if (!is('doc', row.doc) || !is('type', row.type) || !is('sub', row.sub))
    return false;
  if (
    !is('rules', row.rules) ||
    !is('rarity', row.rarity) ||
    !is('school', row.school)
  )
    return false;
  if (!is('pack', row.source)) return false;
  if (!is('pkg', sources[row.source]?.packageId)) return false;
  if (f.min != null || f.max != null) {
    const r = rank(row);
    if (r == null) return false;
    if (f.min != null && r < f.min) return false;
    if (f.max != null && r > f.max) return false;
  }
  if (words.length) {
    const name = row.name.toLowerCase();
    if (!words.every((w) => name.includes(w))) return false;
  }
  return true;
}

const wordsOf = (query: string) =>
  query.toLowerCase().split(/\s+/).filter(Boolean);

/** The rows that pass every filter, in the order they came. */
export function filterRows(
  rows: CatalogRow[],
  f: CatalogFilter,
  sources: Record<string, CatalogSource>,
): CatalogRow[] {
  const words = wordsOf(f.query);
  return rows.filter((r) => passes(r, f, words, sources));
}

export interface FacetOption {
  value: string;
  label: string;
  count: number;
}

const FACET_FIELDS = [
  'pack',
  'doc',
  'type',
  'sub',
  'pkg',
  'rules',
  'rarity',
  'school',
] as const;
export type FacetField = (typeof FACET_FIELDS)[number];

/**
 * For each filter, the values the rows have and how many rows would pass with
 * each, given the other filters: picking "spell" narrows the package list to
 * packages with spells.
 */
export function facets(
  rows: CatalogRow[],
  f: CatalogFilter,
  sources: Record<string, CatalogSource>,
): Record<FacetField, FacetOption[]> {
  const words = wordsOf(f.query);
  const counts = Object.fromEntries(
    FACET_FIELDS.map((k) => [k, new Map<string, number>()]),
  ) as Record<FacetField, Map<string, number>>;
  const valueOf = (row: CatalogRow, k: FacetField) =>
    k === 'pack'
      ? row.source
      : k === 'pkg'
        ? sources[row.source]?.packageId
        : row[k];
  for (const row of rows)
    for (const k of FACET_FIELDS) {
      const v = valueOf(row, k);
      if (!v || !passes(row, f, words, sources, k)) continue;
      counts[k].set(v, (counts[k].get(v) ?? 0) + 1);
    }
  const titles = new Map(
    Object.values(sources).map((s) => [s.packageId, s.packageTitle]),
  );
  const label = (k: FacetField, v: string) =>
    k === 'pack'
      ? (sources[v]?.label ?? v)
      : k === 'pkg'
        ? (titles.get(v) ?? v)
        : k === 'doc'
          ? (DOC_LABELS[v] ?? v)
          : labelOf(v);
  return Object.fromEntries(
    FACET_FIELDS.map((k) => [
      k,
      [...counts[k]]
        .map(([value, count]) => ({ value, label: label(k, value), count }))
        .sort((a, b) =>
          k === 'rules'
            ? b.value.localeCompare(a.value)
            : a.label.localeCompare(b.label),
        ),
    ]),
  ) as Record<FacetField, FacetOption[]>;
}

export const DOC_LABELS: Record<string, string> = {
  Item: 'Items',
  Actor: 'Actors',
  JournalEntry: 'Journals',
  RollTable: 'Roll tables',
};

/** dnd5e's short keys, spelled out where they're terse. */
const LABELS: Record<string, string> = {
  npc: 'NPC',
  feat: 'Feature',
  race: 'Species',
  abj: 'Abjuration',
  con: 'Conjuration',
  div: 'Divination',
  enc: 'Enchantment',
  evo: 'Evocation',
  ill: 'Illusion',
  nec: 'Necromancy',
  trs: 'Transmutation',
  veryRare: 'Very rare',
  tiny: 'Tiny',
  sm: 'Small',
  med: 'Medium',
  lg: 'Large',
  huge: 'Huge',
  grg: 'Gargantuan',
  simpleM: 'Simple melee',
  simpleR: 'Simple ranged',
  martialM: 'Martial melee',
  martialR: 'Martial ranged',
};

/** A key as a label: "veryRare" → "Very rare", "spell" → "Spell". */
export function labelOf(key: string): string {
  if (LABELS[key]) return LABELS[key];
  // A module's own type ("some-module.tattoo") reads by its last part.
  const last = key.split('.').pop() ?? key;
  const words = last.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A CR as printed: 0.5 → "1/2". */
export const crLabel = (cr: number): string =>
  cr === 0.125 ? '1/8' : cr === 0.25 ? '1/4' : cr === 0.5 ? '1/2' : String(cr);

/** A row's one-line description: "Spell · level 3 · Evocation", "NPC · CR 1/2 · Medium beast". */
export function describe(row: CatalogRow): string {
  const parts = [labelOf(row.type)];
  if (row.type === 'spell' && row.level != null)
    parts.push(row.level === 0 ? 'cantrip' : `level ${row.level}`);
  if (row.school) parts.push(labelOf(row.school));
  if (row.doc === 'Actor') {
    if (row.cr != null) parts.push(`CR ${crLabel(row.cr)}`);
    else if (row.level != null) parts.push(`level ${row.level}`);
    const kind = [row.size && labelOf(row.size), row.sub]
      .filter(Boolean)
      .join(' ');
    if (kind) parts.push(kind);
  } else if (row.sub && row.type !== 'spell') parts.push(labelOf(row.sub));
  if (row.rarity) parts.push(labelOf(row.rarity));
  return parts.join(' · ');
}
