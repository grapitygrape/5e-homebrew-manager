// Generated copy of 5e-markdown src/pdf/types.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * pdf/types.ts — what the package needs from a PDF.
 *
 * The repairs and the page mapping only need a PDF's bookmarks and the text of
 * each page (and, for stat block numbers, where words sit on the page). Any
 * reader that gives those can be plugged in: `pdfjs.ts` adapts pdf.js, which
 * runs in the browser (manager, notes app webview) and in Node; a test passes
 * a fixed object.
 */

/** A PDF bookmark. Pages are 1-based PDF page numbers (not printed page numbers). */
export interface Bookmark {
  title: string;
  /** 1 for a top-level bookmark, 2 for its children, and so on. */
  level: number;
  /** The page the bookmark points at; null when it has no destination. */
  page: number | null;
  /** The last page before the next bookmark at the same or a higher level. */
  endPage?: number;
}

/** A word and its box on the page, in PDF points from the top-left corner. */
export interface PdfWord {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /**
   * The type size in points, when the reader knows it: a table's title is set
   * larger than its rows, so a reader of the page layout tells them apart.
   */
  size?: number;
  /**
   * The font's name as the PDF names it ("ABCDEF+Garamond-Bold"), when the
   * reader knows it: "Bold" or "Italic" in it marks a bold or italic word.
   */
  font?: string;
}

/**
 * A page's size in PDF points (72 to the inch), as the page is shown: a page
 * the PDF turns a quarter has its width and height swapped. US Letter is
 * 612 × 792.
 */
export interface PageSize {
  width: number;
  height: number;
}

export interface PdfSource {
  readonly pageCount: number;
  /** The page's text, lines separated by "\n", in reading order. `page` is 1-based. */
  pageText(page: number): Promise<string>;
  /** The bookmarks in document order, nested ones flattened with their level. */
  bookmarks(): Promise<Bookmark[]>;
  /** The page's words with positions, if the reader can give them. */
  pageWords?(page: number): Promise<PdfWord[]>;
  /**
   * The page's size, if the reader can give it: a reader of the page layout
   * finds the gutter between two columns from the width.
   */
  pageSize?(page: number): Promise<PageSize>;
}

/** Fill in each bookmark's end page from the bookmarks after it. */
export function withPageRanges(
  marks: Bookmark[],
  pageCount: number,
): Bookmark[] {
  return marks.map((b, i) => {
    if (b.page == null) return { ...b };
    const next = marks
      .slice(i + 1)
      .find((n) => n.page != null && n.level <= b.level);
    return {
      ...b,
      endPage: next ? Math.max(b.page, next.page! - 1) : pageCount,
    };
  });
}

/** Every page's text, in order (index 0 is page 1). */
export async function allPageText(pdf: PdfSource): Promise<string[]> {
  const out: string[] = [];
  for (let p = 1; p <= pdf.pageCount; p++) out.push(await pdf.pageText(p));
  return out;
}
