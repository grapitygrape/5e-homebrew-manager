/** Tests for finding, comparing and copying the Foundry bridge module. */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  rm,
  symlink,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  RELEASE_BRIDGE_MANIFEST_URL,
  bridgeDeployStatus,
  bridgeDeployStatuses,
  deployBridge,
  findModulesDir,
  redeployBridge,
  resolveBridgeManifestUrl,
  setBundledBridgeDir,
  syncBridge,
} from '../bridge-deploy.ts';
import { setConfigProvider } from '../config.ts';
import { createFileConfigProvider } from '../file-config.ts';
import { nodeConfigProvider } from '#lib/server/config-store.ts';

let root = '';
let configPath = '';
/** A checkout holding the module in a subfolder, like this repo does. */
let repo = '';
let moduleDir = '';
/** A Foundry user data folder: <foundry>/Data/modules. */
let foundry = '';
let modules = '';

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'hbm-bridge-deploy-'));
  configPath = path.join(root, 'hbm-config.json');
  repo = path.join(root, 'manager');
  moduleDir = path.join(repo, 'foundry-homebrew-bridge');
  foundry = path.join(root, 'FoundryVTT');
  modules = path.join(foundry, 'Data', 'modules');
  await mkdir(path.join(moduleDir, 'scripts', 'lib'), { recursive: true });
  await mkdir(path.join(moduleDir, '.git'), { recursive: true });
  await mkdir(modules, { recursive: true });
  await writeFile(
    path.join(moduleDir, 'module.json'),
    JSON.stringify({ id: 'foundry-homebrew-bridge', version: '1.1.0' }),
  );
  await writeFile(path.join(moduleDir, 'scripts', 'bridge.js'), 'one');
  await writeFile(path.join(moduleDir, 'scripts', 'lib', 'match.js'), 'two');
  await writeFile(path.join(moduleDir, '.git', 'HEAD'), 'not module');
});

afterEach(async () => {
  setConfigProvider(nodeConfigProvider);
  setBundledBridgeDir('');
  await rm(root, { recursive: true, force: true });
});

/** Saves one install per data folder. */
async function useConfig(bridgeRepo: string, ...foundryData: string[]) {
  await writeFile(
    configPath,
    JSON.stringify({
      app: {
        foundryInstalls: foundryData.map((dataPath, i) => ({
          urls: [`http://localhost:${30000 + i}`],
          dataPath,
        })),
      },
    }),
  );
  setBundledBridgeDir(bridgeRepo);
  const provider = createFileConfigProvider(configPath);
  await provider.refresh();
  setConfigProvider(provider);
}

const installed = (...parts: string[]) =>
  path.join(modules, 'foundry-homebrew-bridge', ...parts);

describe('resolveBridgeManifestUrl', () => {
  it('uses the current origin for web/dev servers and strips trailing slashes', () => {
    expect(resolveBridgeManifestUrl('http://nas.local:5052/')).toBe(
      'http://nas.local:5052/api/bridge/module.json',
    );
    expect(resolveBridgeManifestUrl('https://hbm.example.com')).toBe(
      'https://hbm.example.com/api/bridge/module.json',
    );
  });

  it('falls back to the relative endpoint when origin is absent', () => {
    expect(resolveBridgeManifestUrl()).toBe('/api/bridge/module.json');
    expect(resolveBridgeManifestUrl('')).toBe('/api/bridge/module.json');
  });

  it('uses the public release manifest URL for packaged Tauri virtual origins', () => {
    expect(resolveBridgeManifestUrl('http://tauri.localhost')).toBe(
      RELEASE_BRIDGE_MANIFEST_URL,
    );
    expect(resolveBridgeManifestUrl('https://tauri.localhost')).toBe(
      RELEASE_BRIDGE_MANIFEST_URL,
    );
    expect(resolveBridgeManifestUrl('tauri://localhost')).toBe(
      RELEASE_BRIDGE_MANIFEST_URL,
    );
  });
});

describe('findModulesDir', () => {
  it('accepts the user data folder, the Data folder, or modules itself', async () => {
    const want = modules.replace(/\\/g, '/');
    for (const p of [foundry, path.join(foundry, 'Data'), modules]) {
      expect((await findModulesDir(p.replace(/\\/g, '/')))?.toLowerCase()).toBe(
        want.toLowerCase(),
      );
    }
  });

  it('is null when there is no modules folder', async () => {
    expect(await findModulesDir(root)).toBeNull();
  });
});

describe('bridgeDeployStatus', () => {
  it('names whichever path is missing', async () => {
    await useConfig('', foundry);
    const noModule = await bridgeDeployStatus(foundry);
    expect(noModule.state).toBe('unset');
    expect(noModule.message).toContain('bundled bridge module');

    await useConfig(repo, '');
    const noData = await bridgeDeployStatus('');
    expect(noData.state).toBe('unset');
    expect(noData.message).toContain('data folder');
    // A manifest install has no folder, but the dashboard still compares
    // its world's version with the bundled one.
    expect(noData.sourceVersion).toBe('1.1.0');
  });

  it('refuses a repo without the module', async () => {
    await useConfig(root, foundry);
    expect((await bridgeDeployStatus(foundry)).state).toBe('no-source');
  });

  it('refuses a Foundry path without a modules folder', async () => {
    await useConfig(repo, repo);
    expect((await bridgeDeployStatus(repo)).state).toBe('no-foundry');
  });

  it('finds the module in a subfolder and reports it missing', async () => {
    await useConfig(repo, foundry);
    const s = await bridgeDeployStatus(foundry);
    expect(s.state).toBe('missing');
    expect(s.sourceVersion).toBe('1.1.0');
  });
});

