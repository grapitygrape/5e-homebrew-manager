/** Tests for the Settings view and save through the desktop config provider. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  allowFoundryOrigin,
  saveSettings,
  settingsFromFields,
  settingsView,
} from '../settings-service.ts';
import { setConfigProvider } from '../config.ts';
import { createFileConfigProvider } from '../file-config.ts';
import { resetDataSource } from '../datasource.ts';
import { DEFAULT_APP_SETTINGS } from '#lib/data/index.ts';
import { nodeConfigProvider } from '#lib/server/config-store.ts';

let root = '';
let configPath = '';
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'hbm-settings-'));
  configPath = path.join(root, 'hbm-config.json');
});
afterEach(async () => {
  delete process.env.HBM_CONTAINER;
  setConfigProvider(nodeConfigProvider);
  resetDataSource();
  await rm(root, { recursive: true, force: true });
});

async function useConfig(stored: unknown): Promise<void> {
  await writeFile(configPath, JSON.stringify(stored));
  const provider = createFileConfigProvider(configPath);
  await provider.refresh();
  setConfigProvider(provider);
}

describe('settingsFromFields', () => {
  it('parses paths, multi-URL Foundry installs, and merges duplicate data folders', () => {
    const { cfg, app } = settingsFromFields(
      {
        data: ' ./5e/data ',
        schema: 'https://example.com/schema/',
        foundryEnabled: 'on',
        // Parallel rows: multi-URL live world, same-folder second port, remote pair, blank row, folder only.
        foundryInstallUrl: [
          'http://localhost:30000/game/',
          ' http://localhost:30001 ',
          'https://roll.thedice.monster\nhttps://10.0.0.150:8443/',
          '',
          '',
        ],
        foundryInstallDataPath: [
          ' D:/Foundry ',
          'D:/Foundry',
          '',
          ' ',
          'E:/Data',
        ],
      },
      { ...DEFAULT_APP_SETTINGS, shopBookName: 'Kept' },
    );
    expect(cfg.data).toEqual({ path: './5e/data' });
    expect(cfg.schema).toEqual({ url: 'https://example.com/schema/' });
    expect(cfg).not.toHaveProperty('guides');
    expect(app.foundryInstalls).toEqual([
      {
        urls: ['http://localhost:30000/game', 'http://localhost:30001'],
        dataPath: 'D:/Foundry',
      },
      {
        urls: ['https://roll.thedice.monster', 'https://10.0.0.150:8443'],
        dataPath: '',
      },
      { urls: [], dataPath: 'E:/Data' },
    ]);
    expect(app.shopBookName).toBe('Kept');
  });
});

describe('settingsView and saveSettings', () => {
  it('reports folder status against the config folder and saves to hbm-config.json', async () => {
    await mkdir(path.join(root, 'schema'));
    await useConfig({
      repos: { '5e': { locked: true } },
      guides: { path: './old-guides' },
    });

    const { status } = await saveSettings({
      schema: './schema',
      homebrew: './missing',
      guides: './guides',
    });
    expect(status.schema).toMatchObject({ kind: 'path', exists: true });
    expect(status.homebrew).toMatchObject({ kind: 'path', exists: false });

    const stored = JSON.parse(await readFile(configPath, 'utf8'));
    expect(stored.schema).toEqual({ path: './schema' });
    expect(stored.repos).toEqual({ '5e': { locked: true } });
    // Guides ship with the app: a save neither sets nor keeps a folder for them.
    expect(stored).not.toHaveProperty('guides');

    const view = await settingsView();
    expect(view.storePath).toBe(configPath);
    expect(view.config.schema).toEqual({ path: './schema' });
  });
});

describe('homebrew in Docker', () => {
  // Setup in older images stored /data/config/homebrew, which Prepare never reads.
  const older = {
    homebrew: { path: '/data/config/homebrew' },
    sourceRepos: { tools: { url: '', path: '/data/repos/5e' } },
  };

  it("is always the Tools checkout's homebrew/, whatever is stored", async () => {
    process.env.HBM_CONTAINER = '1';
    await useConfig(older);
    const view = await settingsView();
    expect(view.config.homebrew).toEqual({ path: '/data/repos/5e/homebrew' });
    expect(view.homebrewFixed).toBe(true);
  });

  it('follows the Tools checkout when it moves', async () => {
    process.env.HBM_CONTAINER = '1';
    await useConfig({ sourceRepos: { tools: { url: '', path: '/data/repos/tools' } } });
    expect((await settingsView()).config.homebrew).toEqual({
      path: '/data/repos/tools/homebrew',
    });
  });

  it('ignores a homebrew field on save', async () => {
    process.env.HBM_CONTAINER = '1';
    await useConfig(older);
    await saveSettings({ homebrew: '/data/elsewhere' });
    expect((await settingsView()).config.homebrew).toEqual({
      path: '/data/repos/5e/homebrew',
    });
  });

  it('stays a setting outside Docker', async () => {
    await useConfig(older);
    const view = await settingsView();
    expect(view.config.homebrew).toEqual({ path: '/data/config/homebrew' });
    expect(view.homebrewFixed).toBe(false);
  });
});

describe('guides on the Node server', () => {
  it('reads the guides shipped beside the server, not a folder under the config', () => {
    expect(nodeConfigProvider.effectiveConfig().guides).toEqual({
      path: path.join(process.cwd(), 'guides'),
    });
  });
});

describe('settings repos and deploy lists', () => {
  it('reads list fields and repo fields', () => {
    const { app, sourceRepos } = settingsFromFields(
      {
        siteDeployFolders: ['W:/5e', ' ', ' X:/copy '],
        homebrewDeployFolders: 'F:/hb',
        'repo.tools.url': ' https://github.com/a/tools ',
        'repo.tools.path': 'C:/h/tools',
        'repo.images.url': '',
        'repo.images.path': '',
      },
      DEFAULT_APP_SETTINGS,
    );
    expect(app.siteDeployFolders).toEqual(['W:/5e', 'X:/copy']);
    expect(app.homebrewDeployFolders).toEqual(['F:/hb']);
    expect(sourceRepos).toEqual({
      tools: { url: 'https://github.com/a/tools', path: 'C:/h/tools' },
    });
  });

  it('reads the image repos Download checkbox, absent meaning unticked', () => {
    const { sourceRepos } = settingsFromFields(
      {
        'repo.siteImages.url': 'https://github.com/a/img',
        'repo.siteImages.path': 'C:/h/img',
        'repo.images.url': 'https://github.com/a/homebrew-img',
        'repo.images.path': 'C:/h/hb-img',
        'repo.images.download': 'on',
        'repo.tools.url': 'https://github.com/a/tools',
        'repo.tools.path': 'C:/h/tools',
      },
      DEFAULT_APP_SETTINGS,
    );
    expect(sourceRepos?.siteImages?.download).toBe(false);
    expect(sourceRepos?.images?.download).toBe(true);
    // Only image repos carry the setting.
    expect(sourceRepos?.tools).not.toHaveProperty('download');
  });

  it('reads the local-only site checkbox, absent meaning unticked', () => {
    const on = settingsFromFields(
      { siteLocalOnly: 'on' },
      DEFAULT_APP_SETTINGS,
    );
    expect(on.app.siteLocalOnly).toBe(true);
    const off = settingsFromFields(
      {},
      { ...DEFAULT_APP_SETTINGS, siteLocalOnly: true },
    );
    expect(off.app.siteLocalOnly).toBe(false);
  });

  it('reads the converter credit as a list of names', () => {
    const { app } = settingsFromFields(
      { convertedBy: ' Ana Reyes, , Bo ' },
      DEFAULT_APP_SETTINGS,
    );
    expect(app.convertedBy).toEqual(['Ana Reyes', 'Bo']);
  });

  it('keeps the saved Foundry installs when Foundry is turned off', () => {
    const saved = [{ urls: ['http://localhost:30000'], dataPath: 'C:/fvtt' }];
    const current = { ...DEFAULT_APP_SETTINGS, foundryInstalls: saved };
    // Off: the form hides the installs, so it sends none.
    const off = settingsFromFields({}, current);
    expect(off.app.foundryEnabled).toBe(false);
    expect(off.app.foundryInstalls).toEqual(saved);
    const on = settingsFromFields(
      {
        foundryEnabled: 'on',
        foundryInstallUrl: ['http://other:30000'],
        foundryInstallDataPath: [''],
      },
      current,
    );
    expect(on.app.foundryEnabled).toBe(true);
    expect(on.app.foundryInstalls).toEqual([
      { urls: ['http://other:30000'], dataPath: '' },
    ]);
  });

  it("reads the Foundry export's parent folder and colours, kept while Foundry is off", () => {
    const on = settingsFromFields(
      { foundryEnabled: 'on', foundryParentFolder: '  Homebrew Manager ' },
      DEFAULT_APP_SETTINGS,
    );
    expect(on.app.foundryParentFolder).toBe('Homebrew Manager');
    // An unticked checkbox sends nothing.
    expect(on.app.foundryFolderColors).toBe(false);
    const saved = {
      ...DEFAULT_APP_SETTINGS,
      foundryParentFolder: 'Kept',
      foundryFolderColors: false,
    };
    const off = settingsFromFields({}, saved);
    expect(off.app.foundryParentFolder).toBe('Kept');
    expect(off.app.foundryFolderColors).toBe(false);
  });

  it('leaves stored repos alone when the form has no repo fields', () => {
    expect(settingsFromFields({}, DEFAULT_APP_SETTINGS).sourceRepos).toBe(
      undefined,
    );
  });

  it('saves sourceRepos and shows them in the view', async () => {
    await useConfig({});
    await saveSettings({
      'repo.utils.url': 'https://github.com/a/utilities',
      'repo.utils.path': 'C:/h/utils',
    });
    const stored = JSON.parse(await readFile(configPath, 'utf8'));
    expect(stored.sourceRepos.utils.path).toBe('C:/h/utils');
    expect((await settingsView()).repos.utils).toEqual({
      url: 'https://github.com/a/utilities',
      path: 'C:/h/utils',
    });
  });
});

describe('allowFoundryOrigin', () => {
  it('adds the bare origin once as an install, keeping the rest of the config', async () => {
    // An older config: the URL list and the single data folder.
    await useConfig({
      app: {
        foundryUrls: ['http://localhost:30000/game'],
        foundryDataPath: 'D:/Foundry',
        toolsUrl: 'x',
      },
    });
    expect(await allowFoundryOrigin('http://192.0.2.10:8443/game')).toEqual([
      'http://localhost:30000/game',
      'http://192.0.2.10:8443',
    ]);
    // Already allowed, by origin: no second entry.
    expect(await allowFoundryOrigin('http://localhost:30000')).toHaveLength(2);
    const written = JSON.parse(await readFile(configPath, 'utf8'));
    expect(written.app.toolsUrl).toBe('x');
    expect(written.app.foundryInstalls).toEqual([
      { urls: ['http://localhost:30000/game'], dataPath: 'D:/Foundry' },
      { urls: ['http://192.0.2.10:8443'], dataPath: '' },
    ]);
    // The older keys are replaced, not left beside the list.
    expect(written.app).not.toHaveProperty('foundryUrls');
    expect(written.app).not.toHaveProperty('foundryDataPath');
  });

  it('rejects anything that is not an http(s) address', async () => {
    await useConfig({});
    await expect(allowFoundryOrigin('javascript:alert(1)')).rejects.toThrow();
    await expect(allowFoundryOrigin('not a url')).rejects.toThrow();
  });
});
