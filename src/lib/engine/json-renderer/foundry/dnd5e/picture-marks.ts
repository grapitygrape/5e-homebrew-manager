// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/picture-marks.ts — the pictures in a document's text.
 *
 * INTENT
 *   A picture can only be shown once the host has copied it into Foundry
 *   (`pictures.ts`), so a text is written without its pictures and carries a
 *   second version of itself with a mark where each one goes. `withPictures`
 *   turns that into the text with the pictures that arrived; the mark of one
 *   that didn't is taken out, so nothing ever points at a missing file.
 *
 * REUSE NOTES
 *   - Pure. Two ways in: `markPictures` for entries that show pictures between
 *     their paragraphs (a book, a rule), `picturesAfter` for those under a text
 *     (a record's art). `splitPictures` then parts the text from them.
 */
import { imageUrl } from '../../core/doc.ts';
import { parseEntries } from '../../core/entries.ts';
import { escapeHtml } from '../../core/print/html.ts';
import { imageText } from '../../core/print/text.ts';
import type { Entry } from '../../core/types.ts';
import { stableId } from './ids.ts';
import type {
  FoundryExportContext,
  TextPicture,
  TextPictures,
} from './types.ts';

/** Where the copies go, in Foundry's data folder. */
export const IMPORT_FOLDER = 'assets/item-imports';

/** The picture kinds Foundry takes. Not SVG: a file from the web can carry
 * script. */
const PICTURE = /\.(apng|avif|bmp|gif|jpe?g|png|webp)$/i;

/**
 * Where a picture is copied to: its own file name, and a few characters of
 * its address, since two books may both have a "ring.webp". The same address
 * always gives the same path, so items that share a picture share the copy.
 * Undefined when the address names no picture file.
 */
export function picturePath(url: string): string | undefined {
  let file: string;
  try {
    file = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '');
  } catch {
    return undefined;
  }
  const kind = PICTURE.exec(file);
  if (!kind) return undefined;
  const name = file
    .slice(0, kind.index)
    .normalize('NFD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
  // Lower case: Windows sees two names that differ only in case as one.
  const id = stableId(`picture:${url}`).slice(0, 8).toLowerCase();
  return `${IMPORT_FOLDER}/${name || 'item'}-${id}${kind[0].toLowerCase()}`;
}

/** The images of an `image` or `gallery` entry that can be copied. `name`
 * stands in for a picture's own words where it has none. */
export function picturesOfEntry(
  entry: unknown,
  name: string,
  ctx: FoundryExportContext,
): TextPicture[] {
  return parseEntries(entry as Entry, 0, {})
    .flatMap((b) => (b.kind === 'gallery' ? b.images : [b]))
    .flatMap((image) => {
      if (image.kind !== 'image') return [];
      const url = imageUrl(image.href, {
        imageHref: (path) => ctx.img?.site?.(path) ?? null,
      });
      const path = url && picturePath(url);
      if (!path) return [];
      const words = escapeHtml(imageText(image).trim());
      return [
        {
          url,
          path,
          img: `<img src="${path}" class="centered" alt="${escapeHtml(image.alt || name)}">`,
          ...(words && { words }),
        },
      ];
    });
}

// Private-use characters the renderer prints as they are; `linkedHtml` has
// its own two.
const mark = (i: number) => `\uE010${i}\uE011`;
const MARK = /\uE010(\d+)\uE011/g;
const MARKED_PARAGRAPH = /<p>(\uE010\d+\uE011)<\/p>/g;

const isPicture = (o: Record<string, unknown>) =>
  o.type === 'image' || o.type === 'gallery';

/**
 * Entries with a mark in place of each picture that can be copied, added to
 * `list`. One that can't stays as it is, to be counted as left out.
 */
export function markPictures<T>(
  entries: T,
  name: string,
  ctx: FoundryExportContext,
  list: TextPicture[],
): T {
  const walk = (n: unknown): unknown => {
    if (Array.isArray(n)) return n.map(walk);
    if (!n || typeof n !== 'object') return n;
    const o = n as Record<string, unknown>;
    if (isPicture(o)) {
      const found = picturesOfEntry(o, name, ctx);
      if (!found.length) return n;
      const marks = found.map((p) => mark(list.push(p) - 1));
      return marks.length === 1
        ? marks[0]
        : { type: 'entries', entries: marks };
    }
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, walk(v)]));
  };
  return walk(entries) as T;
}

const block = (p: TextPicture) =>
  p.img + (p.words ? `<p><em>${p.words}</em></p>` : '');
const inline = (p: TextPicture) =>
  p.img + (p.words ? ` <em>${p.words}</em>` : '');

/** A marked text with the pictures `has` says are there. */
export function withPictures(
  full: string,
  list: TextPicture[],
  has: (p: TextPicture) => boolean,
): string {
  const put =
    (as: (p: TextPicture) => string) =>
    (_m: string, i: string): string => {
      const p = list[Number(i)];
      return p && has(p) ? as(p) : '';
    };
  return full
    .replace(MARKED_PARAGRAPH, (_m, m: string) => m.replace(MARK, put(block)))
    .replace(MARK, put(inline));
}

/** A printed text's marks taken out, and what puts its pictures in. `at` is
 * where the text is in the document's data. */
export function splitPictures(
  full: string,
  list: TextPicture[],
  at: string,
): { html: string; pictures: TextPictures[] } {
  const html = withPictures(full, list, () => false);
  return {
    html,
    pictures: list.length ? [{ at, under: html, full, list }] : [],
  };
}

/** Marks for pictures one after another, to go under a text; each picture is
 * added to `list`, unless it is there already. */
export function picturesAfter(
  pictures: TextPicture[],
  list: TextPicture[],
): string {
  let html = '';
  for (const p of pictures)
    if (!list.some((q) => q.path === p.path))
      html += `<p>${mark(list.push(p) - 1)}</p>`;
  return html;
}
