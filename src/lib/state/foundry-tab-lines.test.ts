/**
 * How the Foundry tab's cards agree (state/foundry-tab.svelte.ts,
 * entry-update.svelte.ts): what the five say and which is next, for each way an
 * entry can stand, and when Send may write without asking. A stand-in for the
 * Send to Foundry page, with the real log's say on what a world has.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  inWorld,
  type Present,
  type SentLine,
} from '#lib/engine/foundry/send-log.ts';
import type { SendRow } from '#lib/engine/foundry/send-rows.ts';
import {
  BRIDGE_FEATURES,
  type BridgeClientInfo,
} from '#lib/engine/foundry/types.ts';
import type { Difference } from '#lib/engine/foundry/doc-merge.ts';
import type { EntryComparison, EntryTarget } from '#lib/foundry-compare.ts';
import { FoundryTab, type FoundryCard } from './foundry-tab.svelte.ts';
import { writesOf } from './foundry-work.svelte.ts';
import type { Prepared, SendPage } from './send-page.svelte.ts';
import { WorldPick } from './world-pick.svelte.ts';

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
const findFoundryCopies = vi.hoisted(() => vi.fn());
vi.mock('#lib/api/index.ts', async (original) => ({
  ...(await original<object>()),
  findFoundryCopies,
}));
const lib = vi.hoisted(() => ({
  compareEntry: vi.fn(),
  undoOf: vi.fn(),
  undoUpdate: vi.fn(),
  noteVersion: vi.fn(),
}));
vi.mock('#lib/foundry-compare.ts', async (original) => ({
  ...(await original<object>()),
  compareEntry: lib.compareEntry,
}));
vi.mock('#lib/foundry-update.ts', () => ({
  updateEntry: vi.fn(),
  noteVersion: lib.noteVersion,
}));
vi.mock('#lib/foundry-undo.ts', () => ({
  undoOf: lib.undoOf,
  undoUpdate: lib.undoUpdate,
}));

const world = (id: string, without: string[] = []): BridgeClientInfo => ({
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
  features: Object.values(BRIDGE_FEATURES).filter((f) => !without.includes(f)),
});

/** A deck: one document of its own, and its cards' journal and table go along. */
const DECK = { name: 'Deck of Embers', source: 'TTR' };
const ROW: SendRow = {
  id: 'embers',
  group: 'deck',
  name: DECK.name,
  prop: 'deck',
  entity: DECK,
  records: [],
  docs: ['deck|embers'],
  hash: '',
};
const ALL = ['deck|embers', 'journal|cards', 'table|draw'];
/** A subclass with two features, each a document. */
const FURY = { name: 'Guild of Fury', source: 'TTR' };
const FURY_ROW: SendRow = {
  id: 'fury',
  group: 'feature',
  name: FURY.name,
  prop: 'subclass',
  entity: FURY,
  records: ['Hot Wax', 'Long Wick'],
  docs: ['class|fury', 'class|hot', 'class|wick'],
  hash: '',
};
const BLOOM_ROW: SendRow = {
  id: 'bloom',
  group: 'spell',
  name: 'Grave Bloom',
  prop: 'spell',
  records: [],
  docs: ['spell|bloom'],
  hash: '',
};
const uuid = (key: string, scope = 'world') => {
  const [pack, id] = key.split('|');
  return `Compendium.${scope}.${pack}.Item.${id}`;
};

/** What the stand-in page says. */
let line: SentLine | undefined;
let present: Present | null;
let version: string;
let onDisk: () => void;
/** How each of the subclass's features stands. */
let stands: Record<string, Prepared>;
/** Some of the entry has prepared data. */
let hasPrepared: boolean;
/** What went missing there by accident, as the page has it. */
let missing: Set<string>;
let extra: Partial<Record<keyof SendPage, unknown>>;
const sendOnly = vi.fn();

/** The world was read: it has these. */
const read = (...keys: string[]) =>
  (present = {
    uuids: new Set(keys.map((k) => uuid(k))),
    ids: new Set(keys.map((k) => k.split('|')[1])),
    packs: new Set(['world.deck']),
  });

const partsOf = (row: SendRow) =>
  row.records.map((id) => ({
    id,
    name: id,
    stand: stands[id] ?? 'ready',
    why: '',
    parts: [],
    can: [],
  }));

function pageOf(): SendPage {
  const page = {
    file: 'Tallow.json',
    title: 'The Tallow Road',
    rows: [ROW, FURY_ROW, BLOOM_ROW],
    entries: [],
    loadError: '',
    edits: [],
    editsOf: () => [],
    phase: '',
    busy: false,
    running: null,
    written: 0,
    slowToBuild: false,
    checkProblem: '',
    worldOpen: true,
    sending: null as string | null,
    get present() {
      return present;
    },
    world: new WorldPick(),
    partsOf,
    prepared: (row: SendRow) =>
      (['look', 'changed', 'new', 'text-only', 'ready'] as const).find((s) =>
        partsOf(row).some((p) => p.stand === s),
      ) ?? 'none',
    lineOf: () => line,
    versionOf: () => version,
    hasPrepared: () => hasPrepared,
    inWorld: (row: SendRow) => inWorld(row, version, line, present, missing),
    copyNeedsBuild: () => false,
    documentOf: (row: SendRow) => ({
      name: row.name,
      documentName: 'Item',
    }),
    open: async () => onDisk(),
    refresh: async () => {},
    sent: async () => {},
    sendOnly,
    writing: async (_to: unknown, _id: string, fn: () => unknown) => fn(),
    async noting(_to: unknown, id: string, fn: () => Promise<unknown>) {
      page.sending = id;
      await fn().finally(() => (page.sending = null));
    },
  };
  // Not Object.assign: that would read `present` once.
  Object.defineProperties(page, Object.getOwnPropertyDescriptors(extra));
  return page as unknown as SendPage;
}

