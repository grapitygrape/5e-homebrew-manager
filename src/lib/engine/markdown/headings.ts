// Generated copy of 5e-markdown src/headings.ts. Edit it there and re-sync (SYNCED.json says how).
/**
 * headings.ts — PDF bookmarks matched to markdown headings, and the headings
 * marker missed added back.
 *
 * Books often set chapter titles and location names as artwork, so marker
 * finds no heading there; the PDF's bookmarks still name them. Each bookmark
 * is anchored to a heading on its own page when the line pages are known
 * (repeated titles such as "Area Details" can't pull it into another chapter),
 * or by searching forward when they aren't. A bookmark with no heading gets one:
 * before a paragraph that starts with the title, else before the first heading
 * on its page, else before the page's first paragraph found by its text.
 */
import type { RepairLog } from './log.ts';
import type { Bookmark } from './pdf/types.ts';
import { normWs, stripInline, titleKey } from './text.ts';

export interface AnchoredBookmark extends Bookmark {
  /** The heading line it matched, or null. */
  line: number | null;
}

/**
 * Match bookmarks to heading lines. With `pages` (the page of each line), only
 * headings within `window` pages of the bookmark count, and exact titles are
 * matched before prefixes, so "Millbrook" can't take "Millbrook Chapel"'s
 * heading. Without `pages`, the search runs forward through the file.
 */
export function anchorBookmarks(
  lines: string[],
  bookmarks: Bookmark[],
  pages?: number[],
  window = 1,
): AnchoredBookmark[] {
  const heads = lines.flatMap((l, i) =>
    l.startsWith('#') ? [[i, titleKey(l)] as const] : [],
  );
  const used = new Set<number>();
  const near = (b: Bookmark, i: number) =>
    pages && b.page != null && Math.abs(pages[i] - b.page) <= window;
  let exact: (number | null)[] = [];
  let taken = new Set<number>();
  if (pages) {
    exact = bookmarks.map((b) => {
      const t = titleKey(b.title);
      return t
        ? (heads.find(([i, h]) => h === t && near(b, i))?.[0] ?? null)
        : null;
    });
    taken = new Set(exact.filter((x): x is number => x != null));
  }
  let pos = 0;
  return bookmarks.map((b) => {
    const t = titleKey(b.title);
    let hit: number | undefined;
    if (t && pages) {
      const cands = heads.filter(([i]) => near(b, i) && !used.has(i));
      hit = cands.find(([, h]) => h === t)?.[0];
      hit ??= cands.find(
        ([i, h]) =>
          t.length > 6 &&
          !taken.has(i) &&
          (h.startsWith(t) || (t.startsWith(h) && h.length > 6)),
      )?.[0];
    } else if (t) {
      hit = heads.find(([i, h]) => i >= pos && h === t)?.[0];
      hit ??= heads.find(
        ([i, h]) =>
          i >= pos &&
          t.length > 6 &&
          (h.includes(t) || (t.includes(h) && h.length > 6)),
      )?.[0];
    }
    if (hit != null) {
      used.add(hit);
      pos = hit + 1;
    }
    return {
      ...b,
      title: b.title.replace(/\s+/g, ' ').trim(),
      line: hit ?? null,
    };
  });
}

/** Lines that repeat on two or more pages: running headers and footers. */
export function repeatedLines(pageTexts: string[]): Set<string> {
  const counts = new Map<string, number>();
  for (const text of pageTexts) {
    for (const l of new Set(
      text
        .split('\n')
        .filter((x) => x.trim())
        .map((x) => normWs(x).toLowerCase()),
    ))
      counts.set(l, (counts.get(l) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, n]) => n >= 2).map(([l]) => l));
}

const colonKey = (s: string): string => s.replace(/\s*:\s*/g, ': ');

/** A page-text line that is a header, footer, page number or the bookmark's own title, not body text. */
export function isRunningHeader(
  line: string,
  title: string,
  repeated?: Set<string>,
): boolean {
  const n = normWs(line).toLowerCase();
  if (repeated?.has(n)) return true;
  if (
    /^\d+$/.test(line) ||
    /^\d+\s+[A-Z]/.test(line) ||
    /^[A-Z][^\n]{2,50}\s+\d+$/.test(line)
  )
    return true;
  if (/^Chapter\s+\d+.*?\s+\d+$/i.test(line) || line.includes('...'))
    return true;
  return colonKey(n) === colonKey(title.toLowerCase());
}

