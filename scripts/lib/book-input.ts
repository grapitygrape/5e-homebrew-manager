/**
 * book-input.ts — a book config (convert:draft's book.json) read into the
 * converter's input, for the scripts that run the converter on a real book
 * (convert-check.ts).
 *
 * The config is checked first: its errors are thrown, its warnings returned. Its inputs
 * (markdown, meta, outline, pdfText, the site data) are read from disk,
 * relative to the config's folder; the names to link from that site data
 * folder, as Build New Source reads them. With no `inputs.data`, or `srd`
 * set, the bundled SRD data (convert/srd-data.json) stands in for the site's.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  bookmarksFromOutline,
  checkBookConfig,
  type ConvertInput,
  type OutlineEntry,
  type SrdData,
} from '../../src/lib/engine/convert/index.ts';
import { refNamesFromSite } from '../../src/lib/engine/convert/refs.ts';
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
  /** Leave the site data out: the bundled SRD data stands in, as for a creator with no site. */
  srd?: boolean;
}

const srdData = (): SrdData =>
  JSON.parse(
    readFileSync(
      fileURLToPath(
        new URL('../../src/lib/engine/convert/srd-data.json', import.meta.url),
      ),
      'utf8',
    ),
  ) as SrdData;

/** Book configs allow // comments (outside strings). */
const stripComments = (t: string) =>
  t.replace(
    /("(?:[^"\\]|\\.)*")|\/\/[^\n]*/g,
    (_m, str: string | undefined) => str ?? '',
  );

/** The config at `cfgPath` (checked) and the converter's input from it. */
export async function readBookInput(
  cfgPath: string,
  files: BookInputFiles = {},
): Promise<{
  cfg: Record<string, any>;
  input: ConvertInput;
  srd: boolean;
  warnings: string[];
}> {
  const cfg = JSON.parse(stripComments(readFileSync(cfgPath, 'utf8')));
  const { errors, warnings } = checkBookConfig(cfg);
  if (errors.length)
    throw new Error(
      errors.map((e) => `config error: ${e.field}: ${e.text}`).join('\n'),
    );

  const base = dirname(resolve(cfgPath));
  const at = (p?: string) =>
    p ? (isAbsolute(p) ? p : join(base, p)) : undefined;
  const read = (p?: string) => (p ? readFileSync(at(p)!, 'utf8') : undefined);
  const data = files.srd ? null : (cfg.inputs.data as string | null);
  const srd = data ? null : srdData();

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
    refs: data
      ? await refNamesFromSite(async (p) => {
          const f = join(at(data)!, p);
          return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
        })
      : srd!.refs,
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
    baseItems: data
      ? JSON.parse(read(join(data, 'items-base.json'))!).baseitem
      : srd!.baseItems,
    // The site's items (items.json), for the creatures' gear.
    siteItems: data
      ? JSON.parse(read(join(data, 'items.json'))!).item
      : srd!.siteItems,
    gear: cfg.gear ?? undefined,
    // The creatures boxes may copy: the config's `bases` bestiaries (default bestiary/bestiary-mm.json), in order.
    baseCreatures: data
      ? (
          (cfg.bases as string[] | null | undefined) ?? [
            'bestiary/bestiary-mm.json',
          ]
        ).flatMap((b) => JSON.parse(read(join(data, b))!).monster ?? [])
      : srd!.baseCreatures,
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
  return {
    cfg,
    input,
    srd: !!srd,
    warnings: warnings.map((w) => `config warning: ${w.field}: ${w.text}`),
  };
}
