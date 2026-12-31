// Generated copy, edits will be replaced.
/**
 * src/foundry/dnd5e/pictures.ts — the pictures a file shows with a record: an
 * item's becomes its icon (2026-12-23, decision 106), an actor's its portrait
 * and token, and the rest stand in the document's texts (`record-lore.ts`,
 * `journal.ts`).
 *
 * A creator's picture sits on a web server that isn't theirs or the
 * table's, so Foundry shouldn't load it from there: it is copied into the
 * Foundry data folder (`IMPORT_FOLDER`) and the document points at the copy.
 * Nothing here can copy a file, so it takes two steps:
 *   1. The export says on each document which pictures to copy and where
 *      to (`ExportedDocument.picture`, `token`, `textPictures`). For now the
 *      document keeps dnd5e's default art and its texts have none.
 *   2. The host copies what it can, then `usePictures` puts in the pictures
 *      that arrived. A copy that fails costs the picture, never a broken
 *      image.
 *
 * Art the file's side data names (`foundryImg`) always wins.
 */
import { imageUrl, type MediaHref } from '../../core/doc.ts';
import type { Entity } from '../entity.ts';
import { loreImages } from './lore.ts';
import { change } from './magic-variant.ts';
import { picturePath, picturesOfEntry, withPictures } from './picture-marks.ts';
import type {
  ExportedDocument,
  ExportedPack,
  FoundryExportContext,
  TextPictures,
} from './types.ts';

export { IMPORT_FOLDER } from './picture-marks.ts';

type Raw = Record<string, any>;
interface Copy {
  url: string;
  path: string;
}

/** Where the site keeps the tokens it has itself, by kind. */
const TOKEN_FOLDER: Record<string, string> = {
  monster: 'bestiary/tokens',
  vehicle: 'vehicles/tokens',
  object: 'objects/tokens',
};

/** A name as the site's token files have it: no accents, no quotes. */
const tokenName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/Æ/g, 'AE')
    .replace(/æ/g, 'ae')
    .replace(/"/g, '');

/**
 * The token art a record names, in the order the site looks: an address of
 * its own, another record's token, a picture. A bare `hasToken` says only that
 * the site has a file for it, which it hasn't for homebrew.
 */
function tokenOf(
  rec: Entity,
  prop: string,
  ctx: FoundryExportContext,
): Copy | undefined {
  const folder = TOKEN_FOLDER[prop];
  if (!folder) return undefined;
  const other = rec.token as { name?: string; source?: string } | undefined;
  const href = (
    rec.tokenUrl
      ? { type: 'external', url: String(rec.tokenUrl) }
      : other?.name && other.source
        ? {
            type: 'internal',
            path: `${folder}/${other.source}/${tokenName(other.name)}.webp`,
          }
        : rec.tokenHref
  ) as MediaHref | undefined;
  const url = imageUrl(href, {
    imageHref: (path) => ctx.img?.site?.(path) ?? null,
  });
  const path = url && picturePath(url);
  return path ? { url, path } : undefined;
}

/** Says on each document which pictures to copy for its art: an item's icon
 * and an actor's portrait are the first its record shows. */
export function addPictures(
  packs: ExportedPack[],
  itemProps: ReadonlySet<string>,
  ctx: FoundryExportContext,
): void {
  for (const pack of packs) {
    const actors = pack.documentName === 'Actor';
    for (const doc of pack.documents) {
      const { origin } = doc;
      if (!origin || !(actors || itemProps.has(origin.prop))) continue;
      const rec = origin.record as Entity;
      const token = actors ? tokenOf(rec, origin.prop, ctx) : undefined;
      if (token) doc.token = token;
      if (doc.data.img) continue;
      const [first] = loreImages(rec, origin.prop, ctx).flatMap((e) =>
        picturesOfEntry(e, String(rec.name ?? ''), ctx),
      );
      if (first) doc.picture = { url: first.url, path: first.path };
      else if (token) doc.picture = token;
    }
  }
}

/** The object and key a text is under (`TextPictures.at`). */
function place(data: Raw, at: string): [Raw | undefined, string] {
  const keys = at.split('.');
  const last = keys.pop()!;
  return [keys.reduce<Raw | undefined>((o, k) => o?.[k], data), last];
}

/** The texts still as exported: one edited in Foundry has its own pictures. */
const untouched = (doc: ExportedDocument): TextPictures[] =>
  (doc.textPictures ?? []).filter(({ at, under }) => {
    const [holder, key] = place(doc.data, at);
    return (holder?.[key] ?? '') === under;
  });

/** The token art still to be set; undefined when the document has some. */
const wantsToken = (data: Raw): Raw | undefined =>
  data.prototypeToken && !data.prototypeToken.texture?.src
    ? data.prototypeToken
    : undefined;

/** The paths of the pictures a document waits for. */
export const picturesOf = (doc: ExportedDocument): Copy[] => [
  ...(doc.picture && !doc.data.img ? [doc.picture] : []),
  ...(doc.token && wantsToken(doc.data) ? [doc.token] : []),
  ...untouched(doc).flatMap((t) => t.list),
];

/**
 * Puts in the pictures that were copied (`copied`: the paths that are now in
 * Foundry's data folder): an item's as its icon, an actor's as its portrait
 * and token, and those of a text in their places. An actor with a portrait
 * and no token art gets the portrait as its token, as Foundry does. A magic
 * variant's icon goes on the item it enchants too, as its side data's art
 * does. Returns how many documents got one.
 */
export function usePictures(
  documents: ExportedDocument[],
  copied: ReadonlySet<string>,
): number {
  let set = 0;
  for (const doc of documents) {
    const { data, picture } = doc;
    const has = (p: Copy) => copied.has(p.path);
    let got = false;
    for (const { at, full, list } of untouched(doc)) {
      if (!list.some(has)) continue;
      const [holder, key] = place(data, at);
      holder![key] = withPictures(full, list, has);
      got = true;
    }
    const icon = !data.img && picture && has(picture) ? picture.path : '';
    if (icon) {
      data.img = icon;
      got = true;
      for (const e of (data.effects ?? []) as Raw[]) {
        if (e.type !== 'enchantment') continue;
        const changes = (e.system?.changes ?? []) as Raw[];
        if (changes.some((c) => c.key === 'img')) continue;
        e.system = {
          ...e.system,
          changes: [...changes, change('img', icon, 'override')],
        };
      }
    }
    const token = wantsToken(data);
    const art = doc.token && has(doc.token) ? doc.token.path : icon;
    if (token && art) {
      token.texture = { ...token.texture, src: art };
      got = true;
    }
    if (got) set++;
  }
  return set;
}
