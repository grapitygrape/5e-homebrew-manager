/**
 * lib/foundry-pictures.ts — an export's pictures, copied into Foundry before
 * its documents are written.
 *
 * The exporter says which web pictures a document shows and where their copies
 * go (`picturesOf`): an item's icon, a creature's portrait and token, and the ones
 * in a text or a book's pages. The world's bridge copies them (`pictureCopy`,
 * module 1.17.0), and the documents then get those that are there
 * (`usePictures`). An item or creature without its picture keeps dnd5e's
 * default art; a text goes without.
 *
 * Nothing here fails an export: what went wrong comes back as one line for
 * its warnings.
 */
import {
  BRIDGE_FEATURES,
  type PictureCopy,
} from '#lib/engine/foundry/types.ts';
import {
  picturesOf,
  usePictures,
  type ExportedDocument,
} from '#lib/engine/json-renderer/foundry/index.ts';

/** What one `pictureCopy` did, as paths; a failure's `name` is its path. */
export interface PictureCopyResult {
  copied: string[];
  /** Already in Foundry. */
  present: string[];
  failed: { name: string; error: string }[];
  /** Not finished in time: to be asked for again. */
  left: string[];
}

export interface PictureIo {
  /** What the world's bridge can do (BRIDGE_FEATURES values). */
  bridgeFeatures: (clientId: string) => Promise<string[]>;
  copyPictures: (
    clientId: string,
    pictures: PictureCopy[],
  ) => Promise<PictureCopyResult>;
}

/** Pictures per command. The bridge answers in time with fewer if it must. */
const BATCH = 100;
/** Answers in a row that settle nothing before giving up. */
const MAX_STUCK = 8;
/** Failures the warning names. */
const NAMED = 3;

const plural = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

/**
 * Copies the documents' pictures and puts in each one that arrived.
 * Returns a line for the export's warnings, or '' when all went well.
 */
export async function bringPictures(
  documents: ExportedDocument[],
  clientId: string,
  io: PictureIo,
  onProgress?: (done: number, total: number) => void,
): Promise<string> {
  // Documents that share a picture share its copy.
  const wanted = new Map<string, PictureCopy>();
  const names = new Map<string, string>();
  for (const doc of documents)
    for (const { url, path } of picturesOf(doc)) {
      if (wanted.has(path)) continue;
      wanted.set(path, { url, path });
      names.set(path, doc.name);
    }
  if (!wanted.size) return '';

  const total = wanted.size;
  const there = new Set<string>();
  const failed: { name: string; error: string }[] = [];
  let stopped = '';
  try {
    const features = await io.bridgeFeatures(clientId);
    if (!features.includes(BRIDGE_FEATURES.pictureCopy))
      return "Pictures weren't copied: this world's bridge module is older than 1.17.0. Deploy the bridge, reload the world and export again to add them.";
    let stuck = 0;
    while (wanted.size) {
      onProgress?.(total - wanted.size, total);
      const before = wanted.size;
      const batch = [...wanted.values()].slice(0, BATCH);
      const result = await io.copyPictures(clientId, batch);
      for (const path of [...result.copied, ...result.present])
        if (wanted.delete(path)) there.add(path);
      for (const { name, error } of result.failed)
        if (wanted.delete(name)) failed.push({ name, error });
      stuck = wanted.size < before ? 0 : stuck + 1;
      if (stuck >= MAX_STUCK) throw new Error('Foundry stopped copying them.');
    }
    onProgress?.(total, total);
  } catch (e) {
    stopped = e instanceof Error ? e.message : String(e);
  }
  // The ones that did arrive are used even when the rest didn't.
  usePictures(documents, there);

  const missing = total - there.size;
  if (!missing) return '';
  const why = failed
    .slice(0, NAMED)
    .map((f) => `${names.get(f.name) ?? f.name} (${f.error})`);
  if (failed.length > NAMED) why.push(`${failed.length - NAMED} more`);
  if (stopped) why.push(stopped);
  return `${missing} of ${plural(total, 'picture')} couldn't be copied into Foundry, so they're left out (an item or creature keeps the default art): ${why.join('; ')}${/[.!?]$/.test(why.at(-1) ?? '') ? '' : '.'}`;
}
