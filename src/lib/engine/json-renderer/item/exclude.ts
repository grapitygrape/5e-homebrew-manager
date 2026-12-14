// Generated copy, edits will be replaced.
/**
 * Blocklisted items. A host that hides content (the site's blocklist page,
 * or 5e-homebrew-manager's content-blocklist.json) passes an `Excluded`
 * check, and a generic variant's "Base items" list leaves out the pairs it
 * hides, so the list doesn't send a reader to an item the site won't show.
 * Without one, nothing is hidden.
 */

/** upstream's ExcludeUtil.isExcluded: is this hash, of this category
 * ("baseitem", "magicvariant", …) and source, blocklisted? */
export type Excluded = (
  hash: string,
  category: string,
  source: string,
) => boolean;

/** upstream's UrlUtil.URL_TO_HASH_BUILDER for items: "name_source",
 * each part urlified. */
const itemHash = (name: unknown, source: unknown) =>
  [name, source]
    .map((s) => encodeURIComponent(String(s ?? '').toLowerCase()).toLowerCase())
    .join('_');

/** One rule of a content-blocklist.json `blocklist` array, or of the
 * site's own list. */
export interface BlocklistRule {
  hash?: string;
  category?: string;
  source?: string;
}

/** ExcludeUtil's matching over `rules`: each of hash, category and source
 * matches exactly or by a "*" rule. */
export function blocklistExcluded(rules: readonly BlocklistRule[]): Excluded {
  const keys = new Set(
    rules.map(
      (r) =>
        `${(r.hash ?? '').toLowerCase()}__${(r.category ?? '').toLowerCase()}__${(r.source ?? '').toLowerCase()}`,
    ),
  );
  if (!keys.size) return () => false;
  return (hash, category, source) => {
    const [h, c, s] = [hash, category, source].map((v) => v.toLowerCase());
    for (const hh of [h, '*'])
      for (const cc of [c, '*'])
        for (const ss of [s, '*'])
          if (keys.has(`${hh}__${cc}__${ss}`)) return true;
    return false;
  };
}

/** The fields Renderer.item.isExcluded reads: an item, a base item, an
 * item group, a generic variant or a specific variant (resolve.ts). */
export interface ExcludableItem {
  name?: string;
  source?: string;
  type?: string;
  inherits?: { source?: string };
  _isBaseItem?: boolean;
  _isItemGroup?: boolean;
  _variantName?: string;
  _baseName?: string;
  _baseSource?: string;
}

/** upstream's Renderer.item.isExcluded: a specific variant is hidden when
 * it, its base item or its generic variant is. */
export function itemIsExcluded(
  item: ExcludableItem,
  excluded: Excluded,
): boolean {
  const source = String(item.source ?? item.inherits?.source ?? '');
  if (!source) return false;
  const hash = itemHash(item.name, source);
  if (excluded(hash, 'item', source)) return true;
  if (item._isBaseItem) return excluded(hash, 'baseitem', source);
  if (item._isItemGroup) return excluded(hash, 'itemGroup', source);
  if (item._variantName) {
    if (excluded(hash, '_specificVariant', source)) return true;
    const baseSource = item._baseSource || source;
    if (excluded(itemHash(item._baseName, baseSource), 'baseitem', baseSource))
      return true;
    return excluded(
      itemHash(item._variantName, source),
      'magicvariant',
      source,
    );
  }
  if (item.type?.split('|')[0] === 'GV')
    return excluded(hash, 'magicvariant', source);
  return false;
}
