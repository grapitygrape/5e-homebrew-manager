// Generated copy, edits will be replaced.
/**
 * src/facility/resolve.ts — raw facility data into the records the facilities page
 * and its links work from: `_copy` applied, any `_versions` added as records
 * of their own, `__prop` set. As upstream's loader leaves them
 * (DataUtil.facility, data/bastions.json, one file, no post-processing; src/core/page-records.ts).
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

export type ResolvedFacility = PageRecord;

/** data/bastions.json, or any file with a `facility` array. */
export interface FacilityFile {
  facility?: Rec[];
  _meta?: Rec;
}

export interface FacilityResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewFacilityOptions extends FacilityResolveOptions {
  /** The site's file (data/bastions.json), for `_copy` bases. */
  site?: FacilityFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: FacilityFile[];
}

/** The site's facilities, in upstream's order. A `_copy` whose base is
 * missing throws, as upstream's site load does. */
export function resolveFacilities(
  data: FacilityFile,
  opts: FacilityResolveOptions = {},
): ResolvedFacility[] {
  return resolvePageRecords(data.facility ?? [], 'facility', {
    onMissing: 'throw',
    audit: opts.audit,
  });
}

/** One homebrew file's facilities. */
export function resolveBrewFacilities(
  brew: FacilityFile,
  opts: BrewFacilityOptions = {},
): ResolvedFacility[] {
  return resolvePageRecords(brew.facility ?? [], 'facility', {
    fallback: filesFinder('facility', [
      ...(opts.dependencies ?? []),
      opts.site ?? {},
    ]),
    onMissing: 'keep',
    audit: opts.audit,
  });
}
