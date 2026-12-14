// Generated copy, edits will be replaced.
/**
 * src/itemtype/resolve.ts — a file's item types, type entries and item
 * text templates as records, `__prop` set. An item type's `_copy` names
 * its base by abbreviation and source (as an item property's does); its
 * base is found in the file, its dependencies, then the site. The other
 * two have no `_copy`.
 */
import type { Audit } from '../core/audit.ts';
import { resolveCopy, type Rec } from '../core/copy.ts';

export interface ItemTableFile {
  itemType?: Rec[];
  itemTypeAdditionalEntries?: Rec[];
  itemEntry?: Rec[];
  _meta?: Rec;
}

export interface BrewItemTableOptions {
  /** The site's file (data/items-base.json), for `_copy` bases. */
  site?: ItemTableFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: ItemTableFile[];
  audit?: Audit;
}

/** "abbreviation|source", lower case; the source defaults to PHB. */
export const itemTypeKey = (abv: unknown, source: unknown) =>
  `${String(abv ?? '')}|${String(source ?? 'PHB')}`.toLowerCase();

/** One file's item types (a site file: no fallback). */
export function resolveBrewItemTypes(
  brew: ItemTableFile,
  opts: BrewItemTableOptions = {},
): Rec[] {
  const list: Rec[] = (brew.itemType ?? []).map((e) => ({
    ...e,
    __prop: 'itemType',
  }));
  const byKey = new Map<string, Rec>();
  for (const e of [
    ...list,
    ...[...(opts.dependencies ?? []), opts.site ?? {}].flatMap(
      (f) => f.itemType ?? [],
    ),
  ]) {
    const k = itemTypeKey(e.abbreviation, e.source);
    if (!byKey.has(k)) byKey.set(k, e);
  }
  return list.map((e) => {
    const meta = e._copy as { abbreviation?: string } | undefined;
    const rec = meta ? { ...e, _copy: { ...meta, name: meta.abbreviation } } : e;
    return structuredClone(
      resolveCopy(rec, (abv, source) => byKey.get(itemTypeKey(abv, source)), {
        prop: 'itemType',
        onMissing: 'keep',
        audit: opts.audit,
      }),
    ) as Rec;
  });
}

export const resolveBrewItemTypeEntries = (brew: ItemTableFile): Rec[] =>
  (brew.itemTypeAdditionalEntries ?? []).map((e) => ({
    ...structuredClone(e),
    __prop: 'itemTypeAdditionalEntries',
  }));

export const resolveBrewItemEntries = (brew: ItemTableFile): Rec[] =>
  (brew.itemEntry ?? []).map((e) => ({
    ...structuredClone(e),
    __prop: 'itemEntry',
  }));
