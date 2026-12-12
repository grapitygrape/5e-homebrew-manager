// Generated copy of 5etools-rebuild src/deity/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/deity/resolve.ts — raw deity data into the records the deities page
 * and its links work from: `__prop` set, `_copy` applied, one record per
 * name, pantheon and source; on the site, each reprinted deity's older
 * printings attached as `previousVersions` and marked `isReprinted`.
 *
 * As upstream's loader leaves them: DataUtil.deity (js/utils.js:
 * DataUtil.loadJSON's `_copy`, matched by the page hash, then
 * `doPostLoad`), and the cache's one record per hash
 * (utils-dataloader.js). Homebrew isn't post-loaded upstream (BrewUtil
 * adds it as is), so brew deities get no `previousVersions`.
 */
import type { Audit } from '../core/audit.ts';
import {
  deepCopy,
  keyedCopyFinder,
  resolveCopy,
  type CopyFinder,
  type Rec,
} from '../core/copy.ts';
import { sourceDate } from '../core/sources.ts';

export type ResolvedDeity = Rec & {
  name: string;
  source: string;
  pantheon?: string;
  __prop: 'deity';
  _isCopy?: true;
  /** Older printings of this deity, oldest last (site only). */
  previousVersions?: ResolvedDeity[];
  /** A newer printing exists (site only). */
  isReprinted?: true;
};

/** data/deities.json, or any file with a `deity` array. */
export interface DeityFile {
  deity?: Rec[];
  _meta?: Rec;
}

export interface DeityResolveOptions {
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewDeityOptions extends DeityResolveOptions {
  /** The site's file (data/deities.json), for `_copy` bases. */
  site?: DeityFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: DeityFile[];
}

/** UrlUtil.URL_TO_HASH_BUILDER[PG_DEITIES]: name, pantheon, source. A
 * `_copy` matches its base by the same three. */
export const deityKey = (r: Rec) =>
  [r.name, r.pantheon, r.source].map((s) => String(s).toLowerCase()).join('|');

const finder = (files: object[]): CopyFinder<Rec> => {
  const finders = files.map((f) =>
    keyedCopyFinder<Rec>({ deity: ((f as Rec).deity as Rec[]) ?? [] }, deityKey),
  );
  return (n, s, p, m) => {
    for (const find of finders) {
      const hit = find(n, s, p, m);
      if (hit) return hit;
    }
    return undefined;
  };
};

function resolveList(
  raw: Rec[],
  fallback: CopyFinder<Rec> | undefined,
  onMissing: 'throw' | 'keep',
  audit: Audit | undefined,
): ResolvedDeity[] {
  const list = raw.map((rec) => ({ ...rec, __prop: 'deity' }));
  const own = finder([{ deity: list }]);
  const find: CopyFinder<Rec> = (n, s, p, m) =>
    own(n, s, p, m) ?? fallback?.(n, s, p, m);
  const byKey = new Map<string, ResolvedDeity>();
  for (const rec of list) {
    const out = deepCopy(
      resolveCopy(rec, find, { prop: 'deity', onMissing, audit }),
    ) as ResolvedDeity;
    byKey.set(deityKey(out), out);
  }
  return [...byKey.values()];
}

/** DataUtil.deity.doPostLoad: sources newest first (by release date); each
 * deity whose name (or `reprintAlias`) is printed again in a newer source
 * is marked `isReprinted` and added to that newer printing's
 * `previousVersions`. Ported as written, ties and all. */
function linkPrintings(list: ResolvedDeity[]) {
  const time = (s: string) => new Date(sourceDate(s) ?? '1970-01-01').getTime();
  const printOrder = [...new Set(list.map((d) => d.source))]
    .sort((a, b) => time(b) - time(a))
    .reverse();
  const inSource = new Map<string, Map<string, ResolvedDeity>>();
  for (const src of printOrder) {
    const names = new Map<string, ResolvedDeity>();
    for (const d of list)
      if (d.source === src)
        names.set((d.reprintAlias as string | undefined) || d.name, d);
    inSource.set(src, names);
  }
  const later = [printOrder.at(-1)!];
  for (const src of [...printOrder].reverse().slice(1)) {
    for (const laterSrc of later)
      for (const [name, old] of inSource.get(src)!) {
        const newer = inSource.get(laterSrc)!.get(name);
        if (!newer) continue;
        old.isReprinted = true;
        (newer.previousVersions ??= []).push(old);
      }
    later.push(src);
  }
}

/** The site's deities, in upstream's order. A `_copy` whose base is
 * missing throws, as upstream's site load does. */
export function resolveDeities(
  data: DeityFile,
  opts: DeityResolveOptions = {},
): ResolvedDeity[] {
  const list = resolveList(data.deity ?? [], undefined, 'throw', opts.audit);
  if (list.length) linkPrintings(list);
  return list;
}

/** One homebrew file's deities. */
export function resolveBrewDeities(
  brew: DeityFile,
  opts: BrewDeityOptions = {},
): ResolvedDeity[] {
  return resolveList(
    brew.deity ?? [],
    finder([...(opts.dependencies ?? []), opts.site ?? {}]),
    'keep',
    opts.audit,
  );
}
