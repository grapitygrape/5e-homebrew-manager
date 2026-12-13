// Generated copy, edits will be replaced.
/**
 * src/adventurebook/resolve.ts — books and adventures as their pages load
 * them: the index entry (name, author, contents) paired with its text.
 *
 * A site keeps the index in books.json / adventures.json and each book's
 * text in data/book/book-<id>.json (`bookData`); a homebrew file holds both
 * (`book` with `bookData`, `adventure` with `adventureData`). Upstream's
 * page (js/bookutils.js) pairs them by id, compared as URL hashes, and
 * takes the first text with that id; each item of the text's `data` is one
 * chapter. An index entry with no text is left out: the page shows "not
 * found" for it.
 */
import type { BookOrdinal } from '../core/book-ordinal.ts';
import type { Entry } from '../core/types.ts';

/** The two data props this type covers, in upstream's order. */
export const BOOK_PROPS = ['book', 'adventure'] as const;
export type BookProp = (typeof BOOK_PROPS)[number];

export type { BookOrdinal } from '../core/book-ordinal.ts';

/** A contents line under a chapter: its heading's text, or the text with
 * its depth and which of several same-named headings it is (`statblock`:
 * a record shown in place, not a heading). */
export type BookHeader =
  | string
  | { header: string; depth?: number; index?: number; statblock?: boolean };

/** One chapter in the index's `contents`. */
export interface BookContentsEntry {
  name: string;
  ordinal?: BookOrdinal;
  headers?: BookHeader[];
}

/** An index entry (books.json, adventures.json, or a homebrew file's
 * `book` / `adventure`). Other fields (cover, author, published, group,
 * level, storyline, …) are kept as written. */
export interface BookIndexEntry {
  name: string;
  id: string;
  source: string;
  contents?: BookContentsEntry[];
  [key: string]: unknown;
}

/** A book's text (`bookData` / `adventureData`). */
export interface BookDataEntry {
  id: string;
  source?: string;
  data: Entry[];
}

/** Anything holding index entries, texts, or both. */
export interface BookFile {
  book?: BookIndexEntry[];
  adventure?: BookIndexEntry[];
  bookData?: BookDataEntry[];
  adventureData?: BookDataEntry[];
}

export interface BookChapter {
  /** Its place in the text's `data`, as the page's hash numbers it. */
  index: number;
  /** The index's name for it, else the chapter entry's own. */
  name: string;
  ordinal?: BookOrdinal;
  headers: BookHeader[];
  /** The chapter as written (usually a `section`). */
  entry: Entry;
}

export interface ResolvedBook {
  prop: BookProp;
  id: string;
  source: string;
  name: string;
  /** The index entry as written. */
  meta: BookIndexEntry;
  chapters: BookChapter[];
}

/** upstream's UrlUtil.encodeForHash, which the page compares ids with. */
const hashOf = (id: unknown) =>
  encodeURIComponent(String(id).toLowerCase()).toLowerCase();

const dataProp = (prop: BookProp) => `${prop}Data` as const;

/** A book's chapters, from its index entry and text. */
export function bookChapters(
  meta: BookIndexEntry,
  data: BookDataEntry,
): BookChapter[] {
  return (data.data ?? []).map((entry, index) => {
    const c = meta.contents?.[index];
    const own = (entry as { name?: unknown } | null)?.name;
    return {
      index,
      name: c?.name ?? (typeof own === 'string' ? own : ''),
      ...(c?.ordinal ? { ordinal: c.ordinal } : {}),
      headers: c?.headers ?? [],
      entry,
    };
  });
}

/**
 * Every book and adventure in `files`, each index entry paired with the
 * first text of its id from any of the files (a site's books.json with its
 * book files, or one homebrew file), in index order, books first.
 */
export function resolveBooks(files: BookFile[]): ResolvedBook[] {
  const out: ResolvedBook[] = [];
  for (const prop of BOOK_PROPS) {
    const texts = new Map<string, BookDataEntry>();
    for (const f of files)
      for (const d of f[dataProp(prop)] ?? [])
        if (d && !texts.has(hashOf(d.id))) texts.set(hashOf(d.id), d);
    for (const f of files)
      for (const meta of f[prop] ?? []) {
        const data = texts.get(hashOf(meta.id));
        if (!data) continue;
        out.push({
          prop,
          id: meta.id,
          source: meta.source,
          name: meta.name,
          meta,
          chapters: bookChapters(meta, data),
        });
      }
  }
  return out;
}
