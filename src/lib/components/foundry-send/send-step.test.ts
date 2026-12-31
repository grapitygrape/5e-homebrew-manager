/**
 * Send to Foundry, step 3, rendered server-side. Pins the guard against a
 * wrong-server send: with several worlds connected nothing is picked and Send
 * is off; a lone world is picked and named. What a send has to ask, and what it
 * kept. Also "More options", the dialog over it, which shares the page's world
 * and its manual steps.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import { actionTag, actionTags, hasAction, isDisabled } from '#lib/__tests__/actions.ts';
import type { SendRow } from '#lib/engine/foundry/send-rows.ts';
import { BRIDGE_FEATURES, type BridgeClientInfo } from '#lib/engine/foundry/types.ts';
import type { Prepared, SendPage } from '#lib/state/send-page.svelte.ts';
import type { SendAsks } from '#lib/foundry-export.ts';
import { BookSend } from '#lib/state/book-send.svelte.ts';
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

const OLDER = [BRIDGE_FEATURES.packLayout];
const world = (clientId: string, origin: string, features: string[] = [...OLDER, BRIDGE_FEATURES.packRead]): BridgeClientInfo => ({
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
    isThere: () => false,
    written: 0,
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
const dialog = (page: SendPage, sending = new BookSend(page)): string =>
  clean(render(FoundryExportModal, { props: { page, sending, onclose: () => {} } }).body);

/** One that wrote nothing, as these are there already. */
async function asking(names: string[], why: SendAsks['why'] = 'no-copy'): Promise<{ page: SendPage; sending: BookSend }> {
  const documents = names.map((n) => ({ name: n, row: n, entry: n }));
  const page = pageOf(TWO, { send: async () => ({ packs: [], failed: [], warnings: [], asks: { why, documents } }) });
  const sending = new BookSend(page);
  await sending.send(bridge.clients[0]);
  return { page, sending };
}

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

  it('offers to copy official features only for a book whose classes list some', () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    const box = (over: object) => actionTag(dialog(pageOf(TWO, over)), 'copy-official');
    expect(hasAction(dialog(pageOf(TWO)), 'copy-official')).toBe(false);
    expect(box({ listsOfficial: true })).not.toContain('checked');
    expect(box({ listsOfficial: true, copyOfficial: true })).toContain('checked');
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

  it('overwrites: with an older module, warns when a ticked entry is in the world already, also in More options', () => {
    bridge.clients = [world('a', 'http://localhost:30000', OLDER)];
    const pageAt = (names: string[]) => pageOf(TWO, { isThere: (r: SendRow) => names.includes(r.name) });
    const at = (names: string[]) => html(pageAt(names));
    expect(hasAction(at([]), 'overwrites')).toBe(false);
    // One that isn't ticked doesn't count.
    expect(hasAction(at(['Tide Bell']), 'overwrites')).toBe(false);
    expect(at(['Fenwalker Boots'])).toContain('Changes you made in Foundry to this entry will be overwritten.');
    expect(at(TWO)).toContain('Changes you made in Foundry to these 2 entries will be overwritten.');
    expect(hasAction(dialog(pageAt(TWO)), 'overwrites')).toBe(true);
    // Otherwise what was changed there stays.
    bridge.clients = [world('a', 'http://localhost:30000')];
    expect(hasAction(at(TWO), 'overwrites')).toBe(false);
  });

  it('asks once about entries without a copy, with Send off until it is answered', async () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    const { page, sending } = await asking(TWO);
    for (const body of [clean(render(SendStep, { props: { page, sending } }).body), dialog(page, sending)]) {
      expect(body.replace(/\s+/g, ' ')).toContain(
        '2 entries were sent before the app kept copies. Replace them, or leave them as they are in Foundry?',
      );
      expect(body).toContain('Replace these 2');
      for (const action of ['replace-uncopied', 'leave-uncopied', 'cancel-replace']) expect(hasAction(body, action)).toBe(true);
    }
    expect(sendOff(clean(render(SendStep, { props: { page, sending } }).body))).toBe(true);
    expect(isDisabled(actionTag(dialog(page, sending), 'send-with-options'))).toBe(true);
    sending.dropQuestion();
    expect(hasAction(clean(render(SendStep, { props: { page, sending } }).body), 'replace-uncopied')).toBe(false);
  });

  it("after Leave them, says they were left, not that nothing had changed", async () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    const documents = TWO.map((n) => ({ name: n, row: n, entry: n }));
    const none = { packs: [], failed: [], warnings: [], elapsedMs: 0 };
    const page = pageOf(TWO, {
      send: async (_: unknown, o: { withoutCopy?: string }) => (o.withoutCopy ? none : { ...none, asks: { why: 'no-copy', documents } }),
      sent: async () => {},
    });
    const sending = new BookSend(page);
    const step = () => clean(render(SendStep, { props: { page, sending } }).body);
    await sending.send(bridge.clients[0]);
    await sending.answer('leave');
    for (const body of [step(), dialog(page, sending)]) expect(body).toContain('2 entries were left as they are in Foundry.');
    expect(step()).not.toContain('Nothing had changed');
    // Another send says what that one did.
    await sending.send(bridge.clients[0]);
    await sending.answer('replace');
    expect(step()).not.toContain('were left as they are');
    expect(step()).toContain('Nothing had changed');
  });

  it("says that Foundry's edits were kept when only that side had changed", async () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    const kept = [{ row: TWO[0], name: TWO[0] }];
    const page = pageOf(TWO, { send: async () => ({ packs: [], failed: [], warnings: [], kept }), sent: async () => {} });
    const sending = new BookSend(page);
    await sending.send(bridge.clients[0]);
    const body = clean(render(SendStep, { props: { page, sending } }).body);
    expect(body).toContain('The edits made in Foundry were kept.');
    expect(body).not.toContain('Nothing had changed, so');
  });

  it('names a journal changed in both without a link: it is of no entry', async () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    const both = [{ name: 'Manual Steps: Brew' }];
    const page = pageOf(TWO, { send: async () => ({ packs: [], failed: [], warnings: [], both }), sent: async () => {} });
    const sending = new BookSend(page);
    await sending.send(bridge.clients[0]);
    const body = clean(render(SendStep, { props: { page, sending } }).body);
    expect(body).toContain('Manual Steps: Brew');
    expect(body).not.toContain('to pick yours instead');
    expect(hasAction(body, 'open-changed')).toBe(false);
  });

  it('says that nothing was sent when Foundry changed while the question was open', async () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    const documents = [{ name: TWO[0], row: TWO[0], entry: TWO[0] }];
    const answers: unknown[] = [];
    const page = pageOf(TWO, {
      send: async (_: unknown, o: { withoutCopy?: string; asked?: unknown }) => {
        answers.push(o.asked);
        const asks = { why: 'no-copy', documents, stamps: { a: String(answers.length) }, ...(o.withoutCopy && { again: true }) };
        return { packs: [], failed: [], warnings: [], asks };
      },
    });
    const sending = new BookSend(page);
    const said = 'Foundry changed meanwhile, so nothing was sent.';
    const step = () => clean(render(SendStep, { props: { page, sending } }).body);
    await sending.send(bridge.clients[0]);
    expect(step()).not.toContain(said);
    await sending.answer('replace');
    expect(step()).toContain(said);
    await sending.answer('replace');
    // Each answer is for what its own question was about.
    expect(answers).toEqual([undefined, { a: '1' }, { a: '2' }]);
  });

  it("warns of the Manual Steps journal too, and a send it was named for doesn't ask", async () => {
    bridge.clients = [world('a', 'http://localhost:30000', OLDER)];
    const asks = { why: 'old-module', documents: [{ name: 'Manual Steps: Brew' }] };
    const send = async (_: unknown, o: { existing?: string }) => ({ packs: [], failed: [], warnings: [], ...(!o.existing && { asks }) });
    const pageAt = (hasStepsThere: boolean) => pageOf(TWO, { send, hasStepsThere, sent: async () => {} });
    expect(html(pageAt(true)).replace(/\s+/g, ' ')).toContain('Changes you made in Foundry to the Manual Steps journal will be overwritten.');
    for (const isThere of [true, false]) {
      const sending = new BookSend(pageAt(isThere));
      expect(await sending.send(bridge.clients[0])).toBe(isThere);
    }
  });

  it("doesn't offer to leave some when the module can't tell what is there", async () => {
    bridge.clients = [world('a', 'http://localhost:30000', OLDER)];
    const { page, sending } = await asking(['Fenwalker Boots'], 'old-module');
    const body = clean(render(SendStep, { props: { page, sending } }).body);
    expect(hasAction(body, 'replace-uncopied')).toBe(true);
    expect(hasAction(body, 'leave-uncopied')).toBe(false);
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
    expect(isDisabled(actionTag(dialog(page), 'send-with-options'))).toBe(true);
    expect(dialog(page)).toContain('being sent');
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
  it('has Replace everything, off at first, where the module can keep edits', () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    const tag = actionTag(dialog(pageOf(TWO)), 'replace-everything');
    expect(tag).not.toBe('');
    expect(tag).not.toContain('checked');
    bridge.clients = [world('a', 'http://localhost:30000', OLDER)];
    expect(hasAction(dialog(pageOf(TWO)), 'replace-everything')).toBe(false);
  });

  it('says how many edits would be lost, and holds Send until it knows', async () => {
    bridge.clients = [world('a', 'http://localhost:30000')];
    const told = async (editsLost: () => Promise<unknown>) => {
      const page = pageOf(TWO, { editsLost });
      const sending = new BookSend(page);
      const looked = sending.look(bridge.clients[0]);
      const during = dialog(page, sending);
      expect(isDisabled(actionTag(during, 'send-with-options'))).toBe(true);
      await looked;
      const body = dialog(page, sending).replace(/\s+/g, ' ');
      expect(isDisabled(actionTag(body, 'send-with-options'))).toBe(false);
      return body;
    };
    expect(await told(async () => ({ edits: 12, untold: [] }))).toContain('12 edits made in Foundry will be lost.');
    expect(await told(async () => ({ edits: 1, untold: ['Tide Bell'] }))).toContain('1 edit made in Foundry will be lost.');
    expect(await told(async () => ({ edits: 0, untold: ['Tide Bell'] }))).toMatch(/can't tell what was edited[^<]*Tide Bell/);
    expect(await told(async () => ({ edits: 0, untold: [] }))).not.toContain('will be lost');
    // With a name, also when nothing can be counted.
    expect(await told(async () => ({ edits: 0, untold: [], held: ['Tide Bell'] }))).toMatch(/only the app has[^<]*Tide Bell/i);
    const notes = await told(async () => ({ edits: 1, untold: [], held: ['Manual Steps'], heldNotes: true }));
    expect(notes).toMatch(/only the app has[^<]*Manual Steps[^<]*A send that replaces nothing puts/i);
    expect(notes).not.toContain('Update card');
    // What an Undo keeps isn't lost yet, and is named with how long that holds.
    const kept = await told(async () => ({ edits: 0, untold: [], kept: [{ id: 'class|chandler', entry: 'Chandler', docs: ['Wick', 'Glow'] }] }));
    expect(kept).toContain('Undo last update for Chandler can put back Wick, Glow as Foundry had them, until the next update of Chandler.');
    expect(kept).not.toContain('will be lost');
    expect(await told(async () => ({ edits: 2, untold: [], others: ['Tide Bell', 'My own'] }))).toMatch(/2 edits made in Foundry will be lost\. [^<]*Tide Bell, My own/);
    expect(await told(async () => Promise.reject(new Error('It took too long.')))).toContain('It took too long.');
  });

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