export interface InsertHeadingsOptions {
  /** The page of each line; kept in step with the inserted lines. */
  pages?: number[];
  /** Page text by page (index 0 is page 1), for placing a heading by the page's first paragraph. */
  pageTexts?: string[];
  /** Heading level for a bookmark level: default bookmark level 1 → "#", capped at "###". */
  level?: (bookmarkLevel: number) => number;
  log?: RepairLog;
}

const escapeRx = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Add a heading for each bookmark `anchorBookmarks` didn't match. Returns the
 * new lines (and pages, when given). Run `anchorBookmarks` again afterwards
 * for the final anchors.
 */
export function insertMissingHeadings(
  lines: string[],
  anchored: AnchoredBookmark[],
  opts: InsertHeadingsOptions = {},
): { lines: string[]; pages?: number[] } {
  const level = opts.level ?? ((l: number) => Math.min(3, Math.max(1, l)));
  const L = [...lines];
  const P = opts.pages ? [...opts.pages] : undefined;
  const repeated = opts.pageTexts ? repeatedLines(opts.pageTexts) : undefined;
  const existing = new Set(
    L.filter((l) => /^#{1,6}\s/.test(l)).map((l) =>
      colonKey(stripInline(normWs(l.replace(/^#+\s*/, ''))).toLowerCase()),
    ),
  );
  const details: string[] = [];

  const insert = (at: number, b: Bookmark, how: string) => {
    const hashes = '#'.repeat(level(b.level));
    L.splice(at, 0, `${hashes} ${b.title}`, '');
    if (P) P.splice(at, 0, P[at] ?? b.page ?? 1, P[at] ?? b.page ?? 1);
    existing.add(colonKey(normWs(b.title).toLowerCase()));
    details.push(`${hashes} ${b.title} (${how})`);
  };
  // Where the table of contents ends: a page-text search must not land in it.
  const tocEnd = (() => {
    const s = L.findIndex((l) => /^#+\s+Table of Contents\b/i.test(l));
    if (s < 0) return 0;
    const e = L.findIndex((l, i) => i > s && /^#+\s+/.test(l));
    return e < 0 ? 0 : e;
  })();

  for (const b of anchored) {
    if (b.line != null) continue;
    if (existing.has(colonKey(normWs(b.title).toLowerCase()))) continue;
    // 1. A paragraph that starts with the title: "Ashford Manor stands in …"
    const fused = new RegExp(`^${escapeRx(b.title)}\\s+[a-z]`);
    const f = L.findIndex(
      (l, i) => fused.test(l) && (i === 0 || !L[i - 1].trim()),
    );
    if (f >= 0) {
      insert(f, b, 'before the paragraph that starts with it');
      continue;
    }
    if (b.page == null) continue;
    // 2. Line pages known: before the first heading on the page, else its first line.
    if (P) {
      let at = L.findIndex((l, i) => P[i] === b.page && l.startsWith('#'));
      if (at < 0) at = P.findIndex((p) => p === b.page);
      if (at >= 0) {
        insert(at, b, `p. ${b.page}`);
        continue;
      }
    }
    // 3. Page text known: before the first of the page's paragraphs found in the markdown.
    const text = opts.pageTexts?.[b.page - 1];
    if (!text) continue;
    const cands = text
      .split('\n')
      .map((l) => l.trim())
      .filter(
        (l) => l && !isRunningHeader(l, b.title, repeated) && l.length >= 24,
      )
      .slice(0, 6);
    let placed = false;
    for (const cand of cands) {
      const words = (normWs(cand).match(/[A-Za-z0-9]+/g) ?? []).map(escapeRx);
      // From the first word, or the second when a drop cap split the first.
      for (const start of [0, 1]) {
        const w = words.slice(start, start + 5);
        if (w.length < 3) continue;
        const rx = new RegExp(
          `^[^\\n#|][^\\n]{0,50}?\\b${w.join('[^\\n]{1,14}?')}`,
        );
        const at = L.findIndex(
          (l, i) => i >= tocEnd && (i === 0 || !L[i - 1].trim()) && rx.test(l),
        );
        if (at >= 0) {
          insert(at, b, `p. ${b.page}`);
          placed = true;
          break;
        }
      }
      if (placed) break;
    }
  }
  opts.log?.add(
    'bookmark-headings',
    'headings added from PDF bookmarks',
    details.length,
    details.slice(0, 25),
  );
  return { lines: L, ...(P && { pages: P }) };
}
