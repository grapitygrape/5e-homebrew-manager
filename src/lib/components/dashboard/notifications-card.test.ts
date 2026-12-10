/** Which Foundry installs the Dashboard's Notifications tell to update the bridge. */
import { describe, it, expect } from 'vitest';
import type { InstallBridgeStatus } from '#lib/api/index.ts';
import type { BridgeClientInfo } from '#lib/engine/foundry/types.ts';
import { bridgeUpdates, deployBadges } from './NotificationsCard.svelte';

const status = (
  over: Partial<InstallBridgeStatus> = {},
): InstallBridgeStatus => ({
  urls: ['http://localhost:30000'],
  dataPath: '/foundry-data',
  state: 'current',
  sourceDir: '/app/foundry-homebrew-bridge',
  target: '/foundry-data/Data/modules/foundry-homebrew-bridge',
  sourceVersion: '1.10.0',
  installedVersion: '1.10.0',
  changed: [],
  message: '',
  ...over,
});

const client = (over: Partial<BridgeClientInfo> = {}): BridgeClientInfo => ({
  clientId: 'c1',
  world: 'Drakkenheim',
  worldId: 'drakkenheim',
  system: 'dnd5e',
  systemVersion: '5.0.0',
  foundryVersion: '13',
  user: 'GM',
  connectedAt: 0,
  origin: 'https://foundry.example.com',
  moduleVersion: '1.10.0',
  features: [],
  ...over,
});

describe('bridgeUpdates', () => {
  it('stays quiet when every install matches the bundled module', () => {
    const u = bridgeUpdates(
      [
        status(),
        status({ dataPath: '/dev', state: 'linked' }),
        status({
          urls: ['https://foundry.example.com'],
          dataPath: '',
          state: 'unset',
        }),
      ],
      [client()],
    );
    expect(deployBadges(u)).toEqual([]);
    expect(u.oldWorlds).toEqual([]);
  });

  it('names data-folder installs that are out of date or missing', () => {
    const u = bridgeUpdates(
      [
        status({ state: 'outdated' }),
        status({
          urls: ['http://localhost:30001'],
          dataPath: '/dev',
          state: 'missing',
        }),
      ],
      [],
    );
    expect(deployBadges(u)).toEqual([
      'Out of date in localhost:30000',
      'Not installed in localhost:30001',
    ]);
  });

  it('flags a manifest world on an older version, by number not text', () => {
    const manifest = status({
      urls: ['https://foundry.example.com'],
      dataPath: '',
      state: 'unset',
    });
    // 1.9.0 sorts after 1.10.0 as text, so a string compare would miss it.
    const old = client({ moduleVersion: '1.9.0' });
    // A data-folder world is covered by the file check instead.
    const local = client({
      origin: 'http://localhost:30000',
      moduleVersion: '1.0.0',
    });
    const u = bridgeUpdates([manifest, status()], [old, local]);
    expect(u.oldWorlds).toEqual([old]);
    expect(u.bundledVersion).toBe('1.10.0');
  });
});
