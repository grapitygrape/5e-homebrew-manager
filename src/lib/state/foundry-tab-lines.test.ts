/**
 * How the Foundry tab's cards agree (state/foundry-tab.svelte.ts,
 * entry-update.svelte.ts): when Send may write without asking. A stand-in for
 * the Send to Foundry page, with the real log's say on what a world has.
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
import type { EntryComparison, EntryTarget } from '#lib/foundry-compare.ts';
import { FoundryTab, type FoundryCard } from './foundry-tab.svelte.ts';
import type { SendPage } from './send-page.svelte.ts';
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
const lib = vi.hoisted(() => ({
  compareEntry: vi.fn(),
  undoOf: vi.fn(),
  undoUpdate: vi.fn(),
}));
vi.mock('#lib/foundry-compare.ts', async (original) => ({
  ...(await original<object>()),
  compareEntry: lib.compareEntry,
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
const uuid = (key: string) => {
  const [pack, id] = key.split('|');
  return `Compendium.world.${pack}.Item.${id}`;
};
const ALL = ['deck|embers', 'journal|cards', 'table|draw'];

/** What the stand-in page says. */
let line: SentLine | undefined;
let present: Present | null;
let version: string;
let onDisk: () => void;
const sendOnly = vi.fn();

/** The world was read: it has these. */
const read = (...keys: string[]) =>
  (present = {
    uuids: new Set(keys.map(uuid)),
    ids: new Set(keys.map((k) => k.split('|')[1])),
    packs: new Set(['world.deck']),
  });

function pageOf(): SendPage {
  return {
    file: 'Tallow.json',
    title: 'The Tallow Road',
    rows: [ROW],
    entries: [],
    loadError: '',
    phase: '',
    busy: false,
    running: null,
    written: 0,
    slowToBuild: false,
    checkProblem: '',
    worldOpen: true,
    sending: null,
    get present() {
      return present;
    },
    world: new WorldPick(),
    partsOf: () => [],
    prepared: () => 'none',
    lineOf: () => line,
    versionOf: () => version,
    inWorld: (row: SendRow) => inWorld(row, version, line, present),
    copyNeedsBuild: () => false,
    documentOf: () => undefined,
    open: async () => onDisk(),
    refresh: async () => {},
    sent: async () => {},
    sendOnly,
    writing: async (_to: unknown, _id: string, fn: () => unknown) => fn(),
  } as unknown as SendPage;
}

/** What a comparison finds: which documents Foundry has. */
const found = (
  has: string[],
  more: Partial<EntryComparison> = {},
): EntryComparison => ({
  target: {} as EntryTarget,
  differences: [],
  added: [],
  edits: [],
  aside: [],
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
  line = { at: '2026-12-20T12:00:00Z', hash: 'v1', docs: ALL.map(uuid) };
  version = 'v1';
  read(...ALL);
  onDisk = () => {};
  sendOnly
    .mockReset()
    .mockResolvedValue({ packs: [], failed: [], warnings: [] });
  lib.compareEntry.mockReset().mockResolvedValue(found(ALL));
  lib.undoOf.mockReset().mockResolvedValue(null);
  lib.undoUpdate.mockReset().mockResolvedValue('changed');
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
