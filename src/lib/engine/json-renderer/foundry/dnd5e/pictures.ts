// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/pictures.ts — an item's icon from the picture its file
 * shows with it (2026-12-23, decision 106).
 *
 * A creator's picture sits on a web server that isn't theirs or the
 * table's, so Foundry shouldn't load it from there: it is copied into the
 * Foundry data folder (`IMPORT_FOLDER`) and the item points at the copy.
 * Nothing here can copy a file, so it takes two steps:
 *   1. `addPictures` says on each document which picture to copy and where
 *      to (`ExportedDocument.picture`). The document keeps dnd5e's default
 *      icon for now.
 *   2. The host copies what it can, then `usePictures` sets the icon on the
 *      documents whose picture arrived. A copy that fails costs the icon,
 *      never a broken image.
 *
 * Art the file's side data names (`foundryImg`) always wins.
 */
import type { Rec } from '../../core/copy.ts';
import { imageUrl } from '../../core/doc.ts';
import { fluffIndex, resolveFluffRecords } from '../../core/fluff.ts';
import { filesFinder } from '../../core/page-records.ts';
import { itemFluff } from '../../item/fluff.ts';
import { stableId } from './ids.ts';
import { change } from './magic-variant.ts';
import type {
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

/** Says on each item which picture to copy for its icon: the first one its
 * record shows. */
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

/**
 * Sets the icon of each document whose picture was copied (`copied`: the
 * paths that are now in Foundry's data folder). A magic variant's goes on
 * the item it enchants too, as its side data's art does. Returns how many
 * were set.
 */
export function usePictures(
  documents: ExportedDocument[],
  copied: ReadonlySet<string>,
): number {
  let set = 0;
  for (const { data, picture } of documents) {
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
