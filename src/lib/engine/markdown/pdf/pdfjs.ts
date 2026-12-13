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
import type { Bookmark, PdfSource, PdfWord } from './types.ts';
import { withPageRanges } from './types.ts';

interface TextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
}
interface OutlineNode {
  title: string;
  dest: string | unknown[] | null;
  items: OutlineNode[];
}
interface PdfJsPage {
  getTextContent(): Promise<{ items: (TextItem | { type: string })[] }>;
  getViewport(o: { scale: number }): { height: number };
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
      const h = (await page(n)).getViewport({ scale: 1 }).height;
      const out: PdfWord[] = [];
      for (const it of await items(n)) {
        // An item is a run of text in one font; split it into words by spreading its width evenly over its characters.
        const [, , , , x, y] = it.transform;
        const per = it.str.length ? it.width / it.str.length : 0;
        for (const m of it.str.matchAll(/\S+/g)) {
          const x0 = x + per * m.index!;
          out.push({
            text: m[0],
            x0,
            x1: x0 + per * m[0].length,
            y0: h - y - it.height,
            y1: h - y,
          });
        }
      }
      return out;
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
