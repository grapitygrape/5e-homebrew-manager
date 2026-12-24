/**
 * engine/table-brew.ts — a table list as a homebrew file with one
 * `table`, so the site rolls it and shows hovers for what's on it.
 * docs/LISTS-PLAN.md, T3. Pure. An entry that didn't resolve, or whose name
 * would break a tag, is plain text.
 */
import type { ShopRow } from './item-list.ts';
import { isTextRow, type ShopFile } from './shop-list.ts';
import { assignRanges, defaultFormula, type Range } from './table-range.ts';

/**
 * True when a name and source are safe inside a `{@item …}` tag. The tag
 * grammar is braces and pipes, so a name carrying them would corrupt the
 * entry around it; an untagged row is better than a broken table.
 */
const isTaggable = (name: string, source: string): boolean =>
  !!name && !!source && !/[{}|@]/.test(name) && !/[{}|@]/.test(source);

export interface TableBrewOptions {
  /** Brew source code; the schema wants 6+ characters and no official clash. */
  source?: string;
  author?: string;
  /** Rules edition, which the brew schema requires; 2024 content is `one`. */
  edition?: 'classic' | 'one';
  /** Epoch seconds, injected so the output is stable. */
  now?: number;
}

export interface TableBrewDoc {
  _meta: {
    sources: Array<Record<string, unknown>>;
    dateAdded: number;
    dateLastModified: number;
    edition: 'classic' | 'one';
  };
  table: Array<{
    name: string;
    source: string;
    colLabels: string[];
    colStyles: string[];
    rows: string[][];
  }>;
}

const DEFAULT_SOURCE = 'HBMTables';
const TAGS: Record<ShopRow['kind'], string> = { item: 'item', spell: 'spell', creature: 'creature' };

const rollText = ([lo, hi]: Range) => (lo === hi ? String(lo) : `${lo}–${hi}`);

/**
 * The brew for `list`. `rows` are its hashed entries resolved against the
 * catalog, in order, as `openShop` returns them.
 */
export function buildTableBrew(list: ShopFile, rows: ShopRow[], opts: TableBrewOptions = {}): TableBrewDoc {
  const source = opts.source?.trim() || DEFAULT_SOURCE;
  const ranges = assignRanges(list.items.map((e) => ({ weight: e.weight, range: e.range })));
  const formula = typeof list.formula === 'string' && list.formula.trim() ? list.formula.trim() : defaultFormula(ranges);
  let next = 0;
  const cells = list.items.map((entry, i) => {
    if (isTextRow(entry)) return [rollText(ranges[i]), entry.text];
    const row = rows[next++];
    const name = row?.name ?? entry.name ?? entry.h;
    const tagged = row?.found && isTaggable(row.name, row.source);
    return [rollText(ranges[i]), tagged ? `{@${TAGS[row.kind]} ${row.name}|${row.source}}` : name];
  });
  const now = opts.now ?? 0;
  const meta: Record<string, unknown> = { json: source, abbreviation: source, full: list.name, version: '1.0.0' };
  if (opts.author) meta.authors = [opts.author];
  return {
    _meta: { sources: [meta], dateAdded: now, dateLastModified: now, edition: opts.edition ?? 'one' },
    table: [
      {
        name: list.name,
        source,
        // A die label like `d8`; any other formula is shown as written.
        colLabels: [formula.replace(/^1d/i, 'd'), 'Result'],
        colStyles: ['col-2 text-center', 'col-10'],
        rows: cells,
      },
    ],
  };
}
