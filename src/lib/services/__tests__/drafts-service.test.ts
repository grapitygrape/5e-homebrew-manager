/** Tests for the prose drafts kept in the homebrew repo's _drafts folder. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { listDrafts, writeDraft } from '../drafts-service.ts';
import { setConfigProvider } from '../config.ts';
import { createFileConfigProvider } from '../file-config.ts';
import { nodeConfigProvider } from '#lib/server/config-store.ts';

const BREW = 'Lantern Press; Tome of Critters 2.json';
const rec = { prop: 'monster', name: 'Lantern Drake', source: 'ToC2' };
const exists = (p: string) =>
  stat(p).then(
    () => true,
    () => false,
  );

let root: string;
let repo: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'hbm-drafts-'));
  repo = path.join(root, 'repo');
  await mkdir(repo);
});

afterEach(async () => {
  setConfigProvider(nodeConfigProvider);
  await rm(root, { recursive: true, force: true });
});

async function useConfig(stored: unknown): Promise<void> {
  const configPath = path.join(root, 'hbm-config.json');
  await writeFile(configPath, JSON.stringify(stored));
  const provider = createFileConfigProvider(configPath);
  await provider.refresh();
  setConfigProvider(provider);
}

describe('drafts service', () => {
  it('writes a draft under _drafts/<brew name> and lists it', async () => {
    await useConfig({ partnered: { path: './repo' } });
    const file = await writeDraft(
      BREW,
      [rec],
      'Lantern Drake\nTiny dragon',
      new Date(2026, 11, 10, 9, 0, 0),
    );
    expect(file).toBe('2026-12-10-090000.md');
    expect(
      await exists(
        path.join(repo, '_drafts', 'Lantern Press; Tome of Critters 2', file),
      ),
    ).toBe(true);
    expect(await listDrafts(BREW)).toEqual([
      { file, records: [rec], prose: 'Lantern Drake\nTiny dragon' },
    ]);
  });

  it('keeps both drafts written in the same second', async () => {
    await useConfig({ partnered: { path: './repo' } });
    const now = new Date(2026, 11, 10, 9, 0, 0);
    await writeDraft(BREW, [rec], 'first', now);
    await writeDraft(BREW, [rec], 'second', now);
    expect((await listDrafts(BREW)).map((d) => d.prose).sort()).toEqual([
      'first',
      'second',
    ]);
  });

  it('refuses a brew name that leaves the drafts folder', async () => {
    await useConfig({ partnered: { path: './repo' } });
    await expect(writeDraft('../../escape.json', [rec], 'x')).rejects.toThrow(
      'Invalid filename',
    );
  });

  it('lists nothing, without throwing, when no homebrew repo is set', async () => {
    await useConfig({ partnered: {} });
    expect(await listDrafts(BREW)).toEqual([]);
    await expect(writeDraft(BREW, [rec], 'x')).rejects.toThrow(
      'No homebrew repo path configured',
    );
  });
});
