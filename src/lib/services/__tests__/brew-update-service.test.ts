import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  replaceWithRepoCopy,
  saveBrewUpdate,
  undoBrewUpdate,
} from '../brew-update-service.ts';
import { setConfigProvider } from '../config.ts';
import { createFileConfigProvider } from '../file-config.ts';
import { nodeConfigProvider } from '#lib/server/config-store.ts';

const BREW = 'Lantern Press; Critters.json';
const RENAMED = 'Lantern Press; Tome of Critters.json';
const v = (n: number) => `{"feat":[${n}]}`;

let root: string;
const live = () => path.join(root, 'live');
const deployed = () => path.join(root, 'deployed');
const read = (...p: string[]) => readFile(path.join(root, ...p), 'utf8');

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'hbm-update-'));
  await mkdir(path.join(root, 'repo', 'creature'), { recursive: true });
  await writeFile(path.join(root, 'repo', 'creature', RENAMED), v(9));
  for (const dir of [live(), deployed()]) {
    await mkdir(dir);
    await writeFile(path.join(dir, BREW), v(0));
    await writeFile(path.join(dir, 'index.json'), JSON.stringify({ toImport: [BREW] }));
  }
  await writeFile(
    path.join(root, 'hbm-config.json'),
    JSON.stringify({
      homebrew: { path: './live' },
      partnered: { path: './repo' },
      app: { homebrewDeployFolders: [deployed()] },
    }),
  );
  const provider = createFileConfigProvider(path.join(root, 'hbm-config.json'));
  await provider.refresh();
  setConfigProvider(provider);
});

afterEach(async () => {
  setConfigProvider(nodeConfigProvider);
  await rm(root, { recursive: true, force: true });
});

describe('saveBrewUpdate and undoBrewUpdate', () => {
  it('keeps the last five versions, newest first, and restores the newest', async () => {
    for (let n = 0; n < 7; n++) await saveBrewUpdate(BREW, v(n), v(n + 1));
    const kept = ['content', 'intake', 'Lantern Press; Critters', 'previous'];
    expect(await readdir(path.join(root, ...kept))).toHaveLength(5);
    expect(await read(...kept, '1.json')).toBe(v(6));
    expect(await read(...kept, '5.json')).toBe(v(2));
    await undoBrewUpdate(BREW, v(7));
    expect(await read('live', BREW)).toBe(v(6));
  });

  it('leaves a file alone that changed since it was read', async () => {
    await expect(saveBrewUpdate(BREW, v(5), v(1))).rejects.toThrow(/changed in the meantime/);
    await saveBrewUpdate(BREW, v(0), v(1));
    await writeFile(path.join(live(), BREW), v(8));
    await expect(undoBrewUpdate(BREW, v(1))).rejects.toThrow(/changed in the meantime/);
    expect(await read('live', BREW)).toBe(v(8));
  });
});

describe('replaceWithRepoCopy', () => {
  it("adds the repo's file under its name and moves the old one to unused/", async () => {
    expect((await replaceWithRepoCopy(BREW, 'creature', RENAMED)).errors).toEqual([]);
    for (const dir of ['live', 'deployed']) {
      expect(await read(dir, RENAMED)).toBe(v(9));
      expect(await read(dir, 'unused', BREW)).toBe(v(0));
      expect(JSON.parse(await read(dir, 'index.json')).toImport).toEqual([RENAMED]);
    }
  });

  it('never overwrites a file already there under that name', async () => {
    await writeFile(path.join(deployed(), RENAMED), v(3));
    await expect(replaceWithRepoCopy(BREW, 'creature', RENAMED)).rejects.toThrow(/already has/);
    expect(await read('deployed', RENAMED)).toBe(v(3));
    expect(await read('live', BREW)).toBe(v(0));
  });
});
