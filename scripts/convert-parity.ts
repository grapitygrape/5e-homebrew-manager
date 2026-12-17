/**
 * convert-parity.ts — compare the TypeScript converter with the Python toolkit's output.
 *
 *   node --experimental-strip-types scripts/convert-parity.ts <book.json> <python-output.json>
 *        [--words words.json] [--write out.json] [--brew brew.json] [--only <type>[,<type>…]]
 *
 * <book.json> is a tools/conversion book config, checked first (convert/config-check.ts; its errors stop the
 * run); its inputs (markdown, meta, outline, pdfText) are read from disk, and the names to link from
 * tools/conversion/refnames.json (or $REFNAMES). <python-output.json>
 * holds the Python toolkit's entities by type ({"monster": [...], "spell": [...]}): a brew, or the dump of a
 * partial run. --words is the PDF's words by page ({"12": [{text, x0, x1, y0, y1, size, font}]}), for the
 * ability scores and the roll tables read from the page; --pagesizes is each page's size ({"12": {width, height}},
 * convert:pdf's pdfjs-pages.json), for where the roll tables' columns meet (without it, 612 pt). --pytables is the toolkit's tables read from the same
 * PDF ({"dn": pdfgeom.dn_tables(…, titled=True), "roll": pdfgeom.roll_tables(…)}); with it `--only table`
 * compares the TS reader's tables with them, cell by cell. --pdftext and --bookmarks replace the config's PDF text (pages split by form feeds) and
 * outline, to check what the app's PDF reader gives. --brew writes the TS run's finished homebrew file
 * (assembleBrew), for a schema check. Prints each entity that differs, field by field, and the agreement per type.
 * --only takes monster, monsterFluff, spell, item, magicvariant, background, backgroundFluff, table,
 * book (or adventure), comma separated; a type the TS converter doesn't produce yet is listed as
 * "not ported". `npm run convert:pdf` writes the words, bookmarks and text from the PDF through the
 * app's own reader (5e-markdown's openPdf on pdf.js).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PARITY_TYPES,
  bookmarksFromOutline,
  compareType,
  assembleBrew,
  checkBookConfig,
  headRecords,
  convertBook,
  parseOnly,
  paritySummary,
  pdfTableRecords,
  pythonRecords,
  tableCells,
  type ConvertInput,
  type OutlineEntry,
  type ParityType,
  type RefNames,
} from '../src/lib/engine/convert/index.ts';
import type { PageSize, PdfWord } from '../src/lib/engine/markdown/index.ts';

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const wordsPath = opt('--words');
const pageSizesPath = opt('--pagesizes');
const writePath = opt('--write');
const brewPath = opt('--brew');
const only = opt('--only');
const pdfTextPath = opt('--pdftext');
const bookmarksPath = opt('--bookmarks');
const pyTablesPath = opt('--pytables');
const [cfgPath, pyPath] = args;
if (!cfgPath || !pyPath) {
  console.error(
    'usage: convert-parity.ts <book.json> <python-output.json> [--words words.json] [--pagesizes pages.json] [--pdftext text.txt] [--bookmarks outline.json] [--pytables tables.json] [--write out.json] [--brew brew.json] [--only <type>[,<type>…]]',
  );
  process.exit(2);
}
let types: ParityType[] = [...PARITY_TYPES];
if (only) {
  try {
    types = parseOnly(only);
  } catch (e) {
    console.error((e as Error).message);
    process.exit(2);
  }
}
/** Book configs allow // comments (outside strings). */
const stripComments = (t: string) =>
  t.replace(
    /("(?:[^"\\]|\\.)*")|\/\/[^\n]*/g,
    (_m, str: string | undefined) => str ?? '',
  );
