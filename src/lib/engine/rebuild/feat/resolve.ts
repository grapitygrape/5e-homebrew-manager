// Generated copy of 5etools-rebuild src/feat/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/feat/resolve.ts — raw feat data into the records the feats page and
 * its links work from: `_copy` applied, `_versions` added as records of
 * their own ("Magic Initiate; Cleric"), `__prop` set.
 *
 * The records are what upstream's loader leaves, flags and all: js/utils.js
 * DataUtil.feat (one file, DataUtil.loadJSON's `_copy`), DataUtil.generic
 * getVersions (src/core/versions.ts) and js/utils-dataloader's cache
 * (utils-dataloader-dataloader.js _pCache_addToCache), which adds each
 * record then its versions and keeps one record per name and source. Plain
 * data in and out; the inputs are never changed, and no two records share
 * an object.
 *
 * The list on upstream's feats page shows the feats only; versions are
 * what `{@feat Magic Initiate; Cleric|XPHB}` links and hovers open.
 *
 * Homebrew: a `_copy` finds its base in the file, then the site; one it
 * can't find stays as written (upstream: the same).
 */
import type { Audit } from '../core/audit.ts';
import type { Rec } from '../core/copy.ts';
import {
  filesFinder,
  resolvePageRecords,
  type PageRecord,
} from '../core/page-records.ts';
import { genericHash } from '../core/versions.ts';

export type ResolvedFeat = PageRecord;

/** data/feats.json, or any file with a `feat` array. */
export interface FeatFile {
  feat?: Rec[];
  _meta?: Rec;
}

/** Upstream's page hash for a feat: "magic%20initiate_xphb". */
export const featHash = genericHash;

/** The site's feats (data/feats.json), each followed by its versions, in
 * upstream's order. A `_copy` whose base is missing throws, as upstream's
 * site load does. */
export function resolveFeats(
  data: FeatFile,
  opts: FeatResolveOptions = {},
): ResolvedFeat[] {
  return resolvePageRecords(data.feat ?? [], 'feat', {
    onMissing: 'throw',
    audit: opts.audit,
  });
}

export interface FeatResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewFeatOptions extends FeatResolveOptions {
  /** The site's feat file (data/feats.json), for `_copy` bases. */
  site?: FeatFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: FeatFile[];
}

/** One homebrew file's feats, each followed by its versions. */
export function resolveBrewFeats(
  brew: FeatFile,
  opts: BrewFeatOptions = {},
): ResolvedFeat[] {
  return resolvePageRecords(brew.feat ?? [], 'feat', {
    fallback: filesFinder('feat', [
      ...(opts.dependencies ?? []),
      opts.site ?? {},
    ]),
    onMissing: 'keep',
    audit: opts.audit,
  });
}
