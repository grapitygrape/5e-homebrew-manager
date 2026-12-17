/**
 * convert/parity.ts — compare the TypeScript converter's records with the
 * Python toolkit's, one entity type at a time.
 *
 * scripts/convert-parity.ts runs both on a test book and prints what this
 * module finds. A type the TS converter doesn't produce yet is reported as
 * "not ported" (one line), so the baseline shows how much each unit of the
 * port has left; when a unit lands it only adds its array to ConvertResult.
 */

/** The entity types the converters write, in brew order. */
export const PARITY_TYPES = [
  'monster',
  'monsterFluff',
  'spell',
  'item',
  'magicvariant',
  'background',
  'backgroundFluff',
  'table',
  'book',
  'head',
] as const;
export type ParityType = (typeof PARITY_TYPES)[number];

/** Other names `--only` accepts. */
const ALIASES: Record<string, ParityType> = { adventure: 'book', meta: 'head' };

type Json = Record<string, unknown>;

/** `--only` value(s), comma separated, to types. An unknown name throws. */
export function parseOnly(value: string): ParityType[] {
  const out: ParityType[] = [];
  for (const raw of value.split(',')) {
    const v = raw.trim();
    if (!v) continue;
    const t =
      ALIASES[v] ?? (PARITY_TYPES as readonly string[]).find((x) => x === v);
    if (!t)
      throw new Error(
        `unknown type "${v}"; known: ${[...PARITY_TYPES, ...Object.keys(ALIASES)].join(', ')}`,
      );
    if (!out.includes(t as ParityType)) out.push(t as ParityType);
  }
  return out;
}

/**
 * The Python output's records of a type. A brew holds book or adventure text
 * as `bookData`/`adventureData` (one record whose `data` is the sections); a
 * stage dump of the book stage, given as `{"book": [...]}`, holds the sections. A brew leaves out
 * an empty array, so a type with no records gives [] when the file is a brew
 * (it has `_meta`), undefined otherwise (a dump that stopped earlier).
 */
export function pythonRecords(py: Json, type: ParityType): Json[] | undefined {
  if (type === 'head') return py._meta ? headRecords(py) : undefined;
  if (type === 'book') {
    const holder = (py.bookData ?? py.adventureData) as Json[] | undefined;
    // In a brew, `book`/`adventure` is the index record (its contents), not the text.
    const data = holder?.[0]?.data ?? (py._meta ? undefined : py.book);
    if (Array.isArray(data)) return data as Json[];
    return py._meta ? [] : undefined;
  }
  const v = py[type];
  if (Array.isArray(v)) return v as Json[];
  return py._meta ? [] : undefined;
}

/**
 * A brew's `head` records: its `_meta` (named "_meta", without the two dates,
 * which are the time of the run) and the book's or adventure's index record.
 */
export function headRecords(brew: Json): Json[] {
  const meta = { ...(brew._meta as Json) };
  delete meta.dateAdded;
  delete meta.dateLastModified;
  const head = (brew.adventure ?? brew.book ?? []) as Json[];
  return [{ name: '_meta', ...meta }, ...head];
}

/** How records of a type are paired; the default is the name. */
export const PARITY_KEYS: Partial<
  Record<ParityType, (e: Json, i: number) => string>
> = {};

const keyOf = (type: ParityType, e: Json, i: number) =>
  PARITY_KEYS[type]?.(e, i) ?? (typeof e.name === 'string' ? e.name : `#${i}`);

/** JSON with object keys sorted, so key order never counts as a difference. */
export const sortKeys = (x: unknown): string =>
  JSON.stringify(x, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort())
      : v,
  );

/** The paths where two JSON values differ, each with both values (Python first). */
export function diffJson(a: unknown, b: unknown, path = ''): string[] {
  if (sortKeys(a) === sortKeys(b)) return [];
  if (
    a &&
    b &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    Array.isArray(a) === Array.isArray(b)
  ) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].flatMap((k) =>
      diffJson((a as Json)[k], (b as Json)[k], `${path}.${k}`),
    );
  }
  return [
    `${path}: python ${JSON.stringify(a)?.slice(0, 300)}\n      ts     ${JSON.stringify(b)?.slice(0, 300)}`,
  ];
}

