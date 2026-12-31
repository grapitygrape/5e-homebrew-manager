/**
 * state/foundry-tab.svelte.ts: which entry the Foundry tab is about, what its
 * cards say, and that an action works on the saved file. A stand-in for the
 * Send to Foundry page, with a made-up book.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InWorld } from '#lib/engine/foundry/send-log.ts';
import type { SendRow } from '#lib/engine/foundry/send-rows.ts';
import type { Prepared, SendPage } from './send-page.svelte.ts';
import { FoundryTab } from './foundry-tab.svelte.ts';
import { WorldPick } from './world-pick.svelte.ts';

const bridge = vi.hoisted(() => ({ clients: [] as unknown[] }));
vi.mock('#lib/state/foundry.svelte.ts', () => ({
  foundry: {
    get status() {
      return {
        connected: bridge.clients.length > 0,
        clients: bridge.clients,
        allowedOrigins: [],
        refused: [],
      };
    },
  },
}));

const S = 'TTR';
const of = { source: S, className: 'Chandler', classSource: S };
const FURY = { ...of, name: 'Guild of Fury', shortName: 'Fury' };
const feature = (name: string) => ({
  ...of,
  name,
  subclassShortName: 'Fury',
  subclassSource: S,
  level: 3,
});
const LASH = { name: 'Ember Lash', source: S };
const HAZARDS = {
  name: 'Road Hazards',
  source: S,
  rows: [
    ['1-3', 'Mud'],
    ['4-6', 'Bees'],
  ],
};
const FEATURES = ['Hot Wax', 'Long Wick', 'Soot Step', 'Last Flame'];

const row = (
  r: Partial<SendRow> & Pick<SendRow, 'id' | 'group' | 'name' | 'prop'>,
): SendRow => ({ records: [], docs: [`x|${r.id}`], hash: '', ...r });
const ownId = `subclass|guild of fury|ttr|chandler|ttr`;
const featureId = (name: string) =>
  `subclassfeature|${name.toLowerCase()}|ttr|chandler|ttr|3|fury|ttr`;
const fury = () =>
  row({
    id: 'fury',
    group: 'feature',
    name: 'Guild of Fury (Chandler)',
    prop: 'subclass',
    entity: FURY,
    records: [ownId, ...FEATURES.map(featureId)],
  });
const lash = () =>
  row({
    id: 'lash',
    group: 'spell',
    name: 'Ember Lash',
    prop: 'spell',
    entity: LASH,
    records: ['spell|ember lash|ttr'],
  });
const hazards = () =>
  row({
    id: 'hazards',
    group: 'table',
    name: 'Road Hazards',
    prop: 'table',
    entity: HAZARDS,
  });

/** What the stand-in page says. */
let rows: SendRow[];
let stands: Record<string, Prepared>;
let there: InWorld;
/** What the page knows of the world; null until it has read it. */
let present: object | null;
let checkProblem: string;
let state: {
  busy: boolean;
  phase: string;
  worldOpen: boolean;
  loadError: string;
  entries: unknown[] | null;
};
/** What reading the file again finds. */
let onDisk: () => void;
let log: string[];

const partsOf = (r: SendRow) =>
  r.records
    .filter((id) => id !== ownId)
    .map((id) => ({
      id,
      name: id,
      stand: stands[id] ?? 'ready',
      why: '',
      parts: [],
    }));
const STANDS: Prepared[] = ['look', 'changed', 'new', 'text-only', 'ready'];

function pageOf(): SendPage {
  return {
    file: 'Tallow.json',
    get rows() {
      return rows;
    },
    get busy() {
      return state.busy;
    },
    get phase() {
      return state.phase;
    },
    get worldOpen() {
      return state.worldOpen;
    },
    get loadError() {
      return state.loadError;
    },
    edits: [],
    get entries() {
      return state.entries;
    },
    get present() {
      return present;
    },
    get checkProblem() {
      return checkProblem;
    },
    sending: null,
    world: new WorldPick(),
    lineOf: () => undefined,
    hasPrepared: () => false,
    partsOf,
    prepared: (r: SendRow) =>
      STANDS.find((s) => partsOf(r).some((p) => p.stand === s)) ?? 'none',
    inWorld: () => there,
    open: async () => {
      if (state.busy) return;
      state.busy = true;
      log.push('read');
      await new Promise((done) => setTimeout(done));
      onDisk();
      state.busy = false;
    },
    refresh: async () => {
      if (state.busy) return;
      log.push('refresh');
      await Promise.resolve();
      onDisk();
    },
  } as unknown as SendPage;
}

