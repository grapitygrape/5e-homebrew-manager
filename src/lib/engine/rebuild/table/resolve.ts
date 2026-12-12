// Generated copy of 5etools-rebuild src/table/resolve.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * src/table/resolve.ts — raw table data into the records the tables page
 * and its links work from: `_copy` applied, any `_versions` added as
 * records of their own, `__prop` set. Upstream's loader (DataUtil.table)
 * joins data/generated/gendata-tables.json (tables lifted from the books)
 * with data/tables.json, array by array, generated first; then tables,
 * then groups (src/core/page-records.ts).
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

/** The page's arrays, in upstream's order (UrlUtil.PAGE_TO_PROPS). */
export const TABLE_PROPS = ['table', 'tableGroup'] as const;
export type TableProp = (typeof TABLE_PROPS)[number];

export type ResolvedTable = PageRecord & { __prop: TableProp };

/** data/tables.json, data/generated/gendata-tables.json, or any file with
 * one of their arrays. */
export interface TableFile {
  table?: Rec[];
  tableGroup?: Rec[];
  _meta?: Rec;
}

export interface TableResolveOptions {
  /** data/generated/gendata-tables.json, which upstream's page loads
   * first. */
  generated?: TableFile;
  /** Notes `_copy` bases kept missing (src/core/audit.ts). */
  audit?: Audit;
}

export interface BrewTableOptions {
  /** The site's files (tables.json and the generated one, joined), for
   * `_copy` bases. */
  site?: TableFile;
  /** Other homebrew files this one depends on (`_meta.dependencies`). */
  dependencies?: TableFile[];
  audit?: Audit;
}

/** DataUtil.table.loadJSON: the generated file's arrays, then the site
 * file's. */
export const joinTableFiles = (...files: TableFile[]): TableFile =>
  Object.fromEntries(
    TABLE_PROPS.map((p) => [p, files.flatMap((f) => f[p] ?? [])]),
  );

/** The site's tables and groups, in upstream's order. A `_copy` whose
 * base is missing throws, as upstream's site load does. */
export function resolveTables(
  data: TableFile,
  opts: TableResolveOptions = {},
): ResolvedTable[] {
  const all = joinTableFiles(opts.generated ?? {}, data);
  return TABLE_PROPS.flatMap(
    (prop) =>
      resolvePageRecords(all[prop] ?? [], prop, {
        onMissing: 'throw',
        audit: opts.audit,
      }) as ResolvedTable[],
  );
}

/** One homebrew file's tables and groups. */
export function resolveBrewTables(
  brew: TableFile,
  opts: BrewTableOptions = {},
): ResolvedTable[] {
  return TABLE_PROPS.flatMap(
    (prop) =>
      resolvePageRecords(brew[prop] ?? [], prop, {
        fallback: filesFinder(prop, [
          ...(opts.dependencies ?? []),
          opts.site ?? {},
        ]),
        onMissing: 'keep',
        audit: opts.audit,
      }) as ResolvedTable[],
  );
}
