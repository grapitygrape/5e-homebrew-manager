/**
 * convert-pdf.ts — read a book's PDF the way the app does and write the files
 * the parity script takes in place of the Python toolkit's.
 *
 *   node --experimental-strip-types scripts/convert-pdf.ts <book.pdf> [--out dir] [--pages 1-40]
 *
 * Writes, in --out (default: the current folder), never overwriting the
 * toolkit's own outline.json or <pdf>.txt:
 *   pdfjs-words.json    the words, where they sit, their type size and font name, by page
 *                       (convert:parity --words)
 *   pdfjs-pages.json    each page's width and height in points, by page ({"1": {width, height}})
 *                       (convert:parity --pagesizes)
 *   pdfjs-outline.json  the bookmarks, as outline.json lines    (convert:parity --bookmarks)
 *   pdfjs-text.txt      each page's text, pages split by "\f"   (convert:parity --pdftext)
 *   pdfjs-meta.json     the document's title, author and creation date
 *                       (the raw "D:YYYYMMDD…" string)               (convert:draft --pdfmeta)
 * All of them come from 5e-markdown's openPdf on pdf.js, the reader Build New
 * Source uses, so a parity run with them checks the app's PDF reading as well
 * as the converter. --pages limits the words and text to a range (pages
 * outside it are written empty, so page numbers stay true); every page's size
 * is written.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  outlineFromBookmarks,
  pdfTextFile,
  wordsFile,
} from '../src/lib/engine/convert/index.ts';
import {
  openPdf,
  type PageSize,
  type PdfJsLike,
  type PdfWord,
} from '../src/lib/engine/markdown/index.ts';

const args = process.argv.slice(2);
const opt = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const out = opt('--out') ?? '.';
const range = opt('--pages');
const [pdfPath] = args;
if (!pdfPath) {
  console.error(
    'usage: convert-pdf.ts <book.pdf> [--out dir] [--pages first-last]',
  );
  process.exit(2);
}

// pdf.js's Node build builds a DOMMatrix when it loads, from @napi-rs/canvas; where that native
// package can't load (node_modules installed for another OS) a stand-in does, since reading text
// never draws.
const g = globalThis as Record<string, unknown>;
g.DOMMatrix ??= class {
  a = 1;
  b = 0;
  c = 0;
  d = 1;
  e = 0;
  f = 0;
};
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

// pdf.js needs its character maps and standard fonts to read some PDFs' text; in Node they are files in the package.
const pkg = dirname(
  createRequire(import.meta.url).resolve('pdfjs-dist/package.json'),
);
const asset = (d: string) => pathToFileURL(join(pkg, d)).href + '/';
const reader: PdfJsLike = {
  getDocument: (src) =>
    (pdfjs.getDocument as unknown as PdfJsLike['getDocument'])({
      ...src,
      cMapUrl: asset('cmaps'),
      cMapPacked: true,
      standardFontDataUrl: asset('standard_fonts'),
    } as { data: Uint8Array }),
};

// pdf.js refuses a Node Buffer: give it a plain Uint8Array.
const pdf = await openPdf(reader, new Uint8Array(readFileSync(pdfPath)));
const [first, last] = range ? range.split('-').map(Number) : [1, pdf.pageCount];
const text: string[] = [];
const words: PdfWord[][] = [];
const sizes: Record<string, PageSize> = {};
for (let p = 1; p <= pdf.pageCount; p++) {
  const inRange = p >= first && p <= (last || first);
  text.push(inRange ? await pdf.pageText(p) : '');
  words.push(inRange ? ((await pdf.pageWords?.(p)) ?? []) : []);
  const size = await pdf.pageSize?.(p);
  if (size) sizes[String(p)] = size;
}
const outline = outlineFromBookmarks(await pdf.bookmarks());
// The document information dictionary, which the config draft reads its title, author and date from.
const metaDoc = await pdfjs.getDocument({
  data: new Uint8Array(readFileSync(pdfPath)),
}).promise;
const info = ((await metaDoc.getMetadata()).info ?? {}) as Record<
  string,
  unknown
>;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const meta = {
  title: str(info.Title),
  author: str(info.Author),
  creationDate: str(info.CreationDate),
};
writeFileSync(join(out, 'pdfjs-words.json'), JSON.stringify(wordsFile(words)));
writeFileSync(join(out, 'pdfjs-pages.json'), JSON.stringify(sizes));
writeFileSync(
  join(out, 'pdfjs-outline.json'),
  JSON.stringify(outline, null, 1),
);
writeFileSync(join(out, 'pdfjs-text.txt'), pdfTextFile(text));
writeFileSync(join(out, 'pdfjs-meta.json'), JSON.stringify(meta, null, 1));
console.log(
  `${pdf.pageCount} pages, ${outline.length} bookmarks, ${words.reduce((n, w) => n + w.length, 0)} words → ${out}`,
);
