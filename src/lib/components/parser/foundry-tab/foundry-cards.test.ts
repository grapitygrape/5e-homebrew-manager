/**
 * The Foundry tab's Prepare and Send cards, rendered server-side over a
 * stand-in for the Send to Foundry page, with a made-up subclass. What a press
 * does is asked of the tab (state/foundry-tab.svelte.ts) directly.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import {
  actionTag,
  actionTags,
  hasAction,
  isDisabled,
} from '#lib/__tests__/actions.ts';
import type { InWorld } from '#lib/engine/foundry/send-log.ts';
import type { SendRow } from '#lib/engine/foundry/send-rows.ts';
import {
  BRIDGE_FEATURES,
  type BridgeClientInfo,
} from '#lib/engine/foundry/types.ts';
import { FoundryTab } from '#lib/state/foundry-tab.svelte.ts';
import type { RowPart, SendPage } from '#lib/state/send-page.svelte.ts';
import { WorldPick } from '#lib/state/world-pick.svelte.ts';
import type { ParserController } from '#lib/state/parser-controller.svelte.ts';
import FoundryTabPane from './FoundryTabPane.svelte';
import PrepareCard from './PrepareCard.svelte';
import SendCard from './SendCard.svelte';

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

const world = (
  id: string,
  features: string[] = [BRIDGE_FEATURES.packLayout],
): BridgeClientInfo => ({
  clientId: id,
  world: id,
  worldId: id,
  system: 'dnd5e',
  systemVersion: '5.0.0',
  foundryVersion: '13',
  user: 'GM',
  connectedAt: 1,
  origin: 'http://localhost:30000',
  moduleVersion: '1.19.0',
  features,
});

const FURY = { name: 'Guild of Fury', source: 'TTR' };
const row = (id: string, name: string, entity: object): SendRow => ({
  id,
  group: 'feature',
  name,
  prop: 'subclass',
  entity: entity as Record<string, unknown>,
  records: [`${id}-1`, `${id}-2`],
  docs: [`class|${id}`],
  hash: '',
});
const EMBER = { name: 'Guild of Embers', source: 'TTR' };
const ROWS = [
  row('fury', 'Guild of Fury', FURY),
  row('ember', 'Guild of Embers', EMBER),
];

const part = (
  name: string,
  stand: RowPart['stand'],
  more: Partial<RowPart> = {},
): RowPart => ({
  id: name,
  name,
  stand,
  why: '',
  parts: [],
  can: [],
  ...more,
});

/** What the stand-in page says. */
let state: Record<string, unknown>;
let parts: RowPart[];
let there: InWorld;
const sendOnly = vi.fn();
const sent = vi.fn(async () => {});

function pageOf(): SendPage {
  const page = {
    file: 'Tallow.json',
    title: 'The Tallow Road',
    rows: ROWS,
    entries: [],
    loadError: '',
    phase: '',
    running: null,
    problem: '',
    problemOf: '',
    halted: false,
    stopping: false,
    byHand: false,
    pick: { agent: 'claude', options: [], label: 'Claude' },
    agentLine: 'Claude, Opus',
    worldOpen: true,
    worldName: 'greyhollow',
    present: {},
    checkProblem: '',
    sending: null as string | null,
    lineOf: () => undefined,
    versionOf: () => 'v1',
    settle: async () => {},
    world: new WorldPick(),
    asking: {},
    secondRead: null,
    pasteError: {},
    note: '',
    partsOf: () => parts,
    waitingOf: () => [],
    linksOutOf: () => [],
    compendiaOf: () => [{ key: 'class', label: 'Classes' }],
    prepared: () => 'ready',
    inWorld: () => there,
    checkWorld: async () => {},
    open: async () => {},
    refresh: async () => {},
    // As the page does: it says whose send is going.
    sendOnly: async (...args: unknown[]) => {
      page.sending = (args[0] as SendRow).id;
      try {
        return await sendOnly(...args);
      } finally {
        page.sending = null;
      }
    },
    sent,
  };
  Object.defineProperty(page, 'busy', { get: () => page.phase !== '' });
  return Object.assign(page, state) as unknown as SendPage;
}

