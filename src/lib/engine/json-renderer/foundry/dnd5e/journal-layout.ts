// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/journal-layout.ts — how a book or adventure splits into
 * journal entries and pages, and where each of its headings lands.
 *
 * INTENT
 *   dnd5e's own books (its rules compendium, the 2024 core rules' module)
 *   are a folder per chapter holding a chapter entry and an entry for
 *   each of the chapter's major sections, a page for each of their
 *   subsections, and smaller headings inside a page's text. This plans
 *   that split without printing anything, so the writers and the links
 *   between documents agree on every id: a `{@book …|chapter|header}` or
 *   `{@area}` link anywhere in the file becomes a link to the entry or
 *   page, and to the heading's anchor inside it.
 *
 * THE SPLIT (the seam: `planBook` is the only place that decides it)
 *   - Each item of the book's `data` (a chapter) is a chapter entry. Text
 *     before its first named section is a page named after the chapter;
 *     a chapter with none has no pages.
 *   - Each named section (`entries` or `section`) of the chapter is an
 *     entry of its own. Text before its first named subsection is a page
 *     named after the section; each named subsection is a page.
 *   - A group of creatures (a section at least half of whose subsections,
 *     and two or more, show a creature's stat block: a creature family,
 *     each member with its own subsections, decision 64) is one page
 *     instead, named after it: its members and their subsections are
 *     headings on it, each reachable by its anchor, as dnd5e's own
 *     bestiary pages a family. A long section with a creature here and
 *     there (a faction's, a location's) keeps a page per subsection.
 *   - Anything unnamed after a section or subsection stays on the page
 *     before it.
 *   - Inside a page, named sections are headings (<h2>, <h3>) down to
 *     `HEADING_LEVELS`; deeper ones are bold lead-ins, as everywhere else.
 *     A group's page goes one level further (`GROUP_HEADING_LEVELS`,
 *     decision 75): its members are <h2>, their subsections <h3>, and the
 *     next level <h4>, so Foundry's page contents list it.
 *   journal.ts writes the entries with dnd5e's table-of-contents flags.
 *
 * ANCHORS
 *   Foundry anchors a page's headings by their text, slugged
 *   ("Dire Straits" is `#dire-straits`); a second heading of the same
 *   text gets "-1". A link to a lead-in, or to anything else without a
 *   heading, goes to its page; a link to a section, to its entry's first
 *   page.
 *
 * REUSE NOTES
 *   - Pure. Ids come from the book's id, the chapter's place, the
 *     section's place and the page's place, so a second export writes
 *     over the first.
 */
import type { BookOrdinal, ResolvedBook } from '../../adventurebook/resolve.ts';
import { cleanTitle, titleName } from '../../core/titles.ts';
import { untag } from '../read/text.ts';
import { stableId } from './ids.ts';

type Obj = Record<string, unknown>;

/** Section levels inside a page that print as headings (<h2>, <h3>). */
export const HEADING_LEVELS = 3;

/** The same on a group's page: members, their subsections and the level
 * below them (<h2>, <h3>, <h4>; decision 75). */
export const GROUP_HEADING_LEVELS = 4;

export interface PagePlan {
  id: string;
  name: string;
  /** The page's entries, as written. */
  entries: unknown[];
  /** The deepest heading level on the page (`HEADING_LEVELS`, or
   * `GROUP_HEADING_LEVELS` on a group's page); deeper sections are bold
   * lead-ins. */
  levels: number;
}

/** One journal entry: the chapter's own, or one of its sections'. */
export interface EntryPlan {
  id: string;
  name: string;
  /** `chapter`: the chapter's own entry, first in its chapter; `section`:
   * a top-level section of it. */
  kind: 'chapter' | 'section';
  /** Its text as written: the chapter's before its first section, or the
   * section's; with anything unnamed after it in the chapter. */
  entries: unknown[];
  /** Those of a section's `entries` that come after it in the chapter. */
  fromChapter?: Set<unknown>;
  pages: PagePlan[];
}

export interface ChapterPlan {
  /** The chapter entry's id. */
  id: string;
  name: string;
  index: number;
  /** Its number in the book's contents ("Ch. 2", "App. A"). */
  ordinal?: BookOrdinal;
  /** The chapter's entry, then an entry per top-level section. */
  entries: EntryPlan[];
  /** Every page of its entries, in reading order. */
  pages: PagePlan[];
}

