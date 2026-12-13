// Generated copy, edits will be replaced.
/**
 * src/adventurebook/doc.ts — a book or adventure as one document (decision
 * 32): its header (name, author, published) and its chapters' blocks, every
 * chapter or one, with anchors on headings, tables and pictures (decision
 * 30: the entry's `id`, else a slug of the heading with a count) and
 * `{@area}` tags linked to them. The printers (html.ts, markdown.ts,
 * text.ts) lay it out; `bookContents` is its table of contents.
 */
import { bookOrdinalAbv, type BookOrdinal } from '../core/book-ordinal.ts';
import {
  AREA_TAG,
  inlineText,
  type Block,
  type EmbedBlock,
  type Inline,
  type ListItem,
  type RefNode,
  type RenderOptions,
} from '../core/doc.ts';
import { parseEntries } from '../core/entries.ts';
import { cleanTitle } from '../core/titles.ts';
import { entryIdLookup } from './ids.ts';
import type { BookHeader, ResolvedBook } from './resolve.ts';

export interface BookDocOptions {
  style?: 'classic' | 'one';
  /** Print one chapter (its index in the book), else the whole book. */
  chapter?: number;
}

export interface BookDocChapter {
  index: number;
  name: string;
  ordinal?: BookOrdinal;
  blocks: Block[];
}

export interface BookDoc {
  prop: ResolvedBook['prop'];
  id: string;
  name: string;
  source: string;
  /** "Author · 2014-12-09": what the index gives, empty when nothing. */
  byline: string;
  chapters: BookDocChapter[];
  /** Each entry `id` in the book: the chapter it's in. */
  idChapter: Map<string, number>;
  /** The anchors printed in this document. */
  anchors: Set<string>;
}

const slugOf = (title: string) =>
  cleanTitle(title)
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');

type Titled =
  Extract<Block, { kind: 'section' | 'table' | 'image' }> | ListItem;

/** A title the page counts, and the block or list item it heads. */
export interface TrackedTitle {
  title: Inline[];
  /** Whether the printer added a period to run the name in. */
  runIn: boolean;
  block?: Titled;
}

/**
 * Every title in reading order, as upstream's page tracks them: section
 * headings, list items' names, table captions and picture titles, wherever
 * they sit (list items, table cells, quotes, galleries); not inside
 * embedded records.
 */
export function titledBlocks(blocks: Block[]): TrackedTitle[] {
  const out: TrackedTitle[] = [];
  const walk = (bs: Block[]) => {
    for (const b of bs) {
      if (b.kind === 'section' && b.title?.length)
        out.push({
          title: b.title,
          runIn: b.titleStyle === 'inline',
          block: b,
        });
      else if (b.kind === 'table' && b.caption?.length)
        out.push({ title: b.caption, runIn: false, block: b });
      else if (b.kind === 'image' && b.title?.length)
        out.push({ title: b.title, runIn: false, block: b });
      if (b.kind === 'section' || b.kind === 'quote') walk(b.children);
      else if (b.kind === 'list')
        b.items.forEach((i) => {
          if (i.name?.length)
            out.push({ title: i.name, runIn: true, block: i });
          walk(i.children);
        });
      else if (b.kind === 'table') b.rows.forEach((r) => r.forEach(walk));
      else if (b.kind === 'gallery') walk(b.images);
    }
  };
  walk(blocks);
  return out;
}

/** A tracked title's clean name, as the page compares titles: without the
 * period a run-in name gets in print. */
export function titledName(t: TrackedTitle): string {
  const last = t.title.at(-1);
  const words =
    t.runIn && t.title.length > 1 && last?.kind === 'text' && last.text === '.'
      ? t.title.slice(0, -1)
      : t.title;
  return cleanTitle(inlineText(words));
}

/** Every embedded record in reading order, with the name it shows (what
 * a contents line for a stat block names). */
export function embedBlocks(
  blocks: Block[],
): { name: string; block: EmbedBlock }[] {
  const out: { name: string; block: EmbedBlock }[] = [];
  const walk = (bs: Block[]) => {
    for (const b of bs) {
      if (b.kind === 'embed')
        out.push({ name: cleanTitle(b.displayName ?? b.name), block: b });
      else if (b.kind === 'section' || b.kind === 'quote') walk(b.children);
      else if (b.kind === 'list') b.items.forEach((i) => walk(i.children));
      else if (b.kind === 'table') b.rows.forEach((r) => r.forEach(walk));
    }
  };
  walk(blocks);
  return out;
}

/** Gives every titled block, list item and embed without an anchor a
 * slug of its title, "-2" and on for repeats, never one already in `seen`;
 * adds them to `seen`. */
