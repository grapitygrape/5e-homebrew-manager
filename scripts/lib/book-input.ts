/**
 * book-input.ts — a book config (tools/conversion's book.json) read into the
 * converter's input, for the scripts that run the converter on a real book
 * (convert-parity.ts, convert-check.ts).
 *
 * The config is checked first; its errors stop the run (exit 2). Its inputs
 * (markdown, meta, outline, pdfText, the site data) are read from disk,
 * relative to the config's folder; the names to link from
 * tools/conversion/refnames.json (make_refnames.py writes it), or $REFNAMES.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bookmarksFromOutline,
  checkBookConfig,
  type ConvertInput,
  type OutlineEntry,
  type RefNames,
} from '../../src/lib/engine/convert/index.ts';
import type { PageSize, PdfWord } from '../../src/lib/engine/markdown/index.ts';

/** Files that stand in for the config's own, or add to it. */
export interface BookInputFiles {
  /** The PDF's text, pages split by form feeds (instead of the config's). */
  pdfText?: string;
  /** outline.json lines (instead of the config's). */
  bookmarks?: string;
  /** The PDF's words by page ({"12": [{text, x0, …}]}), for ability scores and roll tables. */
  words?: string;
  /** Each page's size ({"12": {width, height}}). */
  pageSizes?: string;
}

/** Book configs allow // comments (outside strings). */
const stripComments = (t: string) =>
  t.replace(
    /("(?:[^"\\]|\\.)*")|\/\/[^\n]*/g,
    (_m, str: string | undefined) => str ?? '',
  );

/** The config at `cfgPath` (checked) and the converter's input from it. */
export function readBookInput(
  cfgPath: string,
  files: BookInputFiles = {},
): { cfg: Record<string, any>; input: ConvertInput } {
  const cfg = JSON.parse(stripComments(readFileSync(cfgPath, 'utf8')));
  // The config check (bookconfig.py's): a bad config prints what is wrong and stops.
  const { errors, warnings } = checkBookConfig(cfg);
  for (const w of warnings)
    console.error(`config warning: ${w.field}: ${w.text}`);
  for (const e of errors) console.error(`config error: ${e.field}: ${e.text}`);
  if (errors.length) process.exit(2);

  const base = dirname(resolve(cfgPath));
  const at = (p?: string) =>
    p ? (isAbsolute(p) ? p : join(base, p)) : undefined;
  const read = (p?: string) => (p ? readFileSync(at(p)!, 'utf8') : undefined);
  // fileURLToPath, not URL.pathname: on Windows the pathname keeps a leading slash before the drive
  const refsPath =
    process.env.REFNAMES ??
    fileURLToPath(
      new URL('../../tools/conversion/refnames.json', import.meta.url),
    );
  if (!existsSync(refsPath)) {
    console.error(
      `no ${refsPath}: run tools/conversion/make_refnames.py on the site data, or set REFNAMES`,
    );
    process.exit(2);
  }

  const outline: OutlineEntry[] = files.bookmarks
    ? JSON.parse(readFileSync(files.bookmarks, 'utf8'))
    : cfg.inputs.outline
      ? JSON.parse(read(cfg.inputs.outline)!)
      : [];
  const words = files.words
    ? (JSON.parse(readFileSync(files.words, 'utf8')) as Record<
        string,
        PdfWord[]
      >)
    : undefined;
  const pageSizes = files.pageSizes
    ? (JSON.parse(readFileSync(files.pageSizes, 'utf8')) as Record<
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
    pdfText: files.pdfText
      ? readFileSync(files.pdfText, 'utf8')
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
  return { cfg, input };
}
