// Generated copy of 5etools-rebuild src/optionalfeature/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/optionalfeature/resolve.ts — raw optional feature data into the records
 * the optional features page and its links work from: `_copy` applied, any
 * `_versions` added as records of their own, `__prop` set. As upstream's
 * loader leaves them (DataUtil.optionalfeature, one file, no
 * post-processing; src/core/page-records.ts).
 *
 * The page's own tidying of `featureType` (a list, sorted) happens in the
 * view, as upstream's page does it after loading.
 *
 * Homebrew: a `_copy` finds its base in the file, its dependencies, then
 * the site; one it can't find stays as written (upstream: the same).
 */
import type { Audit } from '../core/audit.ts';
import type { Rec } from '../core/copy.ts';
import {
  filesFinder,
  resolvePageRecords,
  type PageRecord,
} from '../core/page-records.ts';

export type ResolvedOptionalfeature = PageRecord;

/** data/optionalfeatures.json, or any file with an `optionalfeature`
 * array. */
export interface OptionalfeatureFile {
  optionalfeature?: Rec[];
  _meta?: Rec;
}

export interface OptionalfeatureResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewOptionalfeatureOptions extends OptionalfeatureResolveOptions {
  /** The site's file (data/optionalfeatures.json), for `_copy` bases. */
  site?: OptionalfeatureFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: OptionalfeatureFile[];
}

/** The site's optional features, in upstream's order. A `_copy` whose base
 * is missing throws, as upstream's site load does. */
export function resolveOptionalfeatures(
  data: OptionalfeatureFile,
  opts: OptionalfeatureResolveOptions = {},
): ResolvedOptionalfeature[] {
  return resolvePageRecords(data.optionalfeature ?? [], 'optionalfeature', {
    onMissing: 'throw',
    audit: opts.audit,
  });
}

/** One homebrew file's optional features. */
export function resolveBrewOptionalfeatures(
  brew: OptionalfeatureFile,
  opts: BrewOptionalfeatureOptions = {},
): ResolvedOptionalfeature[] {
  return resolvePageRecords(brew.optionalfeature ?? [], 'optionalfeature', {
    fallback: filesFinder('optionalfeature', [
      ...(opts.dependencies ?? []),
      opts.site ?? {},
    ]),
    onMissing: 'keep',
    audit: opts.audit,
  });
}