function fillAnchors(
  blocks: Block[],
  seen: Set<string>,
  counts: Map<string, number>,
) {
  const claim = (target: { anchor?: string }, title: string) => {
    const slug = slugOf(title);
    if (target.anchor || !slug) return;
    let n = counts.get(slug) ?? 0;
    let a = '';
    do a = ++n === 1 ? slug : `${slug}-${n}`;
    while (seen.has(a));
    counts.set(slug, n);
    target.anchor = a;
    seen.add(a);
  };
  for (const t of titledBlocks(blocks))
    if (t.block) claim(t.block, inlineText(t.title));
  for (const e of embedBlocks(blocks)) claim(e.block, e.name);
}

export function toBookDoc(
  book: ResolvedBook,
  opts: BookDocOptions = {},
): BookDoc {
  const ctx = { style: opts.style ?? 'one', anchors: true } as const;
  const { ids } = entryIdLookup(book.chapters.map((c) => c.entry));
  const idChapter = new Map(
    Object.entries(ids).map(([id, info]) => [id, info.chapter]),
  );
  const chapters = book.chapters
    .filter((c) => opts.chapter == null || c.index === opts.chapter)
    .map((c) => ({
      index: c.index,
      name: c.name,
      ...(c.ordinal ? { ordinal: c.ordinal } : {}),
      blocks: parseEntries(c.entry, 0, ctx),
    }));
  // Entry ids first, so a slug never takes one.
  const anchors = new Set<string>();
  const ofIds = (bs: Block[]) => {
    for (const b of bs) {
      if ('anchor' in b && b.anchor) anchors.add(b.anchor);
      if (b.kind === 'section' || b.kind === 'quote') ofIds(b.children);
      else if (b.kind === 'list') b.items.forEach((i) => ofIds(i.children));
      else if (b.kind === 'table') b.rows.forEach((r) => r.forEach(ofIds));
      else if (b.kind === 'gallery') ofIds(b.images);
    }
  };
  chapters.forEach((c) => ofIds(c.blocks));
  const counts = new Map<string, number>();
  for (const c of chapters) fillAnchors(c.blocks, anchors, counts);
  const meta = book.meta as { author?: unknown; published?: unknown };
  return {
    prop: book.prop,
    id: book.id,
    name: book.name,
    source: book.source,
    byline: [meta.author, meta.published]
      .filter((v): v is string => typeof v === 'string' && !!v)
      .join(' · '),
    chapters,
    idChapter,
    anchors,
  };
}

export interface BookRenderOptions extends RenderOptions {
  /** A link to an anchor in a chapter this document doesn't hold (a host
   * that prints a file per chapter), or null for plain text. Default null. */
  chapterHref?: (chapter: number, anchor: string) => string | null;
}

/** `opts` with `{@area}` tags linked: "#anchor" within the document, else
 * through `chapterHref`. Other references go to `opts.href`. */
export function bookRenderOptions(
  doc: BookDoc,
  opts: BookRenderOptions,
): RenderOptions {
  return {
    ...opts,
    href: (ref: RefNode) => {
      if (ref.tag !== AREA_TAG) return opts.href?.(ref) ?? null;
      if (doc.anchors.has(ref.name)) return `#${ref.name}`;
      const ch = doc.idChapter.get(ref.name);
      return ch == null ? null : (opts.chapterHref?.(ch, ref.name) ?? null);
    },
  };
}

export interface BookContentsChapter {
  index: number;
  /** "Ch. 2: The Road", as the page lists it. */
  label: string;
  headers: { text: string; depth: number; anchor?: string }[];
}

const headerOf = (h: BookHeader) =>
  typeof h === 'string'
    ? { text: h, depth: 0, index: 0, statblock: false }
    : {
        text: h.header,
        depth: h.depth ?? 0,
        index: h.index ?? 0,
        statblock: !!h.statblock,
      };

/**
 * The book's table of contents, from its index: each chapter's label and
 * its headers, each with the anchor of the heading it names in `doc` (the
 * index-th of that name in the chapter), when `doc` holds the chapter.
 */
export function bookContents(
  book: ResolvedBook,
  doc: BookDoc,
): BookContentsChapter[] {
  return book.chapters.map((c) => {
    const printed = doc.chapters.find((d) => d.index === c.index);
    const embeds = printed ? embedBlocks(printed.blocks) : [];
    const titled = printed
      ? titledBlocks(printed.blocks).map((t) => ({
          clean: titledName(t),
          anchor: t.block?.anchor,
        }))
      : [];
    return {
      index: c.index,
      label: `${bookOrdinalAbv(c.ordinal)}${c.name}`,
      headers: c.headers.map((raw) => {
        const h = headerOf(raw);
        const clean = cleanTitle(h.text);
        // A stat block's line links to the record shown in place.
        const anchor = h.statblock
          ? embeds.find((e) => e.name === clean)?.block.anchor
          : titled.filter((t) => t.clean === clean)[h.index]?.anchor;
        return { text: h.text, depth: h.depth, ...(anchor ? { anchor } : {}) };
      }),
    };
  });
}
