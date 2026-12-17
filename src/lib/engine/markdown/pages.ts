// Generated copy of 5e-markdown src/pages.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * pages.ts — which PDF page each markdown line came from.
 *
 * marker leaves `<span id="page-N-M"></span>` at the start of blocks (N is the
 * 0-based PDF page) and names images `_page_N_Picture_M`. Some exports lose the
 * spans; marker's `_meta.json` still lists each heading with its page, so
 * headings can be anchored in order and the page carried forward.
 *
 * Pages here are 1-based PDF page numbers. A book's printed page number is the
 * PDF page plus an offset the caller knows (the cover and front matter).
 */
import { titleKey } from './text.ts';

const MARKER = /<span id="page-(\d+)(?:-\d+)?"|_page_(\d+)_Picture/g;

/** marker's page span, for writers that want to keep the same format. */
export const pageMarker = (page: number, block = 0): string =>
  `<span id="page-${page - 1}-${block}"></span>`;

/**
 * The page of each line from the page markers, carried forward from the last
 * one. A line that starts with a marker ("# <span id=…>Title") is on that
 * marker's page. Lines before the first marker are on page 1.
 */
export function pagesFromMarkers(lines: string[]): {
  pages: number[];
  markers: number;
} {
  let page = 1;
  let markers = 0;
  const pages: number[] = [];
  for (const line of lines) {
    const found = [...line.matchAll(MARKER)];
    if (!found.length) {
      pages.push(page);
      continue;
    }
    markers += found.length;
    const first = found[0];
    const leads = !line
      .slice(0, first.index)
      .replace(/^\s*#{0,6}\s*/, '')
      .trim();
    const last = found[found.length - 1];
    const pageOf = (m: RegExpMatchArray) => Number(m[1] ?? m[2]) + 1;
    pages.push(leads ? pageOf(first) : page);
    page = pageOf(last);
  }
  return { pages, markers };
}

/** A heading from marker's `_meta.json` table_of_contents. */
export interface MetaHeading {
  title: string;
  /** 0-based PDF page, as marker writes it. */
  page_id: number;
  /** The heading's level, when marker gives one (its exports so far leave it null). */
  heading_level?: number | null;
}

/**
 * The page of each line from marker's `_meta.json` headings: each heading is
 * matched to the next markdown heading with the same title (within 40
 * headings), and its page carried forward. Unmatched headings are counted.
 */
export function pagesFromMeta(
  lines: string[],
  toc: MetaHeading[],
): { pages: number[]; anchored: number; missed: number } {
  const heads = lines.flatMap((l, i) =>
    l.startsWith('#') ? [[i, titleKey(l)] as const] : [],
  );
  const anchors: [line: number, page: number][] = [];
  let pos = 0;
  let missed = 0;
  for (const t of toc) {
    const k = titleKey(t.title);
    if (!k) continue;
    let hit = -1;
    for (let j = pos; j < Math.min(pos + 40, heads.length); j++) {
      if (
        heads[j][1] === k ||
        (k.length > 12 && heads[j][1].startsWith(k.slice(0, 25)))
      ) {
        hit = j;
        break;
      }
    }
    if (hit < 0) {
      missed++;
      continue;
    }
    anchors.push([heads[hit][0], t.page_id + 1]);
    pos = hit + 1;
  }
  const pages: number[] = [];
  let page = 1;
  let a = 0;
  for (let i = 0; i < lines.length; i++) {
    while (a < anchors.length && anchors[a][0] <= i) page = anchors[a++][1];
    pages.push(page);
  }
  return { pages, anchored: anchors.length, missed };
}

/**
 * Pages from markers, checked against `_meta.json` when both exist: marker's
 * meta can drift by whole chapters while a span is the page itself, so the
 * marker wins wherever the two differ by more than a page.
 */
export function linePages(
  lines: string[],
  toc?: MetaHeading[],
): {
  pages: number[];
  source: 'markers' | 'meta' | 'both' | 'none';
  corrected: number;
} {
  const mk = pagesFromMarkers(lines);
  if (!toc?.length)
    return {
      pages: mk.pages,
      source: mk.markers ? 'markers' : 'none',
      corrected: 0,
    };
  const meta = pagesFromMeta(lines, toc).pages;
  if (!mk.markers) return { pages: meta, source: 'meta', corrected: 0 };
  let corrected = 0;
  const pages = meta.map((p, i) => {
    if (Math.abs(mk.pages[i] - p) > 1 && mk.pages[i] > 1) {
      corrected++;
      return mk.pages[i];
    }
    return p;
  });
  return { pages, source: 'both', corrected };
}
