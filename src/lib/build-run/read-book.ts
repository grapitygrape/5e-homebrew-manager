/**
 * lib/build-run/read-book.ts — the converter's pass over the book, with the
 * site's data or, with none set up, the bundled SRD's.
 */
import type { BuildSource } from '#lib/engine/build/index.ts';
import {
  convertBook,
  draftBookConfig,
  loadSrd,
  noSiteNames,
  SRD_NOTE,
  StatblockReader,
  Tagger,
  type ConverterData,
  type ConvertResult,
  type RefNames,
} from '#lib/engine/convert/index.ts';
import { relevelHeadings } from '#lib/engine/markdown/index.ts';
import { errorText, type Obj } from '#lib/util.ts';
import type { BuildIo, PdfFacts } from './io.ts';
import { editionOf } from './run-state.ts';

/**
 * What the converter takes from site data: the site's, or with no site data
 * set up the bundled SRD's (`srd` set). A 2024 book's base creatures come
 * 2024 first, as the first of a name is the one a box copies.
 */
export async function converterData(io: BuildIo, source: BuildSource): Promise<ConverterData> {
  const refs = await io.refs();
  const site = noSiteNames(refs) ? null : await io.siteBases?.();
  const data = site ? { refs, ...site, srd: false } : { ...(await loadSrd()), srd: true };
  const newer = (m: ConverterData['baseCreatures'][number]): boolean => (m as unknown as Obj).source === 'XMM';
  const baseCreatures =
    source.rules === '2024' ? [...data.baseCreatures.filter(newer), ...data.baseCreatures.filter((m) => !newer(m))] : data.baseCreatures;
  return { refs: data.refs, baseItems: data.baseItems, siteItems: data.siteItems, baseCreatures, srd: data.srd };
}

/**
 * The text with each heading at the level the PDF prints it at, or null
 * without a PDF to read them from. Done once, when a run starts: the draft,
 * the sort and the converter then all see the same levels.
 */
export function withPdfLevels(markdown: string, pdf: PdfFacts | undefined): string | null {
  if (!pdf?.pageWords) return null;
  return relevelHeadings(markdown.replace(/\r\n/g, '\n'), {
    words: pdf.pageWords,
    bookmarks: pdf.bookmarks,
    pageTexts: pdf.pdfText.split('\f'),
  });
}

/** The line (in `outlineText(markdown)`'s lines) of each stat block's name the converter's reader finds. */
export const statblockNameLines = (lines: string[], refs: RefNames, source: BuildSource): number[] =>
  new StatblockReader(new Tagger({ refs, edition: editionOf(source), localSource: source.json }))
    .findStatblocks(lines)
    .map(([name]) => name);

/**
 * The converter's pass over the book, with a config drafted from it, and its
 * notes for the run: those about no one record (the ones about a record are
 * `converted.report.records`).
 */
export async function readBook(
  markdown: string,
  pdf: PdfFacts | undefined,
  source: BuildSource,
  io: BuildIo,
): Promise<{ converted: ConvertResult; notes: string[]; refs: RefNames; pageOffset?: number }> {
  const data = await converterData(io, source);
  const { refs } = data;
  const edition = editionOf(source);
  // The converter reads what it can with a config drafted from the book: its spells, items and backgrounds sections,
  // the creatures built from others (their bases are the site's or the SRD's) and the printed page numbers.
  const { config } = draftBookConfig({
    markdown,
    pdfText: pdf?.pdfText ?? '',
    outline: (pdf?.bookmarks ?? []).flatMap((b) => (b.page == null ? [] : [{ title: b.title, page: b.page, depth: b.level - 1 }])),
    fileName: source.full,
  });
  const base = {
    markdown,
    refs,
    baseItems: data.baseItems,
    siteItems: data.siteItems,
    baseCreatures: data.baseCreatures,
    source: source.json,
    edition,
    modifications: config.modifications,
    pageOffset: config.pageOffset,
    ...(pdf ? { pdfText: pdf.pdfText, bookmarks: pdf.bookmarks, pageWords: pdf.pageWords } : {}),
  };
  const notes: string[] = data.srd ? [SRD_NOTE] : [];
  let converted: ConvertResult;
  try {
    converted = convertBook({ ...base, sections: config.sections });
  } catch (e) {
    notes.push(`The drafted sections didn't work (${errorText(e)}), so the book was read without them.`);
    converted = convertBook({ ...base, sections: {} });
  }
  // A need said record by record goes on those records (recordNotes), not in this list.
  notes.push(...[...converted.report.needs, ...converted.warnings].filter((n) => !converted.report.covered.has(n)));
  return { converted, notes, refs, pageOffset: config.pageOffset };
}