function tabOf(
  saveFirst: () => Promise<string> = async () => (log.push('save'), ''),
): FoundryTab {
  const tab = new FoundryTab({ page: pageOf(), saveFirst });
  void tab.read(1);
  return tab;
}
/** The tab once it has read the file, with the cursor in an object. */
async function at(
  prop: string,
  entity: object,
  dirty = false,
  saveFirst?: () => Promise<string>,
): Promise<FoundryTab> {
  const tab = tabOf(saveFirst);
  await vi.waitFor(() => expect(state.busy).toBe(false));
  log = [];
  tab.follow({ prop, entity: entity as Record<string, unknown>, dirty });
  return tab;
}
const card = (tab: FoundryTab, id: string) =>
  tab.cards.find((c) => c.id === id)!;
const setAll = (stand: Prepared) =>
  (stands = Object.fromEntries(
    [...FEATURES.map(featureId), 'spell|ember lash|ttr'].map((id) => [
      id,
      stand,
    ]),
  ));

beforeEach(() => {
  bridge.clients = [];
  rows = [fury(), lash(), hazards()];
  stands = {};
  there = { is: 'not-sent' };
  present = {};
  checkProblem = '';
  state = {
    busy: false,
    phase: '',
    worldOpen: true,
    loadError: '',
    entries: [],
  };
  onDisk = () => {};
  log = [];
});

describe('what the tab is about', () => {
  it('the heading of a feature is its subclass', async () => {
    const tab = await at('subclassFeature', feature('Soot Step'));
    expect(tab.heading).toEqual({
      name: 'Guild of Fury (Chandler)',
      about: 'Subclass, with its 4 features',
    });
    tab.follow({ prop: 'spell', entity: LASH, dirty: false });
    expect(tab.heading).toEqual({ name: 'Ember Lash', about: 'Spell' });
  });

  it("a subrace has its own traits and its race's, neither species counted as one", async () => {
    const entity = { name: 'Fen', source: S, raceName: 'Mossling', raceSource: S };
    const id = 'subrace|fen|ttr|mossling|ttr';
    const trait = (name: string, race: string) => `racefeature|${name}|ttr|${race}|ttr`;
    const records = [id, trait('bog sting', 'mossling (fen)'), 'race|mossling|ttr', trait('damp breath', 'mossling')];
    rows = [row({ id: 'fen', group: 'species', name: 'Fen Mossling', prop: 'subrace', entity, records })];
    const tab = await at('subrace', entity);
    expect(tab.heading).toEqual({ name: 'Fen Mossling', about: 'Species, with its 2 traits' });
  });

  it('asks for the cursor when nothing is under it', () => {
    expect(tabOf().nothing).toBe('Put the cursor in an entry.');
  });

  it('an unsaved new entry asks to be saved, and can have its image picked before that', async () => {
    const entity = { name: 'Unwritten', source: S };
    const ids = () => tab.cards.map((c) => c.id);
    const tab = await at('spell', entity, true);
    expect(tab.nothing).toBe('Save the file to see this entry here.');
    expect(ids()).toEqual(['image']);
    // An open picker isn't taken away while the save is being read.
    tab.follow({ prop: 'spell', entity, dirty: false });
    state.busy = true;
    await tab.read(2);
    expect(ids()).toEqual(['image']);
    state.busy = false;
    await tab.read(2);
    expect(ids()).toEqual([]);
  });

  it("a source entry says it doesn't go, whatever is wrong with it", async () => {
    const tab = await at('_meta', { json: S });
    expect(tab.nothing).toBe("This doesn't go to Foundry.");
    tab.follow({
      prop: 'subrace',
      entity: { name: null, source: 4 },
      dirty: false,
    });
    expect(tab.nothing).toBe("This doesn't go to Foundry.");
  });

  it("an entry saved while the page works on the book isn't called one that doesn't go", async () => {
    const tab = await at('spell', { name: 'Unwritten', source: S });
    state.busy = true;
    await tab.read(2);
    expect(tab.nothing).not.toBe("This doesn't go to Foundry.");
    state.busy = false;
    await tab.read(2);
    expect(log).toEqual(['read']);
    expect(tab.nothing).toBe("This doesn't go to Foundry.");
  });

  it('a file outside the homebrew folder has Image alone', () => {
    const tab = new FoundryTab({ page: null, saveFirst: async () => '' });
    tab.follow({
      prop: 'spell',
      entity: { ...LASH, foundryImg: 'icons/magic/fire/lash.webp' },
      dirty: true,
    });
    expect(tab.nothing).toBe('Save it to your homebrew folder first.');
    expect(tab.cards.map((c) => [c.id, c.line, c.off])).toEqual([
      ['image', 'lash.webp', false],
    ]);
  });
});

