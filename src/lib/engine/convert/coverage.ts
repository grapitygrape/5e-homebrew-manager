/**
 * convert/coverage.ts — how much of a book reached its homebrew file, and
 * what didn't (roadmap SAFE-2). Needs no reference conversion, so it works
 * on a book nobody has seen.
 *
 * The source (the markdown a line at a time, or the PDF a page at a time)
 * and the output (the brew rendered as text by the caller, so `convert/`
 * imports no renderer) are compared as words in runs of five: a source word
 * is kept when a run of five it is in appears in the output. Lower-cased,
 * hyphenated line breaks joined, markup dropped. What is meant to go is left
 * out of the source: contents and index lines, page numbers, running
 * headers, image names, and the 2014 legendary actions boilerplate the
 * renderer writes itself. Pure.
 */
import { linePages, type MetaHeading } from '../markdown/index.ts';
import { findHeading } from './lines.ts';

/** A piece of the source: a markdown line, or a PDF page's text. */
export interface SourcePart {
  text: string;
  /** The page it is on (null: not known). */
  page?: number | null;
}

/** Source text missing from the output. */
export interface LostPassage {
  /** Its words not found in the output. */
  words: number;
  page: number | null;
  /** The page it ends on. */
  lastPage: number | null;
  /** Its first words, as the source has them. */
  first: string;
}

export interface Coverage {
  /** The share of the source's words found in the output, 0 to 100. */
  percent: number;
  /** The source's words counted (what is meant to go left out). */
  words: number;
  lost: number;
  /** Longest first. */
  passages: LostPassage[];
}

/** At or above this the run is fine; below `COVERAGE_ACCEPT` the creator has to accept the loss. */
export const COVERAGE_FINE = 95;
export const COVERAGE_ACCEPT = 85;
/** A lost passage this long is listed whatever the percentage. */
export const LONG_PASSAGE = 100;
/** Shorter lost passages aren't listed: a word or two the converter reworded. */
export const LIST_MIN = 10;
/** A source shorter than this is never held for acceptance: a reworded sentence is most of it. */
export const ACCEPT_MIN_WORDS = 200;

const RUN = 5;
/** Lost words this close together are one passage (a common phrase matching by chance splits it otherwise). */
const MERGE_GAP = 8;

