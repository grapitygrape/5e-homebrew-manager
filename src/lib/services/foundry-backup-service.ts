/**
 * services/foundry-backup-service.ts — a Foundry document as it was before
 * Browse Foundry's "Update Foundry" changed it, in the manager's app data:
 * `content/foundry-backups/<compendium>/<document id>-<time>.json`. The page's
 * Undo lasts as long as the app is open; this file is for after that. It's the
 * form Foundry's own Import Data takes.
 */
import { fs, path } from '#lib/fs/index.ts';
import type { Obj } from '#lib/util.ts';
import { configProvider } from './config.ts';

const safe = (name: string): string => name.replace(/[^A-Za-z0-9_-]+/g, '-');

/** Save it and say where. */
export async function backUpFoundryDocument(
  pack: string,
  doc: Obj,
  now = new Date(),
): Promise<string> {
  const dir = path.join(
    configProvider().root(),
    'content',
    'foundry-backups',
    safe(pack),
  );
  const time = now.toISOString().slice(0, 19).replace(/[T:]/g, '-');
  const file = path.join(dir, `${safe(String(doc._id))}-${time}.json`);
  await fs().mkdir(dir);
  await fs().writeText(file, `${JSON.stringify(doc, null, 2)}\n`);
  return file;
}
