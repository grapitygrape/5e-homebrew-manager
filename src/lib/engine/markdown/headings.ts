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

/** A stat block's size and type line ("Medium Monstrosity", "Swarm of Tiny Beasts"). */
const SIZE_TYPE =
  /^\W*(swarm of )?(tiny|small|medium|large|huge|gargantuan)\b/i;

/** A line that starts with a page marker: marker's span or picture name (`page-35`, `_page_35_` is page 36). */
const LEADING_MARKER =
  /^\s*(?:#{1,6}\s*)?(?:<span id="page-(\d+)|!\[[^\]]*\]\(_page_(\d+)_)/;

const escapeRx = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A paragraph's first letters and digits, lowercased: for finding it in a page's text. */
const textKey = (s: string, n = 30): string =>
  titleKey(s.replace(/<[^>]+>/g, '')).slice(0, n);

/** A quote ("…" in quotation marks) or its attribution line ("— Name"). */
const isQuoteLine = (l: string): boolean => {
  const s = stripInline(l.replace(/<[^>]+>/g, '')).trim();
  return /^["“]/.test(s) || /^[—–]\s*[A-Z]/.test(s);
};

/**
 * Add a heading for each bookmark `anchorBookmarks` didn't match. Returns the
 * new lines (and pages, when given). Run `anchorBookmarks` again afterwards
 * for the final anchors.
 *
 * With the page text, a title printed as text on its page places the heading
 * before the first paragraph printed after it (a quote and its attribution
 * printed after the title, which marker may set just before that paragraph,
 * go under the heading too); when the line before that paragraph already is
 * the title (a heading whose line page was off, or the title as a plain
 * line), that line becomes the heading. Otherwise, as without the page text:
 * before a paragraph that starts with the title, else before the first
 * heading on the page, else before the page's first paragraph found by its
 * text. A heading never goes before the line of the bookmark before it, nor
 * after the line of its first child (a bookmark after it with a deeper level).
 *
 * A bookmark found at a heading on a later page than its own, past one of its
 * children's headings (its title as a map label), counts as missing: it gets a
 * heading of its own, and the label stays. For a bookmark with children the
 * page text is tried before the line pages, since marker often sets a page's
 * opening quote and paragraph with the page before's lines.
 *
 * A bookmark found at a stat block's name whose page prints the title over
 * prose that the markdown has before the block (the title was art) gets a
 * heading before that prose too, so its section holds the description. When
 * marker lost that page's text (only its picture is left) and the block is on
 * a later page, the heading goes at the page's first line instead.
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
  // Where each bookmark is now: anchored ones move down as headings are inserted above them.
  const where: (number | null)[] = anchored.map((b) => b.line);

  const insert = (
    k: number,
    at: number,
    b: Bookmark,
    how: string,
    page?: number,
  ) => {
    const hashes = '#'.repeat(level(b.level));
    L.splice(at, 0, `${hashes} ${b.title}`, '');
    if (P) {
      const p = page ?? P[at] ?? b.page ?? 1;
      P.splice(at, 0, p, p);
    }
    for (let j = 0; j < where.length; j++)
      if (where[j] != null && where[j]! >= at) where[j]! += 2;
    where[k] = at;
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
  /**
   * The first line after `lo` that starts with a page-text line: a heading of
   * that title, or a paragraph that starts with its words (from the second
   * word when a drop cap split the first). Lines under 24 characters only
   * match a heading, within a page of the bookmark.
   */
  const findLine = (
    cands: string[],
    lo: number,
    near: (i: number, window: number) => boolean,
    headingOnly?: (cand: string) => boolean,
    hi = Infinity,
  ): number => {
    for (const cand of cands) {
      const key = titleKey(cand);
      if (key.length >= 4) {
        const h = L.findIndex(
          (l, i) =>
            i > lo &&
            i < hi &&
            i >= tocEnd &&
            /^#{1,6}\s/.test(l) &&
            near(i, 1) &&
            titleKey(l) === key,
        );
        if (h >= 0) return h;
      }
      if (cand.length < 24 || headingOnly?.(cand)) continue;
      const words = (normWs(cand).match(/[A-Za-z0-9]+/g) ?? []).map(escapeRx);
      const tries = [words, words.slice(1)];
      // a drop cap the page text sets apart ("A longside") is one word in the markdown ("Alongside"): from the word after
      if (/^[A-Z]$/.test(words[0] ?? '')) tries.push(words.slice(2));
      for (const ws of tries) {
        const w = ws.slice(0, 5);
        if (w.length < 3) continue;
        const rx = new RegExp(
          `^[^\\n#|][^\\n]{0,50}?\\b${w.join('[^\\n]{1,14}?')}`,
        );
        const at = L.findIndex(
          (l, i) =>
            i > lo &&
            i < hi &&
            i >= tocEnd &&
            (i === 0 || !L[i - 1].trim()) &&
            near(i, 2) &&
            rx.test(l),
        );
        if (at >= 0) return at;
      }
    }
    return -1;
  };
  const prevLine = (i: number) => {
    let j = i - 1;
    while (j >= 0 && !L[j].trim()) j--;
    return j;
  };

  /**
   * The bookmark's title as a line of its page's text (or the next page's,
   * when the bookmark points at a page of art): the lines printed after it,
   * and those printed before it.
   */
  const afterTitle = (
    b: Bookmark,
  ): { page: number; after: string[]; before: string[] } | null => {
    const key = titleKey(b.title);
    if (!key || b.page == null || !opts.pageTexts) return null;
    for (const page of [b.page, b.page + 1]) {
      const tl = (opts.pageTexts[page - 1] ?? '')
        .split('\n')
        .map((l) => l.trim());
      const ti = tl.findIndex((l) => titleKey(l) === key);
      if (ti >= 0)
        return { page, after: tl.slice(ti + 1), before: tl.slice(0, ti) };
    }
    return null;
  };
  /** A list item in the page text or the markdown: a bullet glyph, or "-", "*", "•" and a space. */
  const isBullet = (l: string): boolean => /^(?:[-*•▪●■]|[a-z])\s/.test(l);
  /**
   * The line the page text says the bookmark's section starts at, between
   * `lo` and `hi`: a heading or paragraph printed after the title. With
   * `first`, only the first full line after the title counts, and only as a
   * paragraph that isn't a list item (the stricter test for moving a heading).
   */
  const byPageText = (
    b: Bookmark,
    t: { page: number; after: string[] },
    lo: number,
    hi = Infinity,
    first = false,
  ): number => {
    let cands = t.after
      .filter((l) => l && !isRunningHeader(l, b.title))
      .slice(0, 8);
    if (first) {
      const c = cands.find((l) => l.length >= 24);
      if (!c || isBullet(c) || isRunningHeader(c, b.title, repeated)) return -1;
      cands = [c];
    } else cands = cands.filter((l) => !isBullet(l));
    // (moving a heading, the search runs only between the bookmark before and the heading: line pages can be off there)
    const near = (i: number, window: number) =>
      first || !P || Math.abs(P[i] - t.page) <= window;
    // a line repeated on other pages (a running header, or a name a stat block repeats) only matches a heading
    let at = findLine(
      cands,
      lo,
      near,
      (l) => isRunningHeader(l, b.title, repeated),
      hi,
    );
    // A line of prose that other pages repeat word for word ("You gain a +1 bonus to attack and
    // damage rolls made with") is common wording, not a running header. When marker lost the
    // lines printed before it and nothing else was found, it places the heading, on the title's
    // own page only.
    if (at < 0 && !first && repeated) {
      const prose = cands.filter(
        (l) =>
          repeated.has(normWs(l).toLowerCase()) &&
          !isRunningHeader(l, b.title) &&
          (l.match(/[A-Za-z]+/g) ?? []).length >= 6,
      );
      if (prose.length)
        at = findLine(prose, lo, (i) => !P || P[i] === t.page, undefined, hi);
    }
    if (first && at >= 0 && (/^#{1,6}\s/.test(L[at]) || isBullet(L[at])))
      return -1;
    return at;
  };
  /** Back over a quote and its attribution, printed after the title, that marker set before the first paragraph. */
  const withQuotes = (at: number, after: string[], lo: number): number => {
    const body = titleKey(after.join(' '));
    for (let n = 0; n < 3; n++) {
      const j = prevLine(at);
      if (j <= lo || !isQuoteLine(L[j]) || !body.includes(textKey(L[j]))) break;
      at = j;
    }
    return at;
  };
  const nextLine = (i: number) => {
    let j = i + 1;
    while (j < L.length && !L[j].trim()) j++;
    return j;
  };

  /** The line of the bookmark before the k-th (when the two are in page order): a heading goes after it. */
  const lowerBound = (k: number): number => {
    const b = anchored[k];
    for (let j = k - 1; j >= 0; j--) {
      if (where[j] == null) continue;
      const pb = anchored[j].page;
      return pb == null || b.page == null || pb <= b.page ? where[j]! : -1;
    }
    return -1;
  };

  /** The first line among the k-th bookmark's children (the bookmarks after it with a deeper level) that have one. */
  const firstChild = (k: number): number | undefined => {
    let hi: number | undefined;
    for (
      let j = k + 1;
      j < anchored.length && anchored[j].level > anchored[k].level;
      j++
    ) {
      const w = where[j];
      if (w != null && (hi == null || w < hi)) hi = w;
    }
    return hi;
  };

  for (const [k, b] of anchored.entries()) {
    // Its heading goes before its children's: "Old Mill" never after its "Overview".
    const child = firstChild(k);
    // A bookmark found at a heading on a later page than its own, after one of its children's
    // headings: a map label of its title ("Old Mill" over the map, past its "Overview"), not
    // its section's start. It gets a heading of its own; the label stays.
    const label =
      b.line != null &&
      child != null &&
      where[k] != null &&
      where[k]! > child &&
      P != null &&
      b.page != null &&
      P[where[k]!] > b.page;
    if (b.line != null && !label) continue;
    // (a heading may go just before the child's: the bound is the line after it)
    const hi = child != null ? child + 1 : Infinity;
    const lo = lowerBound(k);
    let t = afterTitle(b);
    // the page text gives the title just before its first child's ("Old Mill", "Overview"), its
    // opening quote and paragraph before both: the title is art set out of order, not where the
    // section starts (the page's first lines are). A child's title repeats on other pages:
    // only page numbers and the like are skipped.
    const next = anchored[k + 1];
    if (
      t &&
      child != null &&
      next.level > b.level &&
      titleKey(t.after.find((l) => l && !isRunningHeader(l, b.title)) ?? '') ===
        titleKey(next.title)
    )
      t = null;
    // 0. The title printed as text on its page: before the paragraph printed after it.
    if (t) {
      const at = byPageText(b, t, lo, hi);
      if (at >= 0) {
        const key = titleKey(b.title);
        const before = prevLine(at);
        if (before > lo && titleKey(L[before]) === key) {
          // The title is there already: a heading whose line page was off, or a plain line.
          if (!/^#{1,6}\s/.test(L[before])) {
            L[before] = `${'#'.repeat(level(b.level))} ${b.title}`;
            details.push(`${L[before]} (p. ${t.page}, its title line)`);
          }
          if (P) P[before] = t.page;
          where[k] = before;
          existing.add(colonKey(normWs(b.title).toLowerCase()));
          continue;
        }
        insert(
          k,
          withQuotes(at, t.after, lo),
          b,
          `p. ${t.page}, before its first paragraph`,
          t.page,
        );
        continue;
      }
    }
    // a heading of the title elsewhere may be its own, its line page off; not one past its children
    const key = titleKey(b.title);
    if (
      existing.has(colonKey(normWs(b.title).toLowerCase())) &&
      (child == null ||
        L.some(
          (l, i) =>
            i > lo && i < child && /^#{1,6}\s/.test(l) && titleKey(l) === key,
        ))
    )
      continue;
    // 1. A paragraph that starts with the title: "Ashford Manor stands in …"
    const fused = new RegExp(`^${escapeRx(b.title)}\\s+[a-z]`);
    const f = L.findIndex(
      (l, i) =>
        i > lo && i < hi && fused.test(l) && (i === 0 || !L[i - 1].trim()),
    );
    if (f >= 0) {
      insert(k, f, b, 'before the paragraph that starts with it');
      continue;
    }
    if (b.page == null) continue;
    // 2. Line pages known: before the first heading on the page, else its first line.
    const byLines = (): boolean => {
      if (!P) return false;
      let at = L.findIndex(
        (l, i) => i > lo && i < hi && P[i] === b.page && l.startsWith('#'),
      );
      if (at < 0) at = P.findIndex((p, i) => i > lo && i < hi && p === b.page);
      if (at < 0) return false;
      insert(k, at, b, `p. ${b.page}`);
      return true;
    };
    // 3. Page text known: before the first of the page's paragraphs found in the markdown
    // (for a heading kept before its children, the next page's when its own is art).
    const byText = (): boolean => {
      const paragraphs = (page: number) =>
        (opts.pageTexts?.[page - 1] ?? '')
          .split('\n')
          .map((l) => l.trim())
          .filter(
            (l) =>
              l && !isRunningHeader(l, b.title, repeated) && l.length >= 24,
          )
          .slice(0, 6);
      let page = b.page!;
      let cands = paragraphs(page);
      if (!cands.length && child != null) cands = paragraphs(++page);
      if (!cands.length) return false;
      let at = findLine(cands, lo, () => true, undefined, hi);
      if (at < 0) return false;
      // before its children, the page's opening quote goes under the heading too (one with "..." isn't a candidate)
      if (child != null)
        at = withQuotes(at, opts.pageTexts![page - 1].split('\n'), lo);
      insert(k, at, b, `p. ${page}`, child != null ? page : undefined);
      return true;
    };
    // Before its children, the page text goes first: the line pages there are often the page
    // before's (marker set the page's opening lines, a quote and the first paragraph, ahead of its
    // first heading), and the first heading on the page is the child's.
    if (child != null) byText() || byLines();
    else byLines() || byText();
  }

  // A bookmark's heading that marker set after its section, with nothing under it before the next
  // bookmark's heading: moved to where the page text says the section starts.
  for (const [k, b] of anchored.entries()) {
    if (b.line == null || where[k] == null) continue;
    const t = afterTitle(b);
    if (!t) continue;
    const h = where[k]!;
    const nx = nextLine(h);
    // stranded: the next line is another bookmark's heading (marker's heading levels can't tell a section from its subsection)
    if (nx < L.length && !where.includes(nx)) continue;
    const lo = lowerBound(k);
    let at = byPageText(b, t, lo, h, true);
    if (at < 0) continue;
    at = withQuotes(at, t.after, lo);
    const line = L[h];
    const end = h + 1 < L.length && !L[h + 1].trim() ? h + 2 : h + 1;
    L.splice(h, end - h);
    L.splice(at, 0, line, '');
    if (P) {
      P.splice(h, end - h);
      P.splice(at, 0, t.page, t.page);
    }
    for (let j = 0; j < where.length; j++) {
      const w = where[j];
      if (w == null || j === k) continue;
      // lines between the new place and the old one move down by the two inserted
      if (w >= at && w < h) where[j] = w + 2;
      else if (w > h) where[j] = w - (end - h) + 2;
    }
    where[k] = at;
    details.push(`${line} (p. ${t.page}, moved up to its first paragraph)`);
  }

  /** A line's page: the one its leading page marker names, else its line page (which can carry the page before on to a marker line). */
  const pageAt = (i: number): number | undefined => {
    const m = LEADING_MARKER.exec(L[i]);
    return m ? Number(m[1] ?? m[2]) + 1 : P?.[i];
  };
  /**
   * Where the k-th bookmark's section starts when its title's page lost its text in the markdown
   * (its description gone, its picture left) and its heading `h` is on a later page: the first
   * line of the title's page after the bookmark before, past any lines the page prints before
   * the title (the section before running on). "Mire Beast" on page 4, its block on page 5:
   * before page 4's picture, not at the block. -1 when the heading is on the title's page, the
   * bookmark before is on that page too (where its section ends can't be told), the page has no
   * line there, or another bookmark's heading is in between (its section, not this one's).
   */
  const pageStart = (
    k: number,
    b: Bookmark,
    t: { page: number; before: string[] },
    lo: number,
    h: number,
  ): number => {
    if (!P || !(P[h] > t.page)) return -1;
    let j = k - 1;
    while (j >= 0 && where[j] == null) j--;
    if (j >= 0 && !((anchored[j].page ?? t.page) < t.page)) return -1;
    let s = lo + 1;
    while (s < h && (!L[s].trim() || (pageAt(s) ?? 0) < t.page)) s++;
    if (s >= h || pageAt(s) !== t.page) return -1;
    if (where.some((w) => w != null && w >= s && w < h)) return -1;
    // the lines the page prints before the title stay in the section before
    const body = titleKey(
      t.before
        .filter((l) => l && !isRunningHeader(l, b.title, repeated))
        .join(' '),
    );
    let at = s;
    for (let i = s; i < h; i++) {
      const key = textKey(L[i]);
      if (key.length >= 12 && body.includes(key)) at = nextLine(i);
    }
    return at < h ? at : -1;
  };

  // A bookmark found at a stat block's name (the next line a creature's size and type) when
  // its page prints the title over prose the markdown has before the block (the title set as
  // art): a heading of the title before that prose, so the creature's section holds its
  // description. The block keeps its own name line.
  for (const [k, b] of anchored.entries()) {
    if (b.line == null || where[k] == null) continue;
    const h = where[k]!;
    const nx = nextLine(h);
    if (nx >= L.length || !SIZE_TYPE.test(stripInline(L[nx]))) continue;
    const t = afterTitle(b);
    // the title the page prints over the block itself (its name, then its size and type): no description before it
    if (!t || SIZE_TYPE.test(t.after.find((l) => l.trim()) ?? '')) continue;
    // two bookmarks on one page that marker set in the other order ("Hollow
    // Knight" then "Fen Witch" in the outline, the witch first in the markdown):
    // the search starts after the nearest earlier bookmark set before the block
    let lo = lowerBound(k);
    if (lo >= h) {
      lo = -1;
      for (let j = k - 1; j >= 0; j--) {
        const w = where[j];
        if (w == null || w >= h) continue;
        const pb = anchored[j].page;
        if (pb == null || b.page == null || pb <= b.page) lo = w;
        break;
      }
    }
    let at = byPageText(b, t, lo, h, true);
    const described = at >= 0;
    let how = `p. ${t.page}, before its description (the stat block's name was its only heading)`;
    if (!described) {
      // the description isn't in the markdown: the title's page lost its text
      at = pageStart(k, b, t, lo, h);
      how = `p. ${t.page}, at its page's first line (the page's text is missing, the stat block's name was its only heading)`;
    }
    if (at < 0 || SIZE_TYPE.test(stripInline(L[at]))) continue;
    const key = titleKey(b.title);
    let had = false;
    for (let i = at; i > lo && i >= 0; i--)
      if (/^#{1,6}\s/.test(L[i])) {
        had = titleKey(L[i]) === key;
        break;
      }
    if (had) continue;
    insert(k, described ? withQuotes(at, t.after, lo) : at, b, how, t.page);
  }
  opts.log?.add(
    'bookmark-headings',
    'headings added from PDF bookmarks',
    details.length,
    details.slice(0, 25),
  );
  return { lines: L, ...(P && { pages: P }) };
}