/** Plain words: tags, markup and image names dropped, as compared. */
function words(text: string): string[] {
  return (
    text
      .normalize('NFKC')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      // {@tag shown text|source|…} reads as its shown text. The two parts can't
      // overlap: an unclosed tag would otherwise backtrack over the rest of the text.
      .replace(/\{@\w+\s+([^|}]*)(?:\|[^}]*)?\}/g, '$1')
      .replace(/['’‘`]/g, '')
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

/** A contents or index line ("Chapter 2: Hills ..... 9"), the contents' title, or a page number alone. */
const contentsLine = (l: string): boolean => {
  const s = l
    .replace(/<[^>]+>/g, '')
    .replace(/[|*#_]/g, ' ')
    .trim();
  if (/^(table of )?contents$/i.test(s)) return true;
  if (!/\d+\s*$/.test(s)) return false;
  return /\.{3,}|…/.test(s) || words(s).length <= 8;
};

/** "The dragon can take 3 legendary actions, choosing from the options below. Only one … The dragon regains spent legendary actions …": written by the renderer. */
const LEGENDARY_2014 =
  /can take \w+ legendary actions?,? choosing from the options below\.(?:\s*only one legendary action[^.]*\.)?(?:\s*[^.]{0,80}regains spent legendary actions[^.]*\.)?/gi;

/** Short lines at the top or bottom of three or more pages, digits aside: running headers and footers. */
function runningLines(parts: SourcePart[]): Set<string> {
  const key = (l: string) =>
    words(l.replace(/\d+/g, '')).join(' ').toLowerCase();
  const pagesOf = new Map<string, Set<number>>();
  for (const p of parts) {
    if (p.page == null || !p.text.includes('\n')) continue;
    const lines = p.text.split('\n').filter((l) => l.trim());
    for (const l of [...lines.slice(0, 3), ...lines.slice(-3)]) {
      const k = key(l);
      if (!k || k.split(' ').length > 8) continue;
      let s = pagesOf.get(k);
      if (!s) pagesOf.set(k, (s = new Set()));
      s.add(p.page);
    }
  }
  return new Set([...pagesOf].filter(([, s]) => s.size >= 3).map(([k]) => k));
}

/** The source's words in order, each with its page, what is meant to go left out. */
function sourceWords(
  parts: SourcePart[],
): { word: string; page: number | null }[] {
  const running = runningLines(parts);
  const out: { word: string; page: number | null }[] = [];
  for (const p of parts) {
    const lines = p.text.split('\n').filter((l) => {
      if (!l.trim() || contentsLine(l)) return false;
      const k = words(l.replace(/\d+/g, '')).join(' ').toLowerCase();
      return !running.has(k);
    });
    const text = lines
      .join('\n')
      .replace(/(\p{L})[-‐‑­]\s*\n\s*(\p{L})/gu, '$1$2')
      .replace(LEGENDARY_2014, ' ');
    for (const word of words(text)) out.push({ word, page: p.page ?? null });
  }
  return out;
}

/** The output's words in runs of five, lower-cased, and all of them joined. */
interface OutputRuns {
  runs: Set<string>;
  all: string;
}

function outputRuns(output: string): OutputRuns {
  const out = words(output).map((w) => w.toLowerCase());
  const runs = new Set<string>();
  for (let i = 0; i + RUN <= out.length; i++)
    runs.add(out.slice(i, i + RUN).join(' '));
  return { runs, all: out.join(' ') };
}

/** Which of the source's words are in the output: 1 kept, 0 lost. */
function keptWords(src: string[], out: OutputRuns): Uint8Array {
  const low = src.map((w) => w.toLowerCase());
  const kept = new Uint8Array(src.length);
  for (let i = 0; i + RUN <= low.length; i++)
    if (out.runs.has(low.slice(i, i + RUN).join(' '))) kept.fill(1, i, i + RUN);
  // a source too short for a run of five: kept when its words are all there
  if (src.length && src.length < RUN && out.all.includes(low.join(' ')))
    kept.fill(1);
  return kept;
}

/**
 * For each text, the share of its words (0 to 100) found in `output`: which
 * parts of a source a rendered text already holds. A text with no words to
 * compare counts as held.
 */
export function keptShares(texts: string[], output: string): number[] {
  const out = outputRuns(output);
  return texts.map((t) => {
    const src = sourceWords([{ text: t }]).map((w) => w.word);
    const kept = keptWords(src, out);
    return src.length
      ? (100 * kept.reduce((n, k) => n + k, 0)) / src.length
      : 100;
  });
}

/** How much of `source` reached `output` (the brew rendered as text), and the passages that didn't. */
export function coverage(source: SourcePart[], output: string): Coverage {
  const src = sourceWords(source);
  const kept = keptWords(
    src.map((w) => w.word),
    outputRuns(output),
  );

  const passages: (LostPassage & { end: number })[] = [];
  for (let i = 0; i < src.length; i++) {
    if (kept[i]) continue;
    const cur = passages.at(-1);
    if (cur && i - cur.end <= MERGE_GAP) {
      cur.words++;
      cur.end = i;
      cur.lastPage = src[i].page;
      continue;
    }
    const first = src
      .slice(i, i + 8)
      .map((x) => x.word)
      .join(' ');
    const page = src[i].page;
    passages.push({ words: 1, page, lastPage: page, first, end: i });
  }
  const lost = src.length - kept.reduce((n, k) => n + k, 0);
  return {
    percent: src.length ? (100 * (src.length - lost)) / src.length : 100,
    words: src.length,
    lost,
    passages: passages
      .map(({ words, page, lastPage, first }) => ({
        words,
        page,
        lastPage,
        first,
      }))
      .sort((a, b) => b.words - a.words),
  };
}

/**
 * What a run says about its coverage: 'fine' at `COVERAGE_FINE` and up,
 * 'list' below it, 'accept' below `COVERAGE_ACCEPT` (the run isn't done
 * until the creator accepts the loss; a source under `ACCEPT_MIN_WORDS`
 * words goes no further than 'list'). The passages to list: below
 * `COVERAGE_FINE`, those of `LIST_MIN` words or more; always, those over
 * `LONG_PASSAGE`.
 */
export function coverageVerdict(c: Coverage): {
  level: 'fine' | 'list' | 'accept';
  passages: LostPassage[];
} {
  const level =
    c.percent >= COVERAGE_FINE
      ? 'fine'
      : c.percent >= COVERAGE_ACCEPT || c.words < ACCEPT_MIN_WORDS
        ? 'list'
        : 'accept';
  const min = level === 'fine' ? LONG_PASSAGE + 1 : LIST_MIN;
  return { level, passages: c.passages.filter((p) => p.words >= min) };
}

/** The coverage with only the passages worth listing, at most `max`: what a run keeps. */
export const listedCoverage = (c: Coverage, max = 25): Coverage => ({
  ...c,
  passages: coverageVerdict(c).passages.slice(0, max),
});

/** Whether either measure of a book is low enough that the creator has to accept the loss. */
export const lossToAccept = (c: BookCoverage): boolean =>
  [c.markdown, c.pdf].some((x) => !!x && coverageVerdict(x).level === 'accept');

/** Where a passage is ("Page 3", "Pages 3-4"), and what of it is missing, in words. */
export const passageWhere = (p: LostPassage): string =>
  p.page == null
    ? 'Somewhere in the text'
    : p.lastPage != null && p.lastPage !== p.page
      ? `Pages ${p.page}-${p.lastPage}`
      : `Page ${p.page}`;
export const passageMissing = (p: LostPassage): string =>
  `${p.words} ${p.words === 1 ? 'word' : 'words'} from here ${p.words === 1 ? "isn't" : "aren't"} in the file, starting with “${p.first} …”`;

/** A passage as one line: its size, pages and first words. */
export const passageLine = (p: LostPassage): string =>
  `${p.words} words${
    p.page == null
      ? ''
      : p.lastPage != null && p.lastPage !== p.page
        ? `, pages ${p.page}-${p.lastPage}`
        : `, page ${p.page}`
  }: "${p.first} …"`;

/** A book's coverage both ways: what the converter lost (from the markdown) and, with a PDF, what the markdown lost as well. */
export interface BookCoverage {
  markdown: Coverage;
  pdf?: Coverage;
}

/**
 * Measure a book's output (its brew rendered as text) against its markdown
 * and, when there is one, its PDF text (pages split by form feeds). Pages
 * are printed pages (PDF page + `pageOffset`, as the report's needs give
 * them); a markdown with no page markers and no `meta` has none. From the
 * `bookEnd` heading on (the config cuts the book there) nothing counts: in
 * the PDF, from that title on its page.
 */
export function bookCoverage(
  book: {
    markdown: string;
    meta?: MetaHeading[];
    pdfText?: string;
    pageOffset?: number;
    bookEnd?: string | null;
  },
  output: string,
): BookCoverage {
  const shift = (p: number) => Math.max(1, p + (book.pageOffset ?? 0));
  const L = book.markdown.replace(/\r\n/g, '\n').split('\n');
  const { pages, source } = linePages(L, book.meta, book.pdfText?.split('\f'));
  let end = L.length;
  if (book.bookEnd)
    try {
      end = findHeading(L, book.bookEnd);
    } catch {
      // not a heading: the convert report says so
    }
  const md = coverage(
    L.slice(0, end).map((text, i) => ({
      text,
      page: source === 'none' ? null : shift(pages[i]),
    })),
    output,
  );
  if (!book.pdfText) return { markdown: md };
  let pdfPages = book.pdfText.split('\f');
  if (end < L.length && source !== 'none') {
    // the end's page, cut where its title is printed (whole when it isn't found)
    const at = pages[end];
    const title = words(book.bookEnd!).join('\\W+');
    const last = pdfPages[at - 1] ?? '';
    const cut = title ? last.search(new RegExp(title, 'i')) : -1;
    pdfPages = [
      ...pdfPages.slice(0, at - 1),
      cut >= 0 ? last.slice(0, cut) : last,
    ];
  }
  return {
    markdown: md,
    pdf: coverage(
      pdfPages.map((text, i) => ({ text, page: shift(i + 1) })),
      output,
    ),
  };
}
