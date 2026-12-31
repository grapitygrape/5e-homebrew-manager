/**
 * The Foundry tab's Update (state/entry-update.svelte.ts, UpdateCard), over a
 * stand-in for the Send to Foundry page and what a comparison, an update and an
 * undo answer. Effects don't run here, so `rest` asks as the pane does.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import {
  actionTag,
  actionTags,
  hasAction,
  isDisabled,
} from '#lib/__tests__/actions.ts';
import type { Added, Difference } from '#lib/engine/foundry/doc-merge.ts';
import {
  undoneEdits,
  type EditsUndo,
  type SavedEdit,
} from '#lib/engine/foundry/saved-edits.ts';
import type { InWorld } from '#lib/engine/foundry/send-log.ts';
import type { SendRow } from '#lib/engine/foundry/send-rows.ts';
import {
  BRIDGE_FEATURES,
  type BridgeClientInfo,
} from '#lib/engine/foundry/types.ts';
import type { EntryComparison, EntryTarget } from '#lib/foundry-compare.ts';
import { FoundryTab, type FoundryCard } from '#lib/state/foundry-tab.svelte.ts';
import type {
  Prepared,
  RowPart,
  SendPage,
} from '#lib/state/send-page.svelte.ts';
import { WorldPick } from '#lib/state/world-pick.svelte.ts';
import SendCard from './SendCard.svelte';
import UpdateCard from './UpdateCard.svelte';

const bridge = vi.hoisted(() => ({ clients: [] as BridgeClientInfo[] }));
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
const lib = vi.hoisted(() => ({
  compareEntry: vi.fn(),
  updateEntry: vi.fn(),
  appUndo: vi.fn(),
  undoOf: vi.fn(),
  undoUpdate: vi.fn(),
}));
vi.mock('#lib/foundry-compare.ts', async (original) => ({
  ...(await original<object>()),
  compareEntry: lib.compareEntry,
}));
vi.mock('#lib/foundry-update.ts', () => ({
  updateEntry: lib.updateEntry,
  appUndo: lib.appUndo,
}));
vi.mock('#lib/foundry-undo.ts', () => ({
  undoOf: lib.undoOf,
  undoUpdate: lib.undoUpdate,
}));

const world = (id: string, features?: string[]): BridgeClientInfo => ({
  clientId: id,
  world: id,
  worldId: id,
  system: 'dnd5e',
  systemVersion: '5.0.0',
  foundryVersion: '13',
  user: 'GM',
  connectedAt: 1,
  origin: 'http://localhost:30000',
  moduleVersion: '1.20.0',
  features: features ?? Object.values(BRIDGE_FEATURES),
});

const FURY = { name: 'Guild of Fury', source: 'TTR' };
const EMBER = { name: 'Guild of Embers', source: 'TTR' };
const rowOf = (id: string, entity: { name: string }): SendRow => ({
  id,
  group: 'feature',
  name: entity.name,
  prop: 'subclass',
  entity: entity as unknown as Record<string, unknown>,
  records: [`${id}-1`],
  docs: [`class|${id}`],
  hash: '',
});
const ROWS = [rowOf('fury', FURY), rowOf('ember', EMBER)];

const diff = (id: string, more: Partial<Difference> = {}): Difference => ({
  id,
  doc: 'class|fury',
  part: [],
  heading: `Heading ${id}`,
  what: 'Damage',
  under: 'file',
  pick: 'file',
  paths: [id],
  foundry: '2d6 fire',
  file: '3d6 fire',
  prose: false,
  ...more,
});
const inFoundry = (id: string, more: Partial<Difference> = {}) =>
  diff(id, { under: 'foundry', pick: 'foundry', ...more });
const inBoth = (id: string, more: Partial<Difference> = {}) =>
  diff(id, { under: 'both', pick: 'foundry', ...more });
const untold = (id: string, more: Partial<Difference> = {}) =>
  diff(id, { under: 'unknown', pick: null, ...more });

/** An entry's documents, and which of them Foundry has. */
const docsOf = (...has: [id: string, there: boolean][]) =>
  Object.fromEntries(
    has.map(([id, there]) => [
      `class|${id}`,
      { sent: {}, stored: {}, file: {}, foundry: there ? {} : null },
    ]),
  );
/** The world and entry a comparison is of. */
const TARGET = {
  row: 'fury',
  world: { key: 'greyhollow', name: 'greyhollow' },
} as unknown as EntryTarget;
const compared = (
  differences: Difference[],
  more: Partial<EntryComparison> = {},
): EntryComparison => ({
  target: TARGET,
  differences,
  added: [],
  edits: [],
  aside: [],
  noCopy: false,
  lost: [],
  unsure: [],
  foundry: 'as it was',
  docs: docsOf(['fury', true]),
  unedited: {},
  aligned: {},
  since: {},
  ...more,
});
const wrote = (more: object = {}) => ({
  outcome: {
    packs: [{ written: 1, failed: [], ...more }],
    failed: [],
    warnings: [],
  },
});

/** What the stand-in page says of every entry. */
let there: InWorld;
let stand: Prepared;
let parts: RowPart[];
let version: string;
let extra: Record<string, unknown>;
const checkWorld = vi.fn();
const changeEdits = vi.fn();
const sendOnly = vi.fn();

function pageOf(): SendPage {
  const page = {
    file: 'Tallow.json',
    title: 'The Tallow Road',
    rows: ROWS,
    entries: [],
    loadError: '',
    edits: [] as { id: string }[],
    editsOf: () => [],
    /** As the app does it, but for what several become together. */
    async changeEdits(change: { add?: { id: string }[]; undo?: EditsUndo }) {
      await changeEdits(change);
      const before = page.edits as SavedEdit[];
      page.edits = change.undo
        ? undoneEdits(page.edits as SavedEdit[], change.undo).edits
        : [...page.edits, ...(change.add ?? [])];
      return before;
    },
    phase: '',
    running: null,
    problem: '',
    problemOf: '',
    byHand: false,
    agentLine: '',
    worldOpen: true,
    present: {},
    checkProblem: '',
    sending: null as string | null,
    written: 0,
    slowToBuild: false,
    world: new WorldPick(),
    partsOf: () => parts,
    linksOutOf: () => [],
    compendiaOf: () => [{ key: 'class', label: 'Classes' }],
    ownDocsOf: (r: SendRow) => new Set(r.docs),
    documentOf: () => undefined,
    copyNeedsBuild: () => false,
    lineOf: () => undefined,
    hasPrepared: () => true,
    versionOf: () => version,
    prepared: () => stand,
    inWorld: () => there,
    prepareOnly: vi.fn(async () => {}),
    settle: async () => {},
    open: async () => {},
    refresh: async () => {},
    checkWorld,
    sent: async () => {},
    sendOnly: (row: SendRow, to: BridgeClientInfo) =>
      page.writing(to, row.id, () => sendOnly(row)),
    // As the page does it: one at a time, and it says whose.
    async writing(to: BridgeClientInfo, about: string, fn: () => unknown) {
      if (page.sending !== null) throw new Error('being sent already');
      page.sending = about;
      try {
        return await fn();
      } finally {
        page.sending = null;
        page.written++;
        checkWorld(to);
      }
    },
  };
  Object.defineProperty(page, 'busy', { get: () => page.phase !== '' });
  return Object.assign(page, extra) as unknown as SendPage;
}

const REST = 500;
const settle = () => vi.advanceTimersByTimeAsync(0);
/** The pane is on screen, and the cursor rests. */
async function rest(tab: FoundryTab, ms = REST) {
  const callOff = tab.updating.compareSoon();
  await vi.advanceTimersByTimeAsync(ms);
  return callOff;
}
async function tabOf(open: FoundryCard | null = null) {
  const tab = new FoundryTab({ page: pageOf(), saveFirst: async () => '' });
  await tab.read(1);
  goTo(tab, FURY);
  tab.open = open;
  await settle();
  return tab;
}
const goTo = (tab: FoundryTab, entity: Record<string, unknown>) =>
  tab.follow({ prop: 'subclass', entity, dirty: false });

const cardLine = (tab: FoundryTab) => tab.cards.find((c) => c.id === 'update')!;
const clean = (body: string) =>
  body.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ');
const card = (tab: FoundryTab) =>
  clean(render(UpdateCard, { props: { tab, onopen: () => {} } }).body);
const sendCard = (tab: FoundryTab) =>
  clean(render(SendCard, { props: { tab, onopen: () => {} } }).body);
/** What Update on the open card says; '' when it isn't there. */
const button = (body: string, action = 'update-entry') =>
  new RegExp(`data-action="${action}"[^>]*>([^<]*)<`).exec(body)?.[1].trim() ??
  '';

beforeEach(() => {
  vi.useFakeTimers();
  bridge.clients = [world('greyhollow')];
  there = { is: 'sent', at: '2026-12-20T10:00:00Z' };
  stand = 'ready';
  parts = [];
  version = 'v1';
  extra = {};
  checkWorld.mockReset();
  changeEdits.mockReset().mockResolvedValue(undefined);
  sendOnly.mockReset().mockResolvedValue(wrote().outcome);
  lib.compareEntry.mockReset().mockResolvedValue(compared([]));
  lib.updateEntry.mockReset().mockResolvedValue(wrote());
  lib.appUndo.mockReset().mockImplementation(async () => ({
    at: new Date().toISOString(),
    keep: async () => {},
    drop: async () => {},
  }));
  lib.undoOf.mockReset().mockResolvedValue(null);
  lib.undoUpdate.mockReset().mockResolvedValue('done');
});
afterEach(() => vi.useRealTimers());

