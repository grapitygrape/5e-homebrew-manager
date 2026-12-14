/** Tests for preview-service: the blocklist previews hide by. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getPreviewData } from '../preview-service.ts';
import { setConfigProvider } from '../config.ts';
import { resetDataSource } from '../datasource.ts';
import { createFileConfigProvider } from '../file-config.ts';
import { nodeConfigProvider } from '#lib/server/config-store.ts';

let root = '';
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'hbm-preview-'));
  await mkdir(path.join(root, 'homebrew'));
  const configPath = path.join(root, 'hbm-config.json');
  await writeFile(
    configPath,
    JSON.stringify({ homebrew: { path: path.join(root, 'homebrew') } }),
  );
  const provider = createFileConfigProvider(configPath);
  await provider.refresh();
  setConfigProvider(provider);
  resetDataSource();
});
afterEach(async () => {
  setConfigProvider(nodeConfigProvider);
  resetDataSource();
  await rm(root, { recursive: true, force: true });
});

const writeRules = (rules: unknown[]) =>
  writeFile(
    path.join(root, 'homebrew', 'content-blocklist.json'),
    JSON.stringify({ blocklist: rules }),
  );

describe('getPreviewData', () => {
  it("carries the blocklist's rules as saved now, not as first read", async () => {
    const valda = {
      displayName: '*',
      hash: '*',
      category: 'baseitem',
      source: 'ValdaSpire24Extras',
      isAuto: false,
    };
    await writeRules([valda]);
    expect((await getPreviewData()).blocklist).toEqual([valda]);

    // Saved again on the Choose Content page.
    await writeRules([]);
    expect((await getPreviewData()).blocklist).toEqual([]);
  });
});
