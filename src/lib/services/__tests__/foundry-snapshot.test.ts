/**
 * services/foundry-snapshot.ts — a built source's saved Foundry version is
 * replaced as a whole: the new files, the manifest last, nothing of an old
 * pack left looking current.
 */
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setFs } from '#lib/fs/index.ts';
import { nodeFsAdapter } from '#lib/server/node-fs.ts';
import { configProvider, setConfigProvider, type ConfigProvider } from '#lib/services/config.ts';
import { writeFoundrySnapshot } from '../foundry-snapshot.ts';

const root = mkdtempSync(join(tmpdir(), 'hbm-snapshot-'));
let previous: ConfigProvider | null = null;

beforeAll(() => {
  setFs(nodeFsAdapter);
  try {
    previous = configProvider();
  } catch {
    previous = null;
  }
  setConfigProvider({ root: () => root } as unknown as ConfigProvider);
});
afterAll(() => {
  if (previous) setConfigProvider(previous);
});

const manifest = (keys: string[]) => ({
  name: 'manifest.json',
  text: JSON.stringify({ packs: keys.map((key) => ({ key, id: `m.${key}`, count: 1 })) }),
});
const pack = (key: string, doc: string) => ({ name: `${key}.json`, text: JSON.stringify({ key, documents: [{ name: doc }] }) });
const read = (dir: string, name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as { documents: { name: string }[] };

describe('writing the Foundry snapshot', () => {
  it('replaces the files and empties a pack the new snapshot no longer has', async () => {
    const { dir } = await writeFoundrySnapshot('Ada; Glimmer Guide.json', [pack('spell', 'Old Bolt'), pack('monster', 'Old Moth'), manifest(['spell', 'monster'])]);
    expect(dir.replace(/\\/g, '/')).toBe(join(root, 'content', 'foundry', 'Ada; Glimmer Guide').replace(/\\/g, '/'));

    await writeFoundrySnapshot('Ada; Glimmer Guide.json', [pack('spell', 'New Bolt'), manifest(['spell'])]);
    expect(read(dir, 'spell.json').documents.map((d) => d.name)).toEqual(['New Bolt']);
    expect(read(dir, 'monster.json').documents).toEqual([]);
    // Nothing is left half-written.
    expect(readdirSync(dir).sort()).toEqual(['manifest.json', 'monster.json', 'spell.json']);
  });

  it('refuses a file name that could leave the folder, and a snapshot with no manifest', async () => {
    await expect(writeFoundrySnapshot('B.json', [{ name: '../x.json', text: '{}' }, manifest([])])).rejects.toThrow(/Invalid snapshot file name/);
    await expect(writeFoundrySnapshot('B.json', [pack('spell', 'A')])).rejects.toThrow(/manifest/);
  });
});