describe("Update's line", () => {
  const after = async (c: EntryComparison) => {
    lib.compareEntry.mockResolvedValue(c);
    const tab = await tabOf();
    await rest(tab);
    return cardLine(tab);
  };

  it('"Send it first" for one that was never sent, and nothing is asked', async () => {
    there = { is: 'not-sent' };
    const tab = await tabOf();
    await rest(tab);
    expect(cardLine(tab)).toMatchObject({ line: 'Send it first', off: true });
    expect(lib.compareEntry).not.toHaveBeenCalled();
  });

  it('says one is gone from Foundry, unless an update lost it', async () => {
    there = { is: 'removed', at: '' } as InWorld;
    const docs = docsOf(['fury', false]);
    expect((await after(compared([inFoundry('a')], { docs }))).line).toBe(
      'Not in greyhollow any more',
    );
    const lost = compared([], {
      docs: {},
      lost: [{ key: 'class|fury', name: 'Fury' }],
    });
    expect(await after(lost)).toMatchObject({
      line: '1 document lost',
      tone: 'warning',
      off: false,
      next: true,
    });
  });

  /** The subclass and its features, as Send lists them. */
  const several = () => {
    extra = {
      rows: [
        { ...ROWS[0], docs: ['class|fury', 'class|hot', 'class|wick'] },
        ROWS[1],
      ],
    };
    there = { is: 'removed', at: '' } as InWorld;
  };
  const deleted = (id: string) =>
    inFoundry(id, { doc: `class|${id}`, what: 'Removed', foundry: null });

  it('also for one of several documents that are all gone; the card says so, and Send sends it', async () => {
    several();
    lib.compareEntry.mockResolvedValue(
      compared([deleted('fury'), deleted('hot'), deleted('wick')], {
        docs: docsOf(['fury', false], ['hot', false], ['wick', false]),
      }),
    );
    const tab = await tabOf('update');
    expect(cardLine(tab).line).toBe('Not in greyhollow any more');
    const body = card(tab);
    expect(body).toMatch(/gone from Foundry/);
    expect(body).not.toContain('latest version');
    expect(hasAction(body, 'update-entry')).toBe(false);
    expect(hasAction(body, 'go-to-send')).toBe(true);
    expect(hasAction(body, 'compare-again')).toBe(true);
    tab.open = 'send';
    // Nothing there to lose, so nothing to ask.
    expect(hasAction(sendCard(tab), 'send')).toBe(true);
    expect(hasAction(sendCard(tab), 'replace')).toBe(false);
    await tab.send();
    expect(sendOnly).toHaveBeenCalledTimes(1);
    // What was found before says nothing now.
    expect(cardLine(tab).line).toBe('Checking…');
  });

  it('Send sends one that is gone also when it had unsaved edits to save first', async () => {
    several();
    lib.compareEntry.mockResolvedValue(
      compared([deleted('fury')], { docs: docsOf(['fury', false]) }),
    );
    const tab = await tabOf('send');
    await rest(tab);
    (tab.page as { open: () => Promise<void> }).open = async () => {
      version = 'v2';
    };
    await tab.send();
    expect(sendOnly).toHaveBeenCalledTimes(1);
  });

  it.each(['lost', 'unsure'] as const)(
    'one that is all gone is not to be sent while some of it is %s',
    async (why) => {
      several();
      const one = { key: 'class|hot', name: 'Hot Wax', files: ['a.json'] };
      lib.compareEntry.mockResolvedValue(
        compared([deleted('fury')], {
          docs: docsOf(['fury', false]),
          [why]: [one],
        }),
      );
      const tab = await tabOf('update');
      expect(cardLine(tab).line).not.toContain('any more');
      expect(card(tab)).not.toMatch(/gone from Foundry/);
    },
  );

  it('one with only some documents gone keeps its list', async () => {
    several();
    lib.compareEntry.mockResolvedValue(
      compared([deleted('hot'), diff('a')], {
        docs: docsOf(['fury', true], ['hot', false], ['wick', true]),
      }),
    );
    const tab = await tabOf('update');
    expect(cardLine(tab).line).toBe('1 change to send, 1 edit kept');
    expect(card(tab)).toContain('Heading hot');
    expect(button(card(tab))).toBe('Update 1 change');
    tab.open = 'send';
    expect(hasAction(sendCard(tab), 'replace')).toBe(true);
  });

  it.each([
    ['new', 'Prepare the new text first'],
    ['changed', 'Prepare the new text first'],
    ['look', 'Look over the new text first'],
  ] as const)(
    'asks for the new text first while a part is %s, with Update off',
    async (at, line) => {
      stand = at;
      const tab = await tabOf('update');
      await rest(tab);
      expect(cardLine(tab).line).toBe(line);
      expect(tab.updating.canUpdate).toBe(false);
      expect(hasAction(card(tab), 'update-entry')).toBe(false);
      expect(lib.compareEntry).not.toHaveBeenCalled();
    },
  );

  it('with nothing prepared before, it compares the text as it was sent, and says so', async () => {
    stand = 'new';
    extra = { hasPrepared: () => false };
    lib.compareEntry.mockResolvedValue(compared([diff('a')]));
    const tab = await tabOf('update');
    expect(card(tab)).toMatch(/isn't prepared, so .* text and fields only/);
    stand = 'look';
    expect(card(await tabOf('update'))).toMatch(
      /needs a look, so for now .* text and fields only/,
    );
    expect(isDisabled(actionTag(card(tab), 'update-entry'))).toBe(false);
    await tab.update();
    expect(lib.updateEntry).toHaveBeenCalledTimes(1);
    const line = { at: '', hash: 'v1', docs: [], prepared: false };
    extra = { ...extra, lineOf: () => line };
    expect(card(await tabOf('update'))).toMatch(
      /needs a look, so for now\s+it goes as text\./,
    );
  });

  it('one of which nothing is left goes to what can bring it back', async () => {
    there = { is: 'removed', at: '2026-12-20T10:00:00Z' };
    const docs = ['Compendium.world.classes.Item.fury'];
    extra = {
      lineOf: () => ({ at: '', hash: 'v1', docs }),
      present: { uuids: new Set() },
    };
    lib.undoOf.mockResolvedValue({ at: '2026-12-27T10:00:00Z' });
    const key = 'class|fury';
    const said = async (more: Partial<EntryComparison>) => {
      const is = { docs: docsOf(['fury', false]), ...more };
      lib.compareEntry.mockResolvedValue(compared([], is));
      return sendCard(await tabOf('send'));
    };
    const none = { key, name: 'Fury' };
    const lost = { ...none, undo: 'can' } as const;
    expect(await said({ lost: [lost] })).toContain('Update can put it back');
    const other = await said({ lost: [{ ...lost, row: 'ember' }] });
    expect(other).toContain('Undo last update for Guild of Embers');
    expect(other).not.toContain('Update can put it back');
    const gone = await said({ lost: [{ ...none, row: 'gone' }] });
    expect(gone).toMatch(/Undo can't .* Replacing it sends this file's version/);
    expect(hasAction(gone, 'go-to-update')).toBe(false);
    expect(hasAction(gone, 'replace')).toBe(true);
    const sent = await said({ lost: [{ ...lost, bySend: true }] });
    expect(sent).toContain('A send took it, without meaning to, out of');
    expect(sent).not.toContain('An update took');
    const stuck = await said({ lost: [{ ...none, undo: 'stuck' }] });
    expect(stuck).toMatch(
      /Undo can't put it back while a compendium is missing in Foundry\. Replacing it sends this file's version/,
    );
    expect(hasAction(stuck, 'go-to-update')).toBe(false);
    const unsure = await said({ unsure: [{ ...lost, files: ['a.json'] }] });
    expect(unsure).toContain('None of it is left in');
    expect(unsure).not.toMatch(/already in|keeps edits/);
  });

  it('one last sent to a module goes to Send, and has nothing to try again', async () => {
    const docs = ['Compendium.tallow-road.classes.Item.fury'];
    extra = {
      lineOf: () => ({ at: '', hash: 'v1', docs }),
      present: { uuids: new Set(docs) },
    };
    const tab = await tabOf('update');
    expect(hasAction(card(tab), 'go-to-send')).toBe(true);
    expect(hasAction(card(tab), 'compare-again')).toBe(false);
    expect(lib.compareEntry).not.toHaveBeenCalled();
  });

  it("isn't called the latest version while a gone one is checked again", async () => {
    several();
    lib.compareEntry.mockResolvedValue(
      compared([], { docs: docsOf(['fury', false]) }),
    );
    const tab = await tabOf('update');
    expect(card(tab)).toMatch(/gone from Foundry/);
    lib.compareEntry.mockReturnValue(new Promise(() => {}));
    void tab.compare();
    expect(card(tab)).toContain('Checking again…');
    expect(card(tab)).not.toContain('latest version');
  });

  it('nor can an earlier list be updated from once a part needs a look', async () => {
    lib.compareEntry.mockResolvedValue(compared([diff('a')]));
    const tab = await tabOf('update');
    expect(tab.updating.canUpdate).toBe(true);
    stand = 'look';
    expect(tab.updating.canUpdate).toBe(false);
  });

  it('"Checking…" until there is an answer', async () => {
    lib.compareEntry.mockReturnValue(new Promise(() => {}));
    const tab = await tabOf();
    expect(cardLine(tab).line).toBe('Checking…');
    await rest(tab);
    expect(cardLine(tab).line).toBe('Checking…');
  });

  it('counts what there is to send, kept and to pick, without the zeros', async () => {
    const all = [
      diff('a'),
      diff('b'),
      inFoundry('c'),
      inBoth('d'),
      untold('e'),
    ];
    expect(await after(compared(all))).toMatchObject({
      line: '2 changes to send, 1 edit kept, 2 to pick',
      next: true,
    });
    expect((await after(compared([diff('a')]))).line).toBe('1 change to send');
    expect((await after(compared([untold('a')]))).line).toBe('1 to pick');
  });

  it('"Up to date" when there is nothing to send or pick, edits made in Foundry or not', async () => {
    const upToDate = { line: 'Up to date', tone: 'good', next: false };
    expect(await after(compared([]))).toMatchObject(upToDate);
    expect(await after(compared([inFoundry('a')]))).toMatchObject(upToDate);
  });

  it('is off with no world, says what to do about a module that is too old, and asks nothing', async () => {
    bridge.clients = [];
    let tab = await tabOf();
    await rest(tab);
    expect(cardLine(tab)).toMatchObject({
      line: 'No world is open',
      off: true,
    });
    bridge.clients = [
      world(
        'greyhollow',
        Object.values(BRIDGE_FEATURES).filter(
          (f) => f !== BRIDGE_FEATURES.packRead,
        ),
      ),
    ];
    tab = await tabOf('update');
    await rest(tab);
    await tab.compare();
    expect(cardLine(tab)).toMatchObject({
      line: "Update this world's module in Settings",
      off: false,
    });
    expect(card(tab)).toContain('too old');
    expect(lib.compareEntry).not.toHaveBeenCalled();
  });
});

describe('When it compares', () => {
  /** Comparisons asked for, each to be answered. */
  let asked: { row: string; answer: (c: EntryComparison) => Promise<void> }[];
  beforeEach(() => {
    asked = [];
    lib.compareEntry.mockImplementation(
      ({ row }: EntryTarget) =>
        new Promise((resolve) => {
          asked.push({ row, answer: (c) => (resolve(c), settle() as never) });
        }),
    );
  });

  it('once the cursor has rested, once for an entry in a world', async () => {
    const tab = await tabOf();
    (await rest(tab, REST - 1))();
    await vi.advanceTimersByTimeAsync(REST);
    expect(asked).toHaveLength(0);
    await rest(tab);
    await asked[0].answer(compared([diff('a')]));
    goTo(tab, EMBER);
    await rest(tab);
    await asked[1].answer(compared([]));
    goTo(tab, FURY);
    expect(cardLine(tab).line).toBe('1 change to send');
    await rest(tab);
    expect(asked.map((a) => a.row)).toEqual(['fury', 'ember']);
  });

  it('again after a save, a send, an update and an undo', async () => {
    lib.undoOf.mockResolvedValue({ at: '2026-12-27T10:00:00Z' });
    const tab = await tabOf('update');
    const answer = async (n: number) => {
      expect(cardLine(tab).line).toBe('Checking…');
      await rest(tab);
      expect(asked).toHaveLength(n);
      await asked[n - 1].answer(compared([diff('a')]));
      expect(cardLine(tab).line).toBe('1 change to send');
    };
    await answer(1);
    await tab.read(2);
    await answer(2);
    await tab.send([], { replace: true });
    await answer(3);
    await tab.update();
    expect(lib.updateEntry).toHaveBeenCalledTimes(1);
    await answer(4);
    await tab.updating.readUndo();
    await tab.undo();
    expect(lib.undoUpdate).toHaveBeenCalledTimes(1);
    await answer(5);
  });

  it('asks a slow world one at a time, and only about the entry it ends on', async () => {
    const tab = await tabOf();
    await rest(tab);
    for (const at of [EMBER, FURY, EMBER]) {
      goTo(tab, at);
      await rest(tab);
    }
    expect(asked.map((a) => a.row)).toEqual(['fury']);
    await asked[0].answer(compared([diff('a')]));
    expect(asked.map((a) => a.row)).toEqual(['fury', 'ember']);
    expect(cardLine(tab).line).toBe('Checking…');
  });

  it('drops an answer about the file as it was before a save', async () => {
    const tab = await tabOf();
    await rest(tab);
    await tab.read(2);
    await asked[0].answer(compared([]));
    expect(cardLine(tab).line).toBe('Checking…');
  });

  it('drops what a world said before it was reloaded, when that comes last', async () => {
    const tab = await tabOf();
    await rest(tab);
    bridge.clients = [{ ...world('greyhollow'), clientId: 'reloaded' }];
    await rest(tab);
    await asked[1].answer(compared([diff('a')]));
    await asked[0].answer(compared([]));
    expect(cardLine(tab).line).toBe('1 change to send');
  });

  it("leaves a book that's slow to build to the open card", async () => {
    extra = { slowToBuild: true };
    const tab = await tabOf();
    await rest(tab);
    expect(asked).toHaveLength(0);
    expect(cardLine(tab)).toMatchObject({
      line: 'Open to compare with greyhollow',
      off: false,
    });
    tab.open = 'update';
    expect(asked).toHaveLength(1);
    expect(card(tab)).toContain('Checking…');
  });

  it('keeps the earlier list up while it looks again, with Update off', async () => {
    const tab = await tabOf('update');
    await asked[0].answer(compared([diff('a')]));
    void tab.compare();
    const body = card(tab);
    expect(body).toContain('Checking again…');
    expect(body).toContain('Heading a');
    expect(isDisabled(actionTag(body, 'update-entry'))).toBe(true);
  });
});

describe('The list', () => {
  const listed = async (
    differences: Difference[],
    more: Partial<EntryComparison> = {},
  ) => {
    lib.compareEntry.mockResolvedValue(compared(differences, more));
    return tabOf('update');
  };

  it('has the sections in order, and leaves out the empty ones', async () => {
    const headings = (body: string) =>
      [...body.matchAll(/<h3[^>]*>([^<]*)</g)].map((m) => m[1]);
    const all = await listed([
      inFoundry('d'),
      diff('c'),
      inBoth('b'),
      untold('a'),
    ]);
    expect(headings(card(all))).toEqual([
      'Pick one',
      'Changed in both',
      'Changed in this file',
      'Edited in Foundry',
    ]);
    expect(headings(card(await listed([diff('c')])))).toEqual([
      'Changed in this file',
    ]);
  });

  it('a table for each says what differs, has both values, and the pick ticked', async () => {
    const tab = await listed([
      diff('a', { heading: 'Hot Wax', what: 'Range', foundry: null }),
      inFoundry('b'),
    ]);
    const body = card(tab);
    expect(body.match(/<table/g)).toHaveLength(2);
    const [first, second] = body.split('</table>');
    expect(first).toMatch(/<caption.*Hot Wax.*Range.*<\/caption>/);
    expect(first).toContain('Not there');
    expect(first).toContain('3d6 fire');
    const radio = actionTag(first, 'pick-file');
    expect(radio).toMatch(/name="[^"]*a"/);
    expect(radio).toContain('checked');
    expect(actionTag(first, 'pick-foundry')).not.toContain('checked');
    expect(actionTag(second, 'pick-foundry')).toContain('checked');
    // A radio is called by its difference and its side.
    const [caption, side] = /aria-labelledby="([^"]*)"/
      .exec(radio)![1]
      .split(' ');
    expect(first).toMatch(new RegExp(`<caption id="${caption}"`));
    expect(first).toMatch(new RegExp(`<th[^>]* id="${side}"[^>]*>.*This file`));
  });

  it('shows the part of a long text that differs, with "Show all"', async () => {
    const text = (n: number) =>
      `When you light a candle, each creature you can see that isn't wearing a hat takes ${n}d6 fire damage and smells of tallow until the end of its next turn, or longer if it wants to.`;
    const body = card(
      await listed([
        diff('a', { prose: true, foundry: text(2), file: text(3) }),
        diff('b', { prose: true, foundry: 'You drip.', file: 'You drop.' }),
      ]),
    );
    expect(body).toContain('2d6 fire damage');
    expect(body).not.toContain('When you light');
    expect(body).toContain('You drip.');
    expect(actionTags(body, 'show-all')).toHaveLength(1);
    expect(actionTag(body, 'show-all')).toContain('aria-expanded="false"');
  });

  it('Update is off until each one without a copy has a pick', async () => {
    const tab = await listed([untold('a'), untold('b')], { noCopy: true });
    expect(card(tab)).toContain('before the app kept copies');
    expect(isDisabled(actionTag(card(tab), 'update-entry'))).toBe(true);
    tab.updating.pick('a', 'file');
    expect(card(tab)).toMatch(/1 still needs a pick/);
    await tab.update();
    expect(lib.updateEntry).not.toHaveBeenCalled();
    tab.updating.pick('b', 'foundry');
    expect(isDisabled(actionTag(card(tab), 'update-entry'))).toBe(false);
    await tab.update();
    expect(lib.updateEntry.mock.calls[0][1]).toEqual({
      a: 'file',
      b: 'foundry',
    });
  });

  it('picks of one difference leave the others', async () => {
    const tab = await listed([diff('a'), diff('b'), inFoundry('c')]);
    tab.updating.pick('b', 'foundry');
    expect(tab.picks).toEqual({ a: 'file', b: 'foundry', c: 'foundry' });
  });

  it('one press picks a side for all of "Pick one", and only those', async () => {
    const tab = await listed([
      untold('a'),
      untold('b'),
      inBoth('c'),
      diff('d'),
    ]);
    for (const action of ['pick-all-foundry', 'pick-all-file'])
      expect(actionTags(card(tab), action)).toHaveLength(1);
    tab.updating.pickAll('file');
    expect(tab.picks).toEqual({
      a: 'file',
      b: 'file',
      c: 'foundry',
      d: 'file',
    });
    // Each can still be another.
    tab.updating.pick('a', 'foundry');
    expect(tab.picks).toMatchObject({ a: 'foundry', b: 'file' });
    tab.updating.pick('c', 'file');
    tab.updating.pickAll('foundry');
    expect(tab.picks).toEqual({
      a: 'foundry',
      b: 'foundry',
      c: 'file',
      d: 'file',
    });
    expect(lib.updateEntry).not.toHaveBeenCalled();
    expect(sendOnly).not.toHaveBeenCalled();
  });

  it('has no such buttons for a single row, or one that has a pick to start with', async () => {
    const tab = await listed([untold('a'), diff('b'), diff('c')]);
    expect(hasAction(card(tab), 'pick-all-file')).toBe(false);
  });

  it('Update says how many it writes, or that it keeps what Foundry has', async () => {
    const tab = await listed([diff('a'), diff('b')]);
    expect(button(card(tab))).toBe('Update 2 changes');
    tab.updating.pick('b', 'foundry');
    expect(button(card(tab))).toBe('Update 1 change');
    tab.updating.pick('a', 'foundry');
    expect(button(card(tab))).toBe('Keep what Foundry has');
  });

  it('has no Update when only edits in Foundry differ, until one is to be written over', async () => {
    const tab = await listed([inFoundry('a')]);
    expect(card(tab)).toContain('Foundry has the latest version');
    expect(button(card(tab))).toBe('');
    tab.updating.pick('a', 'file');
    expect(button(card(tab))).toBe('Update 1 change');
  });

  it('something new that was left out has a section of its own, and Update once it is picked', async () => {
    const tab = await listed([
      diff('a', { what: 'New feature', pick: 'foundry', foundry: null }),
    ]);
    expect(card(tab)).toContain('Left out before');
    expect(card(tab)).toContain('latest version, without what was left out');
    expect(button(card(tab))).toBe('');
    tab.updating.pick('a', 'file');
    expect(button(card(tab))).toBe('Update 1 change');
  });

  it('moving the cursor leaves the open list and its picks', async () => {
    const tab = await listed([diff('a')]);
    tab.updating.pick('a', 'foundry');
    goTo(tab, EMBER);
    await rest(tab);
    expect(card(tab)).toContain('Heading a');
    expect(tab.picks).toEqual({ a: 'foundry' });
    expect(lib.compareEntry).toHaveBeenCalledTimes(1);
  });
});

