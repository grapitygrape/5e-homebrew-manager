/**
 * engine/shop-list.ts — the list file: a 5etools sublist with a snapshot of
 * each entry, kept in `{data folder}/content/lists/`.
 *
 * INTENT
 *   The site's "Load list" opens these files and its "Export list" files import
 *   as lists, so the shape stays the site's: `{ fileType, name, items: [{h, c}],
 *   sources }`. Each entry may also carry `name`, `source` and `value` (copper)
 *   as the site showed them when it was added. The site ignores those; the
 *   manager falls back to them for entries its catalog can't resolve, such as
 *   specific magic variants the site generates at load time.
 *
 *   A list has a `kind` (docs/LISTS-PLAN.md, "List file"). Files from before
 *   kinds have none and read as `items`:
 *   - items: a shop. Items, and spells (`page: "spells.html"`, a `level`, and
 *     `as`: "scroll", the default, or "spell" for a spellcasting service).
 *     `cost` (gp) is the DM's price, over the item's own value.
 *   - spells: spells only, each with `page: "spells.html"` and a `level`.
 *   - creatures: `page: "bestiary.html"`, a `cr` snapshot, and the site's
 *     `customHashId` for a scaled creature.
 *   - table: any of those (no shop choices) plus `weight` or `range`, and text
 *     rows `{ text }` with no hash. `c` is ignored. The file may have a
 *     `formula`.
 *   The site's own spells and bestiary lists carry no `page`, so in those kinds
 *   a missing page means the kind's page.
 *
 * REUSE NOTES
 *   - Pure: no fs. `services/shop-service.ts` reads and writes the files.
 *   - The Rust side (`crates/hm-core/src/shops.rs`) adds entries from the site
 *     browser with the same merge rule as `addShopEntries`: same page, hash
 *     and custom hash id adds to the count.
 */
import { BESTIARY_PAGE, SPELLS_PAGE } from './item-list.ts';
import type {
  EntryChoices,
  EntrySnapshot,
  ShopListEntry,
} from './item-list.ts';

export const SHOP_FILE_TYPE = 'items-sublist';

export type ListKind = 'items' | 'spells' | 'creatures' | 'table';

export const LIST_KINDS: readonly ListKind[] = ['items', 'spells', 'creatures', 'table'];

/** The site's sublist type for each kind; a table is ours, as the site has no such list. */
const FILE_TYPES: Record<ListKind, string> = {
  items: SHOP_FILE_TYPE,
  spells: 'spells-sublist',
  creatures: 'bestiary-sublist',
  table: 'hbm-table',
};

export const fileTypeFor = (kind: ListKind): string => FILE_TYPES[kind];

const isListKind = (v: unknown): v is ListKind => LIST_KINDS.includes(v as ListKind);

const kindForFileType = (fileType: unknown): ListKind | undefined =>
  LIST_KINDS.find((k) => FILE_TYPES[k] === fileType);

/** A file's kind: its own `kind`, else the one its `fileType` names, else items. */
export function kindOf(file: { kind?: unknown; fileType?: unknown }): ListKind {
  if (isListKind(file.kind)) return file.kind;
  return kindForFileType(file.fileType) ?? 'items';
}

/** The pages each kind holds; '' is an item. The first is what a missing page means. */
const KIND_PAGES: Record<ListKind, readonly string[]> = {
  items: ['', SPELLS_PAGE],
  spells: [SPELLS_PAGE],
  creatures: [BESTIARY_PAGE],
  table: ['', SPELLS_PAGE, BESTIARY_PAGE],
};

const KNOWN_PAGES: readonly string[] = [SPELLS_PAGE, BESTIARY_PAGE];

/**
 * One entry with a hash. `h` and `c` are the site's; the snapshot is what the
 * site showed; the choices are the DM's.
 */
export interface ShopEntry extends ShopListEntry, EntrySnapshot, EntryChoices {
  /** The site's id for a customised entity (scaled creatures and the like). */
  customHashId?: string;
  /** Tables: how many shares of the roll this row gets. Absent means 1. */
  weight?: number;
  /** Tables: the rolls that land here, low and high, both included. */
  range?: [number, number];
}

/** A table row that is only text, with no hash. */
export interface TableTextRow {
  text: string;
  weight?: number;
  range?: [number, number];
}

