// Generated copy of 5e-markdown src/pdf/pdfjs.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * pdf/pdfjs.ts — a PdfSource on pdf.js (`pdfjs-dist`).
 *
 * pdf.js is passed in rather than imported, so the package has no hard
 * dependency: each app installs `pdfjs-dist` and sets up its worker the way its
 * bundler needs, then calls `openPdf(pdfjs, bytes)`.
 *
 *   import * as pdfjs from 'pdfjs-dist';
 *   pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
 *   const pdf = await openPdf(pdfjs, bytes);
 *
 * Only the few pdf.js calls used here are typed, so a pdf.js upgrade that keeps
 * them needs no change.
 */
import type { Bookmark, PageSize, PdfSource, PdfWord } from './types.ts';
import { withPageRanges } from './types.ts';

interface TextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
  /** pdf.js's id for the item's font ("g_d0_f3"), resolved to the PDF's font name through `commonObjs`. */
  fontName?: string;
}
interface OutlineNode {
  title: string;
  dest: string | unknown[] | null;
  items: OutlineNode[];
}
interface PdfJsPage {
  getTextContent(): Promise<{ items: (TextItem | { type: string })[] }>;
  /** The page's box at `scale`, turned by the page's own rotation (/Rotate) when none is given. */
  getViewport(o: { scale: number }): { width: number; height: number };
  /** Loads the page's fonts into `commonObjs` (text content alone doesn't). */
  getOperatorList?(): Promise<unknown>;
  commonObjs?: { has(id: string): boolean; get(id: string): unknown };
}
interface PdfJsDocument {
  numPages: number;
  getPage(n: number): Promise<PdfJsPage>;
  getOutline(): Promise<OutlineNode[] | null>;
  getDestination(name: string): Promise<unknown[] | null>;
  getPageIndex(ref: unknown): Promise<number>;
}
/** The part of the pdf.js module this adapter calls. */
export interface PdfJsLike {
  getDocument(src: { data: Uint8Array }): { promise: Promise<PdfJsDocument> };
}

const isText = (i: TextItem | { type: string }): i is TextItem => 'str' in i;

/** A page's text items as lines: items joined in order, a new line where pdf.js marks one. */
function itemsToText(items: TextItem[]): string {
  let out = '';
  for (const it of items) {
    out += it.str;
    if (it.hasEOL) out += '\n';
  }
  return out.replace(/[ \t]+\n/g, '\n').trim();
}

/**
 * The PDF's names of the fonts the items use (pdf.js id → "ABCDEF+Garamond-Bold").
 * pdf.js loads a page's fonts into `commonObjs` only when it builds the page's
 * operator list, so this asks for it; a reader without either gives no names.
 * (In a browser this also registers the fonts with the document, as rendering
 * would; `disableFontFace` in getDocument's options turns that off.)
 */
async function fontNames(
  pg: PdfJsPage,
  its: TextItem[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = new Set(its.map((i) => i.fontName).filter((f) => f != null));
  if (!ids.size || !pg.getOperatorList || !pg.commonObjs) return out;
  try {
    await pg.getOperatorList();
  } catch {
    return out;
  }
  for (const id of ids) {
    if (!pg.commonObjs.has(id)) continue;
    const name = (pg.commonObjs.get(id) as { name?: unknown } | null)?.name;
    if (typeof name === 'string' && name) out.set(id, name);
  }
  return out;
}

export async function openPdf(
  pdfjs: PdfJsLike,
  data: Uint8Array,
): Promise<PdfSource> {
  const doc = await pdfjs.getDocument({ data }).promise;
  const pages = new Map<number, Promise<PdfJsPage>>();
  const page = (n: number) => {
    if (!pages.has(n)) pages.set(n, doc.getPage(n));
    return pages.get(n)!;
  };
  const items = async (n: number) =>
    (await (await page(n)).getTextContent()).items.filter(isText);

  async function destPage(dest: OutlineNode['dest']): Promise<number | null> {
    const d = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
    if (!Array.isArray(d) || !d.length) return null;
    const ref = d[0];
    if (typeof ref === 'number') return ref + 1;
    try {
      return (await doc.getPageIndex(ref)) + 1;
    } catch {
      return null;
    }
  }

  return {
    pageCount: doc.numPages,
    async pageText(n) {
      return itemsToText(await items(n));
    },
    async pageWords(n): Promise<PdfWord[]> {
      const pg = await page(n);
      const h = pg.getViewport({ scale: 1 }).height;
      const its = await items(n);
      const font = await fontNames(pg, its);
      const out: PdfWord[] = [];
      for (const it of its) {
        // An item is a run of text in one font; split it into words by spreading its width evenly over its characters.
        const [, , , , x, y] = it.transform;
        const per = it.str.length ? it.width / it.str.length : 0;
        const size = Math.round(it.height * 100) / 100;
        const f = it.fontName ? font.get(it.fontName) : undefined;
        for (const m of it.str.matchAll(/\S+/g)) {
          const x0 = x + per * m.index!;
          const w: PdfWord = {
            text: m[0],
            x0,
            x1: x0 + per * m[0].length,
            y0: h - y - it.height,
            y1: h - y,
            size,
          };
          if (f) w.font = f;
          out.push(w);
        }
      }
      return out;
    },
    async pageSize(n): Promise<PageSize> {
      // Scale 1 is the page in points; pdf.js applies the page's rotation.
      const { width, height } = (await page(n)).getViewport({ scale: 1 });
      return { width, height };
    },
    async bookmarks(): Promise<Bookmark[]> {
      const flat: Bookmark[] = [];
      const walk = async (nodes: OutlineNode[], level: number) => {
        for (const o of nodes) {
          flat.push({
            title: o.title.replace(/\s+/g, ' ').replace(/\s+:/g, ':').trim(),
            level,
            page: await destPage(o.dest),
          });
          if (o.items?.length) await walk(o.items, level + 1);
        }
      };
      await walk((await doc.getOutline()) ?? [], 1);
      return withPageRanges(flat, doc.numPages);
    },
  };
}
