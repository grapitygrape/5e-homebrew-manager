// Generated copy of 5etools-rebuild src/traphazard/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/traphazard/resolve.ts — raw traps and hazards into the records the
 * traps and hazards page and its links work from: `__prop` set, any
 * `_copy` applied, any `_versions` added. As upstream's loader leaves them
 * (DataUtil.trapHazard, one file holding two arrays;
 * src/core/page-records.ts), in its order: traps, then hazards.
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

/** The page's two arrays, in upstream's order (UrlUtil.PAGE_TO_PROPS). */
export const TRAP_HAZARD_PROPS = ['trap', 'hazard'] as const;
export type TrapHazardProp = (typeof TRAP_HAZARD_PROPS)[number];

export type ResolvedTrapHazard = PageRecord & {
  __prop: TrapHazardProp;
};

/** data/trapshazards.json, or any file with one of its arrays. */
export interface TrapHazardFile {
  trap?: Rec[];
  hazard?: Rec[];
  _meta?: Rec;
}

export interface TrapHazardResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewTrapHazardOptions extends TrapHazardResolveOptions {
  /** The site's file (data/trapshazards.json), for `_copy` bases. */
  site?: TrapHazardFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: TrapHazardFile[];
}

/** The site's traps and hazards, in upstream's order. A
 * `_copy` whose base is missing throws, as upstream's site load does. */
export function resolveTrapsHazards(
  data: TrapHazardFile,
  opts: TrapHazardResolveOptions = {},
): ResolvedTrapHazard[] {
  return TRAP_HAZARD_PROPS.flatMap(
    (prop) =>
      resolvePageRecords(data[prop] ?? [], prop, {
        onMissing: 'throw',
        audit: opts.audit,
      }) as ResolvedTrapHazard[],
  );
}

/** One homebrew file's traps and hazards. */
export function resolveBrewTrapsHazards(
  brew: TrapHazardFile,
  opts: BrewTrapHazardOptions = {},
): ResolvedTrapHazard[] {
  return TRAP_HAZARD_PROPS.flatMap(
    (prop) =>
      resolvePageRecords(brew[prop] ?? [], prop, {
        fallback: filesFinder(prop, [
          ...(opts.dependencies ?? []),
          opts.site ?? {},
        ]),
        onMissing: 'keep',
        audit: opts.audit,
      }) as ResolvedTrapHazard[],
  );
}
