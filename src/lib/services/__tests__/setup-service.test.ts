/** Setup's draft from an existing config, and what finishing writes. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdir, mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createFileConfigProvider } from '../file-config.ts';
import { setConfigProvider } from '../config.ts';
import {
  completeSetup,
  setupCompleted,
  setupDraft,
  type SetupDraft,
} from '../setup-service.ts';
import { nodeConfigProvider } from '#lib/server/config-store.ts';

let root: string;
let configPath: string;

async function useConfig(stored: unknown): Promise<void> {
  await writeFile(configPath, JSON.stringify(stored));
  const provider = createFileConfigProvider(configPath);
  await provider.refresh();
  setConfigProvider(provider);
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'hbm-setup-'));
  configPath = path.join(root, 'hbm-config.json');
});

afterEach(async () => {
  delete process.env.HBM_CONTAINER;
  setConfigProvider(nodeConfigProvider);
  await rm(root, { recursive: true, force: true });
});

const sample = {
  data: { path: 'C:/repos/5e/data' },
  schema: { path: 'C:/repos/5etools-utils/schema/brew' },
  guides: { path: './guides' },
  homebrew: { path: 'C:/repos/5e/homebrew' },
  partnered: { path: 'C:/repos/5e-homebrew' },
  app: {
    foundryHomebrew: '//SERVER/Games/Foundry/Data/assets/homebrew',
    deployedHomebrew: 'W:/5e/homebrew',
  },
  repos: { '5e': { locked: true } },
};

describe('setupDraft', () => {
  it('works back from a config written before setup existed', async () => {
    await useConfig(sample);
    expect(setupDraft()).toEqual({
      parent: 'C:/repos',
      repos: {
        tools: { url: '', path: 'C:/repos/5e' },
        siteImages: { url: '', path: 'C:/repos/5e/img', download: true },
        homebrew: { url: '', path: 'C:/repos/5e-homebrew' },
        images: { url: '', path: 'C:/repos/5e/homebrew-img', download: true },
        utils: { url: '', path: 'C:/repos/5etools-utils' },
      },
      siteDeployFolders: ['W:/5e'],
      // W:/5e/homebrew is the site folder's own, so it's left to finish.
      homebrewDeployFolders: ['//SERVER/Games/Foundry/Data/assets/homebrew'],
    });
    expect(setupCompleted()).toBe(false);
  });

  it('prefers stored sourceRepos', async () => {
    await useConfig({
      ...sample,
      sourceRepos: {
        tools: { url: 'https://github.com/a/tools', path: 'C:/t' },
      },
    });
    expect(setupDraft().repos.tools).toEqual({
      url: 'https://github.com/a/tools',
      path: 'C:/t',
    });
    expect(setupDraft().repos.utils.path).toBe('');
  });

  it('reads Download from stored image repos, missing meaning ticked', async () => {
    await useConfig({
      sourceRepos: {
        siteImages: { url: 'https://github.com/a/img', path: 'C:/i', download: false },
        images: { url: 'https://github.com/a/hb-img', path: 'C:/h' },
      },
    });
    const { repos } = setupDraft();
    expect(repos.siteImages.download).toBe(false);
    expect(repos.images.download).toBe(true);
    expect(repos.tools).not.toHaveProperty('download');
  });

  it('pre-fills /data/repos/* and /data/site on fresh container startup', async () => {
    process.env.HBM_CONTAINER = '1';
    await useConfig({});
    expect(setupDraft()).toEqual({
      parent: '/data/repos',
      repos: {
        tools: { url: '', path: '/data/repos/5e' },
        siteImages: { url: '', path: '/data/repos/5e-img', download: true },
        homebrew: { url: '', path: '/data/repos/5e-homebrew' },
        images: { url: '', path: '/data/repos/homebrew-img', download: true },
        utils: { url: '', path: '/data/repos/5e-utils' },
      },
      siteDeployFolders: ['/data/site'],
      homebrewDeployFolders: [],
    });
  });

  // The built-in ./data-sources paths aren't folders anyone chose.
  it('leaves repo folders blank on a fresh desktop config', async () => {
    await useConfig({});
    const draft = setupDraft();
    expect(Object.values(draft.repos).map((r) => r.path)).toEqual([
      '',
      '',
      '',
      '',
      '',
    ]);
    expect(draft.parent).toBe('');
  });
});

describe('completeSetup', () => {
  it('writes repos, derived sources, deploy lists and the completed marker', async () => {
    await useConfig({ repos: { '5e': { locked: true } } });
    await completeSetup(
      {
        parent: 'C:/h',
        repos: {
          tools: { url: ' https://github.com/a/tools ', path: 'C:/h/tools' },
          homebrew: {
            url: 'https://github.com/a/homebrew',
            path: 'C:/h/homebrew',
          },
          siteImages: { url: '', path: '' },
          images: { url: '', path: '' },
          utils: { url: 'https://github.com/a/utilities', path: 'C:/h/utils' },
        },
        siteDeployFolders: ['W:/5e', ''],
        homebrewDeployFolders: [' F:/hb '],
      },
      new Date('2026-10-18T12:00:00Z'),
    );

    const written = JSON.parse(await readFile(configPath, 'utf8'));
    expect(written.sourceRepos.tools).toEqual({
      url: 'https://github.com/a/tools',
      path: 'C:/h/tools',
    });
    expect(written.sourceRepos).not.toHaveProperty('images');
    expect(written.sourceRepos).not.toHaveProperty('siteImages');
    expect(written.data).toEqual({ path: 'C:/h/tools/data' });
    expect(written.schema).toEqual({ path: 'C:/h/utils/schema/brew' });
    expect(written.partnered).toEqual({ path: 'C:/h/homebrew' });
    expect(written).not.toHaveProperty('guides');
    expect(written.app.siteDeployFolders).toEqual(['W:/5e']);
    // The site folder's homebrew/ goes first, ahead of the typed folders.
    expect(written.app.homebrewDeployFolders).toEqual([
      'W:/5e/homebrew',
      'F:/hb',
    ]);
    expect(written.setup).toEqual({ completedAt: '2026-10-18T12:00:00.000Z' });
    expect(written.repos).toEqual({ '5e': { locked: true } });
    expect(setupCompleted()).toBe(true);
  });

  it('writes the image repos Download setting', async () => {
    await useConfig({});
    const repos = Object.fromEntries(
      ['tools', 'siteImages', 'homebrew', 'images', 'utils'].map((id) => [
        id,
        { url: `https://github.com/a/${id}`, path: `C:/h/${id}` },
      ]),
    ) as SetupDraft['repos'];
    repos.siteImages.download = false;
    await completeSetup({
      parent: 'C:/h',
      repos,
      siteDeployFolders: [],
      homebrewDeployFolders: [],
    });

    const written = JSON.parse(await readFile(configPath, 'utf8'));
    expect(written.sourceRepos.siteImages.download).toBe(false);
    expect(written.sourceRepos.images.download).toBe(true);
    expect(written.sourceRepos.tools).not.toHaveProperty('download');
  });

  it('adds one homebrew folder per site folder without repeating a typed one', async () => {
    await useConfig({});
    const repos = Object.fromEntries(
      ['tools', 'siteImages', 'homebrew', 'images', 'utils'].map((id) => [
        id,
        { url: '', path: '' },
      ]),
    ) as SetupDraft['repos'];
    await completeSetup({
      parent: '',
      repos,
      siteDeployFolders: ['W:/5e/', '//host/share/site'],
      homebrewDeployFolders: ['w:/5E/homebrew', 'F:/hb'],
    });

    const written = JSON.parse(await readFile(configPath, 'utf8'));
    expect(written.app.homebrewDeployFolders).toEqual([
      'W:/5e/homebrew',
      '//host/share/site/homebrew',
      'F:/hb',
    ]);
  });

  it("keeps homebrew in the 5e checkout's homebrew/ in container mode, where Prepare builds from", async () => {
    process.env.HBM_CONTAINER = '1';
    await useConfig({});
    await completeSetup({
      parent: '/data/repos',
      repos: {
        tools: { url: 'https://github.com/a/tools', path: '/data/repos/5e' },
        siteImages: { url: '', path: '' },
        homebrew: {
          url: 'https://github.com/a/homebrew',
          path: '/data/repos/5e-homebrew',
        },
        images: { url: '', path: '' },
        utils: {
          url: 'https://github.com/a/utils',
          path: '/data/repos/5e-utils',
        },
      },
      siteDeployFolders: ['/data/site'],
      homebrewDeployFolders: [],
    });

    const written = JSON.parse(await readFile(configPath, 'utf8'));
    expect(written.homebrew).toEqual({ path: '/data/repos/5e/homebrew' });
  });
});

describe('completeSetup, default sources', () => {
  async function put(rel: string, json: unknown): Promise<void> {
    const file = path.join(root, rel);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(json));
  }

  const spells = (...sources: string[]) => ({
    spell: sources.map((source) => ({ name: `Spell ${source}`, source })),
  });

  /** Official data, one brew of the user's own and one partnered book. */
  async function downloaded(): Promise<void> {
    await put(
      '5e/data/spells/spells-test.json',
      spells('PHB', 'XPHB', 'XDMG', 'XMM', 'TCE'),
    );
    await put('5e/homebrew/Mine.json', {
      _meta: { sources: [{ json: 'Mine' }] },
      ...spells('Mine'),
    });
    await put('5e-homebrew/_generated/index-meta.json', {
      'Ebon.json': { p: 1 },
    });
    await put('5e-homebrew/_generated/index-sources.json', {
      Ebon: 'book/Ebon.json',
    });
    await put('5e-homebrew/book/Ebon.json', {
      _meta: { sources: [{ json: 'Ebon' }] },
      ...spells('Ebon'),
    });
  }

  function draft(): SetupDraft {
    const at = (name: string) => ({
      url: '',
      path: `${root.replaceAll('\\', '/')}/${name}`,
    });
    const none = { url: '', path: '' };
    return {
      parent: '',
      repos: {
        tools: at('5e'),
        homebrew: at('5e-homebrew'),
        siteImages: none,
        images: none,
        utils: none,
      },
      siteDeployFolders: [],
      homebrewDeployFolders: [],
    };
  }

  const blocklistFile = () =>
    path.join(root, '5e/homebrew/content-blocklist.json');

  const rules = async (): Promise<string[]> =>
    JSON.parse(await readFile(blocklistFile(), 'utf8')).blocklist.map(
      (r: { source: string; category: string; hash: string }) =>
        `${r.source}/${r.category}/${r.hash}`,
    );

  it('allows only the 2024 core books after the first finish', async () => {
    await useConfig({});
    await downloaded();
    await completeSetup(draft());
    expect((await rules()).sort()).toEqual([
      'Ebon/*/*',
      'PHB/*/*',
      'TCE/*/*',
    ]);
  });

  it('leaves an existing blocklist alone', async () => {
    await useConfig({});
    await downloaded();
    const mine = { fileType: 'content-blocklist', blocklist: [] };
    await put('5e/homebrew/content-blocklist.json', mine);
    await completeSetup(draft());
    expect(await rules()).toEqual([]);
  });

  it('blocks nothing when setup had already been completed', async () => {
    await useConfig({ setup: { completedAt: '2026-10-18T12:00:00.000Z' } });
    await downloaded();
    await completeSetup(draft());
    await expect(readFile(blocklistFile())).rejects.toThrow();
  });

  it('writes no blocklist before anything is downloaded', async () => {
    await useConfig({});
    await completeSetup(draft());
    await expect(readFile(blocklistFile())).rejects.toThrow();
  });
});