const cfg = JSON.parse(stripComments(readFileSync(cfgPath, 'utf8')));
// The config check (bookconfig.py's): a bad config prints what is wrong and stops.
{
  const { errors, warnings } = checkBookConfig(cfg);
  for (const w of warnings)
    console.error(`config warning: ${w.field}: ${w.text}`);
  for (const e of errors) console.error(`config error: ${e.field}: ${e.text}`);
  if (errors.length) process.exit(2);
}
const base = dirname(resolve(cfgPath));
const at = (p?: string) =>
  p ? (isAbsolute(p) ? p : join(base, p)) : undefined;
const read = (p?: string) => (p ? readFileSync(at(p)!, 'utf8') : undefined);
// fileURLToPath, not URL.pathname: on Windows the pathname keeps a leading slash before the drive
const refsPath =
  process.env.REFNAMES ??
  fileURLToPath(new URL('../tools/conversion/refnames.json', import.meta.url));

// --pdftext and --bookmarks stand in for the config's PDF text and outline.
const outline: OutlineEntry[] = bookmarksPath
  ? JSON.parse(readFileSync(bookmarksPath, 'utf8'))
  : cfg.inputs.outline
    ? JSON.parse(read(cfg.inputs.outline)!)
    : [];
const words = wordsPath
  ? (JSON.parse(readFileSync(wordsPath, 'utf8')) as Record<string, PdfWord[]>)
  : undefined;
const pageSizes = pageSizesPath
  ? (JSON.parse(readFileSync(pageSizesPath, 'utf8')) as Record<
      string,
      PageSize
    >)
  : undefined;
const input: ConvertInput = {
  markdown: read(cfg.inputs.markdown)!,
  meta: cfg.inputs.meta
    ? JSON.parse(read(cfg.inputs.meta)!).table_of_contents
    : undefined,
  bookmarks: bookmarksFromOutline(outline),
  pdfText: pdfTextPath
    ? readFileSync(pdfTextPath, 'utf8')
    : read(cfg.inputs.pdfText),
  pageWords: words ? (p) => words[String(p)] : undefined,
  pageSizes: pageSizes ? (p) => pageSizes[String(p)] : undefined,
  refs: JSON.parse(readFileSync(refsPath, 'utf8')) as RefNames,
  source: cfg.book.source,
  edition: cfg.book.edition === 'one' ? 'one' : 'classic',
  pageOffset: cfg.pageOffset ?? 0,
  sections: {
    spells: cfg.sections?.spells ?? undefined,
    items: cfg.sections?.items ?? undefined,
    backgrounds: cfg.sections?.backgrounds ?? undefined,
    bookEnd: cfg.sections?.bookEnd,
    frontMatter: cfg.sections?.frontMatter ?? undefined,
    tableOfContents: cfg.sections?.tableOfContents ?? undefined,
    chapterLevel: cfg.sections?.chapterLevel ?? undefined,
    indexDepth: cfg.sections?.indexDepth ?? undefined,
  },
  fixes: cfg.cleanup?.fixes,
  // The site's base items, from the config's site data folder.
  baseItems: cfg.inputs.data
    ? JSON.parse(read(join(cfg.inputs.data, 'items-base.json'))!).baseitem
    : undefined,
  // The site's items (items.json), for the creatures' gear.
  siteItems: cfg.inputs.data
    ? JSON.parse(read(join(cfg.inputs.data, 'items.json'))!).item
    : undefined,
  gear: cfg.gear ?? undefined,
  // The creatures boxes may copy: the config's `bases` bestiaries (default bestiary/bestiary-mm.json), in order.
  baseCreatures: cfg.inputs.data
    ? (
        (cfg.bases as string[] | null | undefined) ?? [
          'bestiary/bestiary-mm.json',
        ]
      ).flatMap(
        (b) => JSON.parse(read(join(cfg.inputs.data, b))!).monster ?? [],
      )
    : undefined,
  modifications: {
    section: cfg.modifications?.section,
    boxes: cfg.modifications?.boxes,
    namedNpcs: cfg.modifications?.namedNpcs,
  },
  variantSets: cfg.variantSets ?? undefined,
  // The pages the words file covers, for the tables read from them.
  pdfPageCount: words
    ? Math.max(0, ...Object.keys(words).map(Number))
    : undefined,
  rollTables: cfg.rollTables?.enabled ?? undefined,
};
const ts = convertBook(input);
const pyTables = pyTablesPath
  ? (JSON.parse(readFileSync(pyTablesPath, 'utf8')) as {
      dn?: unknown[];
      roll?: unknown[];
    })
  : undefined;
