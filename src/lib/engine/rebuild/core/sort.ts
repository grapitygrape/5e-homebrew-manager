// Generated copy of 5etools-rebuild src/core/sort.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/sort.ts — upstream's sorts (js/utils.js SortUtil.ascSort,
 * SortUtil.ascSortLower, SortUtil.monTraitSort), shared by every content type.
 */
import { inlineText } from './doc.ts';
import { parseInline } from './tags.ts';

/** SortUtil.ascSort. */
export const ascSort = <T>(a: T, b: T) =>
  a == null && b == null
    ? 0
    : a == null
      ? -1
      : b == null
        ? 1
        : a === b
          ? 0
          : b < a
            ? 1
            : -1;

const UPPER_FIRST = new Intl.Collator('en', { caseFirst: 'upper' });

/** SortUtil.ascSortLower. */
export function ascSortLower(a: string, b: string) {
  const la = a ? a.toLowerCase() : a;
  const lb = b ? b.toLowerCase() : b;
  if (la !== lb || a === b) return ascSort(la, lb);
  return UPPER_FIRST.compare(a, b) || ascSort(a, b);
}

const TRAIT_ORDER = [
  'temporary statblock',
  'special equipment',
  'shapechanger',
];

type Named = { name?: string; sort?: number };

/** Renderer.stripTags, near enough for sorting names. */
const stripTags = (s: string) => inlineText(parseInline(s));

/** SortUtil.monTraitSort: by `sort`, then "… Only)" names last, then
 * "Special Equipment" and friends first, then by name. Creature and
 * vehicle traits. */
export function monTraitSort(a: Named, b: Named): number {
  if (a.sort != null && b.sort != null) return a.sort - b.sort;
  if (a.sort != null) return -1;
  if (b.sort != null) return 1;
  if (!a.name && !b.name) return 0;
  const ac = stripTags(a.name ?? '')
    .toLowerCase()
    .trim();
  const bc = stripTags(b.name ?? '')
    .toLowerCase()
    .trim();
  const onlyA = !!a.name?.endsWith(' Only)');
  const onlyB = !!b.name?.endsWith(' Only)');
  if (!onlyA && onlyB) return -1;
  if (onlyA && !onlyB) return 1;
  const ia = TRAIT_ORDER.indexOf(ac);
  const ib = TRAIT_ORDER.indexOf(bc);
  if (~ia && ~ib) return ia - ib;
  if (~ia) return -1;
  if (~ib) return 1;
  return ascSort(ac, bc);
}
