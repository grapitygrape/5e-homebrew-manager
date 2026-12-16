/**
 * lib/build-pdf.ts — "Build New Source": a PDF read into the facts the run
 * checks tables and stat blocks against (page text, words by page, bookmarks),
 * plus its name and a hash of its bytes. The reading is the engine's
 * `openPdf`; this file loads pdf.js, which it passes in.
 *
 * pdf.js is loaded the first time a PDF is picked, so the rest of the app
 * doesn't carry it. The worker is bundled by Vite and loaded from the app's own
 * files, so it needs no network and no change to the webview's security rules.
 */
import { openPdf, type Bookmark, type PdfJsLike, type PdfWord } from '#lib/engine/markdown/index.ts';
import { textHash } from '#lib/engine/intake/state.ts';
import type { PdfFacts } from '#lib/build-run.ts';

export type PdfRead = PdfFacts & {
  name: string;
  hash: string;
  /** For the page to show; the run doesn't use it. */
  pages: number;
};

/** pdf.js with its worker pointed at the bundled file. */
async function loadPdfJs(): Promise<PdfJsLike> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs as unknown as PdfJsLike;
}

/** Base64 of the bytes in chunks: spreading a whole file into `fromCharCode` overflows the call stack. */
export function toBase64(bytes: Uint8Array): string {
  // A multiple of 3, so no chunk ends in padding.
  const CHUNK = 0x6000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    parts.push(btoa(String.fromCharCode(...bytes.subarray(i, i + CHUNK))));
  }
  return parts.join('');
}

/** pdf.js looks for the header in the first kilobyte; so do we, to turn a wrong file away early. */
const looksLikePdf = (bytes: Uint8Array): boolean =>
  new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-');

/** Two decimals is a hundredth of a point: enough for the converter, and it keeps a book's saved words file from growing to tens of MB. */
const round2 = (n: number): number => Math.round(n * 100) / 100;
const roundWord = (w: PdfWord): PdfWord => ({ ...w, x0: round2(w.x0), y0: round2(w.y0), x1: round2(w.x1), y1: round2(w.y1) });

/** What went wrong, in words for the creator. */
function readError(e: unknown): Error {
  const name = e instanceof Error ? e.name : '';
  if (name === 'PasswordException') return new Error("This PDF is password protected, so it can't be read. Remove the password and choose it again.");
  if (name === 'InvalidPDFException') return new Error("This PDF is damaged, so it can't be read.");
  const why = e instanceof Error ? e.message : String(e);
  return new Error(`The PDF couldn't be read: ${why}`);
}

/**
 * Read a PDF's page text, words and bookmarks. `pdfjs` is for tests, which
 * pass the Node build; the app loads the browser one (`load` lets them swap that step).
 */
export async function readPdfFacts(
  data: Uint8Array,
  name: string,
  pdfjs?: PdfJsLike,
  load: () => Promise<PdfJsLike> = loadPdfJs,
): Promise<PdfRead> {
  if (!looksLikePdf(data)) throw new Error(`${name || "This file"} isn't a PDF.`);
  // Hashed first: pdf.js takes over the buffer, which leaves the bytes empty.
  const hash = textHash(toBase64(data));
  // `openPdf` can't close what it opens, and each pdf.js document owns a worker holding a copy of the file: keep the tasks to destroy them.
  const tasks: { destroy?: () => unknown }[] = [];
  const tracked: PdfJsLike = {
    getDocument(src) {
      const task = reader.getDocument(src);
      // PdfJsLike types only `promise`; the real loading task also has `destroy`.
      tasks.push(task as typeof task & { destroy?: () => unknown });
      return task;
    },
  };
  let reader!: PdfJsLike;
  try {
    // Inside the try: a pdf.js that won't load (an old webview) reads as a read failure too.
    reader = pdfjs ?? (await load());
    const source = await openPdf(tracked, data);
    const text: string[] = [];
    const words: PdfWord[][] = [];
    for (let n = 1; n <= source.pageCount; n++) {
      text.push(await source.pageText(n));
      words.push(((await source.pageWords?.(n)) ?? []).map(roundWord));
    }
    if (!text.some((t) => t.trim())) throw new Error('it has no text to read (a scan?)');
    const bookmarks: Bookmark[] = await source.bookmarks();
    return {
      name,
      hash,
      pages: source.pageCount,
      pdfText: text.join('\f'),
      pageWords: (page) => words[page - 1],
      bookmarks,
    };
  } catch (e) {
    throw readError(e);
  } finally {
    // The facts are plain data by now, so the document isn't needed. A failed destroy must not hide the result.
    await Promise.allSettled(tasks.map(async (t) => t.destroy?.()));
  }
}