const pyRaw = JSON.parse(readFileSync(pyPath, 'utf8')) as unknown;
// A stage dump of one type (`--dump`'s stage-creatures.json) is a bare array: it holds the --only type.
if (Array.isArray(pyRaw) && types.length !== 1) {
  console.error(
    'the Python output is one list of records: name its type with --only',
  );
  process.exit(2);
}
const py = (Array.isArray(pyRaw) ? { [types[0]]: pyRaw } : pyRaw) as Record<
  string,
  unknown
>;
// The finished file's head (`_meta` and the index record). Without a `published` in the config the
// toolkit uses the day of its run; the Python output's date stands in for it, so only the config is compared.
const pyHead = (py.adventure ?? py.book) as
  Record<string, unknown>[] | undefined;
const brewParts = assembleBrew(ts, cfg.book, {
  now: 0,
  today: String(
    pyHead?.[0]?.published ?? new Date().toISOString().slice(0, 10),
  ),
});
if (brewPath) {
  const { brew } = assembleBrew(ts, cfg.book, {
    now: Math.floor(Date.now() / 1000),
    today: new Date().toISOString().slice(0, 10),
  });
  writeFileSync(brewPath, JSON.stringify(brew, null, '\t'));
}
/** The TS converter's records of a type; undefined while the type isn't ported. */
const tsRecords = (t: ParityType) => {
  if (t === 'head') return headRecords(brewParts.brew);
  if (t === 'table' && pyTables)
    return pdfTableRecords({ dn: ts.dnTables, roll: ts.rollTables });
  const v = (ts as unknown as Record<string, unknown>)[t];
  return Array.isArray(v) ? (v as Record<string, unknown>[]) : undefined;
};
if (writePath)
  writeFileSync(
    writePath,
    JSON.stringify(
      {
        ...Object.fromEntries(
          PARITY_TYPES.filter(tsRecords).map((t) => [t, tsRecords(t)]),
        ),
        warnings: ts.warnings,
        needs: ts.report.needs,
        sections: Object.fromEntries(ts.report.sections),
      },
      null,
      1,
    ),
  );

const summary: string[] = [];
for (const type of types) {
  const pyRecs =
    type === 'table' && pyTables
      ? pdfTableRecords(pyTables)
      : pythonRecords(py, type);
  const r = compareType(type, pyRecs, tsRecords(type));
  for (const k of r.missing) console.log(`${type} ${k}: missing in TS`);
  for (const d of r.differ)
    console.log(`${type} ${d.key}:\n    ${d.paths.join('\n    ')}`);
  for (const k of r.tsOnly) console.log(`${type} ${k}: only in TS`);
  summary.push(paritySummary(r));
  if (type === 'table' && pyTables) {
    const [same, all] = tableCells(pyRecs!, tsRecords('table')!);
    summary.push(`table cells: ${same} of ${all} the same`);
  }
}
if (!only) {
  // Arrays in the Python output that no type here covers.
  const covered = new Set<string>([
    ...PARITY_TYPES,
    'bookData',
    'adventureData',
    'book',
    'adventure',
  ]);
  for (const [k, v] of Object.entries(py))
    if (Array.isArray(v) && !covered.has(k))
      summary.push(`not compared: ${k} (${v.length})`);
}
console.log(`\n${summary.join('\n')}\nTS needs: ${ts.report.needs.length}`);
