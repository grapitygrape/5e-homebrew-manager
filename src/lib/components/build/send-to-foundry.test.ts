/**
 * Send to Foundry on Build New Source, rendered server-side. Pins the guard
 * against a wrong-server send: with several worlds connected nothing is
 * picked and Send is off; a lone world is picked and named.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from 'svelte/server';
import { BRIDGE_FEATURES, type BridgeClientInfo } from '#lib/engine/foundry/types.ts';
import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
import { actionTag, hasAction, isDisabled } from '#lib/__tests__/actions.ts';
import SendToFoundry from './SendToFoundry.svelte';

const bridge = vi.hoisted(() => ({ clients: [] as BridgeClientInfo[] }));
vi.mock('#lib/state/foundry.svelte.ts', () => ({
  foundry: {
    get status() {
      return { connected: bridge.clients.length > 0, clients: bridge.clients, allowedOrigins: [], refused: [] };
    },
  },
}));

const world = (clientId: string, origin: string): BridgeClientInfo => ({
  clientId,
  world: 'Ashveil',
  worldId: 'ashveil',
  system: 'dnd5e',
  systemVersion: '5.0.0',
  foundryVersion: '13',
  user: 'GM',
  connectedAt: 1,
  origin,
  moduleVersion: '1.16.0',
  features: [BRIDGE_FEATURES.packLayout],
});

const html = (): string => render(SendToFoundry, { props: { file: 'Me; Brew.json' } }).body.replace(/<!--[\s\S]*?-->/g, '');

beforeEach(() => {
  bridge.clients = [];
  foundryEnabled.set(true);
});

describe('SendToFoundry', () => {
  it('with two worlds connected, nothing is picked and Send is off', () => {
    bridge.clients = [world('a', 'http://localhost:30000'), world('b', 'http://localhost:30001')];
    const body = html();
    expect(isDisabled(actionTag(body, 'send-to-foundry'))).toBe(true);
    expect(body).toContain('Choose a world.');
    // Only the placeholder is selected, never a world.
    expect(body).not.toMatch(/<option value="[^"]+"[^>]*\sselected/);
    // Both are listed with where they run.
    expect(body).toContain('Ashveil — localhost:30000');
    expect(body).toContain('Ashveil — localhost:30001');
  });

  it('with one world, it is picked and named', () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    const body = html();
    expect(isDisabled(actionTag(body, 'send-to-foundry'))).toBe(false);
    expect(body).toContain('Ashveil — localhost:30000');
  });

  it('with none, says to open a world and Send is off', () => {
    const body = html();
    expect(body).toContain('Open a world with the Homebrew Manager module');
    expect(isDisabled(actionTag(body, 'send-to-foundry'))).toBe(true);
  });

  it('is hidden when Foundry is off', () => {
    foundryEnabled.set(false);
    expect(hasAction(html(), 'send-to-foundry')).toBe(false);
  });
});