describe('an open card', () => {
  it('an open Send card stays on its entry when the cursor moves, and Back follows it', async () => {
    const tab = await at('subclassFeature', feature('Soot Step'));
    tab.open = 'send';
    tab.follow({ prop: 'spell', entity: LASH, dirty: false });
    expect(tab.row?.id).toBe('fury');
    tab.follow(null);
    expect(tab.nothing).toBe('');
    tab.follow({ prop: 'spell', entity: LASH, dirty: false });
    tab.open = null;
    expect(tab.row?.id).toBe('lash');
  });

  it('Image follows the cursor', async () => {
    const tab = await at('subclassFeature', feature('Soot Step'));
    tab.open = 'image';
    tab.follow({ prop: 'spell', entity: LASH, dirty: false });
    expect(tab.row?.id).toBe('lash');
    expect(tab.open).toBe('image');
  });

  it('has the entry as it is after a save, and closes when that one is gone', async () => {
    const tab = await at('spell', LASH);
    tab.open = 'prepare';
    onDisk = () => (rows = [fury(), { ...lash(), hash: 'edited' }]);
    await tab.read(2);
    expect(tab.row?.hash).toBe('edited');
    onDisk = () => (rows = [fury()]);
    await tab.read(3);
    expect(tab.open).toBeNull();
    // The name comes back: the card was closed, and stays closed.
    onDisk = () => (rows = [fury(), lash()]);
    await tab.read(4);
    expect(tab.open).toBeNull();
  });
});

describe('looking at the tab again', () => {
  it('reads what a coding agent did, and nothing while the page is reading', async () => {
    const tab = tabOf();
    tab.refresh();
    expect(log).toEqual(['read']);
    await vi.waitFor(() => expect(state.busy).toBe(false));
    tab.refresh();
    expect(log).toEqual(['read', 'refresh']);
  });

  it("reads a file that couldn't be read once more, not over and over", async () => {
    onDisk = () => (state.loadError = 'Not there.');
    const tab = await at('spell', LASH);
    await tab.read(1);
    expect(log).toEqual([]);
    onDisk = () => (state.loadError = '');
    tab.refresh();
    await tab.read(1);
    expect(log).toEqual(['read']);
  });

  it("has Image under the reason when the file can't be read, and the open card back after", async () => {
    const tab = await at('spell', LASH);
    tab.open = 'prepare';
    state.loadError = 'Not there.';
    expect(tab.nothing).toBe("Couldn't read Tallow.json: Not there.");
    expect(tab.cards.map((c) => c.id)).toEqual(['image']);
    expect(tab.open).toBeNull();
    await tab.read(1);
    state.loadError = '';
    expect(tab.open).toBe('prepare');
    expect(tab.problem).toBe('');
  });
});

