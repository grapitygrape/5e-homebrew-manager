// Generated copy, edits will be replaced.
/**
 * src/core/page-records.ts — raw records of a one-file type (feats,
 * backgrounds, …) into the records its page and links work from: `__prop`
 * set, `_copy` applied, `_versions` added as records of their own, one
 * record per name and source.
 *
 * As upstream's loader leaves them: js/utils.js DataUtil.<prop> (one file,
 * DataUtil.loadJSON's `_copy`), DataUtil.generic.getVersions
 * (src/core/versions.ts) and js/utils-dataloader's cache
 * (utils-dataloader-dataloader.js _pCache_addToCache), which adds each
 * record then its versions and keeps one record per hash (a later one
 * replaces an earlier in its place). Plain data in and out; the inputs are
 * never changed, and no two records share an object.
 *
 * Types whose loaders do more (items, creatures, classes) have resolvers of
 * their own.
 */
import type { Audit } from './audit.ts';
import {
  copyFinder,
  deepCopy,
  resolveCopy,
  type CopyFinder,
  type Rec,
} from './copy.ts';
import { genericHash, getVersions, type VersionBase } from './versions.ts';

export type PageRecord = Rec &
  VersionBase & {
    name: string;
    source: string;
    /** The data prop: "feat", "background". */
    __prop: string;
    _isCopy?: true;
  };

export interface PageRecordOptions {
  /** Where a `_copy` base not in the list is looked for. */
  fallback?: CopyFinder<Rec>;
  /** A `_copy` whose base is missing: throw (the site, as upstream's site
   * load) or keep it as written (homebrew, as upstream). */
  onMissing: 'throw' | 'keep';
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
  /** Skip `_versions` and the one-per-name-and-source pass: records
   * known by more than name and source (cards: their set too). */
  noVersions?: boolean;
}

/** Copies of `raw` tagged with `prop`, `_copy` applied (the base found in
 * the list, else in `fallback`), each followed by its versions, one record
 * per name and source. */
export function resolvePageRecords(
  raw: Rec[],
  prop: string,
  { fallback, onMissing, audit, noVersions }: PageRecordOptions,
): PageRecord[] {
  const list = raw.map((rec) => ({ ...rec, __prop: prop }));
  const own = copyFinder<Rec>({ [prop]: list });
  const find: CopyFinder<Rec> = (n, s, p, m) =>
    own(n, s, p, m) ?? fallback?.(n, s, p, m);
  const opts = { prop, onMissing, audit };
  const out = list.map(
    (rec) => deepCopy(resolveCopy(rec, find, opts)) as PageRecord,
  );
  return noVersions ? out : addVersions(out, opts);
}

/** Each record followed by its versions, one record per name and source
 * (a later one replaces an earlier in its place). Records must carry
 * their `__prop`; for types whose loaders build records first (races). */
export function addVersions(
  list: PageRecord[],
  opts: Pick<PageRecordOptions, 'onMissing' | 'audit'>,
): PageRecord[] {
  const byHash = new Map<string, PageRecord>();
  for (const rec of list)
    for (const r of [rec, ...getVersions(rec, opts)])
      byHash.set(genericHash(r), r);
  return [...byHash.values()];
}

/** A `_copy` finder over other files' `prop` records, first hit wins: a
 * homebrew file's dependencies, then the site. */
export function filesFinder(prop: string, files: object[]): CopyFinder<Rec> {
  const finders = files.map((f) =>
    copyFinder<Rec>({
      [prop]: (((f as Rec)[prop] as Rec[] | undefined) ?? []).map((r) => ({
        ...r,
        __prop: prop,
      })),
    }),
  );
  return (n, s, p, m) => {
    for (const find of finders) {
      const hit = find(n, s, p, m);
      if (hit) return hit;
    }
    return undefined;
  };
}
