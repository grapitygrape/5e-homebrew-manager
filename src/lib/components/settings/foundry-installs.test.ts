/**
 * Server-side render and helper tests for FoundryInstalls, covering the
 * "Data path unavailable" checkbox (stored as an empty dataPath), disabled
 * data-folder controls, manifest URL fallback, and parallel form inputs.
 */
import { describe, it, expect } from 'vitest';
import { render } from 'svelte/server';
import type { InstallBridgeStatus } from '#lib/api/index.ts';
import type { BridgeClientInfo } from '#lib/engine/foundry/types.ts';
import FoundryInstalls, {
  bridgeLink,
  isInitiallyUnavailable,
  submittedDataPath,
} from './FoundryInstalls.svelte';
import {
  actionTag,
  actionTags,
  hasAction,
  isDisabled,
} from '#lib/__tests__/actions.ts';

const status = (
  over: Partial<InstallBridgeStatus> = {},
): InstallBridgeStatus => ({
  urls: ['http://localhost:30000'],
  dataPath: '/foundry-data',
  state: 'current',
  sourceDir: '/app/foundry-homebrew-bridge',
  target: '/foundry-data/Data/modules/foundry-homebrew-bridge',
  sourceVersion: '1.2.0',
  installedVersion: '1.2.0',
  changed: [],
  message: 'Installed and identical to the bundled module.',
  ...over,
});

const cleanHtml = (html: string) =>
  html.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ');

describe('FoundryInstalls helpers', () => {
  it('marks installs with URLs and no dataPath as initially unavailable', () => {
    expect(
      isInitiallyUnavailable({
        urls: ['https://foundry.example.com'],
        dataPath: '',
      }),
    ).toBe(true);
    expect(
      isInitiallyUnavailable({
        urls: ['https://foundry.example.com'],
        dataPath: '   ',
      }),
    ).toBe(true);
  });

  it('leaves blank rows and installs with a dataPath unchecked', () => {
    expect(isInitiallyUnavailable({ urls: [], dataPath: '' })).toBe(false);
    expect(isInitiallyUnavailable({ urls: ['  '], dataPath: '' })).toBe(false);
    expect(
      isInitiallyUnavailable({
        urls: ['http://localhost:30000'],
        dataPath: '/foundry-data',
      }),
    ).toBe(false);
    expect(isInitiallyUnavailable({ urls: [], dataPath: 'D:/Foundry' })).toBe(
      false,
    );
  });

  it('submits an empty dataPath when unavailable and the field value otherwise', () => {
    const install = {
      urls: ['http://localhost:30000'],
      dataPath: '/foundry-data',
    };
    expect(submittedDataPath(install, true)).toBe('');
    expect(submittedDataPath(install, false)).toBe('/foundry-data');
  });
});

describe('FoundryInstalls rendering', () => {
  const manifestUrl = 'https://hbm.example.com/api/bridge/module.json';

  it('checks "Data path unavailable", disables the folder field, skips bridge status, and shows manifest URL + Copy when loaded with URLs and no dataPath', () => {
    const body = cleanHtml(
      render(FoundryInstalls, {
        props: {
          installs: [{ urls: ['https://foundry.example.com'], dataPath: '' }],
          statuses: [
            status({
              urls: ['https://foundry.example.com'],
              dataPath: '',
              state: 'unset',
              target: null,
              message: 'Set a data folder for this install.',
            }),
          ],
          notes: {},
          busy: null,
          desktop: true,
          manifestUrl,
          ondeploy: () => {},
        },
      }).body,
    );

    expect(body).toContain('Data path unavailable');
    expect(body).toMatch(/<input[^>]*type="checkbox"[^>]*checked/);
    expect(body).toMatch(/id="foundry-install-0-data"[^>]*disabled/);
    expect(isDisabled(actionTag(body, 'browse-data'))).toBe(true);
    expect(body).toContain(manifestUrl);
    expect(hasAction(body, 'copy-manifest')).toBe(true);
    expect(body).not.toContain('Bridge module:');
    expect(hasAction(body, 'deploy-bridge')).toBe(false);
  });

  it('leaves the field enabled and renders existing bridge checks when a dataPath is set', () => {
    const body = cleanHtml(
      render(FoundryInstalls, {
        props: {
          installs: [
            { urls: ['http://localhost:30000'], dataPath: '/foundry-data' },
          ],
          statuses: [
            status({
              dataPath: '/foundry-data',
              state: 'no-foundry',
              target: null,
              installedVersion: null,
              message: 'No modules folder in /foundry-data.',
            }),
          ],
          notes: {},
          busy: null,
          desktop: false,
          manifestUrl,
          ondeploy: () => {},
        },
      }).body,
    );

    expect(body).toContain('Data path unavailable');
    expect(body).not.toMatch(/<input[^>]*type="checkbox"[^>]*checked/);
    expect(body).not.toMatch(/id="foundry-install-0-data"[^>]*disabled/);
    expect(body).toContain('Bridge module: no modules folder');
    expect(body).toContain('No modules folder in /foundry-data.');
    expect(body).not.toContain(manifestUrl);
  });

  it('starts a blank install row unchecked with neither manifest URL nor bridge status', () => {
    const body = cleanHtml(
      render(FoundryInstalls, {
        props: {
          installs: [{ urls: [], dataPath: '' }],
          statuses: [],
          notes: {},
          busy: null,
          manifestUrl,
          ondeploy: () => {},
        },
      }).body,
    );

    expect(body).toContain('Data path unavailable');
    expect(body).not.toMatch(/<input[^>]*type="checkbox"[^>]*checked/);
    expect(body).not.toMatch(/id="foundry-install-0-data"[^>]*disabled/);
    expect(body).not.toContain(manifestUrl);
    expect(body).not.toContain('Bridge module:');
  });

  it('keeps hidden foundryInstallDataPath inputs aligned across mixed unavailable and local rows', () => {
    const body = cleanHtml(
      render(FoundryInstalls, {
        props: {
          installs: [
            { urls: ['https://remote.foundry.example'], dataPath: '' },
            { urls: ['http://localhost:30000'], dataPath: '/foundry-data' },
          ],
          statuses: [status({ dataPath: '/foundry-data', state: 'current' })],
          notes: {},
          busy: null,
          manifestUrl,
          ondeploy: () => {},
        },
      }).body,
    );

    const hiddenDataPaths = [
      ...body.matchAll(
        /<input[^>]*type="hidden"[^>]*name="foundryInstallDataPath"[^>]*value="([^"]*)"/g,
      ),
    ].map((m) => m[1]);
    expect(hiddenDataPaths).toEqual(['', '/foundry-data']);

    // Visible TextInputs must not carry the form field name, or disabled rows
    // would drop out of FormData.getAll() and shift subsequent rows.
    const allNamedDataPaths = [
      ...body.matchAll(/name="foundryInstallDataPath"/g),
    ];
    expect(allNamedDataPaths).toHaveLength(2);
    expect(body).toContain(manifestUrl);
    expect(body).toContain('Bridge module: up to date');
  });
});

