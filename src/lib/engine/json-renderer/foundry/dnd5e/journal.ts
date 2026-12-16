// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/journal.ts — a file's books and adventures as journal
 * entries.
 *
 * INTENT
 *   dnd5e's own books are journal entries (`content24`): one per chapter,
 *   a text page for each of its sections, the smaller headings inside a
 *   page. This writes a file's books (`book` with `bookData`) and
 *   adventures (`adventure` with `adventureData`) the same way, one
 *   compendium each, as journal-layout.ts plans them; the book's links to
 *   itself become links to the page and heading (journal-links.ts).
 *
 * WHAT IT LEAVES OUT
 *   Pictures and maps (`image`, `gallery`) and stat blocks shown in place
 *   (`statblock`): the first need the files hosted somewhere, the second
 *   are the creatures' own documents. Each chapter notes how many.
 *
 * REUSE NOTES
 *   - Pure. A file with several books in one compendium names each
 *     chapter "Book: Chapter" and puts each book's chapters in a folder
 *     named after the book (`folders.ts` makes it).
 */
import { BOOK_PROPS } from '../../adventurebook/resolve.ts';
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
import { FLAG_SCOPE } from './spell.ts';
import type {
  ExportedDocument,
  FoundryExport,
  FoundryExportContext,
} from './types.ts';

const escape = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A page's entries as HTML: sections as headings down to
 * `HEADING_LEVELS`, the rest printed by the renderer. Mirrors
 * `planBook`'s walk, so anchors match. */
export function pageHtml(
  items: unknown[],
  links: FileLinks,
  level = 2,
): string {
  let html = '';
  let run: unknown[] = [];
  const flush = () => {
    if (run.length) html += linkedHtml(run, links);
    run = [];
  };
  for (const e of items) {
    if (isSection(e) && level <= HEADING_LEVELS) {
      flush();
      html += `<h${level}>${escape(titleText(e.name))}</h${level}>`;
      html += pageHtml(kids(e), links, level + 1);
    } else if (isWrapper(e)) {
      flush();
      html += pageHtml(kids(e), links, level);
    } else run.push(e);
  }
  flush();
  return html;
}

const LEFT_OUT: Record<string, [string, string]> = {
  image: ['picture', 'pictures'],
  gallery: ['gallery', 'galleries'],
  statblock: ['stat block', 'stat blocks'],
  statblockInline: ['stat block', 'stat blocks'],
};

/** What a chapter's pages hold that a journal page can't show. */
function leftOut(items: unknown): string[] {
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

/** One book's chapters as journal entries. */
export function bookDocuments(
  plan: BookPlan,
  links: FileLinks,
  opts: { prefix?: boolean; order?: number } = {},
): ExportedDocument[] {
  const order = opts.order ?? 0;
  return plan.chapters.map((c, i) => {
    links.unlinked.clear();
    const name = opts.prefix ? `${plan.name}: ${c.name}` : c.name;
    const pages = c.pages.map((p, j) => ({
      _id: p.id,
      name: p.name,
      type: 'text',
      title: { show: true, level: 1 },
      text: { format: 1, content: pageHtml(p.entries, links) },
      sort: (j + 1) * 100000,
    }));
    const prev = plan.chapters[i - 1];
    const next = plan.chapters[i + 1];
    return {
      name,
      ...(opts.prefix && { folder: [plan.name] }),
      data: {
        _id: c.id,
        name,
        pages,
        sort: (order * 1000 + i + 1) * 100000,
        flags: {
          [FLAG_SCOPE]: {
            source: plan.source,
            book: plan.id,
            chapter: c.index,
            exporter: `${plan.prop}@1`,
          },
          // dnd5e's journal sheet links a chapter to its neighbours.
          dnd5e: {
            type: 'chapter',
            navigation: {
              ...(prev && { previous: prev.id }),
              ...(next && { next: next.id }),
            },
          },
        },
      },
      notes: [
        ...leftOut(c.pages.map((p) => p.entries)),
        ...unlinkedNotes(links),
      ],
    };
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
    const documents = plans.flatMap((plan, order) => {
      try {
        return bookDocuments(plan, links, {
          prefix: plans.length > 1,
          order,
        });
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
