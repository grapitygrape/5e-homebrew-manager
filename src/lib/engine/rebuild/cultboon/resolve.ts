// Generated copy of 5etools-rebuild src/cultboon/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/cultboon/resolve.ts — raw cults and boons into the records the
 * cults and boons page and its links work from: `__prop` set, any
 * `_copy` applied, any `_versions` added. As upstream's loader leaves them
 * (DataUtil.cultBoon, one file holding two arrays;
 * src/core/page-records.ts), in its order: cults, then boons.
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
export const CULT_BOON_PROPS = ['cult', 'boon'] as const;
export type CultBoonProp = (typeof CULT_BOON_PROPS)[number];

export type ResolvedCultBoon = PageRecord & {
  __prop: CultBoonProp;
};

/** data/cultsboons.json, or any file with one of its arrays. */
export interface CultBoonFile {
  cult?: Rec[];
  boon?: Rec[];
  _meta?: Rec;
}

export interface CultBoonResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewCultBoonOptions extends CultBoonResolveOptions {
  /** The site's file (data/cultsboons.json), for `_copy` bases. */
  site?: CultBoonFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: CultBoonFile[];
}

/** The site's cults and boons, in upstream's order. A
 * `_copy` whose base is missing throws, as upstream's site load does. */
export function resolveCultsBoons(
  data: CultBoonFile,
  opts: CultBoonResolveOptions = {},
): ResolvedCultBoon[] {
  return CULT_BOON_PROPS.flatMap(
    (prop) =>
      resolvePageRecords(data[prop] ?? [], prop, {
        onMissing: 'throw',
        audit: opts.audit,
      }) as ResolvedCultBoon[],
  );
}

/** One homebrew file's cults and boons. */
export function resolveBrewCultsBoons(
  brew: CultBoonFile,
  opts: BrewCultBoonOptions = {},
): ResolvedCultBoon[] {
  return CULT_BOON_PROPS.flatMap(
    (prop) =>
      resolvePageRecords(brew[prop] ?? [], prop, {
        fallback: filesFinder(prop, [
          ...(opts.dependencies ?? []),
          opts.site ?? {},
        ]),
        onMissing: 'keep',
        audit: opts.audit,
      }) as ResolvedCultBoon[],
  );
}
