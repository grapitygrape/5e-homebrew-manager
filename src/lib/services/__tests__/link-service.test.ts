/** Tests for when the content-link index is rebuilt from the homebrew folder. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getLinkIndex } from '../link-service.ts';
import { setConfigProvider } from '../config.ts';
import { resetDataSource } from '../datasource.ts';
import { createFileConfigProvider } from '../file-config.ts';
import { nodeConfigProvider } from '#lib/server/config-store.ts';

let root = '';
let brewDir = '';
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'hbm-links-'));
  brewDir = path.join(root, 'homebrew');
  await mkdir(brewDir);
  const configPath = path.join(root, 'hbm-config.json');
  await writeFile(
    configPath,
    JSON.stringify({ homebrew: { path: './homebrew' } }),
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

const brew = (json: string) =>
  JSON.stringify({ _meta: { sources: [{ json, full: json }] } });

describe('getLinkIndex', () => {
  it('sees a source added to the homebrew folder after the first build', async () => {
    await writeFile(path.join(brewDir, 'A; One.json'), brew('AAA'));
    const first = await getLinkIndex();
    expect(first.knownSources.has('aaa')).toBe(true);
    expect(first.knownSources.has('bbb')).toBe(false);

    await writeFile(path.join(brewDir, 'B; Two.json'), brew('BBB'));
    expect((await getLinkIndex()).knownSources.has('bbb')).toBe(true);
  });

  it('sees an edit to a file already in the folder', async () => {
    const file = path.join(brewDir, 'A; One.json');
    await writeFile(file, brew('AAA'));
    expect((await getLinkIndex()).knownSources.has('aaaa')).toBe(false);

    await writeFile(file, brew('AAAA'));
    expect((await getLinkIndex()).knownSources.has('aaaa')).toBe(true);
  });

  it('reuses the index while the folder is unchanged', async () => {
    await writeFile(path.join(brewDir, 'A; One.json'), brew('AAA'));
    const first = await getLinkIndex();
    expect(await getLinkIndex()).toBe(first);
  });
});
