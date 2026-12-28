/**
 * Send to Foundry, step 3, rendered server-side. Pins the guard against a
 * wrong-server send: with several worlds connected nothing is picked and Send
 * is off; a lone world is picked and named. Also "More options", the dialog
 * over it, which shares the page's world and its manual steps.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import { actionTag, actionTags, hasAction, isDisabled } from '#lib/__tests__/actions.ts';
import type { SendRow } from '#lib/engine/foundry/send-rows.ts';
import { BRIDGE_FEATURES, type BridgeClientInfo } from '#lib/engine/foundry/types.ts';
import type { Prepared, SendPage } from '#lib/state/send-page.svelte.ts';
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

const BOOK: Record<string, Prepared> = {
  'Fenwalker Boots': 'ready',
  'Cinderwax Candle': 'text-only',
  'Tide Bell': 'changed',
  'Road Hazards': 'none',
};
const FIXES = { waiting: 0, written: null, canUndo: false, problem: '', busy: false };
const row = (name: string) => ({ id: name, name }) as SendRow;

/** The page at Send with these ticked. */
function pageOf(ticked: string[], over: Partial<Record<keyof SendPage, unknown>> = {}): SendPage {
  return {
    file: 'Me; Brew.json',
    title: 'The Tallow Road',
    rows: Object.keys(BOOK).map(row),
    tickedRows: ticked.map(row),
    allTicked: ticked.length === Object.keys(BOOK).length,
    prepared: (r: SendRow) => BOOK[r.name],
    world: new WorldPick(),
    worldName: 'Ashveil',
    checkWorld: async () => {},
    linksOut: [],
    inWorld: () => ({ is: 'not-sent' }),
    compendia: [],
    untranslated: 0,
    look: [],
    manual: [],
    leftOut: [],
    fixes: FIXES,
    files: null,
    busy: false,
    sending: null,
    ...over,
  } as unknown as SendPage;
}
const TWO = ['Fenwalker Boots', 'Cinderwax Candle'];

const clean = (body: string): string => body.replace(/<!--[\s\S]*?-->/g, '');
const html = (page = pageOf(TWO)): string => clean(render(SendStep, { props: { page } }).body);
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

  it('offers every fix to the book file, then says where the copy is and takes it back', () => {
    expect(hasAction(html(), 'add-fixes')).toBe(false);
    expect(hasAction(html(pageOf(TWO, { fixes: { ...FIXES, waiting: 3 } })), 'add-fixes')).toBe(true);
    const written = { entries: 3, backup: 'app-data/backups/1-to-file' };
    const done = html(pageOf(TWO, { fixes: { ...FIXES, written, canUndo: true } }));
    expect(done).toContain('app-data/backups/1-to-file');
    expect(hasAction(done, 'undo-fixes')).toBe(true);
    expect(hasAction(html(pageOf(TWO, { fixes: { ...FIXES, written } })), 'undo-fixes')).toBe(false);
  });

  it('with nothing ticked, Send is off', () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    expect(sendOff(html(pageOf([])))).toBe(true);
  });

  it('says what goes as it was translated before its text changed', () => {
    const body = html(pageOf(['Fenwalker Boots', 'Tide Bell']));
    expect(body).toMatch(/Tide Bell[^<]*earlier/);
    expect(html()).not.toContain('earlier');
  });

  it("lists what the ticked entries link to that isn't going, and Send stays on", () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    const linksOut = (names: string[]) => ({ linksOut: names.map((n) => ({ row: row(n), from: ['Fenwalker Boots'] })) });
    const five = html(pageOf(TWO, linksOut(['Ash', 'Birch', 'Cedar', 'Dogwood', 'Elm'])));
    expect(five).toContain('Ash, Birch, Cedar and 2 more');
    expect(five).not.toContain('Dogwood');
    expect(hasAction(five, 'add-linked')).toBe(true);
    expect(sendOff(five)).toBe(false);
    expect(html(pageOf(TWO, linksOut(['Ash', 'Birch', 'Cedar'])))).not.toMatch(/Cedar and/);
    expect(hasAction(html(), 'add-linked')).toBe(false);
  });

  it('overwrites: warns when a ticked entry is in the world already, and not when none is', () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    const at = (is: Record<string, string>, docs = ['a']) =>
      html(pageOf(TWO, { inWorld: (r: SendRow) => ({ is: is[r.name] ?? 'not-sent' }), tickedRows: TWO.map((name) => ({ ...row(name), docs })) }));
    expect(hasAction(at({}), 'overwrites')).toBe(false);
    // One that isn't ticked doesn't count.
    expect(hasAction(at({ 'Tide Bell': 'sent' }), 'overwrites')).toBe(false);
    expect(at({ 'Fenwalker Boots': 'sent' })).toContain('Changes you made in Foundry to this entry will be overwritten.');
    expect(at({ 'Fenwalker Boots': 'changed', 'Cinderwax Candle': 'unknown-version' })).toContain(
      'Changes you made in Foundry to these 2 entries will be overwritten.',
    );
    // Removed whole, there's nothing to lose; of several documents, the rest is still there.
    expect(hasAction(at({ 'Fenwalker Boots': 'removed' }), 'overwrites')).toBe(false);
    expect(hasAction(at({ 'Fenwalker Boots': 'removed' }, ['a', 'b']), 'overwrites')).toBe(true);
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

  it('is off while the book is being sent from elsewhere, and says why, also in More options', () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    const page = pageOf(TWO, { sending: 'Tide Bell' });
    const body = html(page);
    expect(sendOff(body)).toBe(true);
    expect(body).toContain('being sent');
    const dialog = clean(render(FoundryExportModal, { props: { page, onclose: () => {} } }).body);
    expect(isDisabled(actionTag(dialog, 'send-with-options'))).toBe(true);
    expect(dialog).toContain('being sent');
    expect(html()).not.toContain('being sent');
  });

  it('a module too old for the compendium folder keeps Send off', () => {
    bridge.clients = [world('a', 'http://localhost:30000', [])];
    const body = html();
    expect(sendOff(body)).toBe(true);
    expect(body).toContain('too old');
  });
});

