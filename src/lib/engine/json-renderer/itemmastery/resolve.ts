// Generated copy, edits will be replaced.
/**
 * src/itemmastery/resolve.ts — raw itemMastery data into the records `{@itemMastery}` hovers
 * work from: `_copy` applied, `__prop` set (data/items-base.json, one file, no
 * post-processing; src/core/page-records.ts).
 */
import type { Audit } from '../core/audit.ts';
import type { Rec } from '../core/copy.ts';
import {
  filesFinder,
  resolvePageRecords,
  type PageRecord,
} from '../core/page-records.ts';

export type ResolvedItemMastery = PageRecord;

/** data/items-base.json, or any file with a `itemMastery` array. */
export interface ItemMasteryFile {
  itemMastery?: Rec[];
  _meta?: Rec;
}

export interface ItemMasteryResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewItemMasteryOptions extends ItemMasteryResolveOptions {
  /** The site's file (data/items-base.json), for `_copy` bases. */
  site?: ItemMasteryFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: ItemMasteryFile[];
}

/** The site's weapon mastery properties, in file order. */
export function resolveItemMasteries(
  data: ItemMasteryFile,
  opts: ItemMasteryResolveOptions = {},
): ResolvedItemMastery[] {
  return resolvePageRecords(data.itemMastery ?? [], 'itemMastery', {
    onMissing: 'throw',
    audit: opts.audit,
  });
}

/** One homebrew file's weapon mastery properties. */
export function resolveBrewItemMasteries(
  brew: ItemMasteryFile,
  opts: BrewItemMasteryOptions = {},
): ResolvedItemMastery[] {
  return resolvePageRecords(brew.itemMastery ?? [], 'itemMastery', {
    fallback: filesFinder('itemMastery', [
      ...(opts.dependencies ?? []),
      opts.site ?? {},
    ]),
    onMissing: 'keep',
    audit: opts.audit,
  });
}