async function tabOf(open: 'prepare' | 'send'): Promise<FoundryTab> {
  const tab = new FoundryTab({ page: pageOf(), saveFirst: async () => '' });
  await tab.read(1);
  tab.follow({ prop: 'subclass', entity: FURY, dirty: false });
  tab.open = open;
  return tab;
}

const clean = (body: string): string =>
  body.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ');
const prepareCard = (tab: FoundryTab) =>
  clean(render(PrepareCard, { props: { tab } }).body);
const sendCard = (tab: FoundryTab) =>
  clean(render(SendCard, { props: { tab } }).body);

beforeEach(() => {
  bridge.clients = [world('greyhollow')];
  state = {};
  parts = [part('Hot Wax', 'ready'), part('Long Wick', 'ready')];
  there = { is: 'not-sent' };
  sendOnly.mockReset().mockResolvedValue({
    packs: [{ written: 2, failed: [], reload: false }],
    failed: [],
    warnings: [],
  });
  sent.mockClear();
});

describe('Prepare', () => {
  it('a part that needs a look has its three buttons, and a finished one has none', async () => {
    parts = [
      part('Hot Wax', 'look', {
        why: 'It gives acid, not fire.',
        can: ['accept', 'reject', 'redo'],
        parts: [{ label: 'Damage', value: '2d6 acid' }],
      }),
      part('Long Wick', 'ready', { can: ['redo'] }),
    ];
    const body = prepareCard(await tabOf('prepare'));
    for (const action of ['looks-right', 'ask-again', 'text-only'])
      expect(actionTags(body, action)).toHaveLength(1);
    expect(body).toContain('It gives acid, not fire.');
    expect(body).toContain('2d6 acid');
    // One that failed its checks has nothing to accept.
    parts = [part('Hot Wax', 'look', { can: ['reject', 'redo'] })];
    const failed = prepareCard(await tabOf('prepare'));
    expect(hasAction(failed, 'looks-right')).toBe(false);
    expect(hasAction(failed, 'text-only')).toBe(true);
  });

  it('says Prepare, the changed ones, or Prepare again', async () => {
    const label = async (stands: RowPart['stand'][]) => {
      parts = stands.map((s, i) => part(`Part ${i}`, s));
      const body = prepareCard(await tabOf('prepare'));
      return /data-action="(prepare|prepare-again)"[^>]*>(?:<[^>]*>)*([^<]+)/
        .exec(body)
        ?.slice(1)
        .map((s) => s.trim());
    };
    expect(await label(['new', 'new'])).toEqual(['prepare', 'Prepare']);
    expect(await label(['changed', 'ready'])).toEqual([
      'prepare',
      'Prepare the changed one',
    ]);
    expect(await label(['changed', 'changed'])).toEqual([
      'prepare',
      'Prepare the 2 changed',
    ]);
    // Not "the changed one" when it asks about the new ones too.
    expect(await label(['changed', 'new', 'new'])).toEqual([
      'prepare',
      'Prepare',
    ]);
    expect(await label(['ready', 'text-only'])).toEqual([
      'prepare-again',
      'Prepare again',
    ]);
  });

  it('Prepare is off and says why while the page works on the book', async () => {
    state = { phase: 'translating', running: '' };
    parts = [part('Hot Wax', 'look', { can: ['accept', 'reject', 'redo'] })];
    const body = prepareCard(await tabOf('prepare'));
    expect(body).toContain('Send to Foundry is working on this book.');
    for (const action of ['prepare-again', 'looks-right', 'text-only'])
      expect(isDisabled(actionTag(body, action))).toBe(true);
    expect(hasAction(body, 'stop')).toBe(false);
  });

  it("shows its own run's phase and Stop, and what went wrong in it", async () => {
    state = { phase: 'saving', running: 'fury' };
    const running = prepareCard(await tabOf('prepare'));
    expect(running).toContain('Saving…');
    expect(hasAction(running, 'stop')).toBe(true);
    expect(running).not.toContain('working on this book');

    state = { problem: 'Not signed in.', problemOf: 'fury' };
    expect(prepareCard(await tabOf('prepare'))).toContain('Not signed in.');
    // A run of the page's, or of another entry, isn't this card's to tell.
    for (const problemOf of ['', 'ember']) {
      state = { problem: 'Not signed in.', problemOf };
      expect(prepareCard(await tabOf('prepare'))).not.toContain('signed in');
    }
  });

  it("an answer is pasted by hand when there's no agent", async () => {
    parts = [part('Hot Wax', 'new')];
    const call = {
      id: 'c1',
      label: 'Guild of Fury features',
      records: [{ id: 'Hot Wax', key: { name: 'Hot Wax' } }],
    };
    state = { byHand: true, waitingOf: () => [call] };
    const body = prepareCard(await tabOf('prepare'));
    expect(hasAction(body, 'drop-reply')).toBe(true);
    expect(body).toContain('Guild of Fury features');
    // It's asked: nothing left to press Prepare for.
    expect(hasAction(body, 'prepare')).toBe(false);
    state = { waitingOf: () => [call] };
    expect(hasAction(prepareCard(await tabOf('prepare')), 'drop-reply')).toBe(
      false,
    );
  });
});

