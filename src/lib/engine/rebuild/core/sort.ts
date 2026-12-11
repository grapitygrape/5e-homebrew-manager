// Generated copy of 5etools-rebuild src/core/sort.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/core/sort.ts — upstream's sorts (js/utils.js SortUtil.ascSort,
 * SortUtil.ascSortLower), shared by every content type.
 */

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