export type ListEntry = ShopEntry | TableTextRow;

export const isTextRow = (e: ListEntry): e is TableTextRow =>
  typeof (e as Partial<ShopEntry>).h !== 'string';

/** The entries with a hash: everything but a table's text rows. */
export const hashEntries = (items: ListEntry[]): ShopEntry[] =>
  items.filter((e): e is ShopEntry => !isTextRow(e));

const nonNegative = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;

export interface ShopFile {
  fileType: string;
  kind: ListKind;
  name: string;
  items: ListEntry[];
  sources?: string[];
  [key: string]: unknown;
}

const text = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim() : undefined;

const positiveInt = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 ? v : undefined;

function cleanRange(v: unknown): [number, number] | undefined {
  if (!Array.isArray(v) || v.length !== 2) return undefined;
  const [lo, hi] = v;
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;
  return ok(lo) && ok(hi) && lo <= hi ? [lo, hi] : undefined;
}

/** A table row's weight and range, onto `entry`. */
function addOdds(entry: { weight?: number; range?: [number, number] }, r: Record<string, unknown>) {
  const weight = positiveInt(r.weight);
  if (weight !== undefined) entry.weight = weight;
  const range = cleanRange(r.range);
  if (range) entry.range = range;
}

/**
 * One entry from a file or the site, cleaned for a list of `kind`. Null when
 * it has no hash (except a table's text row) or its page doesn't fit the kind.
 */
export function cleanShopEntry(raw: unknown, kind: ListKind = 'items'): ListEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const h = text(r.h);
  if (!h) {
    const row = kind === 'table' ? text(r.text) : undefined;
    if (!row) return null;
    const out: TableTextRow = { text: row };
    addOdds(out, r);
    return out;
  }
  // An unknown page reads as missing, as it always has for items.
  const page = KNOWN_PAGES.includes(r.page as string) ? (r.page as string) : KIND_PAGES[kind][0];
  if (!KIND_PAGES[kind].includes(page)) return null;

  const count = typeof r.c === 'number' ? r.c : Number(r.c);
  const entry: ShopEntry = {
    h,
    c: Number.isFinite(count) && count >= 1 ? Math.floor(count) : 1,
  };
  const custom = text(r.customHashId ?? r.customhashid);
  if (custom) entry.customHashId = custom;
  const name = text(r.name);
  if (name) entry.name = name;
  const source = text(r.source);
  if (source) entry.source = source;
  const value = nonNegative(r.value);
  if (value !== undefined) entry.value = value;
  if (kind === 'items') {
    const cost = nonNegative(r.cost);
    if (cost !== undefined) entry.cost = cost;
  }
  if (page) entry.page = page;
  if (page === SPELLS_PAGE) {
    const level = r.level;
    if (typeof level === 'number' && Number.isInteger(level) && level >= 0 && level <= 9)
      entry.level = level;
    if (kind === 'items' && (r.as === 'scroll' || r.as === 'spell')) entry.as = r.as;
  }
  if (page === BESTIARY_PAGE) {
    const cr = typeof r.cr === 'number' && Number.isFinite(r.cr) ? String(r.cr) : text(r.cr);
    if (cr) entry.cr = cr;
  }
  if (kind === 'table') addOdds(entry, r);
  return entry;
}

const entryKey = (e: ShopEntry): string =>
  [e.page ?? '', e.h, e.customHashId ?? ''].join('\u0000');

export const isSpellEntry = (e: ListEntry): boolean =>
  !isTextRow(e) && e.page === SPELLS_PAGE;

/**
 * The sources the entries come from, for the site's Load list. Only snapshot
 * sources: a hash has lost the source's case, which brew codes depend on.
 */
export function shopSources(items: ListEntry[]): string[] {
  return [
    ...new Set(items.flatMap((e) => (!isTextRow(e) && e.source ? [e.source] : []))),
  ];
}

/**
 * Read a list file leniently: entries that don't fit its kind are dropped and
 * a missing name falls back to `fallbackName`. Other keys are kept.
 */