describe('acting on the entry', () => {
  it("act stops with the reason when the file can't be saved", async () => {
    const tab = await at(
      'spell',
      LASH,
      true,
      async () => 'Not saved: the text is not valid JSON',
    );
    tab.open = 'prepare';
    const fn = vi.fn(async () => 1);
    expect(await tab.act(fn)).toBeUndefined();
    expect(fn).not.toHaveBeenCalled();
    expect(log).toEqual([]);
    expect(tab.problem).toBe('Not saved: the text is not valid JSON');
  });

  it('act saves, reads the file again, then does it once, on the saved entry', async () => {
    const tab = await at('spell', LASH, true, async () => {
      log.push('save');
      // The save is noticed while it's still going, as the pane does.
      void tab.read(2);
      return '';
    });
    tab.open = 'send';
    onDisk = () => (rows = [{ ...lash(), hash: 'edited' }]);
    expect(await tab.act(async () => (log.push('do'), tab.row?.hash))).toBe(
      'edited',
    );
    expect(tab.problem).toBe('');
    await tab.read(2);
    expect(log).toEqual(['save', 'read', 'do']);
  });

  it('act never works on what it could not read again', async () => {
    const tab = await at('spell', LASH);
    tab.open = 'send';
    const fn = vi.fn(async () => 1);
    state.busy = true;
    await tab.act(fn);
    expect(tab.problem).toContain('working on this book');
    state.busy = false;
    onDisk = () => (state.loadError = 'Not there.');
    await tab.act(fn);
    expect(tab.problem).toContain('Not there.');
    state.loadError = '';
    // Gone from the file: nothing else is acted on in its place.
    tab.follow({ prop: 'subclass', entity: FURY, dirty: false });
    onDisk = () => (rows = [fury()]);
    await tab.act(fn);
    expect(tab.problem).toContain("isn't in the saved file");
    expect(fn).not.toHaveBeenCalled();
  });

  it('act waits for saves that land while it reads, and works on the last one', async () => {
    const tab = await at('spell', LASH);
    tab.open = 'send';
    let reads = 0;
    onDisk = () => {
      rows = [{ ...lash(), hash: `read ${++reads}` }];
      if (reads > 2) return;
      // A save now, and the pane asking again the moment the page is free.
      void tab.read(2 + reads);
      queueMicrotask(() => void tab.read(2 + reads));
    };
    const seen = await tab.act(async () => [tab.row?.hash, state.busy]);
    expect(seen).toEqual(['read 3', false]);
  });

  it("act waits for the tab's own reads, one after another, before it saves", async () => {
    const tab = await at('spell', LASH);
    tab.open = 'send';
    let more = true;
    onDisk = () => {
      if (more) queueMicrotask(() => void tab.read(3));
      more = false;
    };
    void tab.read(2);
    expect(await tab.act(async () => 'done')).toBe('done');
    expect(tab.problem).toBe('');
  });

  it('act waits for a look at what a coding agent did', async () => {
    const tab = await at('spell', LASH);
    tab.open = 'send';
    tab.refresh();
    await tab.act(async () => log.push('do'));
    expect(log).toEqual(['refresh', 'save', 'read', 'do']);
  });

  it('act ends when saves keep landing on a file that cannot be read', async () => {
    const tab = await at('spell', LASH);
    tab.open = 'send';
    let reads = 0;
    onDisk = () => {
      state.loadError = 'Not there.';
      if (++reads < 4) void tab.read(2 + reads);
    };
    const fn = vi.fn(async () => 1);
    await tab.act(fn);
    expect(fn).not.toHaveBeenCalled();
    expect(tab.problem).toContain('Not there.');
    expect(state.busy).toBe(false);
    expect(reads).toBe(4);
  });

  it('the reason outlives the card it closed, until the cursor or another card moves on', async () => {
    const renamed = { ...LASH, name: 'Cinder Lash' };
    const cinder = () => row({ ...lash(), id: 'cinder', entity: renamed });
    const follow = (entity: object, prop = 'spell') =>
      tab.follow({
        prop,
        entity: entity as Record<string, unknown>,
        dirty: false,
      });
    const tab = await at('spell', LASH);
    const lose = async () => {
      rows = [fury(), lash()];
      follow(LASH);
      tab.open = 'prepare';
      follow(renamed);
      onDisk = () => (rows = [fury(), cinder()]);
      await tab.act(async () => 1);
      expect(tab.open).toBeNull();
      expect(tab.problem).toContain("isn't in the saved file");
    };
    await lose();
    // Typing in the same entry, or a cursor between entries, isn't moving on.
    follow({ ...renamed });
    tab.follow(null);
    expect(tab.problem).not.toBe('');
    follow(FURY, 'subclass');
    expect(tab.problem).toBe('');
    await lose();
    tab.open = 'prepare';
    expect(tab.problem).toBe('');
  });

  it('act ends without a word when Back was pressed and the cursor is elsewhere', async () => {
    let tab: FoundryTab;
    tab = await at('spell', LASH, true, async () => {
      tab.follow({ prop: 'subclass', entity: FURY, dirty: false });
      tab.open = null;
      return '';
    });
    tab.open = 'send';
    const fn = vi.fn(async () => 1);
    await tab.act(fn);
    expect(fn).not.toHaveBeenCalled();
    expect(tab.problem).toBe('');
  });

  it('a failure is said, and gone at the next try', async () => {
    const tab = await at('spell', LASH);
    tab.open = 'send';
    await tab.act(async () => {
      throw new Error('Foundry closed.');
    });
    expect(tab.problem).toBe('Foundry closed.');
    await tab.act(async () => 1);
    expect(tab.problem).toBe('');
  });
});

