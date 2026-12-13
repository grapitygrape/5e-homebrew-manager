// Generated copy, edits will be replaced.
/**
 * src/adventurebook/ids.ts — where each entry with an `id` sits in a book
 * (upstream's Renderer.adventureBook.getEntryIdLookup): its chapter, depth,
 * name, and which of the same-named titles it is in the book and in its
 * chapter. `{@area}` tags and contents links find their heading by it.
 */
import type { Audit } from '../core/audit.ts';
import {
  cleanTitle as cleanName,
  ENTRIES_WITH_TITLES,
  TitleCounter,
} from '../core/titles.ts';
import type { Entry } from '../core/types.ts';

type Obj = Record<string, unknown>;

export interface EntryIdInfo {
  chapter: number;
  entry: Obj;
  /** The depth of the nearest titled entry around (or at) it; undefined
   * outside any. */
  depth?: number;
  name?: string;
  nameClean?: string;
  /** Its index among same-named titles in the whole book… */
  ixTitleRel?: number;
  /** …and in its chapter. */
  ixTitleRelChapter?: number;
}

const TITLED = new Map(ENTRIES_WITH_TITLES.map((m) => [m.type, m]));

/**
 * Every entry with an `id` in a book's chapters. An id used twice keeps
 * its first entry and is listed in `duplicates` (upstream throws; noted
 * as `book-id-duplicate` when given an audit).
 */
export function entryIdLookup(
  chapters: Entry[],
  opts: { audit?: Audit; record?: string } = {},
): { ids: Record<string, EntryIdInfo>; duplicates: string[] } {
  const ids: Record<string, EntryIdInfo> = {};
  const duplicates: string[] = [];
  const inBook = new TitleCounter();
  const inChapter = new TitleCounter();
  const depths: number[] = [];

  const walk = (v: unknown, chapter: number): void => {
    if (Array.isArray(v)) return v.forEach((x) => walk(x, chapter));
    if (!v || typeof v !== 'object') return;
    const o = v as Obj;
    const meta = typeof o.type === 'string' ? TITLED.get(o.type) : undefined;
    if (meta) {
      const cur = depths.length ? depths[depths.length - 1] : 0;
      const next =
        meta.depth ?? (meta.depthIncrement ? cur + meta.depthIncrement : cur);
      depths.push(Math.min(next, 2));
    }
    // Counted for every titled entry, as the renderer counts them.
    const rel = inBook.next(o);
    const relChapter = inChapter.next(o);
    if (typeof o.id === 'string' && o.id) {
      if (ids[o.id]) {
        duplicates.push(o.id);
        opts.audit?.note({
          kind: 'book-id-duplicate',
          record: opts.record ?? '',
          where: `chapter ${chapter}`,
          detail: o.id,
        });
      } else {
        const info: EntryIdInfo = {
          chapter,
          entry: o,
          depth: depths[depths.length - 1],
        };
        if (typeof o.name === 'string' && o.name) {
          info.name = o.name;
          info.nameClean = rel?.nameClean ?? cleanName(o.name);
        }
        if (rel) info.ixTitleRel = rel.ix;
        if (relChapter) info.ixTitleRelChapter = relChapter.ix;
        ids[o.id] = info;
      }
    }
    for (const [k, x] of Object.entries(o))
      if (k !== 'mapParent') walk(x, chapter);
    if (meta) depths.pop();
  };

  chapters.forEach((chapter, i) => {
    inChapter.reset();
    walk(chapter, i);
  });
  return { ids, duplicates };
}
