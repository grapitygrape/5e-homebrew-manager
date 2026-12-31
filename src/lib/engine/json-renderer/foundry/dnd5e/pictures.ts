// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/pictures.ts — the pictures a file shows with a record: an
 * item's becomes its icon (2026-12-23, decision 106), a creature's or
 * vehicle's go at the end of its biography.
 *
 * A creator's picture sits on a web server that isn't theirs or the
 * table's, so Foundry shouldn't load it from there: it is copied into the
 * Foundry data folder (`IMPORT_FOLDER`) and the document points at the copy.
 * Nothing here can copy a file, so it takes two steps:
 *   1. `addPictures` says on each document which picture to copy and where
 *      to (`ExportedDocument.picture`, `biographyPictures`). For now an
 *      item keeps dnd5e's default icon and a biography is only text.
 *   2. The host copies what it can, then `usePictures` puts in the pictures
 *      that arrived. A copy that fails costs the picture, never a broken
 *      image.
 *
 * Art the file's side data names (`foundryImg`) always wins over an icon.
 */
import type { Rec } from '../../core/copy.ts';
import { imageUrl } from '../../core/doc.ts';
import { parseEntries } from '../../core/entries.ts';
import { fluffIndex, resolveFluffRecords } from '../../core/fluff.ts';
import { filesFinder } from '../../core/page-records.ts';
import { escapeHtml } from '../../core/print/html.ts';
import { imageText } from '../../core/print/text.ts';
import type { Entity } from '../entity.ts';
import { itemFluff } from '../../item/fluff.ts';
import { stableId } from './ids.ts';
import { LORE_PROPS } from './lore.ts';
import { change } from './magic-variant.ts';
import type {
  BiographyPictures,
  ExportedDocument,
  ExportedPack,
  FoundryExportContext,
} from './types.ts';

type Raw = Record<string, any>;

/** Where the copies go, in Foundry's data folder. */
export const IMPORT_FOLDER = 'assets/item-imports';

/** The picture kinds Foundry takes as an icon. Not SVG: a file from the web
 * can carry script. */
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

const biographyOf = (data: Raw): Raw | undefined =>
  data.system?.details?.biography;

/**
 * A record's pictures as they go in a biography, each with its title and
 * artist under it. The picture is a block of its own, as Foundry's editor
 * writes one.
 */
function biographyList(
  rec: Entity,
  prop: string,
  ctx: FoundryExportContext,
): BiographyPictures['list'] {
  const list: BiographyPictures['list'] = [];
  const images = ctx.findFluff?.(LORE_PROPS[prop], rec)?.images ?? [];
  for (const block of images.flatMap((e) => parseEntries(e, 0, {})))
    for (const image of block.kind === 'gallery' ? block.images : [block]) {
      if (image.kind !== 'image') continue;
      const url = imageUrl(image.href, {
        imageHref: (path) => ctx.img?.site?.(path) ?? null,
      });
      const path = url && picturePath(url);
      if (!path || list.some((p) => p.path === path)) continue;
      const words = escapeHtml(imageText(image).trim());
      const alt = escapeHtml(image.alt || String(rec.name ?? ''));
      list.push({
        url,
        path,
        html: `<img src="${path}" class="centered" alt="${alt}">${words && `<p><em>${words}</em></p>`}`,
      });
    }
  return list;
}

/** Says on each document which pictures to copy: for an item's icon the first
 * one its record shows, for a biography all of them. */
export function addPictures(
  packs: ExportedPack[],
  props: ReadonlySet<string>,
  brew: Record<string, unknown>,
  dependencies: unknown[],
  ctx: FoundryExportContext,
): void {
  const arrays = [brew, ...dependencies] as Raw[];
  let index: ReturnType<typeof fluffIndex> | undefined;
  for (const pack of packs)
    for (const doc of pack.documents) {
      const { origin } = doc;
      const biography = biographyOf(doc.data);
      if (origin && LORE_PROPS[origin.prop] && biography) {
        const list = biographyList(origin.record as Entity, origin.prop, ctx);
        if (list.length)
          doc.biographyPictures = {
            under: String(biography.value ?? ''),
            list,
          };
        continue;
      }
      if (!origin || !props.has(origin.prop) || doc.data.img) continue;
      index ??= fluffIndex(
        arrays.flatMap((file) =>
          resolveFluffRecords(
            structuredClone(
              Array.isArray(file?.itemFluff) ? file.itemFluff : [],
            ) as Rec[],
            'itemFluff',
            { fallback: filesFinder('itemFluff', arrays) },
          ),
        ),
      );
      const images = itemFluff(origin.record as Rec, index)?.images;
      const first = (images as Raw[] | undefined)?.find(
        (i) => i?.type === 'image',
      );
      const url = imageUrl(first?.href, {
        imageHref: (path) => ctx.img?.site?.(path) ?? null,
      });
      const path = url && picturePath(url);
      if (path) doc.picture = { url, path };
    }
}

/** The paths of the pictures a document waits for. */
export const picturesOf = (
  doc: ExportedDocument,
): { url: string; path: string }[] => [
  ...(doc.picture && !doc.data.img ? [doc.picture] : []),
  ...(doc.biographyPictures &&
  biographyOf(doc.data)?.value === doc.biographyPictures.under
    ? doc.biographyPictures.list
    : []),
];

/**
 * Puts in the pictures that were copied (`copied`: the paths that are now in
 * Foundry's data folder): an item's as its icon, a biography's at its end. A
 * magic variant's goes on the item it enchants too, as its side data's art
 * does. Returns how many documents got one.
 */
export function usePictures(
  documents: ExportedDocument[],
  copied: ReadonlySet<string>,
): number {
  let set = 0;
  for (const doc of documents) {
    const { data, picture, biographyPictures } = doc;
    const biography = biographyOf(data);
    if (biographyPictures && biography?.value === biographyPictures.under) {
      const html = biographyPictures.list
        .filter((p) => copied.has(p.path))
        .map((p) => p.html)
        .join('');
      if (html) {
        biography.value = biographyPictures.under + html;
        set++;
      }
    }
    if (!picture || !copied.has(picture.path) || data.img) continue;
    data.img = picture.path;
    set++;
    for (const e of (data.effects ?? []) as Raw[]) {
      if (e.type !== 'enchantment') continue;
      const changes = (e.system?.changes ?? []) as Raw[];
      if (changes.some((c) => c.key === 'img')) continue;
      e.system = {
        ...e.system,
        changes: [...changes, change('img', picture.path, 'override')],
      };
    }
  }
  return set;
}