describe('deciding from the card', () => {
  it('keeps an ask again and a pasted answer to the entry, and says why a decision failed', async () => {
    const askAgain = vi.fn(async () => {});
    const savePaste = vi.fn(async () => {});
    const page = {
      askAgain,
      savePaste,
      looksRight: async () => {
        (tab.page as { problem: string }).problem = 'The disk is full.';
      },
    };
    state = page;
    const tab: FoundryTab = await tabOf('prepare');
    await tab.askAgain('fury-1', 'Fire, not acid');
    expect(askAgain).toHaveBeenCalledWith('fury-1', 'Fire, not acid', {
      only: ROWS[0],
    });
    await tab.paste('c1', 'the answer');
    expect(savePaste).toHaveBeenCalledWith('c1', 'the answer', {
      only: ROWS[0],
    });
    await tab.looksRight('fury-1');
    expect(tab.problem).toBe('The disk is full.');
  });
});

describe('Send', () => {
  it("links that aren't in the world are listed, with where it goes and what goes as text", async () => {
    state = {
      linksOutOf: () => [{ row: { name: 'Cinder Lash' }, from: [] }],
    };
    parts = [part('Hot Wax', 'new'), part('Long Wick', 'ready')];
    const body = sendCard(await tabOf('send'));
    expect(body).toContain('Cinder Lash');
    expect(body).toContain('The Tallow Road › Classes');
    expect(body).toContain('1 of its features goes as text.');
    expect(isDisabled(actionTag(body, 'send'))).toBe(false);
    state = {};
    parts = [part('Hot Wax', 'ready')];
    const plain = sendCard(await tabOf('send'));
    expect(plain).not.toContain('Cinder Lash');
    expect(plain).not.toContain('as text');
  });

  it("an entry that's there offers Replace, not Send, and isn't sent without a yes", async () => {
    there = { is: 'sent', at: '2026-12-20T10:00:00Z' };
    const tab = await tabOf('send');
    const body = sendCard(tab);
    expect(hasAction(body, 'send')).toBe(false);
    expect(hasAction(body, 'replace')).toBe(true);
    expect(hasAction(body, 'confirm-replace')).toBe(false);
    expect(body).toContain('Changes you made to it in Foundry will be lost.');
    tab.replacing = true;
    const asking = sendCard(tab);
    expect(hasAction(asking, 'confirm-replace')).toBe(true);
    // The question was about this world.
    bridge.clients = [world('saltmarsh')];
    expect(tab.replacing).toBe(false);
    bridge.clients = [world('greyhollow')];
    tab.page!.world.choose(bridge.clients[0]);
    await tab.send();
    expect(sendOnly).not.toHaveBeenCalled();
    await tab.send([], { replace: true });
    expect(sendOnly).toHaveBeenCalledTimes(1);
  });

  it('waits to know what the world has before it offers to send', async () => {
    state = { present: null };
    const tab = await tabOf('send');
    const body = sendCard(tab);
    expect(isDisabled(actionTag(body, 'send'))).toBe(true);
    expect(body).toContain('Reading what the world has…');
    await tab.send();
    await tab.send([], { replace: true });
    expect(sendOnly).not.toHaveBeenCalled();
    // What the log has is known without the world.
    state = { present: null, lineOf: () => ({ at: '', hash: '', docs: [] }) };
    there = { is: 'sent' };
    expect(sendCard(await tabOf('send'))).not.toContain('Reading what');
  });

  it('asks before sending when the world could not be read', async () => {
    state = { present: null, checkProblem: 'Foundry went away.' };
    const tab = await tabOf('send');
    const body = sendCard(tab);
    expect(hasAction(body, 'send')).toBe(false);
    expect(hasAction(body, 'replace')).toBe(true);
    expect(body).toContain("Can't tell whether it's already in");
    expect(body).not.toContain("It's already in");
    await tab.send();
    expect(sendOnly).not.toHaveBeenCalled();
    await tab.send([], { replace: true });
    expect(sendOnly).toHaveBeenCalledTimes(1);
  });

  it('is off while the book is being sent from elsewhere, and says why', async () => {
    // The ticked entries, from the Send to Foundry page.
    state = { sending: '' };
    parts = [part('Hot Wax', 'ready')];
    const tab = await tabOf('send');
    const body = sendCard(tab);
    expect(isDisabled(actionTag(body, 'send'))).toBe(true);
    expect(body).toContain('working on this book');
    await tab.send();
    expect(sendOnly).not.toHaveBeenCalled();
  });

  /** A tab whose send of Fury ends when `done` is called. */
  async function goingSend() {
    let done!: (v: unknown) => void;
    sendOnly.mockImplementation(
      () => new Promise((r) => (done = r as (v: unknown) => void)),
    );
    const tab = await tabOf('send');
    const run = tab.send();
    await vi.waitFor(() => expect(sendOnly).toHaveBeenCalled());
    return {
      tab,
      finish: async () => {
        done({ packs: [], failed: [], warnings: [] });
        await run;
      },
    };
  }
  const reopen = (tab: FoundryTab) => {
    tab.open = null;
    tab.open = 'send';
  };

  it('drops a result once its card is left', async () => {
    const { tab, finish } = await goingSend();
    await finish();
    expect(tab.outcome).not.toBeNull();
    // The card shows it.
    tab.seen();
    reopen(tab);
    expect(tab.outcome).toBeNull();
  });

  it('keeps a result that came while the card was closed until it was seen once', async () => {
    const { tab, finish } = await goingSend();
    tab.open = null;
    await finish();
    tab.open = 'send';
    expect(tab.outcome).not.toBeNull();
    tab.seen();
    reopen(tab);
    expect(tab.outcome).toBeNull();
  });

  it('drops a result, and why a send stopped, when the entry has another version', async () => {
    let version = 'v1';
    state = { versionOf: () => version };
    const sentTab = await tabOf('send');
    await sentTab.send();
    expect(sentTab.outcome).not.toBeNull();
    version = 'v2';
    expect(sentTab.outcome).toBeNull();

    sendOnly.mockRejectedValue(new Error('Foundry closed.'));
    const tab = await tabOf('send');
    await tab.send();
    expect(tab.sendError).toBe('Foundry closed.');
    version = 'v3';
    expect(tab.sendError).toBe('');
  });

  it('takes no pasted answer while the entry is being sent, and says why', async () => {
    const call = { id: 'c1', label: 'Fury', records: [] };
    parts = [part('Hot Wax', 'new')];
    state = { byHand: true, waitingOf: () => [call] };
    const free = prepareCard(await tabOf('prepare'));
    expect(actionTag(free, 'drop-reply')).not.toContain('aria-disabled');
    state = { ...state, sending: 'fury' };
    const busy = prepareCard(await tabOf('prepare'));
    expect(actionTag(busy, 'drop-reply')).toContain('aria-disabled="true"');
    expect(busy).toContain('being sent');
  });

  it('a module too old to send to keeps Send off', async () => {
    bridge.clients = [world('greyhollow', [])];
    const tab = await tabOf('send');
    const body = sendCard(tab);
    expect(isDisabled(actionTag(body, 'send'))).toBe(true);
    expect(body).toContain('too old');
    await tab.send();
    expect(sendOnly).not.toHaveBeenCalled();
  });

  it('sends the entry, notes it, and keeps the result to that entry and world', async () => {
    sendOnly.mockResolvedValue({
      packs: [
        {
          written: 1,
          reload: false,
          failed: [{ name: 'Long Wick', error: 'No icon.' }],
        },
      ],
      failed: [],
      warnings: ['Prices are missing.'],
    });
    const tab = await tabOf('send');
    await tab.send();
    expect(sendOnly.mock.calls[0].slice(0, 2)).toEqual([
      ROWS[0],
      bridge.clients[0],
    ]);
    expect(sent).toHaveBeenCalledWith('greyhollow — localhost:30000');
    const body = sendCard(tab);
    expect(body).toContain('1 document sent to greyhollow.');
    expect(body).toContain('Long Wick');
    expect(body).toContain('No icon.');
    expect(body).toContain('Prices are missing.');

    bridge.clients = [world('greyhollow'), world('saltmarsh')];
    tab.page!.world.choose(bridge.clients[1]);
    expect(tab.outcome).toBeNull();
    tab.page!.world.choose(bridge.clients[0]);
    expect(tab.outcome).not.toBeNull();
    tab.open = null;
    tab.follow({ prop: 'subclass', entity: EMBER, dirty: false });
    tab.open = 'send';
    expect(tab.outcome).toBeNull();
    expect(sendCard(tab)).not.toContain('Long Wick');
  });

  it('shows progress while it goes, also to a tab made since, and off for another entry', async () => {
    let done!: (v: unknown) => void;
    sendOnly.mockImplementation((_row, _to, { onProgress }) => {
      onProgress({ step: 'Writing Classes', done: 1, total: 2 });
      return new Promise((r) => (done = r));
    });
    const page = pageOf();
    const make = async (entity: object) => {
      const tab = new FoundryTab({ page, saveFirst: async () => '' });
      await tab.read(1);
      tab.follow({
        prop: 'subclass',
        entity: entity as Record<string, unknown>,
        dirty: false,
      });
      tab.open = 'send';
      return tab;
    };
    const first = await make(FURY);
    const run = first.send();
    await vi.waitFor(() => expect(sendOnly).toHaveBeenCalled());
    const again = sendCard(await make(FURY));
    expect(again).toContain('Writing Classes');
    expect(isDisabled(actionTag(again, 'send'))).toBe(true);
    const other = await make(EMBER);
    expect(sendCard(other)).toContain('working on this book');
    expect(prepareCard(other)).toContain('working on this book');
    await other.send();
    expect(sendOnly).toHaveBeenCalledTimes(1);
    done({ packs: [], failed: [], warnings: [] });
    await run;
  });

  it('a send that throws says why, and at which step', async () => {
    sendOnly.mockImplementation(async (_row, _to, { onProgress }) => {
      onProgress({ step: 'Writing Classes', done: 1, total: 2 });
      throw new Error('Foundry closed.');
    });
    const tab = await tabOf('send');
    await tab.send();
    expect(sendCard(tab)).toContain('Writing Classes: Foundry closed.');
    expect(sent).not.toHaveBeenCalled();
  });
});

describe('the pane', () => {
  it("shows why the file can't be read beside the text's parse error", () => {
    const tab = {
      page: { entries: null, loadError: 'Not there.', world: new WorldPick() },
      cards: [],
      nothing: "Couldn't read it: Not there.",
      open: null,
      problem: '',
      heading: { name: '', about: '' },
    };
    const ctl = { parseError: 'Unexpected token.' } as ParserController;
    const body = render(FoundryTabPane, {
      props: { ctl, tab: tab as unknown as FoundryTab, index: null },
    }).body;
    expect(body).toContain('Unexpected token.');
    expect(body).toContain('Not there.');
  });
});
