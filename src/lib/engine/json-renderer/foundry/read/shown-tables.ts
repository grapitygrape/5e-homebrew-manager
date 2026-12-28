// Generated copy, edits will be replaced.
/**
 * src/foundry/read/shown-tables.ts — a file with the tables its text shows
 * by name put in the text.
 *
 * INTENT
 *   A record can hold a table as `{type: "statblock", tag: "table", name}`:
 *   the site prints the table there. A Foundry description has nothing like
 *   it, so whoever reads the text needs the table itself: the writers, and
 *   the manager for the text it shows a model.
 *
 * REUSE NOTES
 *   - Pure. The same object back when the text shows no table, so a caller
 *     can tell, and what's cached by the file stays good.
 *   - A table is the file's own, else its dependencies', else the site's.
 *     One nobody has stays as written.
 */
import { embedFromEntry } from '../../core/embed.ts';
import type { EntryObject } from '../../core/types.ts';
import {
  resolveBrewTables,
  TABLE_PROPS,
  type TableFile,
} from '../../table/resolve.ts';

type Obj = Record<string, unknown>;

/** What a table record says as a table; the rest (source, page, SRD
 * marks…) is about the record. */
const TABLE_FIELDS = [
  'colLabels',
  'colLabelRows',
  'colStyles',
  'rows',
  'intro',
  'outro',
  'footnotes',
] as const;

const lower = (v: unknown) => String(v ?? '').toLowerCase();
const isObj = (v: unknown): v is Obj =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** A table as an entry, titled `title`, else its own caption, else `name`. */
function tableEntry(t: Obj, title: unknown, name: unknown): Obj {
  const caption = title ?? t.caption ?? name;
  return {
    type: 'table',
    ...(caption != null && { caption }),
    ...Object.fromEntries(
      TABLE_FIELDS.filter((k) => t[k] !== undefined).map((k) => [k, t[k]]),
    ),
  };
}

/** A table or group record as what its text shows. */
function recordEntry(rec: Obj, title: unknown): Obj {
  if (!Array.isArray(rec.tables)) return tableEntry(rec, title, rec.name);
  return {
    type: 'entries',
    name: title ?? rec.name,
    entries: (rec.tables as unknown[])
      .filter(isObj)
      .map((t) => tableEntry(t, undefined, t.name)),
  };
}

export function showTables<T extends Obj>(
  brew: T,
  files: { dependencies?: unknown[]; siteFiles?: unknown[] } = {},
): T {
  let index: Map<string, Obj> | undefined;
  const others = [
    ...(files.dependencies ?? []),
    ...(files.siteFiles ?? []),
  ].filter(isObj) as TableFile[];
  const key = (prop: string, t: { name?: unknown; source?: unknown }) =>
    `${prop}|${lower(t.name)}|${lower(t.source)}`;
  /** The first with a name wins: the file's, then the others'. */
  const readAll = () => {
    const out = new Map<string, Obj>();
    const own = resolveBrewTables(brew as TableFile, { dependencies: others });
    const lists = [
      ...TABLE_PROPS.map(
        (p) => [p, own.filter((t) => t.__prop === p)] as const,
      ),
      ...others.flatMap((f) =>
        TABLE_PROPS.map((p) => [p, f[p] ?? []] as const),
      ),
    ];
    for (const [prop, list] of lists)
      for (const t of list as Obj[])
        if (!t._copy && !out.has(key(prop, t))) out.set(key(prop, t), t);
    return out;
  };
  /** The table a `statblock` entry names, if it names one. */
  const shown = (o: Obj): Obj | undefined => {
    if (o.type !== 'statblock') return undefined;
    const ref = embedFromEntry(o as EntryObject);
    if (ref.tag !== 'table' && ref.tag !== 'tableGroup') return undefined;
    index ??= readAll();
    return index.get(key(ref.tag, ref)) ?? index.get(key('tableGroup', ref));
  };
  /** The tables being shown, so one that shows itself ends. */
  const open = new Set<Obj>();
  const walk = (n: unknown): unknown => {
    if (Array.isArray(n)) {
      const out = n.map(walk);
      return out.some((v, i) => v !== n[i]) ? out : n;
    }
    if (!isObj(n)) return n;
    const table = shown(n);
    if (table) {
      if (open.has(table)) return n;
      open.add(table);
      const out = walk(recordEntry(table, n.displayName));
      open.delete(table);
      return out;
    }
    let out: Obj | undefined;
    for (const [k, v] of Object.entries(n)) {
      const w = walk(v);
      if (w !== v) (out ??= { ...n })[k] = w;
    }
    return out ?? n;
  };
  return walk(brew) as T;
}
