/**
 * Send to Foundry, step 3, rendered server-side. Pins the guard against a
 * wrong-server send: with several worlds connected nothing is picked and Send
 * is off; a lone world is picked and named. Also "More options", the dialog
 * over it, which shares the page's world and its manual steps.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import { actionTag, isDisabled } from '#lib/__tests__/actions.ts';
import { BRIDGE_FEATURES, type BridgeClientInfo } from '#lib/engine/foundry/types.ts';
import type { SendPage } from '#lib/state/send-page.svelte.ts';
import { WorldPick } from '#lib/state/world-pick.svelte.ts';
import FoundryExportModal from '../FoundryExportModal.svelte';
import ManualNotes from './ManualNotes.svelte';
import SendStep from './SendStep.svelte';

const bridge = vi.hoisted(() => ({ clients: [] as BridgeClientInfo[] }));
vi.mock('#lib/state/foundry.svelte.ts', () => ({
  foundry: {
    get status() {
      return { connected: bridge.clients.length > 0, clients: bridge.clients, allowedOrigins: [], refused: [] };
    },
  },
}));

const world = (clientId: string, origin: string, features: string[] = [BRIDGE_FEATURES.packLayout]): BridgeClientInfo => ({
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
  features,
});

const entry = (id: string, name: string) => ({ id, name });
const PAGE = {
  file: 'Me; Brew.json',
  title: 'The Tallow Road',
  entries: [entry('a', 'Fenwalker Boots'), entry('b', 'Cinderwax Candle')],
  ready: [entry('a', 'Fenwalker Boots')],
  look: [],
  manual: [],
  files: null,
  busy: false,
} as unknown as SendPage;

const html = (): string => render(SendStep, { props: { page: PAGE } }).body.replace(/<!--[\s\S]*?-->/g, '');
const sendOff = (body: string): boolean => isDisabled(actionTag(body, 'send'));

beforeEach(() => {
  bridge.clients = [];
});

describe('SendStep', () => {
  it('with two worlds connected, nothing is picked and Send is off', () => {
    bridge.clients = [world('a', 'http://localhost:30000'), world('b', 'http://localhost:30001')];
    const body = html();
    expect(sendOff(body)).toBe(true);
    // Only the placeholder is selected, never a world.
    expect(body).not.toMatch(/<option value="[^"]+"[^>]*\sselected/);
    // Both are listed with where they run.
    expect(body).toContain('Ashveil — localhost:30000');
    expect(body).toContain('Ashveil — localhost:30001');
  });

  it('with one world, it is picked and named', () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    const body = html();
    expect(sendOff(body)).toBe(false);
    expect(body).toContain('Ashveil — localhost:30000');
    // The entry without a Foundry setup still goes, with its text.
    expect(body).toContain('Send 2 entries');
    expect(body).toContain('Cinderwax Candle');
  });

  it('with none, says to open a world and Send is off', () => {
    const body = html();
    expect(body).toContain('No world is open.');
    expect(sendOff(body)).toBe(true);
  });

  it('names the folder after the book, and says when the module is too old to change it', () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    const body = html();
    expect(body).toContain('Compendium folder');
    expect(body).toContain('The Tallow Road');
    expect(body).toContain('update the module from Settings');
    bridge.clients = [world('a', 'http://localhost:30000', [BRIDGE_FEATURES.packLayout, BRIDGE_FEATURES.bookFolder])];
    expect(html()).not.toContain('update the module from Settings');
  });

  it('a module too old for the compendium folder keeps Send off', () => {
    bridge.clients = [world('a', 'http://localhost:30000', [])];
    const body = html();
    expect(sendOff(body)).toBe(true);
    expect(body).toContain('too old');
  });
});

describe('More options', () => {
  it('says the chosen world is gone, and never turns to the other one', () => {
    const [a, b] = [world('a', 'http://localhost:30000'), world('b', 'http://localhost:30001')];
    const pick = new WorldPick();
    pick.choose(a);
    const dialog = (clients: BridgeClientInfo[]) =>
      render(FoundryExportModal, { props: { file: PAGE.file, clients, pick, onclose: () => {} } }).body;
    expect(dialog([a, b])).not.toContain("isn't open now");
    expect(dialog([b])).toContain("isn't open now");
    // Still a choice to make, not the one world left.
    expect(dialog([b])).toContain('Choose a world.');
  });

  it('lists entries of the same name twice: a book has several "Overview"s', () => {
    // The server never checks keys, so this reads the source. In the browser a repeated key stops the page.
    const source = readFileSync(new URL('../FoundryExportModal.svelte', import.meta.url), 'utf8');
    const keyed = [...source.matchAll(/\{#each (p\.failed|p\.notes|outcome\.failed) as \w+, i \(i\)\}/g)];
    expect(keyed.map((m) => m[1])).toEqual(['p.failed', 'p.notes', 'outcome.failed']);
  });
});

describe('ManualNotes', () => {
  it('names the journal only when one was written', () => {
    const steps = [{ name: 'Tide Bell', notes: ['Ring it by hand.'] }];
    const notes = (journal: boolean) => render(ManualNotes, { props: { steps, journal } }).body;
    expect(notes(true)).toContain('Tide Bell');
    expect(notes(true)).toContain('Manual Steps journal');
    expect(notes(false)).not.toContain('Manual Steps journal');
  });
});