/** Where a heading or entry landed: its entry, its page (none for an
 * entry with no pages), and its anchor when it is a heading of its own. */
export interface Landing {
  entryId: string;
  /** The page's id; empty when the entry has no pages. */
  pageId: string;
  anchor?: string;
}

export interface BookPlan {
  prop: 'book' | 'adventure';
  /** The book's id, as `{@book}` tags name it. */
  id: string;
  name: string;
  source: string;
  chapters: ChapterPlan[];
  /** chapter index → its titles in reading order (clean name, landing). */
  titles: Map<number, { name: string; at: Landing }[]>;
  /** An entry's `id` (for `{@area}`) → where it landed. */
  areas: Map<string, Landing>;
}

/** A heading's anchor as Foundry slugs it. */
export const slugify = (text: string): string =>
  text
    .replace(/\s+/g, '-')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');

/** A named section that can be an entry, a page or a heading. */
export const isSection = (e: unknown): e is Obj & { name: string } => {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return false;
  const o = e as Obj;
  return (
    (o.type === 'entries' || o.type === 'section') &&
    typeof o.name === 'string' &&
    !!o.name.trim()
  );
};

/** An unnamed `entries` block: its sections can still be headings. */
export const isWrapper = (e: unknown): e is Obj =>
  !!e &&
  typeof e === 'object' &&
  !Array.isArray(e) &&
  (e as Obj).type === 'entries' &&
  !(e as Obj).name;

export const kids = (e: unknown): unknown[] =>
  e && typeof e === 'object' && Array.isArray((e as Obj).entries)
    ? ((e as Obj).entries as unknown[])
    : [];

/** A creature's stat block shown in place (`statblock`, tag `creature`). */
export const isCreatureBlock = (e: unknown): e is Obj & { name: string } => {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return false;
  const o = e as Obj;
  return (
    o.type === 'statblock' &&
    (o.tag === 'creature' || (o.tag == null && o.prop === 'monster')) &&
    typeof o.name === 'string' &&
    !!o.name.trim()
  );
};

/** Whether entries show a creature's stat block, at any depth. */
const showsCreature = (n: unknown): boolean =>
  Array.isArray(n)
    ? n.some(showsCreature)
    : isCreatureBlock(n) ||
      (!!n &&
        typeof n === 'object' &&
        ['entries', 'items'].some((k) => showsCreature((n as Obj)[k])));

/** A group of creatures: a section at least half of whose subsections,
 * and two or more, show a creature's stat block. Written as one page. */
export const isGroup = (e: unknown): boolean => {
  const subs = kids(e).filter(isSection);
  const shown = subs.filter((k) => showsCreature(kids(k))).length;
  return shown > 1 && shown * 2 >= subs.length;
};

/** The plain text of a title ("{@i Lost} Things" is "Lost Things"). */
export const titleText = (name: string): string => untag(name).trim();

/**
 * A book as entries and pages, with every title's landing.
 */