describe('Using an edit in every send', () => {
  const BURN = { kind: 'activities', id: 'gmBurn0000000000' } as const;
  const BLAST: Added = {
    id: 'blast',
    doc: 'class|fury',
    part: [BURN],
    heading: 'Hot Wax › Blast',
    foundry: 'Saving throw, DC 15',
  };
  /** With what `BLAST` is of, in Foundry. */
  const withBlast = (differences: Difference[] = []) => {
    const blast = { _id: BURN.id, type: 'save', name: 'Blast' };
    const foundry = { system: { activities: { [BURN.id]: blast } } };
    const c = compared(differences, { added: [BLAST] });
    c.docs['class|fury'].foundry = foundry;
    return c;
  };
  const open = async (c: EntryComparison) => {
    lib.compareEntry.mockResolvedValue(c);
    return tabOf('update');
  };
  const tick = (tab: FoundryTab, ...ids: string[]) => {
    for (const id of ids) tab.updating.keepInApp(id, true);
  };
  /** What is under a heading of the list. */
  const under = (body: string, heading: string) =>
    body.split(`>${heading}</h3>`)[1]?.split('</section>')[0] ?? '';

  it("the checkbox shows only on a difference picked as Foundry's", async () => {
    const tab = await open(compared([diff('a'), inFoundry('b')]));
    const tags = () => actionTags(card(tab), 'save-edit');
    expect(tags()).toHaveLength(1);
    expect(under(card(tab), 'Edited in Foundry')).toContain('save-edit');
    expect(tags()[0]).not.toMatch(/ checked| disabled/);
    tab.updating.pick('b', 'file');
    expect(tags()).toEqual([]);
    tab.updating.pick('a', 'foundry');
    expect(under(card(tab), 'Changed in this file')).toContain('save-edit');
    tick(tab, 'a');
    expect(tags()[0]).toMatch(/ checked/);
    // The file's is to be sent after all.
    tab.updating.pick('a', 'file');
    expect(tab.keep).toEqual({});
  });

  it('the checkbox says what it does, and the line under the list that the file stays as it is', async () => {
    const tab = await open(compared([inFoundry('a'), inFoundry('b')]));
    const body = card(tab);
    expect(under(body, 'Edited in Foundry')).toContain(
      'Use this in every send to Foundry',
    );
    // Once, after the list.
    expect(body.split("The file itself doesn't change.")).toHaveLength(2);
    expect(body.split('</section>').at(-1)).toContain('file itself');
  });

  it("is off with the reason when it can't be saved", async () => {
    const tab = await open(compared([inFoundry('a', { prose: true })]));
    tick(tab, 'a');
    expect(tab.keep).toEqual({});
    const body = card(tab);
    expect(isDisabled(actionTag(body, 'save-edit'))).toBe(true);
    const note = /aria-describedby="([^"]*)"/.exec(
      actionTag(body, 'save-edit'),
    )![1];
    expect(body).toMatch(
      new RegExp(
        `id="${note}"[^>]*>Description text can't be saved in the app`,
      ),
    );
    // Nothing can be ticked, so nothing explains it.
    expect(body).not.toContain("The file itself doesn't change");
  });

  it('the button says what goes, and is there with only edits to save', async () => {
    const tab = await open(
      compared([diff('a'), inFoundry('b'), inFoundry('c')]),
    );
    tick(tab, 'b');
    expect(button(card(tab))).toBe('Update 1 change, save 1 edit');
    tab.updating.pick('a', 'foundry');
    tick(tab, 'c');
    expect(button(card(tab))).toBe('Save 2 edits');
    lib.updateEntry.mockResolvedValue({
      outcome: { ...wrote().outcome, packs: [] },
    });
    await tab.update();
    // Saved before Foundry was told, which is told also with nothing to write.
    expect(changeEdits.mock.calls[0][0].add).toHaveLength(2);
    expect(changeEdits.mock.invocationCallOrder[0]).toBeLessThan(
      lib.updateEntry.mock.invocationCallOrder[0],
    );
    expect(card(tab)).toContain('2 edits are saved in the app');
    expect(card(tab)).not.toContain('Nothing was sent');
    expect(tab.keep).toEqual({});
  });

  it('lists what was added in Foundry last, with nothing to pick', async () => {
    const tab = await open(withBlast([inFoundry('a')]));
    const body = card(tab);
    expect([...body.matchAll(/<h3[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual([
      'Edited in Foundry',
      'Added in Foundry',
    ]);
    const added = under(body, 'Added in Foundry');
    expect(added).toMatch(/<caption.*Hot Wax › Blast.*<\/caption>/);
    expect(added).toContain('Saving throw, DC 15');
    expect(added).toContain('leaves this in Foundry');
    expect(added).not.toContain('type="radio"');
    expect(body).toContain('latest version, with the edits made there');
    expect(button(body)).toBe('');
    tick(tab, BLAST.id);
    expect(button(card(tab))).toBe('Save 1 edit');
  });

  it("says the edits are saved when the update stops after that, and that nothing changed when they aren't", async () => {
    const tab = await open(compared([inFoundry('a')]));
    tick(tab, 'a');
    lib.updateEntry.mockRejectedValue(new Error('The world went away.'));
    await tab.update();
    expect(card(tab)).toContain('The world went away.');
    expect(card(tab)).toContain('1 edit is saved in the app all the same');

    const other = await open(compared([inFoundry('a')]));
    tick(other, 'a');
    changeEdits.mockRejectedValue(new Error('The disk is full.'));
    await other.update();
    expect(card(other)).toMatch(/nothing was changed in Foundry.*disk is full/);
    expect(card(other)).not.toContain('saved in the app all the same');
    expect(lib.updateEntry).toHaveBeenCalledTimes(1);
  });

  it('says so when saving them made the list another, so nothing was updated', async () => {
    const tab = await open(compared([diff('a'), inFoundry('b')]));
    tick(tab, 'b');
    lib.updateEntry.mockResolvedValue({ changed: compared([diff('c')]) });
    await tab.update();
    expect(card(tab)).toMatch(
      /1 edit is saved in the app\. After that, what differs isn't what was listed, so nothing was updated yet\./,
    );
    expect(card(tab)).not.toContain('The file changed');
    expect(card(tab)).toContain('Heading c');
    // Someone changed it there meanwhile.
    tab.updating.pick('c', 'foundry');
    tick(tab, 'c');
    lib.compareEntry.mockResolvedValue(compared([diff('c')]));
    lib.updateEntry.mockResolvedValue({
      changed: compared([diff('d')], { foundry: 'edited since' }),
    });
    await tab.update();
    expect(card(tab)).toMatch(
      /Foundry changed since this list was made, so nothing was updated\. 1 edit is saved in the app\./,
    );
  });

  it('one that only took an earlier one out is told as that, not as saved', async () => {
    const TAKEN = '1 edit was taken out of the app, as this file has the same value as Foundry now.';
    const range = { id: 'range' };
    extra = { edits: [range] };
    const opened = async () => {
      const tab = await open(compared([inFoundry('a')]));
      const page = tab.page!;
      page.changeEdits = async () => {
        const before = page.edits;
        page.edits = [];
        return before;
      };
      tick(tab, 'a');
      return tab;
    };
    let tab = await opened();
    await tab.update();
    expect(tab.updating.result).toMatchObject({ saved: 0, taken: 1 });
    expect(card(tab)).toContain(TAKEN);
    expect(card(tab)).not.toMatch(/saved in the app|Nothing was sent/);

    tab = await opened();
    lib.updateEntry.mockResolvedValue({ changed: compared([diff('c')]) });
    await tab.update();
    expect(card(tab)).toContain(`${TAKEN} After that, what differs`);

    tab = await opened();
    lib.updateEntry.mockRejectedValue(new Error('The world went away.'));
    await tab.update();
    expect(card(tab)).toMatch(/The world went away\..*1 edit was taken out/);
  });

  it('one that was only cut down is told as that', async () => {
    const CUT = `1 saved edit covers less now, as this file has part of Foundry's value itself.`;
    const range = { id: 'range', changes: [1, 2] };
    extra = { edits: [range] };
    const tab = await open(compared([inFoundry('a')]));
    const page = tab.page!;
    page.changeEdits = async () => {
      const before = page.edits;
      Object.assign(page, { edits: [{ ...range, changes: [1] }] });
      return before;
    };
    tick(tab, 'a');
    await tab.update();
    expect(card(tab)).toContain(CUT);
    // The card itself does.
    expect(card(tab)).not.toMatch(
      /taken out|is saved in|Nothing was sent|Prepare lists/,
    );
  });

  it('one is set aside as this world has it, whose ids can tell more than the file', async () => {
    const [range, uses] = ['range', 'uses'].map((id) => ({ id }));
    extra = {
      edits: [range, uses],
      editsOf: () => [
        { edit: range, aside: true },
        { edit: uses, aside: false },
      ],
    };
    lib.compareEntry.mockResolvedValue(
      compared([], { edits: [range], aside: [uses] } as object),
    );
    const tab = await tabOf('prepare');
    const asides = () => tab.savedEdits.map(({ aside }) => aside);
    expect(asides()).toEqual([true, false]);
    await rest(tab);
    expect(asides()).toEqual([false, true]);
  });

  it('two that are one field of the file go there together, and the rest to the app', async () => {
    const tab = await open(
      compared(
        [
          inFoundry('size', { what: 'Size' }),
          inFoundry('token', { what: 'Token size' }),
          inFoundry('other'),
        ],
        { inFile: [{ ids: ['size', 'token'], sets: [] }] },
      ),
    );
    const { savings } = tab.updating;
    expect(['size', 'token', 'other'].map((id) => savings[id].inFile)).toEqual([
      true,
      true,
      false,
    ]);
    tick(tab, 'size', 'other');
    expect(tab.keep).toEqual({ size: true, token: true, other: true });
    const body = card(tab);
    expect(body).toContain('Changes with it: Heading token, Token size.');
    expect(button(body)).toBe('Change 1 value in this file, save 1 edit');
    expect(cardLine(tab).line).toContain('1 edit for this file, 1 edit to save');
    // The file's own token size can't stay with another size.
    tab.updating.pick('token', 'file');
    expect(tab.keep).toEqual({ other: true });
    expect(tab.updating.savings.size.no).toBe(
      "It changes Heading token, Token size, which isn't kept from Foundry.",
    );
  });

  it('no tick changes while something else goes on', async () => {
    const tab = await open(compared([inFoundry('a')]));
    (tab.page as { sending: string | null }).sending = 'fury';
    expect(isDisabled(actionTag(card(tab), 'save-edit'))).toBe(true);
    tick(tab, 'a');
    expect(tab.keep).toEqual({});
  });

  it('Replace names what was added there, as that is lost too', async () => {
    lib.compareEntry.mockResolvedValue(withBlast());
    const tab = await tabOf('send');
    tab.replacing = true;
    await settle();
    expect(sendCard(tab)).toContain('Hot Wax › Blast: Added, Saving throw');
    expect(sendCard(tab)).not.toContain('No changes made in Foundry');
    lib.compareEntry.mockResolvedValue(compared([diff('a')]));
    const none = await tabOf('send');
    none.replacing = true;
    await settle();
    expect(sendCard(none)).toContain('No changes made in Foundry were found');
  });
});

describe('What nothing can say for sure', () => {
  it('names what an update lost and whose Undo has it, as nobody removed it', async () => {
    lib.undoOf.mockResolvedValue({ at: '2026-12-27T10:00:00Z' });
    lib.compareEntry.mockResolvedValue(
      compared([], {
        lost: [
          { key: 'class|hot', name: 'Hot Wax', undo: 'can' },
          { key: 'class|wick', name: 'Long Wick', row: 'ember', undo: 'can' },
          { key: 'class|drip', name: 'Drip', row: 'not-in-the-file' },
        ],
      }),
    );
    const tab = await tabOf('update');
    await tab.updating.readUndo();
    const body = card(tab);
    expect(body).toMatch(/An update of Guild of Fury took Hot Wax out/);
    // That Undo takes the rest of its update back too.
    expect(body).toMatch(/Undo puts it back, .* rest of that update/);
    expect(body).toMatch(/An update of Guild of Embers took Long Wick out/);
    // This card stays with its entry until Back.
    expect(body).toMatch(/Go Back, put the cursor in Guild of Embers/);
    expect(body).toMatch(/Drip out .* Undo can't put it back\. Replace/);
    // It only goes along with this one, so replacing this leaves it.
    expect(body).toMatch(/Replace everything, under More options/);
    expect(body).not.toContain('latest version');
    expect(actionTags(body, 'undo-update')).toHaveLength(1);
    expect(cardLine(tab)).toMatchObject({
      line: '3 documents lost',
      tone: 'warning',
    });
  });

  describe('what a send took out', () => {
    const HOT = {
      key: 'class|hot',
      name: 'Hot Wax',
      bySend: true,
      undo: 'can',
    } as const;
    const WICK = { key: 'class|wick', name: 'Long Wick', undo: 'can' } as const;
    const UNREAD = { undo: undefined, unread: ['undo/fury.json'] };
    const GONE = ['Compendium.world.classes.Item.hot'];
    /** With an edit only the app still has. */
    const EDITED = {
      ...HOT,
      drops: {
        differences: [inFoundry('h', { doc: HOT.key, heading: 'Hot Wax' })],
        added: [],
      },
    };
    const lostCard = async (
      lost: EntryComparison['lost'],
      step: object | null = { bySend: true },
    ) => {
      lib.undoOf.mockResolvedValue(
        step && { at: '2026-12-27T10:00:00Z', saved: [], ...step },
      );
      lib.compareEntry.mockResolvedValue(compared([], { lost }));
      const tab = await tabOf('update');
      await tab.updating.readUndo();
      return tab;
    };

    it("isn't blamed on an update, and Undo puts back only that", async () => {
      const tab = await lostCard([HOT]);
      const body = card(tab);
      expect(body).toMatch(/A send took Hot Wax out .* Undo puts it back\./);
      expect(body).not.toMatch(/An update|last update/);
      await tab.undo();
      expect(card(tab)).toContain('What a send took out of Foundry is back.');
      expect(card(tab)).not.toContain('The last update was undone');
      lib.undoUpdate.mockRejectedValue(new Error('No answer from it.'));
      await tab.updating.readUndo();
      await tab.undo();
      expect(card(tab)).toContain(
        "Couldn't put back what a send took out: No answer from it.",
      );
    });

    it('comes back first, and what an update lost with the next Undo', async () => {
      const body = card(await lostCard([WICK, HOT]));
      expect(body).toMatch(
        /A send took Hot Wax out .* Undo puts it back\..*An update of Guild of Fury took Long Wick out .* After that, another Undo puts it back/,
      );
      expect(actionTags(body, 'undo-update')).toHaveLength(1);
      // Carried by an update since: they come back together.
      expect(card(await lostCard([WICK, HOT], {}))).toMatch(
        /A send took Hot Wax out .* Undo puts it back, and takes back the rest of the last update too/,
      );
    });

    it("says what can bring it back once Undo can't, and has no Undo", async () => {
      extra = { ownDocsOf: () => new Set(['class|fury', 'class|hot']) };
      const tab = await lostCard([{ ...HOT, undo: 'stuck' }]);
      const body = card(tab);
      expect(body).toMatch(
        /Undo can't put it back while a compendium is missing in Foundry\. Replace with a new copy, on the Send card/,
      );
      expect(hasAction(body, 'go-to-send')).toBe(true);
      expect(hasAction(body, 'undo-update')).toBe(false);
    });

    it('is told on the Send card too, also when only some of it is missing', async () => {
      const tab = await lostCard([HOT]);
      tab.open = 'send';
      expect(sendCard(tab)).toMatch(
        /nobody removed it there\. Update says how to get it back/,
      );
      extra = { ownDocsOf: () => new Set(['class|hot']) };
      const own = await lostCard([EDITED, WICK]);
      own.open = 'send';
      own.replacing = true;
      await settle();
      // Only that of its own goes with a new copy.
      expect(sendCard(own)).toContain('Hot Wax: ');
      expect(sendCard(own)).not.toContain('Long Wick: ');
    });

    it('one lost whole keeps its question while it is compared again, with Replace off', async () => {
      there = { is: 'removed', at: '2026-12-20T10:00:00Z' };
      extra = {
        ownDocsOf: () => new Set([HOT.key]),
        lineOf: () => ({ at: '', hash: 'v1', docs: GONE }),
        present: { uuids: new Set() },
      };
      const tab = await lostCard([EDITED]);
      tab.open = 'send';
      await tab.compare();
      expect(hasAction(sendCard(tab), 'replace')).toBe(true);
      let answer!: (c: EntryComparison) => void;
      lib.compareEntry.mockReturnValue(new Promise((r) => (answer = r)));
      tab.replacing = true;
      await settle();
      expect(tab.stand).toBe('reading');
      const reading = sendCard(tab);
      expect(hasAction(reading, 'cancel-replace')).toBe(true);
      expect(hasAction(reading, 'send')).toBe(false);
      expect(isDisabled(actionTag(reading, 'confirm-replace'))).toBe(true);
      expect(reading).not.toMatch(/will be lost|No changes made/);
      answer(compared([], { lost: [EDITED] }));
      await settle();
      expect(sendCard(tab)).toContain('Hot Wax: ');
      expect(isDisabled(actionTag(sendCard(tab), 'confirm-replace'))).toBe(
        false,
      );
    });

    it("one whose undo can't be read is named as lost, with the reason", async () => {
      there = { is: 'removed', at: '2026-12-20T10:00:00Z' };
      extra = {
        ownDocsOf: () => new Set([HOT.key]),
        lineOf: () => ({ at: '', hash: 'v1', docs: GONE }),
        present: { uuids: new Set() },
      };
      lib.compareEntry.mockResolvedValue(
        compared([], { lost: [{ ...EDITED, ...UNREAD }] }),
      );
      const tab = await tabOf('send');
      await tab.compare();
      expect(sendCard(tab)).toContain("can't read undo/fury.json");
      expect(sendCard(tab)).not.toMatch(/Undo can't/);
      expect(hasAction(sendCard(tab), 'go-to-update')).toBe(true);
      tab.replacing = true;
      await settle();
      expect(sendCard(tab)).toContain('Hot Wax: ');
      expect(sendCard(tab)).toContain("can't read undo/fury.json");
    });

    it("what an update lost is named beside the undo file that can't be read", async () => {
      extra = { ownDocsOf: () => new Set([WICK.key]) };
      lib.compareEntry.mockResolvedValue(
        compared([], { lost: [{ ...WICK, ...UNREAD }] }),
      );
      const tab = await tabOf('send');
      tab.replacing = true;
      await settle();
      expect(sendCard(tab)).toMatch(
        /whether Undo can put Long Wick back, as it can't read undo\/fury\.json/,
      );
      expect(sendCard(tab)).not.toContain('No changes made');
    });

    it("before a Replace, an edit that another entry's Undo keeps is said with that entry", async () => {
      const said = async (lost: EntryComparison['lost'][number]) => {
        extra = { ownDocsOf: () => new Set([WICK.key]) };
        lib.compareEntry.mockResolvedValue(compared([], { lost: [lost] }));
        const tab = await tabOf('send');
        tab.replacing = true;
        await settle();
        return sendCard(tab);
      };
      const kept = await said({ ...WICK, row: 'ember', keptBy: 'ember' });
      expect(kept).toMatch(
        /Undo last update for ([^.]*Ember[^.]*) can put back Long Wick as Foundry had it, until the next update of \1\./,
      );
      expect(kept).not.toMatch(/No changes made|Long Wick: /);
      // One whose entry left the file counts as lost, and is listed.
      const drops = {
        differences: [inFoundry('w', { doc: WICK.key, heading: 'Long Wick' })],
        added: [],
      };
      const gone = await said({ ...WICK, undo: undefined, row: 'gone', drops });
      expect(gone).toMatch(/Long Wick: .*Only the app still has Long Wick/s);
      expect(gone).not.toMatch(/No changes made|Undo last update/);
    });

    it("another entry's Undo that can't be read, or go through, isn't promised", async () => {
      const said = async (is: Partial<EntryComparison['lost'][number]>) => {
        lib.compareEntry.mockResolvedValue(
          compared([], { lost: [{ ...WICK, row: 'ember', ...is }] }),
        );
        return card(await tabOf('update'));
      };
      const unread = await said(UNREAD);
      expect(unread).toContain("can't read undo/fury.json");
      expect(unread).not.toMatch(/Undo can't|Undo last update gets/);
      const stuck = await said({ undo: 'stuck' });
      expect(stuck).toMatch(
        /Undo can't put it back while a compendium is missing in Foundry\./,
      );
      expect(stuck).not.toContain('Undo last update gets');
    });

    it('right after the send that lost it, before anything was compared', async () => {
      there = { is: 'removed', at: '2026-12-20T10:00:00Z', lost: true };
      sendOnly.mockResolvedValue({
        ...wrote({ failed: [{ name: 'Hot Wax', error: 'No icon.' }] }).outcome,
      });
      lib.compareEntry.mockReturnValue(new Promise(() => {}));
      const tab = await tabOf('send');
      await tab.send([], { replace: true });
      const body = sendCard(tab);
      expect(body).toMatch(
        /1 document sent to greyhollow.* nobody removed it there\. Update says how to get it back/,
      );
      expect(actionTags(body, 'go-to-update')).toHaveLength(1);
    });
  });

  it('says why a missing one has no pick, with the file, and keeps Update off', async () => {
    const files = ['C:/data/undo/greyhollow 12ab.json'];
    lib.compareEntry.mockResolvedValue(
      compared(
        [
          diff('a'),
          inFoundry('b', { doc: 'class|hot', pick: null, foundry: null }),
        ],
        {
          docs: docsOf(['fury', true], ['hot', false]),
          unsure: [{ key: 'class|hot', name: 'Hot Wax', files }],
        },
      ),
    );
    const tab = await tabOf('update');
    expect(card(tab)).toContain("Hot Wax isn't in Foundry");
    expect(card(tab)).toContain(files[0]);
    expect(card(tab)).toContain('Pick one');
    expect(tab.updating.canUpdate).toBe(false);
    tab.updating.pick('b', 'foundry');
    expect(tab.updating.canUpdate).toBe(true);
  });

  it("an undo file of its own that can't be read is a failure with its path, and can be tried again", async () => {
    const why = "Couldn't read C:/data/undo/greyhollow fury.json";
    lib.compareEntry.mockRejectedValue(new Error(why));
    lib.undoOf.mockRejectedValue(new Error(why));
    const tab = await tabOf('update');
    await tab.updating.readUndo();
    expect(cardLine(tab)).toMatchObject({
      line: "Couldn't compare it with greyhollow",
      tone: 'warning',
      off: false,
    });
    expect(card(tab)).toContain(why);
    expect(card(tab)).not.toContain('latest version');
    lib.compareEntry.mockResolvedValue(compared([]));
    lib.undoOf.mockResolvedValue(null);
    // As "Try again" does.
    expect(hasAction(card(tab), 'compare-again')).toBe(true);
    await Promise.all([tab.updating.readUndo(), tab.compare()]);
    expect(cardLine(tab).line).toBe('Up to date');
  });

  it('nor is it up to date when only the undo file fails to be read', async () => {
    lib.undoOf.mockRejectedValue(new Error('locked: fury.json'));
    const tab = await tabOf('update');
    await tab.updating.readUndo();
    expect(cardLine(tab).line).toBe("Couldn't compare it with greyhollow");
    expect(card(tab)).toContain('locked: fury.json');
  });
});

describe('Updating', () => {
  const ready = async (...differences: Difference[]) => {
    lib.compareEntry.mockResolvedValue(compared(differences));
    return tabOf('update');
  };

  it('a list that changed underneath says so and keeps the picks that still apply', async () => {
    const tab = await ready(diff('a'), diff('b'), diff('c'));
    for (const id of ['a', 'b', 'c']) tab.updating.pick(id, 'foundry');
    lib.updateEntry.mockResolvedValue({
      changed: compared(
        [diff('a'), diff('b', { foundry: '4d6 cold' }), diff('d')],
        { foundry: 'edited since' },
      ),
    });
    await tab.update();
    expect(tab.picks).toEqual({ a: 'foundry', b: 'file', d: 'file' });
    const body = card(tab);
    expect(body).toMatch(/Foundry changed since .* nothing was updated/);
    expect(body).toContain('4d6 cold');
    expect(tab.updating.result).toBeNull();
    // The new list is as good as any other.
    expect(tab.updating.canUpdate).toBe(true);
  });

  it('holds the book while it writes, refuses a second press, and says what came of it', async () => {
    let done!: (v: unknown) => void;
    lib.updateEntry.mockReturnValue(new Promise((r) => (done = r)));
    const tab = await ready(diff('a'));
    const run = tab.update();
    await settle();
    expect(tab.page!.sending).toBe('fury');
    const body = card(tab);
    expect(body).toContain('Updating');
    expect(isDisabled(actionTag(body, 'update-entry'))).toBe(true);
    expect(isDisabled(actionTag(body, 'pick-file'))).toBe(true);
    await tab.update();
    await tab.send([], { replace: true });
    expect(lib.updateEntry).toHaveBeenCalledTimes(1);
    expect(sendOnly).not.toHaveBeenCalled();
    done(wrote({ reload: true }));
    await run;
    expect(card(tab)).toMatch(/Updated in greyhollow\. Reload Foundry/);
  });

  /** An open list, and a press on Update that waits for the file to be saved. */
  async function pressed(...differences: Difference[]) {
    lib.compareEntry.mockResolvedValue(compared(differences));
    let saved!: (why: string) => void;
    const saving = new Promise<string>((r) => (saved = r));
    const tab = new FoundryTab({ page: pageOf(), saveFirst: () => saving });
    await tab.read(1);
    goTo(tab, FURY);
    tab.open = 'update';
    await settle();
    for (const d of differences) tab.updating.pick(d.id, 'file');
    const run = tab.update();
    expect(tab.page!.sending).toBeNull();
    return { tab, finish: () => (saved(''), run) };
  }

  it('no pick changes from the press until the answer, also while the file is saved', async () => {
    lib.undoOf.mockResolvedValue({ at: '2026-12-27T10:00:00Z' });
    const { tab, finish } = await pressed(diff('a'), diff('b'));
    // Nor by another press, which does nothing.
    await tab.updating.readUndo();
    await tab.undo();
    tab.updating.pick('a', 'foundry');
    expect(tab.picks).toEqual({ a: 'file', b: 'file' });
    expect(isDisabled(actionTag(card(tab), 'pick-foundry'))).toBe(true);
    await finish();
    expect(lib.updateEntry.mock.calls[0][1]).toEqual({ a: 'file', b: 'file' });
    await rest(tab);
    tab.updating.pick('a', 'foundry');
    expect(tab.picks.a).toBe('foundry');
  });

  it('nor a tick', async () => {
    const { tab, finish } = await pressed(diff('a'), diff('b'));
    tab.updating.keepInApp('a', true);
    await finish();
    expect(changeEdits).not.toHaveBeenCalled();
    lib.compareEntry.mockResolvedValue(compared([inFoundry('c')]));
    await rest(tab);
    tab.updating.keepInApp('c', true);
    expect(tab.keep).toEqual({ c: true });
  });

  it('nor by the buttons for a whole section', async () => {
    const { tab, finish } = await pressed(untold('a'), untold('b'));
    tab.updating.pickAll('foundry');
    expect(tab.picks).toEqual({ a: 'file', b: 'file' });
    expect(isDisabled(actionTag(card(tab), 'pick-all-foundry'))).toBe(true);
    await finish();
    expect(lib.updateEntry.mock.calls[0][1]).toEqual({ a: 'file', b: 'file' });
  });

  it('is off while the book is being sent from elsewhere', async () => {
    const tab = await ready(diff('a'));
    (tab.page as { sending: string | null }).sending = '';
    expect(isDisabled(actionTag(card(tab), 'update-entry'))).toBe(true);
    await tab.update();
    expect(lib.updateEntry).not.toHaveBeenCalled();
  });

  it('has Send and View look at the world again', async () => {
    const tab = await ready(diff('a'));
    const before = tab.toFind;
    await tab.update();
    expect(checkWorld).toHaveBeenCalledTimes(1);
    expect(tab.toFind).not.toBe(before);
    // Nor does Send show it as its own.
    tab.open = 'send';
    expect(tab.outcome).toBeNull();
  });

  it("writes nothing when saving changed the entry's text", async () => {
    const tab = await ready(diff('a'));
    (tab.page as { open: () => Promise<void> }).open = async () => {
      stand = 'changed';
    };
    await tab.update();
    expect(lib.updateEntry).not.toHaveBeenCalled();
    expect(card(tab)).toMatch(/new or changed/);
  });

  it("says what wasn't written, and what stopped it, and keeps the picks then", async () => {
    let tab = await ready(diff('a'));
    lib.updateEntry.mockResolvedValue(
      wrote({ failed: [{ name: 'Hot Wax', error: 'edited since' }] }),
    );
    await tab.update();
    expect(card(tab)).toContain('Not all of it was updated');
    expect(card(tab)).toMatch(/Hot Wax.*edited since/);

    tab = await ready(diff('a'), diff('b'));
    tab.updating.pick('b', 'foundry');
    lib.updateEntry.mockRejectedValue(new Error('The world went away.'));
    await tab.update();
    expect(card(tab)).toContain('The world went away.');
    await rest(tab);
    expect(tab.picks).toEqual({ a: 'file', b: 'foundry' });
  });

  it('still says what came of it once the world is closed, and that none is open', async () => {
    const tab = await ready(diff('a'));
    await tab.update();
    bridge.clients = [];
    expect(card(tab)).toContain('Updated in greyhollow.');
    expect(card(tab)).toContain('No world is open.');
  });

  it('keeps what came of it for a card that was closed, until it was seen', async () => {
    const tab = await ready(diff('a'));
    const run = tab.update();
    tab.open = null;
    await run;
    tab.open = 'update';
    expect(card(tab)).toContain('Updated in greyhollow');
    tab.seen();
    tab.open = null;
    tab.open = 'update';
    expect(card(tab)).not.toContain('Updated in greyhollow');
  });
});

const savedEdit = (more: Partial<SavedEdit> = {}): SavedEdit => ({
  id: 'range',
  at: '2026-12-26T10:00:00Z',
  doc: 'class|fury',
  row: 'fury',
  part: [],
  worlds: {},
  heading: 'Hot Wax',
  what: 'Range',
  value: '60 feet away',
  changes: [{ path: 'system.range.value', was: '120', now: '60' }],
  marks: [],
  ...more,
});

describe('The edits saved in the app', () => {
  /** The file's documents, the ones the edits are of with that range on. */
  const reaching = (feet: string) => ({
    type: 'spell',
    system: { range: { value: feet, units: 'ft' }, uses: { max: '' } },
  });
  const open = async (
    all: [edit: SavedEdit, aside?: boolean][],
    differences: Difference[] = [],
  ) => {
    const plain = reaching('120');
    const versions = { ...docsOf(['fury', true])['class|fury'], plain };
    const c = compared(differences, {
      edits: all.flatMap(([e, aside]) => (aside ? [] : [e])),
      aside: all.flatMap(([e, aside]) => (aside ? [e] : [])),
      docs: { 'class|fury': { ...versions, file: reaching('60') } },
      unedited: { 'class|fury': plain },
    });
    extra = {
      edits: all.map(([e]) => e),
      editsOf: () => all.map(([edit, aside = false]) => ({ edit, aside })),
    };
    lib.compareEntry.mockResolvedValue(c);
    return tabOf('update');
  };
  /** Each table under the heading, without tags. */
  const tables = (body: string) =>
    (body.split('>Saved in the app</h3>')[1]?.split('</section>')[0] ?? '')
      .split('<table')
      .slice(1)
      .map((t) => t.replace(/^[^>]*>|<[^>]*>/g, ' '))
      .map((t) => t.replace(/\s+/g, ' ').trim());

  it("are listed with the file's own value, also when nothing differs, and the card doesn't say that the file agrees", async () => {
    let body = card(await open([[savedEdit()]]));
    expect(tables(body)).toEqual([
      'Hot Wax Range Saved 60 feet away This file 120 feet away Remove',
    ]);
    expect(body).toMatch(
      /latest version\. 1 saved edit stands in for what this file says\./,
    );
    body = card(await open([]));
    expect(body).toContain('latest version');
    expect(body).not.toMatch(/Saved in the app|stands in for/);
  });

  it('come after what differs, one that can no longer be told has no value, and one set aside has why', async () => {
    // No part of the file has it.
    const step = { kind: 'activities', id: 'x', type: 'save', name: 'Drip' };
    const lost = savedEdit({ id: 'lost', part: [step], marks: [[step]] } as object);
    const body = card(
      await open(
        [[lost], [savedEdit({ id: 'old', value: '90 feet away' }), true]],
        [diff('a')],
      ),
    );
    expect(body.indexOf('Changed in this file')).toBeLessThan(
      body.indexOf('Saved in the app'),
    );
    expect(tables(body)).toEqual([
      'Hot Wax Range Remove',
      'Hot Wax Range Saved 90 feet away This file 120 feet away Not used: the file changed since. Remove',
    ]);
  });

  it('are off while something runs for the book', async () => {
    const tab = await open([[savedEdit()]]);
    const isOff = () => isDisabled(actionTag(card(tab), 'remove-edit'));
    expect(isOff()).toBe(false);
    (tab.page as { sending: string | null }).sending = 'ember';
    expect(isOff()).toBe(true);
  });
});

describe('Undo', () => {
  const AT = '2026-12-27T10:00:00Z';
  const undoable = async () => {
    lib.undoOf.mockResolvedValue({ at: AT });
    const tab = await tabOf('update');
    await tab.updating.readUndo();
    return tab;
  };

  it('is there with when the update was made, also with nothing to update or to prepare first', async () => {
    let tab = await undoable();
    expect(card(tab)).toContain('latest version');
    expect(hasAction(card(tab), 'undo-update')).toBe(true);
    expect(card(tab)).toMatch(/Made Dec 27, \d/);
    stand = 'changed';
    tab = await undoable();
    expect(hasAction(card(tab), 'undo-update')).toBe(true);
    lib.undoOf.mockResolvedValue(null);
    tab = await tabOf('update');
    await tab.updating.readUndo();
    expect(hasAction(card(tab), 'undo-update')).toBe(false);
  });

  it('asks before it goes over what changed since', async () => {
    const tab = await undoable();
    lib.undoUpdate.mockResolvedValue('changed');
    await tab.undo();
    expect(lib.undoUpdate.mock.calls[0][1]).toMatchObject({
      evenIfChanged: false,
    });
    const body = card(tab);
    expect(body).toMatch(
      /Something the update added is removed, even if it was edited in Foundry since, unless another entry goes with it/,
    );
    expect(hasAction(body, 'confirm-undo')).toBe(true);
    expect(hasAction(body, 'undo-update')).toBe(false);
    tab.updating.dropQuestion();
    expect(hasAction(card(tab), 'undo-update')).toBe(true);
    await tab.undo();
    lib.undoUpdate.mockResolvedValue('done');
    await tab.updating.undo({ evenIfChanged: true });
    expect(lib.undoUpdate.mock.calls[2][1]).toMatchObject({
      evenIfChanged: true,
    });
    expect(card(tab)).toContain('The last update was undone');
    expect(hasAction(card(tab), 'confirm-undo')).toBe(false);
  });

  it('says which file it could not read, when that is why it left something', async () => {
    const tab = await undoable();
    lib.undoUpdate.mockResolvedValue({
      kept: ['Hot Wax'],
      unread: ['Tallow.json: No such file.'],
    });
    await tab.undo();
    expect(card(tab)).toMatch(/couldn't read.*Tallow\.json: No such file\./);
    lib.undoUpdate.mockResolvedValue({ kept: ['Hot Wax'] });
    await tab.undo();
    expect(card(tab)).toContain('Hot Wax');
    expect(card(tab)).not.toContain("couldn't read");
  });

  it('says before and after that the edits saved with the update are taken back', async () => {
    const TAKEN = 'The edits it saved in the app are taken back too.';
    let tab = await undoable();
    expect(card(tab)).not.toContain('in the app');
    const edits = { at: AT, saved: { range: '' }, was: [], order: [] };
    lib.undoOf.mockResolvedValue({ at: AT, edits });
    extra = { edits: [savedEdit({ id: 'range' }), savedEdit({ id: 'uses' })] };
    tab = await tabOf('update');
    await tab.updating.readUndo();
    expect(card(tab)).toContain(TAKEN);
    lib.undoUpdate.mockResolvedValue('changed');
    await tab.undo();
    expect(card(tab)).toMatch(/Undo anyway/);
    expect(card(tab)).toContain(TAKEN);
    lib.undoUpdate.mockImplementation(async (_t, { takeBack }) => {
      await takeBack(edits);
      return 'done';
    });
    lib.undoOf.mockResolvedValue(null);
    await tab.updating.undo({ evenIfChanged: true });
    await tab.updating.readUndo();
    expect(tab.page!.edits.map((e) => e.id)).toEqual(['uses']);
    expect(card(tab)).toMatch(
      /was undone\. 1 edit it saved in the app was taken back too\./,
    );
  });

  /** `both`: one of the two it saved goes. */
  it.each([
    {
      which: 'they stay',
      both: false,
      before:
        "The edits it saved in the app stay, as what they're in was sent or updated since.",
      after:
        "The edits it saved in the app stay, as what they're in was sent or updated since.",
    },
    {
      which: 'one stays and one goes',
      both: true,
      before:
        "1 of the edits it saved in the app is taken back too. 1 stays, as what it's in was sent or updated since.",
      after:
        "1 edit it saved in the app was taken back too. 1 stays, as what it's in was sent or updated since.",
    },
  ])('says before and after that $which', async ({ both, before, after }) => {
    const all = [savedEdit()];
    if (both) all.push(savedEdit({ id: 'uses', doc: 'class|snuff' }));
    const saved = Object.fromEntries(all.map((e) => [e.id, '']));
    const stay = ['class|fury'];
    const edits = { at: AT, saved, was: [], order: [], stay };
    lib.undoOf.mockResolvedValue({ at: AT, edits });
    extra = { edits: all };
    const tab = await tabOf('update');
    await tab.updating.readUndo();
    lib.undoUpdate.mockResolvedValue('changed');
    await tab.undo();
    expect(card(tab)).toMatch(/Undo anyway/);
    expect(card(tab)).toContain(before);
    lib.undoUpdate.mockImplementation(async (_t, { takeBack }) => {
      await takeBack(edits);
      return 'done';
    });
    lib.undoOf.mockResolvedValue(null);
    await tab.updating.undo({ evenIfChanged: true });
    await tab.updating.readUndo();
    expect(card(tab)).toContain(`was undone. ${after}`);
  });

  it('says before and after that earlier edits are put back', async () => {
    const edit = savedEdit();
    const was = [{ edit, left: null, by: [] }];
    const edits = { at: AT, saved: {}, was, order: [edit.id] };
    lib.undoOf.mockResolvedValue({ at: AT, edits });
    const tab = await tabOf('update');
    await tab.updating.readUndo();
    expect(card(tab)).toContain(
      'The edits it changed in the app are put back too.',
    );
    lib.undoUpdate.mockImplementation(async (_t, { takeBack }) => {
      await takeBack(edits);
      return 'done';
    });
    lib.undoOf.mockResolvedValue(null);
    await tab.undo();
    await tab.updating.readUndo();
    expect(tab.page!.edits).toEqual([edit]);
    expect(card(tab)).toContain('was undone. 1 earlier edit is as it was.');
  });

  it('drops the question when its card is left', async () => {
    const tab = await undoable();
    lib.undoUpdate.mockResolvedValue('changed');
    await tab.undo();
    tab.open = null;
    tab.open = 'update';
    expect(hasAction(card(tab), 'confirm-undo')).toBe(false);
  });

  it('names what it left alone, and says when it can be tried again', async () => {
    const tab = await undoable();
    lib.undoUpdate.mockResolvedValue({ kept: ['Hot Wax', 'Long Wick'] });
    await tab.undo();
    await tab.updating.readUndo();
    expect(card(tab)).toContain('Left as they are: Hot Wax, Long Wick');
    expect(card(tab)).toContain('This Undo can be tried again');
    // An earlier update's is another matter.
    lib.undoOf.mockResolvedValue({ at: '2026-12-20T10:00:00Z' });
    await tab.updating.readUndo();
    expect(card(tab)).not.toContain('This Undo can be tried again');
  });
});

describe('Send, for one that is there', () => {
  const EDITS = [
    diff('a', { heading: 'Hot Wax', what: 'Uses' }),
    inFoundry('b', { heading: 'Long Wick', what: 'Range', foundry: '60 ft' }),
    inBoth('c', { heading: 'Drip', what: 'Description', prose: true }),
  ];

  it('goes to Update, and Replace names the edits that would be lost', async () => {
    lib.compareEntry.mockResolvedValue(compared(EDITS));
    const tab = await tabOf('send');
    expect(hasAction(sendCard(tab), 'go-to-update')).toBe(true);
    expect(sendCard(tab)).toContain('keeps edits made there');
    tab.replacing = true;
    await settle();
    const body = sendCard(tab);
    expect(body).toContain('Long Wick: Range, 60 ft');
    expect(body).toMatch(/Drip: Description\s*</);
    expect(body).not.toContain('Hot Wax');
    expect(isDisabled(actionTag(body, 'confirm-replace'))).toBe(false);
    await tab.send([], { replace: true });
    expect(sendOnly).toHaveBeenCalledTimes(1);
  });

  it("doesn't name edits that stay, in what only goes along with it", async () => {
    const along = { doc: 'spellList|lists', heading: 'Spell Lists' };
    lib.compareEntry.mockResolvedValue(
      compared([inFoundry('a', along), untold('b', along)], {
        added: [
          {
            ...along,
            id: 'page',
            part: [],
            foundry: 'Tricks of the trade',
            prose: false,
          } as unknown as Added,
        ],
      }),
    );
    const tab = await tabOf('send');
    tab.replacing = true;
    await settle();
    const body = sendCard(tab);
    expect(body).toContain('No changes made in Foundry were found.');
    expect(body).not.toContain('Spell Lists');
    expect(body).not.toMatch(/thing differs/);
  });

  describe('a send that wrote nothing and asks', () => {
    const asking = async (asks: object, features?: string[]) => {
      bridge.clients = [world('greyhollow', features)];
      there = { is: 'not-sent' };
      sendOnly.mockResolvedValue({
        packs: [],
        failed: [],
        warnings: [],
        asks,
      });
      lib.compareEntry.mockResolvedValue(
        compared([untold('a')], { noCopy: true }),
      );
      const tab = await tabOf('send');
      await tab.send();
      await settle();
      return tab;
    };
    const named = (...names: string[]) =>
      names.map((name) => ({ name, row: 'fury', entry: 'Guild of Fury' }));

    it('says what there is no copy of, and offers Replace and Update', async () => {
      const tab = await asking({
        why: 'no-copy',
        documents: named('Guild of Fury', 'Hot Wax'),
        stamps: {},
      });
      const body = sendCard(tab);
      expect(body).toContain(
        'Foundry has Guild of Fury, Hot Wax already, and the app has no copy to tell what was edited there, so nothing was sent.',
      );
      expect(isDisabled(actionTag(body, 'confirm-replace'))).toBe(false);
      expect(actionTags(body, 'go-to-update')).toHaveLength(1);
      // The card shows it, so it's gone when the card is left.
      tab.seen();
      tab.open = 'update';
      await settle();
      expect(card(tab)).toContain('before the app kept copies');
      tab.open = 'send';
      expect(sendCard(tab)).not.toContain('has no copy');
    });

    it.each<[string, object, RegExp]>([
      [
        'the entry alone',
        { why: 'no-copy', documents: named('Guild of Fury'), stamps: {} },
        /Foundry has this already, and the app has no copy/,
      ],
      [
        'since the comparison',
        { why: 'changed', documents: [], stamps: {} },
        /Foundry has another version of it now, so nothing was sent\./,
      ],
    ])('%s', async (_, asks, said) => {
      const tab = await asking(asks);
      expect(sendCard(tab)).toMatch(said);
      expect(tab.outcome).toBeNull();
      expect(tab.problem).toBe('');
    });

    it("an older module can't tell: Replace, with how to update it", async () => {
      const older = Object.values(BRIDGE_FEATURES).filter(
        (f) => f !== BRIDGE_FEATURES.packRead,
      );
      const body = sendCard(
        await asking(
          { why: 'old-module', documents: named('Guild of Fury') },
          older,
        ),
      );
      expect(body).toContain(
        "Foundry has this already, and this world's module can't tell what was changed there, so nothing was sent.",
      );
      expect(body).toContain('module updated, from Settings');
      expect(hasAction(body, 'confirm-replace')).toBe(true);
      expect(hasAction(body, 'go-to-update')).toBe(false);
    });
  });

  it('looks again for what was edited since the last look, with Replace off until then', async () => {
    lib.compareEntry.mockResolvedValue(compared([]));
    const tab = await tabOf('send');
    await rest(tab);
    expect(lib.compareEntry).toHaveBeenCalledTimes(1);
    let answer!: (c: EntryComparison) => void;
    lib.compareEntry.mockReturnValue(new Promise((r) => (answer = r)));
    tab.replacing = true;
    await settle();
    expect(isDisabled(actionTag(sendCard(tab), 'confirm-replace'))).toBe(true);
    expect(sendCard(tab)).not.toContain('No changes made in Foundry');
    answer(compared(EDITS));
    await settle();
    expect(sendCard(tab)).toContain('Long Wick: Range, 60 ft');
    expect(isDisabled(actionTag(sendCard(tab), 'confirm-replace'))).toBe(false);
  });

  it('nor takes an answer that was on its way before the question', async () => {
    const answers: ((c: EntryComparison) => void)[] = [];
    lib.compareEntry.mockImplementation(
      () => new Promise((r) => answers.push(r)),
    );
    const tab = await tabOf('send');
    await rest(tab);
    tab.replacing = true;
    answers[0](compared([]));
    await settle();
    expect(isDisabled(actionTag(sendCard(tab), 'confirm-replace'))).toBe(true);
    answers[1](compared(EDITS));
    await settle();
    expect(sendCard(tab)).toContain('Long Wick: Range, 60 ft');
  });

  it("says that look failed, and doesn't pass the earlier one for it", async () => {
    lib.compareEntry.mockResolvedValue(compared([]));
    const tab = await tabOf('send');
    await rest(tab);
    lib.compareEntry.mockRejectedValue(new Error('No answer from it.'));
    tab.replacing = true;
    await settle();
    expect(sendCard(tab)).toContain('No answer from it.');
    expect(sendCard(tab)).not.toContain('No changes made in Foundry');
  });

  it('names them before the new text is prepared too, and waits for them', async () => {
    stand = 'changed';
    let answer!: (c: EntryComparison) => void;
    lib.compareEntry.mockReturnValue(new Promise((r) => (answer = r)));
    const tab = await tabOf('send');
    tab.replacing = true;
    expect(isDisabled(actionTag(sendCard(tab), 'confirm-replace'))).toBe(true);
    answer(compared(EDITS));
    await settle();
    expect(sendCard(tab)).toContain('Long Wick: Range, 60 ft');
  });

  it("says so when it can't tell, or couldn't look, and can still replace", async () => {
    lib.compareEntry.mockResolvedValue(compared([untold('a'), untold('b')]));
    let tab = await tabOf('send');
    tab.replacing = true;
    await settle();
    expect(sendCard(tab)).toMatch(/2 things differ from this file/);
    lib.compareEntry.mockRejectedValue(new Error('No answer from it.'));
    tab = await tabOf('send');
    tab.replacing = true;
    await settle();
    expect(sendCard(tab)).toContain('No answer from it.');
    expect(sendCard(tab)).toContain('will be lost');
    expect(isDisabled(actionTag(sendCard(tab), 'confirm-replace'))).toBe(false);
  });
});
