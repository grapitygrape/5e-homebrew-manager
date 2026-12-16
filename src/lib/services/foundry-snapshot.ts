/**
 * lib/services/foundry-snapshot.ts — the saved Foundry version of a built
 * source, in the manager's app data beside the intake files:
 * `{data folder}/content/foundry/<brew file name>/` (engine/build/snapshot.ts
 * makes the files; this writes them). Nothing reads it back yet.
 *
 * REPLACING
 *   lib/fs can rename a folder but not delete one or a file, so a whole-folder
 *   swap would leave the old folder behind on every save. Each file is
 *   written whole instead (temp file, then rename over the old one), pack
 *   files first and `manifest.json` last: the manifest names the snapshot's
 *   packs, so a stop part-way leaves the old manifest in charge. A pack the
 *   old manifest listed and the new snapshot lacks is written empty rather
 *   than deleted.
 */
import { fs, path } from '#lib/fs/index.ts';
import { configProvider } from './config.ts';
import { intakeFolderName, writeAtomic } from './intake-service.ts';

export interface SnapshotFileText {
  name: string;
  text: string;
}

/** The app data folder the snapshots live under (`content/foundry`). */
export const foundryRoot = (): string => path.join(configProvider().root(), 'content', 'foundry');

export const foundryDir = (brewFile: string): string => path.join(foundryRoot(), intakeFolderName(brewFile));

/** A snapshot file name is a plain `<key>.json`; nothing that could leave the folder. */
const SAFE_NAME = /^[A-Za-z0-9_-]{1,64}\.json$/;

/** The pack files the folder's current manifest lists, or none when it has no readable one. */
async function listedPacks(dir: string): Promise<string[]> {
  try {
    const manifest = JSON.parse((await fs().readText(path.join(dir, 'manifest.json'))).replace(/^﻿/, '')) as {
      packs?: { key?: unknown }[];
    };
    return (manifest.packs ?? []).map((p) => `${String(p.key)}.json`).filter((n) => SAFE_NAME.test(n));
  } catch {
    return [];
  }
}

export async function writeFoundrySnapshot(file: string, files: SnapshotFileText[]): Promise<{ dir: string }> {
  const dir = foundryDir(file);
  if (!files.some((f) => f.name === 'manifest.json')) throw new Error('A Foundry snapshot needs its manifest.json.');
  for (const f of files)
    if (!SAFE_NAME.test(f.name)) throw new Error(`Invalid snapshot file name: ${f.name}`);

  const old = await listedPacks(dir);
  const now = new Set(files.map((f) => f.name));
  const packs = files.filter((f) => f.name !== 'manifest.json');
  const manifest = files.find((f) => f.name === 'manifest.json')!;
  for (const f of packs) await writeAtomic(path.join(dir, f.name), f.text);
  for (const name of old)
    if (!now.has(name)) await writeAtomic(path.join(dir, name), `${JSON.stringify({ key: name.replace(/\.json$/, ''), folders: [], documents: [] }, null, 2)}\n`);
  await writeAtomic(path.join(dir, manifest.name), manifest.text);
  return { dir };
}
