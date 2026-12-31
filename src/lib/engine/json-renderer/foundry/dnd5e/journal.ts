// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/journal.ts — a file's books and adventures as journal
 * entries.
 *
 * INTENT
 *   dnd5e's own books (`content24`, the 2024 core rules' module) are a
 *   folder per chapter, holding a chapter entry and an entry per major
 *   section, a text page per subsection, in a compendium dnd5e shows as a
 *   table of contents. This writes a file's books (`book` with `bookData`)
 *   and adventures (`adventure` with `adventureData`) the same way, one
 *   compendium each, as journal-layout.ts plans them; the book's links to
 *   itself become links to the entry, page and heading (journal-links.ts).
 *
 * THE TABLE OF CONTENTS
 *   dnd5e builds it from each entry's `flags.dnd5e`: a chapter entry is
 *   `type: "chapter"` with its `position` (1, 2 … across the compendium)
 *   and `title` ("Ch. 1: …", from the book's contents); a section entry
 *   is `type: "special"`, `append`ed to its chapter's position, `order`ed
 *   after the chapter's own pages. Both list their pages (`showPages`)
 *   and link to the entries before and after (`navigation`). The
 *   compendium's own flag (`display: "table-of-contents"`) is on the
 *   writer in index.ts, for the bridge to set.
 *
 * STAT BLOCKS
 *   A stat block shown in place (`statblock`) of a creature, an item, a
 *   background or a spell is embedded where it stood, as dnd5e's own journals
 *   embed them (`@Embed`, decisions 65, 76, 77 and 81): the document a tag of its
 *   kind links to, the export's own, else the world's. A creature is its
 *   NPC stat block, its name linking to the actor (`caption=false
 *   cite=true statblock`, as the 2024 core books write it); an item or a
 *   background is its description under its name linking to the item
 *   (`caption=false`, as they write a background's; their magic item
 *   lists drop the name too, `cite=false`, only because a heading linking
 *   the item stands above each); a spell the same, with its level, school,
 *   casting time, range, components and duration (`details`). So each section a bookmark opens at a
 *   stat block shows it.
 *
 * WHAT IT LEAVES OUT
 *   A picture with no web address to copy it from (the others are copied,
 *   `picture-marks.ts`), other stat blocks shown in place (records carried
 *   inline…) and one that links nowhere: those are their records' own
 *   documents. Each entry notes how many.
 *
 * REUSE NOTES
 *   - Pure. Each chapter's entries go in a folder named after it ("Ch. 1:
 *     …" when the contents number it); a file with several books in one
 *     compendium puts each book's chapter folders in a folder named after
 *     the book and names each chapter entry "Book: Chapter"
 *     (`folders.ts` makes the folders, in order).
 */
import { BOOK_PROPS } from '../../adventurebook/resolve.ts';
import { bookOrdinalAbv } from '../../core/book-ordinal.ts';
import { embedFromEntry } from '../../core/embed.ts';
import type { EntryObject } from '../../core/types.ts';
import type { ExportFiles } from './index.ts';
import {
  filePlans,
  fileLinks,
  linkedHtml,
  unlinkedNotes,
  type FileLinks,
} from './journal-links.ts';
import {
  HEADING_LEVELS,
  isSection,
  isWrapper,
  kids,
  titleText,
  type BookPlan,
} from './journal-layout.ts';
import { markPictures, splitPictures } from './picture-marks.ts';
import { FLAG_SCOPE } from './spell.ts';
import type {
  ExportedDocument,
  FoundryExport,
  FoundryExportContext,
  TextPicture,
  TextPictures,
} from './types.ts';

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A page's entries as HTML: sections as headings down to `levels` (the
 * page's, `HEADING_LEVELS` by default), the rest printed by the renderer.
 * Mirrors `planBook`'s walk, so anchors match. */
export function pageHtml(
  items: unknown[],
  links: FileLinks,
  level = 2,
  levels = HEADING_LEVELS,
): string {
  let html = '';
  let run: unknown[] = [];
  const flush = () => {
    if (run.length) html += linkedHtml(run, links);
    run = [];
  };
  for (const e of items) {
    if (isSection(e) && level <= levels) {
      flush();
      html += `<h${level}>${escape(titleText(e.name))}</h${level}>`;
      html += pageHtml(kids(e), links, level + 1, levels);
    } else if (isWrapper(e)) {
      flush();
      html += pageHtml(kids(e), links, level, levels);
    } else run.push(e);
  }
  flush();
  return html;
}

type Obj = Record<string, unknown>;

/** How dnd5e's journals embed a stat block, by the tag of its kind:
 * `@Embed`'s options after the UUID. A kind not here stays left out. */
export const EMBED_OPTIONS: Record<string, string> = {
  creature: 'caption=false cite=true statblock',
  item: 'caption=false',
  background: 'caption=false',
  spell: 'caption=false details',
};

/** A stat block shown in place (`statblock`) of a kind `EMBED_OPTIONS`
 * names, as its tag and the tag's inside ("Name|Source"), or null. */
function embeddable(e: unknown): { tag: string; inner: string } | null {
  if (!e || typeof e !== 'object' || Array.isArray(e)) return null;
  const o = e as EntryObject;
  if (o.type !== 'statblock') return null;
  const { tag, name, source } = embedFromEntry(o);
  if (!(tag in EMBED_OPTIONS) || !name.trim()) return null;
  return { tag, inner: `${name}|${source ?? ''}` };
}

/**
 * Entries with each stat block shown in place embedded as dnd5e's
 * journals embed it (`@Embed[uuid options]`, `EMBED_OPTIONS`), where
 * `links` finds the document a tag of its kind links to; a block that
 * links nowhere, or of a kind not embedded, stays, to be left out and
 * noted (decisions 65, 76, 77).
 */
export function embedStatblocks(items: unknown[], links: FileLinks): unknown[] {
  const map = (n: unknown): unknown => {
    const block = embeddable(n);
    if (block) {
      const hit = links.resolve(block.tag, block.inner);
      return hit ? `@Embed[${hit.uuid} ${EMBED_OPTIONS[block.tag]}]` : n;
    }
    if (Array.isArray(n)) return n.map(map);
    if (!n || typeof n !== 'object') return n;
    const o = n as Obj;
    let out: Obj | undefined;
    for (const k of ['entries', 'items'])
      if (Array.isArray(o[k]))
        (out ??= { ...o })[k] = (o[k] as unknown[]).map(map);
    return out ?? n;
  };
  return items.map(map);
}

const LEFT_OUT: Record<string, [string, string]> = {
  image: ['picture', 'pictures'],
  gallery: ['gallery', 'galleries'],
  statblock: ['stat block', 'stat blocks'],
  statblockInline: ['stat block', 'stat blocks'],
};

/** What a chapter's pages hold that a journal page can't show. */
export function leftOut(items: unknown): string[] {
  const counts = new Map<string, number>();
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n !== 'object') return;
    const o = n as Record<string, unknown>;
    const what = typeof o.type === 'string' ? LEFT_OUT[o.type] : undefined;
    if (what) counts.set(what[0], (counts.get(what[0]) ?? 0) + 1);
    for (const k of ['entries', 'items', 'entry', 'rows', 'images'])
      if (k in o) walk(o[k]);
  };
  walk(items);
  const plural = new Map(Object.values(LEFT_OUT));
  return [...counts].map(
    ([what, n]) => `${n} ${n > 1 ? plural.get(what) : what} left out`,
  );
}