describe('deployBridge', () => {
  it('copies every module file, skipping dot folders, then reads as current', async () => {
    await useConfig(repo, foundry);
    const result = await deployBridge(foundry);
    expect(result.copied).toBe(3);
    expect(
      await readFile(installed('scripts', 'lib', 'match.js'), 'utf8'),
    ).toBe('two');
    await expect(readFile(installed('.git', 'HEAD'))).rejects.toThrow();
    const s = await bridgeDeployStatus(foundry);
    expect(s.state).toBe('current');
    expect(s.installedVersion).toBe('1.1.0');
  });

  it('reports a changed repo file as outdated, and sync brings it current', async () => {
    await useConfig(repo, foundry);
    await deployBridge(foundry);
    await writeFile(path.join(moduleDir, 'scripts', 'bridge.js'), 'changed');
    const s = await bridgeDeployStatus(foundry);
    expect(s.state).toBe('outdated');
    expect(s.changed).toEqual(['scripts/bridge.js']);

    const synced = await syncBridge();
    expect(synced).toHaveLength(1);
    expect(synced[0].ok && synced[0].result.copied).toBe(3);
    expect(await readFile(installed('scripts', 'bridge.js'), 'utf8')).toBe(
      'changed',
    );
    // Nothing left to do.
    expect(await syncBridge()).toEqual([]);
  });

  it('never copies into a linked install', async () => {
    // A junction needs no admin rights on Windows; elsewhere it's a symlink.
    await symlink(moduleDir, installed(), 'junction');
    await useConfig(repo, foundry);
    expect((await bridgeDeployStatus(foundry)).state).toBe('linked');
    await expect(deployBridge(foundry)).rejects.toThrow(/nothing to copy/);
    expect(await syncBridge()).toEqual([]);
    expect(
      await readFile(path.join(moduleDir, 'scripts', 'bridge.js'), 'utf8'),
    ).toBe('one');
  });

  it('never writes through a link to some other copy of the module', async () => {
    // The dev setup: Foundry links to the working checkout, while the bundled
    // copy is an older snapshot. Copying would roll the checkout back.
    const live = path.join(root, 'live', 'foundry-homebrew-bridge');
    await mkdir(path.join(live, 'scripts'), { recursive: true });
    await writeFile(
      path.join(live, 'module.json'),
      JSON.stringify({ id: 'foundry-homebrew-bridge', version: '1.2.0' }),
    );
    await writeFile(path.join(live, 'scripts', 'bridge.js'), 'newer edit');
    await symlink(live, installed(), 'junction');
    await useConfig(repo, foundry);

    const s = await bridgeDeployStatus(foundry);
    expect(s.state).toBe('linked');
    expect(s.message).toContain('link');
    await expect(deployBridge(foundry)).rejects.toThrow(/link/);
    expect(await syncBridge()).toEqual([]);
    expect(
      await readFile(path.join(live, 'scripts', 'bridge.js'), 'utf8'),
    ).toBe('newer edit');
  });
});

describe('several installs', () => {
  /** A second Foundry, like a dev server, with its own Data/modules. */
  let dev = '';
  beforeEach(async () => {
    dev = path.join(root, 'FoundryDev');
    await mkdir(path.join(dev, 'Data', 'modules'), { recursive: true });
  });

  it('reports each install on its own', async () => {
    await useConfig(repo, foundry, dev, '');
    await deployBridge(foundry);
    const statuses = await bridgeDeployStatuses();
    expect(statuses.map((s) => [s.urls, s.state])).toEqual([
      [['http://localhost:30000'], 'current'],
      [['http://localhost:30001'], 'missing'],
      [['http://localhost:30002'], 'unset'],
    ]);
    expect(statuses[1].dataPath).toBe(dev);
  });

  it('syncs every saved folder that needs it', async () => {
    await useConfig(repo, foundry, dev);
    await deployBridge(foundry);
    const synced = await syncBridge();
    expect(synced.map((r) => [r.dataPath, r.ok])).toEqual([[dev, true]]);
    expect(
      await readFile(
        path.join(
          dev,
          'Data',
          'modules',
          'foundry-homebrew-bridge',
          'module.json',
        ),
        'utf8',
      ),
    ).toContain('1.1.0');
  });

  it('redeploys to every configured folder even when already current, skipping linked and empty ones', async () => {
    const linkedFoundry = path.join(root, 'FoundryLinked');
    await mkdir(path.join(linkedFoundry, 'Data', 'modules'), {
      recursive: true,
    });
    await symlink(
      moduleDir,
      path.join(linkedFoundry, 'Data', 'modules', 'foundry-homebrew-bridge'),
      'junction',
    );
    await useConfig(repo, foundry, dev, linkedFoundry, '');
    await deployBridge(foundry);

    const redeployed = await redeployBridge();
    expect(redeployed.map((r) => [r.dataPath, r.ok])).toEqual([
      [foundry, true],
      [dev, true],
    ]);
    expect(redeployed[0].ok && redeployed[0].result.copied).toBe(3);
    expect(redeployed[1].ok && redeployed[1].result.copied).toBe(3);
  });

  it('reports invalid data folders without stopping redeploy to valid ones', async () => {
    await useConfig(repo, repo, dev);
    const redeployed = await redeployBridge();
    expect(redeployed.map((r) => [r.dataPath, r.ok])).toEqual([
      [repo, false],
      [dev, true],
    ]);
  });

  it('refuses to deploy to a folder that is not saved', async () => {
    await useConfig(repo, foundry);
    await expect(deployBridge(dev)).rejects.toThrow(
      /saved Foundry data folder/,
    );
    await expect(deployBridge('')).rejects.toThrow(/saved Foundry data folder/);
  });
});