describe('More options', () => {
  const dialog = (page: SendPage): string => clean(render(FoundryExportModal, { props: { page, onclose: () => {} } }).body);

  it('says the chosen world is gone, and never turns to the other one', () => {
    const [a, b] = [world('a', 'http://localhost:30000'), world('b', 'http://localhost:30001')];
    const page = pageOf(TWO);
    page.world.choose(a);
    const dialogWith = (clients: BridgeClientInfo[]) => {
      bridge.clients = clients;
      return dialog(page);
    };
    expect(dialogWith([a, b])).not.toContain("isn't open now");
    expect(dialogWith([b])).toContain("isn't open now");
    // Still a choice to make, not the one world left.
    expect(dialogWith([b])).toContain('Choose a world.');
  });

  it('keeps the world it goes to while the book is being sent from elsewhere', () => {
    bridge.clients = [world('a', 'http://localhost:30000'), world('b', 'http://localhost:30001')];
    expect(isDisabled(actionTag(dialog(pageOf(TWO)), 'choose-world'))).toBe(false);
    expect(isDisabled(actionTag(dialog(pageOf(TWO, { sending: 'Tide Bell' })), 'choose-world'))).toBe(true);
  });

  it('names the compendia that get something, and no other kind', () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    const body = dialog(pageOf(TWO, { compendia: [{ key: 'item', label: 'Items' }] }));
    expect(body).toContain('aria-label="Compendium for Items"');
    expect(body.match(/Compendium for /g)).toHaveLength(1);
    // Only with creatures among them.
    expect(body).not.toContain('Copy spells onto each creature');
    expect(isDisabled(actionTag(body, 'send-with-options'))).toBe(false);
    expect(isDisabled(actionTag(dialog(pageOf([])), 'send-with-options'))).toBe(true);
  });

  it('empties compendia only when the whole book goes, and says why not', () => {
    const why = 'Only when the whole book is ticked, or the rest would be lost.';
    const some = dialog(pageOf(TWO));
    expect(isDisabled(actionTag(some, 'empty-first'))).toBe(true);
    expect(some).toContain(why);
    const all = dialog(pageOf(Object.keys(BOOK)));
    expect(isDisabled(actionTag(all, 'empty-first'))).toBe(false);
    expect(all).not.toContain(why);
  });

  it("counts the ticked entries that aren't fully translated", () => {
    const told = (untranslated: number) => dialog(pageOf(TWO, { untranslated })).replace(/\s+/g, ' ');
    expect(told(12)).toContain(
      "12 of the entries you picked aren't fully translated. They'll go with their text, but some buttons or effects may be missing.",
    );
    expect(told(1)).toContain("1 of the entries you picked isn't fully translated. It'll go with its text");
    expect(told(0)).not.toContain('fully translated');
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

  it('opens an entry to ask again before a send, where it is in Look over', () => {
    const manual = [
      { id: 'a', name: 'Tide Bell', notes: ['Ring it by hand.'] },
      { id: 'b', name: 'Road Hazards', notes: ['Roll it.'] },
    ];
    const body = render(SendStep, { props: { page: pageOf(TWO, { manual, canOpen: (id: string) => id === 'a' }) } }).body;
    expect(actionTags(body, 'open-entry')).toHaveLength(1);
    expect(actionTag(body, 'open-entry')).toContain('Open Tide Bell');
    expect(body).toContain('Roll it.');
  });
});