/** What a comparison finds: which documents Foundry has. */
const found = (
  has: string[],
  more: Partial<EntryComparison> = {},
): EntryComparison => ({
  target: { world: { key: 'greyhollow' } } as unknown as EntryTarget,
  differences: [],
  added: [],
  edits: [],
  aside: [],
  since: {},
  noCopy: false,
  lost: [],
  unsure: [],
  foundry: has.join(),
  docs: Object.fromEntries(
    ALL.map((key) => [
      key,
      {
        sent: {},
        stored: {},
        file: {},
        foundry: has.includes(key) ? {} : null,
      },
    ]),
  ),
  unedited: {},
  aligned: {},
  ...more,
});

const settle = () => vi.advanceTimersByTimeAsync(0);
/** The pane is on screen, and asks as it does. */
async function rest(tab: FoundryTab) {
  tab.updating.compareSoon();
  await vi.advanceTimersByTimeAsync(500);
}
async function tabOf(open: FoundryCard | null = null) {
  const tab = new FoundryTab({ page: pageOf(), saveFirst: async () => '' });
  await tab.read(1);
  tab.follow({ prop: 'deck', entity: DECK, dirty: false });
  tab.open = open;
  await settle();
  return tab;
}

beforeEach(() => {
  vi.useFakeTimers();
  bridge.clients = [world('greyhollow')];
  stands = {};
  hasPrepared = false;
  missing = new Set();
  extra = {};
  findFoundryCopies.mockReset().mockResolvedValue({ copies: [], unread: [] });
  line = {
    at: '2026-12-20T12:00:00Z',
    hash: 'v1',
    docs: ALL.map((k) => uuid(k)),
  };
  version = 'v1';
  read(...ALL);
  onDisk = () => {};
  sendOnly
    .mockReset()
    .mockResolvedValue({ packs: [], failed: [], warnings: [] });
  lib.compareEntry.mockReset().mockResolvedValue(found(ALL));
  lib.undoOf.mockReset().mockResolvedValue(null);
  lib.undoUpdate.mockReset().mockResolvedValue('changed');
  lib.noteVersion.mockReset().mockImplementation(async () => {
    line = { ...line!, hash: version };
    return null;
  });
});
afterEach(() => vi.useRealTimers());

describe('Send never writes over an entry without asking', () => {
  it('when only what came with it was deleted', async () => {
    read('deck|embers');
    lib.compareEntry.mockResolvedValue(found(['deck|embers']));
    const tab = await tabOf('send');
    await rest(tab);
    await tab.send();
    expect(sendOnly).not.toHaveBeenCalled();
    expect(tab.stand).toBe('there');
    await tab.send([], { replace: true });
    expect(sendOnly).toHaveBeenCalledTimes(1);
  });

  it('when an update lost it, which it looks for before it offers to', async () => {
    read();
    let answer!: (c: EntryComparison) => void;
    lib.compareEntry.mockReturnValue(new Promise((r) => (answer = r)));
    const tab = await tabOf('send');
    await tab.send();
    expect(sendOnly).not.toHaveBeenCalled();
    expect(tab.stand).toBe('reading');
    answer(found([], { lost: [{ key: 'deck|embers', name: DECK.name }] }));
    await settle();
    await tab.send();
    expect(sendOnly).not.toHaveBeenCalled();
    expect(tab.stand).toBe('there');
  });

  it("nor when that couldn't be looked for", async () => {
    read();
    lib.compareEntry.mockRejectedValue(new Error('No answer from it.'));
    const tab = await tabOf('send');
    await tab.send();
    expect(sendOnly).not.toHaveBeenCalled();
    expect(tab.stand).toBe('unknown');
  });

  it('but does send one that is all gone, also in a slow book', async () => {
    read();
    lib.compareEntry.mockResolvedValue(found([]));
    const tab = await tabOf();
    (tab.page as { slowToBuild: boolean }).slowToBuild = true;
    tab.open = 'send';
    await settle();
    expect(tab.stand).toBe('gone');
    // Unsaved edits are saved first: another version.
    onDisk = () => (version = 'v2');
    await tab.send();
    expect(sendOnly).toHaveBeenCalledTimes(1);
  });

  it('when its documents came back after a comparison found none', async () => {
    lib.compareEntry.mockResolvedValue(found([]));
    const tab = await tabOf('send');
    await rest(tab);
    // The world was read before that, and still had them.
    lib.compareEntry.mockResolvedValue(found(ALL));
    const asked = tab.updating.toCompare;
    read(...ALL);
    await tab.send();
    expect(sendOnly).not.toHaveBeenCalled();
    // The pane follows this, and has it compared again.
    expect(tab.updating.toCompare).not.toBe(asked);
    await rest(tab);
    expect(lib.compareEntry).toHaveBeenCalledTimes(2);
    expect(tab.updating.isCurrent).toBe(true);
    expect(tab.stand).toBe('there');
  });

  it('nor when they come back while a press waits for the file to be saved', async () => {
    lib.compareEntry.mockResolvedValue(found([]));
    const tab = await tabOf('send');
    await rest(tab);
    onDisk = () => read(...ALL);
    await tab.send();
    expect(sendOnly).not.toHaveBeenCalled();
  });
});

