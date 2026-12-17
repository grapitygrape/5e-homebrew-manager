/**
 * lib/build-pdf.ts — reading a PDF into the facts a build run checks against.
 * The PDF is a small one written by the test (made-up text); pdf.js runs
 * through its Node entry, so no browser worker is needed. Pins: the pages come
 * out joined by form feeds, the words and bookmarks come with their page
 * numbers, the hash is of the bytes (not of the text), and a file that can't
 * be read says why.
 */
import { describe, it, expect, vi } from 'vitest';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { textHash } from '#lib/engine/intake/state.ts';
import type { PdfJsLike } from '#lib/engine/markdown/index.ts';
import { readPdfFacts, toBase64 } from '#lib/build-pdf.ts';

const node = pdfjs as unknown as PdfJsLike;

/** A two-page PDF with one bookmark ("Chapter Two", on page 2). Offsets are the real byte positions. */
function twoPagePdf(): Uint8Array {
  const stream = (text: string) => {
    const body = `BT /F1 12 Tf 72 700 Td (${text}) Tj ET`;
    return `<< /Length ${body.length} >>\nstream\n${body}\nendstream`;
  };
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R /Outlines 7 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 5 0 R /Resources << /Font << /F1 9 0 R >> >> >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 6 0 R /Resources << /Font << /F1 9 0 R >> >> >>',
    stream('Ember rods hum quietly'),
    stream('Cinder staves smell of smoke'),
    '<< /Type /Outlines /First 8 0 R /Last 8 0 R /Count 1 >>',
    '<< /Title (Chapter Two) /Parent 7 0 R /Dest [4 0 R /Fit] >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

describe('readPdfFacts', () => {
  it('gives the pages joined by form feeds, their words, the bookmarks and a hash of the bytes', async () => {
    const bytes = twoPagePdf();
    const expectedHash = textHash(Buffer.from(bytes).toString('base64'));

    const facts = await readPdfFacts(bytes, 'Ember Rods.pdf', node);

    expect(facts.name).toBe('Ember Rods.pdf');
    expect(facts.pages).toBe(2);
    const pages = facts.pdfText.split('\f');
    expect(pages).toHaveLength(2);
    expect(pages[0]).toContain('Ember rods hum quietly');
    expect(pages[1]).toContain('Cinder staves smell of smoke');
    expect(facts.pageWords?.(2)?.map((w) => w.text)).toEqual(['Cinder', 'staves', 'smell', 'of', 'smoke']);
    expect(facts.pageWords?.(3)).toBeUndefined();
    expect(facts.bookmarks).toMatchObject([{ title: 'Chapter Two', level: 1, page: 2 }]);
    expect(facts.hash).toBe(expectedHash);
  });

  it('refuses a file that is not a PDF, without calling the reader', async () => {
    const getDocument = vi.fn();
    const text = new TextEncoder().encode('# Just markdown\n');
    await expect(readPdfFacts(text, 'notes.pdf', { getDocument })).rejects.toThrow(/isn't a PDF/);
    expect(getDocument).not.toHaveBeenCalled();
  });

  it('says so when the PDF is password protected', async () => {
    const locked: PdfJsLike = {
      getDocument: () => ({ promise: Promise.reject(Object.assign(new Error('No password given'), { name: 'PasswordException' })) }),
    };
    await expect(readPdfFacts(twoPagePdf(), 'locked.pdf', locked)).rejects.toThrow(/password/);
  });

  it('says so when the PDF is damaged', async () => {
    const broken = twoPagePdf().slice(0, 40);
    await expect(readPdfFacts(broken, 'broken.pdf', node)).rejects.toThrow(/couldn't read|damaged/i);
  });
});

/** A pdf.js stand-in whose loading task records `destroy`; the document is one page of one word with long coordinates. */
function fakePdfJs(open: 'ok' | 'fail' | 'empty') {
  const destroy = vi.fn(async () => {});
  const item = { str: open === 'empty' ? '' : 'Ember', transform: [1, 0, 0, 1, 10.123456, 700.987654], width: 33.333333, height: 12.5 };
  const doc = {
    numPages: 1,
    getPage: async () => ({
      getTextContent: async () => ({ items: [item] }),
      getViewport: () => ({ height: 792 }),
    }),
    getOutline: async () => null,
    getDestination: async () => null,
    getPageIndex: async () => 0,
  };
  const pdfjs = {
    getDocument: () => ({
      promise: open === 'fail' ? Promise.reject(new Error('boom')) : Promise.resolve(doc),
      destroy,
    }),
  } as unknown as PdfJsLike;
  return { pdfjs, destroy };
}

const PDF_BYTES = new TextEncoder().encode('%PDF-1.4\n');

describe('readPdfFacts cleanup', () => {
  it('destroys the loading task once the facts are read', async () => {
    const { pdfjs, destroy } = fakePdfJs('ok');
    await readPdfFacts(PDF_BYTES, 'a.pdf', pdfjs);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('destroys it when the document will not open', async () => {
    const { pdfjs, destroy } = fakePdfJs('fail');
    await expect(readPdfFacts(PDF_BYTES, 'a.pdf', pdfjs)).rejects.toThrow(/boom/);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('destroys it when the document opens but has no text', async () => {
    const { pdfjs, destroy } = fakePdfJs('empty');
    await expect(readPdfFacts(PDF_BYTES, 'a.pdf', pdfjs)).rejects.toThrow(/no text/);
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('still reads with a pdf.js whose task has no destroy', async () => {
    const { pdfjs } = fakePdfJs('ok');
    const bare = { getDocument: (src: { data: Uint8Array }) => ({ promise: pdfjs.getDocument(src).promise }) } as PdfJsLike;
    await expect(readPdfFacts(PDF_BYTES, 'a.pdf', bare)).resolves.toMatchObject({ pages: 1 });
  });

  it('does not let a destroy that throws replace the facts', async () => {
    const { pdfjs, destroy } = fakePdfJs('ok');
    destroy.mockRejectedValueOnce(new Error('worker already gone'));
    await expect(readPdfFacts(PDF_BYTES, 'a.pdf', pdfjs)).resolves.toMatchObject({ pages: 1 });
  });

  it('words a failed pdf.js load like any other read failure', async () => {
    const load = async () => {
      throw new Error('Promise.withResolvers is not a function');
    };
    await expect(readPdfFacts(PDF_BYTES, 'a.pdf', undefined, load)).rejects.toThrow(
      "The PDF couldn't be read: Promise.withResolvers is not a function",
    );
  });

  it('keeps word coordinates to two decimals, so the saved file stays small', async () => {
    const { pdfjs } = fakePdfJs('ok');
    const facts = await readPdfFacts(PDF_BYTES, 'a.pdf', pdfjs);
    expect(facts.pageWords?.(1)).toEqual([{ text: 'Ember', x0: 10.12, x1: 43.46, y0: 78.51, y1: 91.01, size: 12.5 }]);
  });
});

describe('toBase64', () => {
  it('matches the standard encoding for a file far past the call-stack limit', () => {
    const bytes = new Uint8Array(3_000_001);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 31 + (i >> 8)) & 0xff;
    expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
  });

  it('pads the last group', () => {
    expect(toBase64(new Uint8Array([1, 2, 3, 4]))).toBe('AQIDBA==');
    expect(toBase64(new Uint8Array(0))).toBe('');
  });
});