/** Where a journal's page has its text. */
export const pageText = (page: number) => `pages.${page}.text.content`;

/** A text to write now; its pictures go in `into`. */
export function take(
  { html, pictures }: ReturnType<typeof splitPictures>,
  into: TextPictures[],
): string {
  into.push(...pictures);
  return html;
}

/** A name not yet used among `used`, numbered after the first. */
const unique = (name: string, used: Set<string>): string => {
  let out = name;
  for (let n = 2; used.has(out.toLowerCase()); n++) out = `${name} (${n})`;
  used.add(out.toLowerCase());
  return out;
};

/**
 * One book's chapters as journal entries, in dnd5e's layout: a folder per
 * chapter holding the chapter's entry (`flags.dnd5e.type` "chapter", its
 * `position` in the compendium's table of contents) and an entry per
 * section ("special", `append`ed to its chapter's place, `order`ed after
 * the chapter's own pages). `position` is how many chapters the
 * compendium's earlier books have.
 */
export function bookDocuments(
  plan: BookPlan,
  links: FileLinks,
  ctx: FoundryExportContext,
  opts: { prefix?: boolean; position?: number } = {},
): ExportedDocument[] {
  const start = opts.position ?? 0;
  // Every entry in reading order, for dnd5e's previous and next links.
  const all = plan.chapters.flatMap((c) => c.entries);
  const folders = new Set<string>();
  return plan.chapters.flatMap((c, i) => {
    const position = start + i + 1;
    const numbered = c.ordinal
      ? `${bookOrdinalAbv(c.ordinal)}${c.name}`
      : undefined;
    const folder = unique(numbered ?? c.name, folders);
    const own = c.entries[0].pages.length;
    return c.entries.map((e, k): ExportedDocument => {
      links.unlinked.clear();
      const chapter = e.kind === 'chapter';
      const name = chapter && opts.prefix ? `${plan.name}: ${e.name}` : e.name;
      const lists = e.pages.map((): TextPicture[] => []);
      const shown = e.pages.map((p, j) =>
        markPictures(embedStatblocks(p.entries, links), p.name, ctx, lists[j]),
      );
      const textPictures: TextPictures[] = [];
      const pages = e.pages.map((p, j) => ({
        _id: p.id,
        name: p.name,
        type: 'text',
        title: { show: true, level: 1 },
        text: {
          format: 1,
          content: take(
            splitPictures(
              pageHtml(shown[j], links, 2, p.levels),
              lists[j],
              pageText(j),
            ),
            textPictures,
          ),
        },
        sort: (j + 1) * 100000,
      }));
      const at = all.indexOf(e);
      const navigation = {
        ...(all[at - 1] && { previous: all[at - 1].id }),
        ...(all[at + 1] && { next: all[at + 1].id }),
      };
      // The table of contents' name for a chapter ("Ch. 1: …").
      const title =
        numbered && (opts.prefix ? `${plan.name}: ${numbered}` : numbered);
      return {
        name,
        folder: opts.prefix ? [plan.name, folder] : [folder],
        data: {
          _id: e.id,
          name,
          pages,
          sort: (k + 1) * 100000,
          flags: {
            [FLAG_SCOPE]: {
              source: plan.source,
              book: plan.id,
              chapter: c.index,
              ...(!chapter && { section: k - 1 }),
              exporter: `${plan.prop}@2`,
            },
            dnd5e: chapter
              ? {
                  type: 'chapter',
                  position,
                  ...(title && { title }),
                  showPages: true,
                  navigation,
                }
              : {
                  type: 'special',
                  append: position,
                  order: (own + k) * 100000,
                  showPages: true,
                  navigation,
                },
          },
        },
        notes: [...leftOut(shown), ...unlinkedNotes(links)],
        ...(textPictures.length && { textPictures }),
      };
    });
  });
}