export function parseShopFile(json: unknown, fallbackName: string): ShopFile {
  const doc =
    json && typeof json === 'object' ? (json as Record<string, unknown>) : {};
  const kind = kindOf(doc);
  const items = (Array.isArray(doc.items) ? doc.items : [])
    .map((raw) => cleanShopEntry(raw, kind))
    .filter((e): e is ListEntry => !!e);
  return {
    ...doc,
    fileType: fileTypeFor(kind),
    kind,
    name: text(doc.name) ?? fallbackName,
    items,
  };
}

/**
 * A 5etools "Export list" file (items, spells or bestiary), or one of our
 * table files, as a list of the matching kind. Accepts the `{ exportedSublist }`
 * wrapper. Throws with a readable reason when it isn't such a list.
 */
export function normalizeShopListImport(
  json: unknown,
  fallbackName = 'Imported list',
): ShopFile {
  if (!json || typeof json !== 'object') throw new Error('Not a JSON object.');
  let doc = json as Record<string, unknown>;
  if (doc.exportedSublist && typeof doc.exportedSublist === 'object') {
    doc = { ...doc, ...(doc.exportedSublist as Record<string, unknown>) };
    delete doc.exportedSublist;
  }
  if (typeof doc.fileType === 'string') {
    const kind = kindForFileType(doc.fileType);
    if (!kind)
      throw new Error(
        `Wrong list type: expected an items, spells, bestiary or table list, got "${doc.fileType}".`,
      );
    // The site's type says what the list holds, whatever else the file claims.
    doc = { ...doc, kind };
  }
  if (!Array.isArray(doc.items))
    throw new Error('No "items" array — is this a 5etools list export?');
  const shop = parseShopFile(doc, fallbackName);
  if (!shop.items.length)
    throw new Error('The list contains no entries it can use.');
  return shop;
}

/**
 * Add entries to a list. An entry already there (same page, hash and custom
 * hash id) adds its count to the existing one and refreshes the snapshot. A
 * text row is always added: two rows with the same text are still two rows.
 */
export function addShopEntries(shop: ShopFile, entries: ListEntry[]): ShopFile {
  const items = shop.items.map((e) => ({ ...e }));
  const byKey = new Map(
    items.flatMap((e) => (isTextRow(e) ? [] : [[entryKey(e), e] as const])),
  );
  for (const entry of entries) {
    if (isTextRow(entry)) {
      items.push({ ...entry });
      continue;
    }
    const have = byKey.get(entryKey(entry));
    if (have) {
      Object.assign(have, { ...entry, c: have.c + entry.c });
    } else {
      const copy = { ...entry };
      items.push(copy);
      byKey.set(entryKey(copy), copy);
    }
  }
  return { ...shop, items, sources: shopSources(items) };
}

/** A new, empty list. */
export const emptyShop = (name: string, kind: ListKind = 'items'): ShopFile => ({
  fileType: fileTypeFor(kind),
  kind,
  name: name.trim(),
  items: [],
  sources: [],
});

/**
 * A file name for a shop: `Trollskull Alley Goods` → `trollskull-alley-goods.json`,
 * with `-2`, `-3`… when the name is taken (compared without case).
 */
export function shopFileName(name: string, taken: string[] = []): string {
  const slug =
    name
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'shop';
  const used = new Set(taken.map((t) => t.toLowerCase()));
  let file = `${slug}.json`;
  for (let n = 2; used.has(file); n++) file = `${slug}-${n}.json`;
  return file;
}

/** True for a bare `*.json` file name, so a request can't reach outside the folder. */
export const isShopFileName = (file: string): boolean =>
  /^[^\\/:*?"<>|]+\.json$/i.test(file) && !file.startsWith('.');

/** The file text, with the kind and its file type written out. */
export function stringifyShopFile(shop: ShopFile): string {
  const kind = kindOf(shop);
  const out = { ...shop, fileType: fileTypeFor(kind), kind, sources: shopSources(shop.items) };
  return JSON.stringify(out, null, 2) + '\n';
}

/**
 * The list as a file the site's Load list opens on the kind's page. An items
 * list leaves its spells out, as that list is the items page's. A table has no
 * site list, so it throws.
 */
export function siteListExport(shop: ShopFile): string {
  const kind = kindOf(shop);
  if (kind === 'table')
    throw new Error("The site has no table lists, so a table list can't be exported for it.");
  const items = kind === 'items' ? shop.items.filter((e) => !isTextRow(e) && !e.page) : shop.items;
  return stringifyShopFile({ ...shop, items });
}