describe('bridgeLink', () => {
  const client = (over: Partial<BridgeClientInfo> = {}): BridgeClientInfo => ({
    clientId: 'c1',
    world: 'Drakkenheim',
    worldId: 'drakkenheim',
    system: 'dnd5e',
    systemVersion: '4.0.0',
    foundryVersion: '13.345',
    user: 'Gamemaster',
    connectedAt: 1,
    origin: 'https://foundry.example.com',
    moduleVersion: '1.5.0',
    features: [],
    ...over,
  });
  const none = { clients: [], refused: [] };

  it('reports a connected world whose origin matches any of the URLs, path ignored', () => {
    expect(
      bridgeLink(
        ['http://localhost:30000', 'https://foundry.example.com/game'],
        { clients: [client()], refused: [] },
        {},
      ),
    ).toEqual({
      state: 'connected',
      world: 'Drakkenheim',
      moduleVersion: '1.5.0',
    });
  });

  it('ignores worlds on other origins', () => {
    expect(
      bridgeLink(
        ['https://foundry.example.com:8443'],
        { clients: [client()], refused: [] },
        {},
      ),
    ).toEqual({ state: 'unseen' });
  });

  it('reports a refused world before a remembered one', () => {
    expect(
      bridgeLink(
        ['https://foundry.example.com'],
        {
          clients: [],
          refused: [
            { origin: 'https://foundry.example.com', world: 'New', at: 2 },
          ],
        },
        {
          'https://foundry.example.com': {
            world: 'Old',
            moduleVersion: '1.4.0',
            at: 1,
          },
        },
      ),
    ).toEqual({ state: 'refused', world: 'New' });
  });

  it('falls back to the latest remembered connection across the URLs', () => {
    expect(
      bridgeLink(['http://localhost:30000', 'https://foundry.example.com'], none, {
        'http://localhost:30000': { world: 'A', moduleVersion: '1.4.0', at: 5 },
        'https://foundry.example.com': {
          world: 'B',
          moduleVersion: '1.5.0',
          at: 9,
        },
      }),
    ).toEqual({ state: 'seen', world: 'B', moduleVersion: '1.5.0', at: 9 });
  });

  it('is null without a usable URL', () => {
    expect(bridgeLink([], none, {})).toBeNull();
    expect(bridgeLink(['not a url', '  '], none, {})).toBeNull();
  });

  it('shows the bridge check on a manifest install row only', () => {
    const body = cleanHtml(
      render(FoundryInstalls, {
        props: {
          installs: [
            { urls: ['https://remote.foundry.example'], dataPath: '' },
            { urls: ['http://localhost:30000'], dataPath: '/foundry-data' },
          ],
          statuses: [status({ dataPath: '/foundry-data', state: 'current' })],
          notes: {},
          busy: null,
          ondeploy: () => {},
        },
      }).body,
    );
    // Before the first poll the row says it's checking, once.
    expect(body.match(/Checking the bridge…/g)).toHaveLength(1);
  });
});

describe('FoundryInstalls connection test', () => {
  it('offers Test connection on every install, disabled without a URL', () => {
    const body = cleanHtml(
      render(FoundryInstalls, {
        props: {
          installs: [
            { urls: ['http://localhost:30000'], dataPath: '/foundry-data' },
            { urls: [], dataPath: '' },
          ],
          statuses: [status()],
          notes: {},
          busy: null,
          ondeploy: () => {},
        },
      }).body,
    );
    const buttons = actionTags(body, 'test-connection');
    expect(buttons).toHaveLength(2);
    expect(isDisabled(buttons[0])).toBe(false);
    expect(isDisabled(buttons[1])).toBe(true);
  });
});
