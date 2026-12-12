// Generated copy of 5etools-rebuild src/action/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/action/resolve.ts — raw action data into the records the actions page
 * and its links work from: `_copy` applied, any `_versions` added as records
 * of their own, `__prop` set. As upstream's loader leaves them
 * (DataUtil.action, one file, no post-processing; src/core/page-records.ts).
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

export type ResolvedAction = PageRecord;

/** data/actions.json, or any file with an `action` array. */
export interface ActionFile {
  action?: Rec[];
  _meta?: Rec;
}

export interface ActionResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewActionOptions extends ActionResolveOptions {
  /** The site's file (data/actions.json), for `_copy` bases. */
  site?: ActionFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: ActionFile[];
}

/** The site's actions, in upstream's order. A `_copy` whose base is
 * missing throws, as upstream's site load does. */
export function resolveActions(
  data: ActionFile,
  opts: ActionResolveOptions = {},
): ResolvedAction[] {
  return resolvePageRecords(data.action ?? [], 'action', {
    onMissing: 'throw',
    audit: opts.audit,
  });
}

/** One homebrew file's actions. */
export function resolveBrewActions(
  brew: ActionFile,
  opts: BrewActionOptions = {},
): ResolvedAction[] {
  return resolvePageRecords(brew.action ?? [], 'action', {
    fallback: filesFinder('action', [
      ...(opts.dependencies ?? []),
      opts.site ?? {},
    ]),
    onMissing: 'keep',
    audit: opts.audit,
  });
}