/** The writer for books (`book`) or adventures (`adventure`). */
export const booksToFoundry =
  (prop: (typeof BOOK_PROPS)[number]) =>
  (
    brew: Record<string, unknown>,
    ctx: FoundryExportContext,
    files: ExportFiles,
  ): { documents: ExportedDocument[]; failed: FoundryExport['failed'] } => {
    const links = fileLinks(brew, ctx, files);
    const plans = filePlans(brew).filter((p) => p.prop === prop);
    const failed: FoundryExport['failed'] = [];
    // A text no index entry names isn't a book the site would show.
    const ids = new Set(plans.map((p) => p.id.toLowerCase()));
    for (const text of (brew[`${prop}Data`] ?? []) as { id?: unknown }[])
      if (!ids.has(String(text?.id ?? '').toLowerCase()))
        failed.push({
          key: prop,
          name: String(text?.id ?? '?'),
          error: `no ${prop} entry in the file names this text's id`,
        });
    // One table of contents for the compendium: each book's chapters
    // after the earlier books'.
    let position = 0;
    const documents = plans.flatMap((plan) => {
      try {
        const docs = bookDocuments(plan, links, ctx, {
          prefix: plans.length > 1,
          position,
        });
        position += plan.chapters.length;
        return docs;
      } catch (err) {
        failed.push({
          key: prop,
          name: plan.name,
          error: err instanceof Error ? err.message : String(err),
        });
        return [];
      }
    });
    return { documents, failed };
  };