describe('A question on a card', () => {
  const twoWorlds = async (open: FoundryCard) => {
    bridge.clients = [world('greyhollow'), world('saltmarsh')];
    const tab = await tabOf();
    const { world: pick } = tab.page!;
    pick.choose(bridge.clients[0]);
    tab.open = open;
    await settle();
    return {
      tab,
      awayAndBack: () => {
        pick.choose(bridge.clients[1]);
        pick.choose(bridge.clients[0]);
      },
    };
  };
  const undoing = async () => {
    lib.undoOf.mockResolvedValue({ at: '2026-12-27T10:00:00Z' });
    const got = await twoWorlds('update');
    await got.tab.updating.readUndo();
    await got.tab.undo();
    expect(got.tab.updating.asksUndo).toBe(true);
    return got;
  };

  it('of Replace is gone once another world was chosen, also back in the first', async () => {
    const { tab, awayAndBack } = await twoWorlds('send');
    tab.replacing = true;
    expect(tab.replacing).toBe(true);
    awayAndBack();
    expect(tab.replacing).toBe(false);
  });

  it('nor is that of Undo there then', async () => {
    const { tab, awayAndBack } = await undoing();
    awayAndBack();
    expect(tab.updating.asksUndo).toBe(false);
  });

  it('is gone when the pane is left, which keeps the card open', async () => {
    const { tab } = await twoWorlds('send');
    tab.replacing = true;
    tab.dropQuestions();
    expect([tab.replacing, tab.open]).toEqual([false, 'send']);
    const other = await undoing();
    other.tab.dropQuestions();
    expect(other.tab.updating.asksUndo).toBe(false);
  });
});