describe('what the cards say', () => {
  const lines = (tab: FoundryTab, id: string) => {
    const { line, tone, next } = card(tab, id);
    return [line, tone, next];
  };

  it.each<[string, Record<string, Prepared>, unknown[]]>([
    [
      'not prepared',
      Object.fromEntries(FEATURES.map((f) => [f, 'new'])),
      ['Builds its activities, uses and effects', 'plain', true],
    ],
    [
      'changed',
      { 'Hot Wax': 'changed' },
      ['1 of 4 features changed since', 'warning', true],
    ],
    [
      'to look at',
      { 'Hot Wax': 'look', 'Soot Step': 'changed' },
      ['1 of 4 features needs a look', 'warning', true],
    ],
    [
      'added',
      { 'Hot Wax': 'new' },
      ["1 of 4 features isn't prepared yet", 'plain', true],
    ],
    [
      'ready, some as text',
      { 'Hot Wax': 'text-only' },
      ['Ready', 'good', false],
    ],
  ])('Prepare: %s', async (_name, set, expected) => {
    stands = Object.fromEntries(
      Object.entries(set).map(([f, stand]) => [featureId(f), stand]),
    );
    expect(lines(await at('subclass', FURY), 'prepare')).toEqual(expected);
  });

  it('Prepare speaks of a lone entry without counting, and is off with nothing to prepare', async () => {
    setAll('look');
    const tab = await at('spell', LASH);
    expect(card(tab, 'prepare').line).toBe('Needs a look');
    setAll('changed');
    expect(card(tab, 'prepare').line).toBe('Its text changed since');
    tab.follow({ prop: 'table', entity: HAZARDS, dirty: false });
    expect(card(tab, 'prepare')).toMatchObject({
      line: 'Nothing to prepare',
      off: true,
      next: false,
    });
    expect(card(tab, 'send').next).toBe(true);
  });

  const SENT = `${new Date().getFullYear()}-12-20T12:00:00Z`;
  it.each<[string, InWorld, unknown[]]>([
    ['not sent', { is: 'not-sent' }, ['Not sent', 'plain', true]],
    ['sent', { is: 'sent', at: SENT }, ['Sent Dec 20', 'plain', false]],
    [
      'sent, another version now',
      { is: 'changed', at: SENT },
      ['Sent Dec 20', 'plain', false],
    ],
  ])('Send: %s', async (_name, is, expected) => {
    there = is;
    expect(lines(await at('spell', LASH), 'send')).toEqual(expected);
  });

  it("Send doesn't say Not sent before the world was read, or when it couldn't be", async () => {
    present = null;
    const tab = await at('spell', LASH);
    expect(lines(tab, 'send')).toEqual([
      'Reading what the world has…',
      'plain',
      false,
    ]);
    checkProblem = 'Foundry went away.';
    expect(lines(tab, 'send')).toEqual([
      "Couldn't read what's there",
      'warning',
      false,
    ]);
  });

  it('Send waits for Prepare, and is off with no world', async () => {
    setAll('new');
    const tab = await at('spell', LASH);
    expect(card(tab, 'send').next).toBe(false);
    setAll('ready');
    state.worldOpen = false;
    expect(card(tab, 'send')).toMatchObject({
      line: 'No world is open',
      off: true,
      next: false,
    });
    expect(card(tab, 'prepare').off).toBe(false);
    // Several are, and none is chosen.
    bridge.clients = [{}, {}];
    expect(card(tab, 'send')).toMatchObject({
      line: 'Choose a world first',
      off: true,
    });
  });
});
