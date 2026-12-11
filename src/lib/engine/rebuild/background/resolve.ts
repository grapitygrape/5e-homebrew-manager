// Generated copy of 5etools-rebuild src/background/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/background/resolve.ts — raw background data into the records the
 * backgrounds page and its links work from: `_copy` applied ("Variant
 * Criminal (Spy)" from "Criminal"), any `_versions` added as records of
 * their own, `__prop` set. As upstream's loader leaves them
 * (DataUtil.background, one file; src/core/page-records.ts).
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

export type ResolvedBackground = PageRecord;

/** data/backgrounds.json, or any file with a `background` array. */
export interface BackgroundFile {
  background?: Rec[];
  _meta?: Rec;
}

export interface BackgroundResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewBackgroundOptions extends BackgroundResolveOptions {
  /** The site's file (data/backgrounds.json), for `_copy` bases. */
  site?: BackgroundFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: BackgroundFile[];
}

/** The site's backgrounds, in upstream's order. A `_copy` whose base is
 * missing throws, as upstream's site load does. */
export function resolveBackgrounds(
  data: BackgroundFile,
  opts: BackgroundResolveOptions = {},
): ResolvedBackground[] {
  return resolvePageRecords(data.background ?? [], 'background', {
    onMissing: 'throw',
    audit: opts.audit,
  });
}

/** One homebrew file's backgrounds. */
export function resolveBrewBackgrounds(
  brew: BackgroundFile,
  opts: BrewBackgroundOptions = {},
): ResolvedBackground[] {
  return resolvePageRecords(brew.background ?? [], 'background', {
    fallback: filesFinder('background', [
      ...(opts.dependencies ?? []),
      opts.site ?? {},
    ]),
    onMissing: 'keep',
    audit: opts.audit,
  });
}