describe('What the cards say, and the one that is next', () => {
  const OWN = FURY_ROW.docs;
  const SENT = 'Sent Dec 20';
  const AT = `${new Date().getFullYear()}-12-20T12:00:00Z`;
  const READY = 'Ready';
  const FRESH = 'Builds its activities, uses and effects';
  const COPIES = '1 found in greyhollow';
  const OLD = "Update this world's module in Settings";

  const diff = (more: Partial<Difference>): Difference => ({
    id: `${more.heading} ${more.what}`,
    doc: 'class|fury',
    part: [],
    heading: 'Hot Wax',
    what: 'Damage',
    under: 'file',
    pick: 'file',
    paths: ['x'],
    foundry: '2d6 fire',
    file: '3d6 fire',
    prose: false,
    ...more,
  });
  const EDITED = diff({ what: 'Range', under: 'foundry', pick: 'foundry' });
  const compared = (
    differences: Difference[],
    has: string[] = OWN,
    more: Partial<EntryComparison> = {},
  ): EntryComparison => ({
    ...found([], more),
    differences,
    docs: Object.fromEntries(
      OWN.filter((key) => !more.lost?.some((l) => l.key === key)).map((key) => [
        key,
        {
          sent: {},
          stored: {},
          file: {},
          foundry: has.includes(key) ? {} : null,
        },
      ]),
    ),
  });

  /** It was sent, and the world has these of it still. */
  const sent = (has: string[] = OWN) => {
    line = { at: AT, hash: 'v1', docs: OWN.map((k) => uuid(k)) };
    read(...has);
    findFoundryCopies.mockResolvedValue({
      copies: has.slice(0, 1).map((key) => ({
        uuid: uuid(key),
        name: FURY.name,
        where: { kind: 'compendium', label: 'Classes', packageType: 'world' },
        ours: true,
        neptunium: false,
      })),
      unread: [],
    });
    lib.compareEntry.mockResolvedValue(compared([], has));
  };
  const all = (stand: Prepared) =>
    (stands = { 'Hot Wax': stand, 'Long Wick': stand });
  /** Its text is another than the one that was sent. */
  const edited = () => {
    sent();
    version = 'v2';
    lib.compareEntry.mockResolvedValue(compared([diff({})]));
  };
  const lost = (keys: string[], left: string[], ...sends: string[]) => {
    sent(left);
    missing = new Set(keys.map((key) => uuid(key)));
    lib.compareEntry.mockResolvedValue(
      compared([], left, {
        lost: keys.map((key) => ({
          key,
          name: key,
          ...(sends.includes(key) && { bySend: true }),
        })),
      }),
    );
  };
  const module = (...features: string[]) =>
    (bridge.clients = [world('greyhollow', features)]);
  const { findCopies, packRead, packLayout } = BRIDGE_FEATURES;

  type Case = [
    what: string,
    set: () => void,
    lines: { prepare: string; send: string; view: string; update: string },
    next: FoundryCard | null,
    /** Ticked to be saved in the app, by its id. */
    tick?: string,
  ];
  const CASES: Case[] = [
    [
      'new',
      () => all('new'),
      {
        prepare: FRESH,
        send: 'Not sent',
        view: 'Not in greyhollow',
        update: 'Send it first',
      },
      'prepare',
    ],
    [
      'prepared',
      () => {},
      {
        prepare: READY,
        send: 'Not sent',
        view: 'Not in greyhollow',
        update: 'Send it first',
      },
      'send',
    ],
    [
      'sent',
      sent,
      { prepare: READY, send: SENT, view: COPIES, update: 'Up to date' },
      null,
    ],
    [
      'sent, then a text changed',
      () => {
        edited();
        hasPrepared = true;
        stands = { 'Hot Wax': 'changed' };
      },
      {
        prepare: '1 of 2 features changed since',
        send: SENT,
        view: COPIES,
        update: 'Prepare the new text first',
      },
      'prepare',
    ],
    [
      'that text was prepared, and needs a look',
      () => {
        edited();
        hasPrepared = true;
        stands = { 'Hot Wax': 'look' };
      },
      {
        prepare: '1 of 2 features needs a look',
        send: SENT,
        view: COPIES,
        update: 'Look over the new text first',
      },
      'prepare',
    ],
    [
      'that text was prepared',
      edited,
      { prepare: READY, send: SENT, view: COPIES, update: '1 change to send' },
      'update',
    ],
    [
      'edited in Foundry',
      () => {
        sent();
        lib.compareEntry.mockResolvedValue(compared([EDITED]));
      },
      { prepare: READY, send: SENT, view: COPIES, update: 'Up to date' },
      null,
    ],
    [
      'edited in Foundry, to be saved in the app and nothing else',
      () => {
        sent();
        lib.compareEntry.mockResolvedValue(compared([EDITED]));
      },
      { prepare: READY, send: SENT, view: COPIES, update: '1 edit to save' },
      'update',
      EDITED.id,
    ],
    [
      'something was added in Foundry, and nothing else',
      () => {
        sent();
        const part = [{ kind: 'activities', id: 'gmBlast000000000' }] as const;
        lib.compareEntry.mockResolvedValue(
          compared([], OWN, {
            added: [
              {
                id: 'blast',
                doc: 'class|hot',
                part: [...part],
                heading: 'Hot Wax › Blast',
                foundry: 'Damage 4d6',
              },
            ],
          }),
        );
      },
      { prepare: READY, send: SENT, view: COPIES, update: 'Up to date' },
      null,
    ],
    [
      'an edit saved in the app is set aside, as the text it was of changed',
      () => {
        edited();
        const edit = { id: 'range', doc: 'class|hot', row: 'fury' };
        extra = {
          edits: [edit],
          editsOf: () => [{ edit, aside: true }],
        };
        lib.compareEntry.mockResolvedValue(
          compared(
            [diff({ what: 'Range', under: 'both', pick: 'foundry' })],
            OWN,
            { aside: [edit] as unknown as EntryComparison['aside'] },
          ),
        );
      },
      { prepare: READY, send: SENT, view: COPIES, update: '1 to pick' },
      'update',
    ],
    [
      'changed on both sides',
      () => {
        edited();
        lib.compareEntry.mockResolvedValue(
          compared([
            diff({}),
            EDITED,
            diff({ what: 'Uses', under: 'both', pick: 'foundry' }),
          ]),
        );
      },
      {
        prepare: READY,
        send: SENT,
        view: COPIES,
        update: '1 change to send, 1 edit kept, 1 to pick',
      },
      'update',
    ],
    [
      'a feature of it was removed there',
      () => {
        sent(['class|fury', 'class|hot']);
        lib.compareEntry.mockResolvedValue(
          compared(
            [diff({ what: 'Removed', under: 'foundry', pick: 'foundry' })],
            ['class|fury', 'class|hot'],
          ),
        );
      },
      {
        prepare: READY,
        send: `${SENT}, some of it removed there`,
        view: COPIES,
        update: 'Up to date',
      },
      null,
    ],
    [
      'all of it was removed there',
      () => sent([]),
      {
        prepare: READY,
        send: 'Removed in Foundry',
        view: 'Not in greyhollow',
        update: 'Not in greyhollow any more',
      },
      'send',
    ],
    [
      'an update lost some of it',
      () => lost(['class|hot'], ['class|fury', 'class|wick']),
      {
        prepare: READY,
        send: `${SENT}, some of it lost by an update`,
        view: COPIES,
        update: '1 document lost',
      },
      'update',
    ],
    [
      'an update lost all of it',
      () => lost(OWN, []),
      {
        prepare: READY,
        send: `${SENT}, lost by an update`,
        view: 'Not in greyhollow',
        update: '3 documents lost',
      },
      'update',
    ],
    [
      'a send lost some of it',
      () => lost(['class|hot'], ['class|fury', 'class|wick'], 'class|hot'),
      {
        prepare: READY,
        send: `${SENT}, some of it lost by a send`,
        view: COPIES,
        update: '1 document lost',
      },
      'update',
    ],
    [
      'an update and a send each lost some of it',
      () => lost(['class|hot', 'class|wick'], ['class|fury'], 'class|hot'),
      {
        prepare: READY,
        send: `${SENT}, some of it lost by an update and a send`,
        view: COPIES,
        update: '2 documents lost',
      },
      'update',
    ],
    [
      'the first send lost it, so the log has no line',
      () => {
        lost(OWN, [], ...OWN);
        line = undefined;
        missing = new Set(OWN);
      },
      {
        prepare: READY,
        send: 'Lost by a send',
        view: 'Not in greyhollow',
        update: '3 documents lost',
      },
      'update',
    ],
    [
      'all of it went missing, in a slow book',
      () => {
        lost(OWN, []);
        extra = { slowToBuild: true };
      },
      {
        prepare: READY,
        send: 'Missing in Foundry',
        view: 'Not in greyhollow',
        update: 'Missing in Foundry. Open to get it back',
      },
      'update',
    ],
    [
      'some of it went missing, in a slow book',
      () => {
        lost(['class|hot'], ['class|fury', 'class|wick']);
        extra = { slowToBuild: true };
      },
      {
        prepare: READY,
        send: `${SENT}, some of it missing there`,
        view: COPIES,
        update: 'Missing in Foundry. Open to get it back',
      },
      'update',
    ],
    [
      'something it links to came after it',
      () => {
        sent();
        line = { ...line!, unlinked: ['late'] };
        read(...OWN, 'spell|late');
        lib.compareEntry.mockResolvedValue(compared([diff({})]));
      },
      { prepare: READY, send: SENT, view: COPIES, update: '1 change to send' },
      'update',
    ],
    [
      'a new feature was left out before',
      () => {
        sent();
        lib.compareEntry.mockResolvedValue(
          compared([
            diff({ what: 'New feature', pick: 'foundry', foundry: null }),
          ]),
        );
      },
      {
        prepare: READY,
        send: SENT,
        view: COPIES,
        update: 'Up to date, 1 new feature left out',
      },
      null,
    ],
    [
      'the file dropped a feature, which Foundry keeps until someone picks',
      () => {
        edited();
        const what = 'Not in this file any more';
        lib.compareEntry.mockResolvedValue(
          compared([diff({ what, pick: 'foundry', file: null })]),
        );
      },
      { prepare: READY, send: SENT, view: COPIES, update: '1 change to send' },
      'update',
    ],
    [
      'sent as text, then its text changed',
      () => {
        edited();
        all('new');
      },
      { prepare: FRESH, send: SENT, view: COPIES, update: '1 change to send' },
      'prepare',
    ],
    [
      'its first send stopped, with two of its three documents there',
      () => {
        read('class|hot', 'class|wick');
        lib.compareEntry.mockResolvedValue(
          compared([diff({ under: 'unknown', pick: null })]),
        );
      },
      {
        prepare: READY,
        send: 'In Foundry, version unknown',
        view: 'Not in greyhollow',
        update: '1 to pick',
      },
      'update',
    ],
    [
      'all of it gone, and an undo file that may say why unreadable',
      () => {
        sent([]);
        const name = FURY.name;
        lib.compareEntry.mockResolvedValue(
          compared([diff({ what: 'Removed in Foundry', pick: null })], [], {
            unsure: [{ key: 'class|fury', name, files: ['a.json'] }],
          }),
        );
      },
      {
        prepare: READY,
        send: `${SENT}, not there any more`,
        view: 'Not in greyhollow',
        update: '1 to pick',
      },
      'update',
    ],
    [
      'last sent to a module',
      () => {
        sent();
        line = { ...line!, docs: OWN.map((k) => uuid(k, 'tallow-road')) };
        present = { ...present!, uuids: new Set(line.docs) };
      },
      {
        prepare: READY,
        send: `${SENT} to a module`,
        view: COPIES,
        update: 'Send it to the world first',
      },
      null,
    ],
    [
      'its text changed, in a slow book',
      () => {
        edited();
        extra = { slowToBuild: true };
      },
      {
        prepare: READY,
        send: SENT,
        view: COPIES,
        update: 'Changed since sent. Open to compare',
      },
      'update',
    ],
    [
      'all of it was removed there, and its text changed, in a slow book',
      () => {
        sent([]);
        version = 'v2';
        extra = { slowToBuild: true };
      },
      {
        prepare: READY,
        send: 'Removed in Foundry',
        view: 'Not in greyhollow',
        update: 'Open to compare with greyhollow',
      },
      'send',
    ],
    [
      'no world is open',
      () => {
        edited();
        bridge.clients = [];
        extra = { worldOpen: false };
      },
      {
        prepare: READY,
        send: 'No world is open',
        view: 'No world is open',
        update: 'No world is open',
      },
      null,
    ],
    [
      'its text changed, in a world with an older module',
      () => {
        edited();
        module(findCopies, packRead);
      },
      { prepare: READY, send: 'Changed since sent', view: OLD, update: OLD },
      null,
    ],
    [
      'not sent, to a module too old to send to',
      () => module(findCopies, packRead, packLayout),
      { prepare: READY, send: 'Not sent', view: OLD, update: OLD },
      null,
    ],
    [
      "the world can't be read",
      () => {
        present = null;
        extra = { checkProblem: 'Foundry went away.' };
      },
      {
        prepare: READY,
        send: "Couldn't read what's there",
        view: 'Not in greyhollow',
        update: "Couldn't read what's there",
      },
      null,
    ],
    [
      'it is being prepared',
      () => {
        edited();
        hasPrepared = true;
        stands = { 'Hot Wax': 'changed' };
        extra = { busy: true, phase: 'translating', running: 'fury' };
      },
      {
        prepare: 'Preparing…',
        send: SENT,
        view: COPIES,
        update: 'Prepare the new text first',
      },
      null,
    ],
    [
      'it is being sent',
      () => (extra = { sending: 'fury' }),
      {
        prepare: READY,
        send: 'Sending…',
        view: 'Not in greyhollow',
        update: 'Send it first',
      },
      null,
    ],
    [
      'another entry is being prepared',
      () => (extra = { busy: true, phase: 'translating', running: 'bloom' }),
      {
        prepare: READY,
        send: 'Not sent',
        view: 'Not in greyhollow',
        update: 'Send it first',
      },
      'send',
    ],
  ];

  const furyTab = async () => {
    const tab = new FoundryTab({ page: pageOf(), saveFirst: async () => '' });
    if (!tab.page!.busy) await tab.read(1);
    tab.follow({ prop: 'subclass', entity: FURY, dirty: false });
    tab.lookSoon();
    await rest(tab);
    return tab;
  };
  const lines = (tab: FoundryTab) =>
    Object.fromEntries(tab.cards.map((c) => [c.id, c.line]));
  const gold = (tab: FoundryTab) =>
    tab.cards.filter((c) => c.next).map((c) => c.id);

  it.each(CASES)('%s', async (_what, set, expected, next, tick) => {
    line = undefined;
    read();
    set();
    const tab = await furyTab();
    if (tick) tab.updating.keepInApp(tick, true);
    expect(lines(tab)).toEqual({ image: 'None picked', ...expected });
    expect(gold(tab)).toEqual(next ? [next] : []);
  });

  describe('a text whose change shows nowhere in Foundry', () => {
    const removed = (more: Partial<Difference>) =>
      compared([diff({ what: 'Removed', ...more })], ['class|fury']);
    const waits = () => {
      hasPrepared = true;
      stands = { 'Hot Wax': 'changed' };
    };
    const REMOVED = { under: 'foundry', pick: 'foundry' } as const;
    it.each([
      { what: 'has its version noted', of: () => compared([]), notes: 1 },
      {
        what: 'also with edits made in Foundry',
        of: () => compared([EDITED]),
        notes: 1,
      },
      {
        what: 'not with something to pick',
        of: () => compared([diff({ under: 'both', pick: 'foundry' })]),
        notes: 0,
      },
      {
        what: 'nor while something of it is lost',
        of: () =>
          compared([], OWN, { lost: [{ key: 'class|hot', name: 'Hot Wax' }] }),
        notes: 0,
      },
      {
        what: 'nor while something of it may be',
        of: () =>
          compared([], OWN, {
            unsure: [{ key: 'class|hot', name: 'Hot Wax', files: ['a.json'] }],
          }),
        notes: 0,
      },
      {
        what: 'nor with something removed in Foundry, which its line would drop',
        of: () => removed(REMOVED),
        notes: 0,
      },
      {
        what: 'nor while its text is to be prepared',
        of: () => compared([]),
        set: waits,
        notes: 0,
      },
    ])('$what', async ({ of, set, notes }) => {
      sent();
      version = 'v2';
      extra = { checkWorld: vi.fn(async () => {}) };
      lib.compareEntry.mockResolvedValue(of());
      set?.();
      const tab = await furyTab();
      // Compares one that's to be prepared too, for what Replace would lose.
      tab.open = 'send';
      tab.replacing = true;
      await settle();
      expect(tab.updating.comparison).not.toBeNull();
      expect(lib.noteVersion).toHaveBeenCalledTimes(notes);
      expect(line!.hash).toBe(notes ? 'v2' : 'v1');
    });

    it('is being compared until then, on its card and to the others', async () => {
      sent();
      version = 'v2';
      let done!: (none: null) => void;
      lib.noteVersion.mockReturnValue(new Promise((r) => (done = r)));
      const tab = await furyTab();
      expect(lines(tab)).toMatchObject({ send: SENT, update: 'Checking…' });
      // Not as a send of it: nothing in Foundry changes.
      expect([tab.runState, tab.doing, tab.blocked]).toEqual([
        'noting',
        '',
        true,
      ]);
      tab.follow({ prop: 'deck', entity: DECK, dirty: false });
      expect(tab.otherWork).toBe('Checking Guild of Fury');
      done(null);
      await settle();
      tab.follow({ prop: 'subclass', entity: FURY, dirty: false });
      expect(lines(tab).update).toBe('Up to date');
      expect(tab.blocked).toBe(false);
    });
  });

  it('an update that runs says so on its card, and names the entry on another', async () => {
    edited();
    extra = { sending: 'fury' };
    const tab = await furyTab();
    writesOf(tab.page!).start('update');
    expect(lines(tab)).toMatchObject({ send: SENT, update: 'Updating…' });
    expect(gold(tab)).toEqual([]);
    expect(tab.otherWork).toBe('');
    tab.follow({ prop: 'deck', entity: DECK, dirty: false });
    expect(tab.otherWork).toBe('Updating Guild of Fury');
  });

  it('compares again once a world that went away was read again', async () => {
    sent();
    present = null;
    lib.compareEntry.mockRejectedValue(new Error('Foundry went away.'));
    const tab = await furyTab();
    expect(lines(tab).update).toBe("Couldn't compare it with greyhollow");
    const asked = tab.updating.toCompare;
    read(...OWN);
    lib.compareEntry.mockResolvedValue(compared([]));
    // The pane follows this, and has it compared again.
    expect(tab.updating.toCompare).not.toBe(asked);
    await rest(tab);
    expect(lines(tab).update).toBe('Up to date');
  });

  it('Send asks first when part of a first send is there', async () => {
    line = undefined;
    read('class|hot', 'class|wick');
    const tab = await furyTab();
    tab.open = 'send';
    await tab.send();
    expect(sendOnly).not.toHaveBeenCalled();
    expect(tab.stand).toBe('there');
  });

  it('a card can be opened whenever it says what to do about it', async () => {
    const off = (tab: FoundryTab) =>
      tab.cards.filter((c) => c.off).map((c) => c.id);
    edited();
    module(findCopies, packRead, packLayout);
    expect(off(await furyTab())).toEqual([]);
    bridge.clients = [world('greyhollow')];
    line = undefined;
    read();
    expect(off(await furyTab())).toEqual(['update']);
  });

  it('one sent to a module goes to the world without a question, unless an earlier copy is there', async () => {
    sent();
    line = { ...line!, docs: OWN.map((k) => uuid(k, 'tallow-road')) };
    present = { ...present!, uuids: new Set(line.docs) };
    const tab = await furyTab();
    tab.open = 'send';
    present = {
      ...present,
      uuids: new Set([...line.docs, uuid('class|fury')]),
    };
    await tab.send();
    expect(sendOnly).not.toHaveBeenCalled();
    present = { ...present, uuids: new Set(line.docs) };
    await tab.send();
    expect(sendOnly).toHaveBeenCalledTimes(1);
    expect(lib.compareEntry).not.toHaveBeenCalled();
  });
});

