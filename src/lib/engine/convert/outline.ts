/**
 * convert/outline.ts — the files a book config reads its PDF from, written
 * from what a PDF reader gives (5e-markdown's PdfSource).
 *
 * The Python toolkit reads a book's bookmarks from `outline.json`
 * ([{title, page, depth}], depth 0 at the top), its text from pdftotext's
 * output (pages separated by form feeds) and, for ability scores, where words
 * sit on the page ({"<page>": PdfWord[]}). These helpers convert between those
 * files and the reader's shapes, so the parity script can feed the converter
 * the app's own PDF reading. Pages are 1-based PDF pages throughout.
 */
import type { Bookmark, PdfWord } from '../markdown/index.ts';

/** One line of outline.json. */
export interface OutlineEntry {
  title: string;
  page: number;
  /** 0 for a top-level bookmark. */
  depth: number;
}

export function bookmarksFromOutline(outline: OutlineEntry[]): Bookmark[] {
  return outline.map((o) => ({
    title: o.title,
    level: o.depth + 1,
    page: o.page,
  }));
}

/** Bookmarks as outline.json lines; a bookmark with no page is left out, as the Python outline has none. */
export function outlineFromBookmarks(marks: Bookmark[]): OutlineEntry[] {
  return marks
    .filter((b) => b.page != null)
    .map((b) => ({ title: b.title, page: b.page!, depth: b.level - 1 }));
}

/** Pages' text as one file, pages separated by form feeds (page N is split('\f')[N - 1]). */
export const pdfTextFile = (pages: string[]): string => pages.join('\f');

/** Pages' words (index 0 is page 1) as the words file: every page keyed by its number, empty pages included. */
export function wordsFile(pages: PdfWord[][]): Record<string, PdfWord[]> {
  return Object.fromEntries(pages.map((w, i) => [String(i + 1), w]));
}