export function planBook(book: ResolvedBook): BookPlan {
  const key = `${book.prop}:${String(book.id).toLowerCase()}`;
  const titles = new Map<number, { name: string; at: Landing }[]>();
  const areas = new Map<string, Landing>();
  const chapters = book.chapters.map((c): ChapterPlan => {
    const ckey = `${key}:${c.index}`;
    const list: { name: string; at: Landing }[] = [];
    titles.set(c.index, list);
    const top = c.entry as Obj;
    const name = c.name || String(top?.name ?? '') || `Chapter ${c.index + 1}`;
    const chapter: EntryPlan = {
      id: stableId(ckey),
      name,
      kind: 'chapter',
      entries: [],
      pages: [],
    };
    const entries = [chapter];
    // Each entry's id key, for its pages' ids.
    const keys = new Map<EntryPlan, string>([[chapter, ckey]]);
    const page = (
      into: EntryPlan,
      title: string,
      levels = HEADING_LEVELS,
    ): PagePlan => {
      const p: PagePlan = {
        id: stableId(`${keys.get(into)}:${into.pages.length}`),
        name: titleText(title) || title,
        entries: [],
        levels,
      };
      into.pages.push(p);
      return p;
    };
    // Heading slugs used on each page, for Foundry's "-1" on a repeat.
    const slugs = new Map<PagePlan, Map<string, number>>();
    const chapterAt: Landing = { entryId: chapter.id, pageId: '' };
    const chapterTitle = top && typeof top === 'object' ? titleName(top) : null;
    if (chapterTitle)
      list.push({ name: cleanTitle(chapterTitle), at: chapterAt });
    if (typeof top?.id === 'string') areas.set(top.id, chapterAt);
    // Unnamed text goes on the page before it, else a page named after
    // the entry it's in.
    let holder = chapter;
    let current: PagePlan | null = null;
    const loose = (e: unknown) => {
      current ??= page(holder, holder.name);
      current.entries.push(e);
      walk([e], 2, holder, current, true);
    };
    for (const e of Array.isArray(top?.entries) ? top.entries : [top]) {
      if (!isSection(e)) {
        holder.entries.push(e);
        if (holder !== chapter) (holder.fromChapter ??= new Set()).add(e);
        loose(e);
        continue;
      }
      // A top-level section is an entry; its sections are its pages.
      holder = {
        id: stableId(`${ckey}:s${entries.length}`),
        name: titleText(e.name) || e.name,
        kind: 'section',
        entries: [...kids(e)],
        pages: [],
      };
      keys.set(holder, `${ckey}:s${entries.length}`);
      entries.push(holder);
      current = null;
      const sectionAt: Landing = { entryId: holder.id, pageId: '' };
      list.push({ name: cleanTitle(e.name), at: sectionAt });
      if (typeof e.id === 'string') areas.set(e.id, sectionAt);
      if (isGroup(e)) {
        // One page; its members are headings on it.
        current = page(holder, e.name, GROUP_HEADING_LEVELS);
        current.entries.push(...kids(e));
        walk(kids(e), 2, holder, current, true);
      } else
        for (const k of kids(e)) {
          if (!isSection(k)) {
            loose(k);
            continue;
          }
          current = page(holder, k.name);
          current.entries.push(...kids(k));
          const at: Landing = { entryId: holder.id, pageId: current.id };
          list.push({ name: cleanTitle(k.name), at });
          if (typeof k.id === 'string') areas.set(k.id, at);
          walk(kids(k), 2, holder, current, true);
        }
      sectionAt.pageId = holder.pages[0]?.id ?? '';
    }
    chapterAt.pageId = chapter.pages[0]?.id ?? '';
    return {
      id: chapter.id,
      name,
      index: c.index,
      ...(c.ordinal && { ordinal: c.ordinal }),
      entries,
      pages: entries.flatMap((x) => x.pages),
    };

    /** Every title under a page. Sections reached only through sections
     * (and unnamed wrappers) are headings down to the page's `levels`. */
    function walk(
      items: unknown[],
      level: number,
      into: EntryPlan,
      p: PagePlan,
      headed: boolean,
    ): void {
      const seen = slugs.get(p) ?? new Map<string, number>();
      slugs.set(p, seen);
      for (const e of items) {
        if (!e || typeof e !== 'object') continue;
        const o = e as Obj;
        const title = titleName(o);
        let at: Landing = { entryId: into.id, pageId: p.id };
        const heading = headed && isSection(o) && level <= p.levels;
        if (heading) {
          const base = slugify(titleText(String(o.name)));
          const n = seen.get(base) ?? 0;
          seen.set(base, n + 1);
          at = { ...at, anchor: n ? `${base}-${n}` : base };
        }
        if (title) list.push({ name: cleanTitle(title), at });
        if (typeof o.id === 'string') areas.set(o.id, at);
        const deeper = isSection(o) ? level + 1 : level;
        const still = headed && (heading || isWrapper(o));
        for (const k of ['entries', 'items']) {
          const v = o[k];
          if (Array.isArray(v)) walk(v, deeper, into, p, still);
        }
      }
    }
  });
  return {
    prop: book.prop,
    id: book.id,
    name: book.name,
    source: book.source,
    chapters,
    titles,
    areas,
  };
}

/** Where a `{@book …|chapter|header|n}` link lands: the chapter's entry,
 * or the nth title of that name in the chapter. */
export function landingOf(
  plan: BookPlan,
  chapter?: number,
  header?: string,
  n = 0,
): Landing | undefined {
  const c = plan.chapters.find((x) => x.index === (chapter ?? 0));
  if (!c) return undefined;
  const first: Landing = {
    entryId: c.id,
    pageId: c.entries[0].pages[0]?.id ?? '',
  };
  if (!header) return first;
  const want = cleanTitle(header);
  const hits = (plan.titles.get(c.index) ?? []).filter((t) => t.name === want);
  return (hits[n] ?? hits[0])?.at ?? first;
}