describe('A save of a book that is slow to build', () => {
  const STALE = 'Open to read the saved file';
  let builds: number;
  const lines = (tab: FoundryTab) =>
    Object.fromEntries(tab.cards.map((c) => [c.id, c.line]));
  /** The tab on the deck, the book read once. */
  const slowTab = async (open: FoundryCard | null = null) => {
    extra = { slowToBuild: true };
    builds = 0;
    onDisk = () => void builds++;
    const tab = await tabOf(open);
    expect(builds).toBe(1);
    return tab;
  };

  it('builds nothing, and no card says what it said before the save', async () => {
    const tab = await slowTab();
    const before = lines(tab);
    expect(before.send).toMatch(/^Sent /);
    // The save changed the entry: only a build would tell.
    onDisk = () => {
      builds++;
      version = 'v2';
      stands = {};
    };
    await tab.read(2);
    await rest(tab);
    expect(builds).toBe(1);
    expect(lines(tab)).toEqual({
      image: before.image,
      prepare: STALE,
      // "Sent" would be of the text before, and no other card says it changed.
      send: STALE,
      view: 'Open to look in greyhollow',
      update: 'Open to compare with greyhollow',
    });
    expect(tab.cards.filter((c) => c.next || c.off)).toEqual([]);
    expect(tab.heading).toEqual({ name: DECK.name, about: 'Deck' });
  });

  it('still says there is no world, which no build would change', async () => {
    const tab = await slowTab();
    bridge.clients = [];
    (tab.page as { worldOpen: boolean }).worldOpen = false;
    await tab.read(2);
    expect(builds).toBe(1);
    expect(lines(tab)).toMatchObject({
      prepare: STALE,
      send: 'No world is open',
      view: 'No world is open',
    });
  });

  it.each(['prepare', 'send', 'view', 'update'] as const)(
    'builds when the %s card is opened, which then is about that save',
    async (card) => {
      const tab = await slowTab();
      await tab.read(2);
      tab.open = card;
      await settle();
      expect(builds).toBe(2);
      tab.open = null;
      expect(lines(tab).prepare).not.toBe(STALE);
      expect(lines(tab).send).toMatch(/^Sent /);
    },
  );

  it('builds at once while a card is open: it is about the saved file', async () => {
    const tab = await slowTab('prepare');
    await tab.read(2);
    expect(builds).toBe(2);
  });

  it('builds before a send', async () => {
    const tab = await slowTab();
    read();
    lib.compareEntry.mockResolvedValue(found([]));
    line = undefined;
    await tab.read(2);
    expect(builds).toBe(1);
    await tab.send();
    expect(builds).toBeGreaterThan(1);
  });

  it('builds once the cursor rests in a saved entry it has no row for', async () => {
    const tab = await slowTab();
    await tab.read(2);
    tab.follow({
      prop: 'spell',
      entity: { name: 'Cinder Veil', source: 'TTR' },
      dirty: false,
    });
    expect(tab.nothing).toBe('Reading the file…');
    expect(tab.unreadEntry).toBe(true);
    const off = tab.readSoon();
    await vi.advanceTimersByTimeAsync(500);
    off();
    expect(builds).toBe(2);
    expect(tab.unreadEntry).toBe(false);
    expect(tab.nothing).toBe("This doesn't go to Foundry.");
  });

  it('builds for a card opened while the pane is being drawn again', async () => {
    let drawn!: () => void;
    extra = {
      slowToBuild: true,
      refresh: () => new Promise<void>((done) => (drawn = done)),
    };
    builds = 0;
    onDisk = () => void builds++;
    const tab = await tabOf();
    await tab.read(2);
    tab.refresh();
    tab.open = 'prepare';
    await settle();
    expect(builds).toBe(1);
    drawn();
    await settle();
    expect(builds).toBe(2);
    expect(tab.unreadSave).toBe(false);
  });

  it('and for a new entry the cursor rests in meanwhile', async () => {
    let drawn!: () => void;
    extra = {
      slowToBuild: true,
      refresh: () => new Promise<void>((done) => (drawn = done)),
    };
    builds = 0;
    onDisk = () => void builds++;
    const tab = await tabOf();
    await tab.read(2);
    tab.follow({
      prop: 'spell',
      entity: { name: 'Cinder Veil', source: 'TTR' },
      dirty: false,
    });
    tab.refresh();
    const off = tab.readSoon();
    await vi.advanceTimersByTimeAsync(500);
    drawn();
    await settle();
    off();
    expect(builds).toBe(2);
  });

  it('stops at a read that fails, and the next press tries again', async () => {
    const tab = await slowTab();
    await tab.read(2);
    onDisk = () => {
      builds++;
      throw new Error('The disk went away.');
    };
    tab.open = 'prepare';
    await settle();
    expect(builds).toBe(2);
    tab.open = null;
    await tab.read(3);
    onDisk = () => void builds++;
    tab.open = 'prepare';
    await settle();
    expect(builds).toBe(3);
  });

  it('builds once for something that gets no row, and not at each save after', async () => {
    const tab = await slowTab();
    tab.follow({
      prop: 'monsterFluff',
      entity: { name: 'Ember Hound', source: 'TTR' },
      dirty: false,
    });
    const rested = async () => {
      const off = tab.readSoon();
      await vi.advanceTimersByTimeAsync(500);
      off();
    };
    await tab.read(2);
    await rested();
    expect(builds).toBe(2);
    expect(tab.nothing).toBe("This doesn't go to Foundry.");
    await tab.read(3);
    expect(tab.nothing).toBe("This doesn't go to Foundry.");
    await rested();
    expect(builds).toBe(2);
  });

  it('reads again for one of those once its text is another: it was saved half done', async () => {
    const tab = await slowTab();
    const deck = (more: object = {}) => ({
      prop: 'deck',
      entity: { name: 'Ash Deck', source: 'TTR', ...more },
      dirty: false,
    });
    const rested = async () => {
      const off = tab.readSoon();
      await vi.advanceTimersByTimeAsync(500);
      off();
    };
    tab.follow(deck());
    await tab.read(2);
    await rested();
    expect(builds).toBe(2);
    expect(tab.nothing).toBe("This doesn't go to Foundry.");
    tab.follow(deck({ cards: ['Soot|Ash Deck|TTR'] }));
    await tab.read(3);
    expect(tab.nothing).toBe('Reading the file…');
    await rested();
    expect(builds).toBe(3);
    // As it was read: not again.
    await tab.read(4);
    await rested();
    expect(builds).toBe(3);
  });

  it('still says a send is running', async () => {
    const tab = await slowTab();
    (tab.page as { sending: string | null }).sending = 'embers';
    expect(lines(tab).send).toBe('Sending…');
    await tab.read(2);
    expect(tab.unreadSave).toBe(true);
    expect(lines(tab).send).toBe('Sending…');
  });

  it("reads the next save when the last one couldn't be read", async () => {
    const tab = await slowTab();
    const page = tab.page as { loadError: string };
    page.loadError = 'Not there.';
    onDisk = () => {
      builds++;
      page.loadError = '';
    };
    await tab.read(2);
    expect(builds).toBe(2);
    expect(tab.nothing).toBe('');
  });

  it('reads the save for a card that waited for a drawing that failed', async () => {
    let fail!: (why: Error) => void;
    extra = {
      slowToBuild: true,
      refresh: () => new Promise<void>((_, no) => (fail = no)),
    };
    builds = 0;
    onDisk = () => void builds++;
    const tab = await tabOf();
    await tab.read(2);
    tab.refresh();
    tab.open = 'prepare';
    fail(new Error('The disk went away.'));
    await settle();
    expect(builds).toBe(2);
  });

  it('keeps what Update says of the log and the world: missing there, to get back', async () => {
    missing = new Set(ALL.map((key) => uuid(key)));
    read();
    const tab = await slowTab();
    const update = () => tab.cards.find((c) => c.id === 'update')!;
    expect(update()).toMatchObject({
      line: 'Missing in Foundry. Open to get it back',
      next: true,
    });
    await tab.read(2);
    expect(tab.unreadSave).toBe(true);
    expect(update()).toMatchObject({
      line: 'Missing in Foundry. Open to get it back',
      next: true,
    });
  });

  it('and that one sent to a module goes to the world first', async () => {
    line = { ...line!, docs: [uuid('deck|embers', 'tallow-road')] };
    present = { ...present!, uuids: new Set(line.docs) };
    const tab = await slowTab();
    await tab.read(2);
    expect(tab.unreadSave).toBe(true);
    expect(lines(tab)).toMatchObject({
      send: STALE,
      update: 'Send it to the world first',
    });
  });

  it('a quick book is read at each save, as before', async () => {
    builds = 0;
    onDisk = () => void builds++;
    const tab = await tabOf();
    await tab.read(2);
    expect(builds).toBe(2);
    expect(lines(tab).send).toMatch(/^Sent /);
  });
});
