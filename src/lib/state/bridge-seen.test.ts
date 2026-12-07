/** Tests for the remembered Foundry bridge connections. */
import { describe, it, expect, beforeEach } from 'vitest';
import type { BridgeClientInfo } from '#lib/engine/foundry/types.ts';
import {
  BRIDGE_SEEN_STORAGE_KEY,
  bridgeSeen,
  noteBridgeClients,
  resetBridgeSeen,
} from './bridge-seen.svelte.ts';

function memoryStore() {
  const items = new Map<string, string>();
  return {
    items,
    writes: 0,
    getItem(k: string) {
      return items.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      this.writes++;
      items.set(k, v);
    },
  };
}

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

describe('bridgeSeen', () => {
  let store: ReturnType<typeof memoryStore>;
  beforeEach(() => {
    store = memoryStore();
    resetBridgeSeen(store);
  });

  it('remembers a connected world by origin and reloads it from storage', () => {
    noteBridgeClients([client()], 1_000);
    expect(bridgeSeen.byOrigin['https://foundry.example.com']).toEqual({
      world: 'Drakkenheim',
      moduleVersion: '1.5.0',
      at: 1_000,
    });
    resetBridgeSeen(store);
    expect(bridgeSeen.byOrigin['https://foundry.example.com']?.at).toBe(1_000);
  });

  it('skips the write on every poll, but refreshes after a minute or a change', () => {
    noteBridgeClients([client()], 0);
    noteBridgeClients([client()], 5_000);
    expect(store.writes).toBe(1);
    noteBridgeClients([client({ moduleVersion: '1.6.0' })], 10_000);
    noteBridgeClients([client({ moduleVersion: '1.6.0' })], 80_000);
    expect(store.writes).toBe(3);
    expect(bridgeSeen.byOrigin['https://foundry.example.com']?.at).toBe(80_000);
  });

  it('keeps worlds that have gone offline', () => {
    noteBridgeClients([client()], 1);
    noteBridgeClients([], 2);
    expect(Object.keys(bridgeSeen.byOrigin)).toEqual([
      'https://foundry.example.com',
    ]);
  });

  it('starts empty from unreadable storage', () => {
    store.items.set(BRIDGE_SEEN_STORAGE_KEY, '{oops');
    resetBridgeSeen(store);
    expect(bridgeSeen.byOrigin).toEqual({});
  });
});
