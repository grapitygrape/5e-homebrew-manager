// Generated copy of 5etools-rebuild src/object/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/object/resolve.ts — raw object data into the records the objects
 * page and its links work from: `_copy` applied, any `_versions` added as
 * records of their own, `__prop` set. As upstream's loader leaves them
 * (DataUtil.object, one file, no post-processing;
 * src/core/page-records.ts).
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

export type ResolvedObject = PageRecord;

/** data/objects.json, or any file with an `object` array. */
export interface ObjectFile {
  object?: Rec[];
  _meta?: Rec;
}

export interface ObjectResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewObjectOptions extends ObjectResolveOptions {
  /** The site's file (data/objects.json), for `_copy` bases. */
  site?: ObjectFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: ObjectFile[];
}

/** The site's objects, in upstream's order. A `_copy` whose base is
 * missing throws, as upstream's site load does. */
export function resolveObjects(
  data: ObjectFile,
  opts: ObjectResolveOptions = {},
): ResolvedObject[] {
  return resolvePageRecords(data.object ?? [], 'object', {
    onMissing: 'throw',
    audit: opts.audit,
  });
}

/** One homebrew file's objects. */
export function resolveBrewObjects(
  brew: ObjectFile,
  opts: BrewObjectOptions = {},
): ResolvedObject[] {
  return resolvePageRecords(brew.object ?? [], 'object', {
    fallback: filesFinder('object', [
      ...(opts.dependencies ?? []),
      opts.site ?? {},
    ]),
    onMissing: 'keep',
    audit: opts.audit,
  });
}
