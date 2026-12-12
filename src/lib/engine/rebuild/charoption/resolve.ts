// Generated copy of 5etools-rebuild src/charoption/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/charoption/resolve.ts — raw character creation options into the
 * records the character creation options page and its links work from: `_copy` applied, any `_versions` added as records
 * of their own, `__prop` set. As upstream's loader leaves them
 * (DataUtil.charoption, one file, no post-processing; src/core/page-records.ts).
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

export type ResolvedCharoption = PageRecord;

/** data/charcreationoptions.json, or any file with a `charoption` array. */
export interface CharoptionFile {
  charoption?: Rec[];
  _meta?: Rec;
}

export interface CharoptionResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewCharoptionOptions extends CharoptionResolveOptions {
  /** The site's file (data/charcreationoptions.json), for `_copy` bases. */
  site?: CharoptionFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: CharoptionFile[];
}

/** The site's charoptions, in upstream's order. A `_copy` whose base is
 * missing throws, as upstream's site load does. */
export function resolveCharoptions(
  data: CharoptionFile,
  opts: CharoptionResolveOptions = {},
): ResolvedCharoption[] {
  return resolvePageRecords(data.charoption ?? [], 'charoption', {
    onMissing: 'throw',
    audit: opts.audit,
  });
}

/** One homebrew file's charoptions. */
export function resolveBrewCharoptions(
  brew: CharoptionFile,
  opts: BrewCharoptionOptions = {},
): ResolvedCharoption[] {
  return resolvePageRecords(brew.charoption ?? [], 'charoption', {
    fallback: filesFinder('charoption', [
      ...(opts.dependencies ?? []),
      opts.site ?? {},
    ]),
    onMissing: 'keep',
    audit: opts.audit,
  });
}