export interface TypeParity {
  type: ParityType;
  /** not-ported: the TS converter has no array for this type yet. */
  status: 'compared' | 'not-ported';
  /** Records identical in both. */
  same: number;
  /** Records in the Python output (undefined: the output doesn't cover this type). */
  python?: number;
  /** Python records with no TS record of the same key. */
  missing: string[];
  /** TS records with no Python record of the same key. */
  tsOnly: string[];
  /** Paired records that differ: key and the differing paths. */
  differ: { key: string; paths: string[] }[];
}

/** Pair a type's records by key, in order (two records of one name pair up first with first), and compare them. */
export function compareType(
  type: ParityType,
  py: Json[] | undefined,
  ts: Json[] | undefined,
): TypeParity {
  const r: TypeParity = {
    type,
    status: ts ? 'compared' : 'not-ported',
    same: 0,
    python: py?.length,
    missing: [],
    tsOnly: [],
    differ: [],
  };
  if (!ts) return r;
  const pool = ts.map((e, i) => ({ key: keyOf(type, e, i), e }));
  (py ?? []).forEach((p, i) => {
    const key = keyOf(type, p, i);
    const k = pool.findIndex((t) => t.key === key);
    if (k < 0) return void r.missing.push(key);
    const [t] = pool.splice(k, 1);
    const paths = diffJson(p, t.e);
    if (paths.length) r.differ.push({ key, paths });
    else r.same++;
  });
  r.tsOnly = pool.map((t) => t.key);
  return r;
}

/** One line for the summary: "monster: 27 of 27 identical", "item: not ported (12 in Python)". */
export function paritySummary(r: TypeParity): string {
  if (r.status === 'not-ported')
    return `${r.type}: not ported (${r.python ?? '?'} in Python)`;
  if (r.python == null)
    return `${r.type}: ${r.tsOnly.length} in TS, none in this Python output`;
  const more = [
    r.differ.length && `${r.differ.length} differ`,
    r.missing.length && `${r.missing.length} missing in TS`,
    r.tsOnly.length && `${r.tsOnly.length} only in TS`,
  ].filter(Boolean);
  return `${r.type}: ${r.same} of ${r.python} identical${more.length ? `, ${more.join(', ')}` : ''}`;
}

/**
 * Tables read from the PDF as `table` records, so the TS reader
 * (roll-tables.ts) and the toolkit's (pdfgeom.dn_tables and roll_tables,
 * dumped as {"dn": [...], "roll": [...]}) compare cell by cell. Each is
 * named "dN|roll p<page> <head> (d<die>)"; where the title sits on the page
 * and how the toolkit read a row (OCR) are left out.
 */
export function pdfTableRecords(t: {
  dn?: unknown[];
  roll?: unknown[];
}): Json[] {
  const die = (d: unknown) => Number(String(d).replace(/^d/, ''));
  const dn = ((t.dn ?? []) as Json[]).map((x) => ({
    name: `dN p${x.page} ${String(x.head).replaceAll('’', "'")} (d${die(x.die)})`,
    rows: (x.rows as unknown[][]).map((r) => [...r]),
  }));
  const roll = ((t.roll ?? []) as Json[]).map((x) => ({
    name: `roll p${x.page} ${x.head} (d${die(x.die)})`,
    zero: !!x.zero,
    gaps: x.gaps ?? [],
    untitled: !!x.untitled,
    rows: (x.rows as Json[]).map((r) => [r.lo, r.hi, r.name, r.text]),
  }));
  return [...dn, ...roll];
}

/** Cells of the paired `table` records (pdfTableRecords) that are the same, and how many the Python ones have. */
export function tableCells(
  py: Json[],
  ts: Json[],
): [same: number, all: number] {
  let same = 0;
  let all = 0;
  const pool = [...ts];
  for (const p of py) {
    const k = pool.findIndex((t) => t.name === p.name);
    const t = k >= 0 ? pool.splice(k, 1)[0] : undefined;
    const pr = p.rows as unknown[][];
    const tr = (t?.rows ?? []) as unknown[][];
    pr.forEach((row, i) =>
      row.forEach((c, j) => {
        all++;
        if (JSON.stringify(c) === JSON.stringify(tr[i]?.[j])) same++;
      }),
    );
  }
  return [same, all];
}
