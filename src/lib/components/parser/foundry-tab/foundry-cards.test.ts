/**
 * The Foundry tab's Prepare, Send and View cards, rendered server-side over a
 * stand-in for the Send to Foundry page, with a made-up subclass. What a press
 * does is asked of the tab (state/foundry-tab.svelte.ts) directly.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import {
  actionTag,
  actionTags,
  hasAction,
  isDisabled,
} from '#lib/__tests__/actions.ts';
import type { SavedEdit } from '#lib/engine/foundry/saved-edits.ts';
import type { InWorld } from '#lib/engine/foundry/send-log.ts';
import type { SendRow } from '#lib/engine/foundry/send-rows.ts';
import {
  BRIDGE_FEATURES,
  type BridgeClientInfo,
  type FoundCopy,
} from '#lib/engine/foundry/types.ts';
import { FoundryTab } from '#lib/state/foundry-tab.svelte.ts';
import type { RowPart, SendPage } from '#lib/state/send-page.svelte.ts';
import { WorldPick } from '#lib/state/world-pick.svelte.ts';
import type { ParserController } from '#lib/state/parser-controller.svelte.ts';
import FoundryTabPane from './FoundryTabPane.svelte';
import PrepareCard from './PrepareCard.svelte';
import SendCard from './SendCard.svelte';
import ViewCard from './ViewCard.svelte';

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
const openInFoundry = vi.hoisted(() => vi.fn());
vi.mock('#lib/api/index.ts', async (original) => ({
  ...(await original<object>()),
  findFoundryCopies,
  openInFoundry,
}));

const world = (
  id: string,
  features: string[] = [BRIDGE_FEATURES.packLayout, BRIDGE_FEATURES.findCopies],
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
    edits: [],
    editsOf: () => [],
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
    manual: [],
    hasPrepared: () => true,
    partsOf: () => parts,
    waitingOf: () => [],
    linksOutOf: () => [],
    compendiaOf: () => [{ key: 'class', label: 'Classes' }],
    ownDocsOf: (r: SendRow) => new Set(r.docs),
    documentOf: (r: SendRow) => ({
      name: r.name,
      documentName: 'Item',
      type: 'subclass',
    }),
    copyNeedsBuild: () => false,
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

async function tabOf(
  open: 'prepare' | 'send' | 'view' | null,
): Promise<FoundryTab> {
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
  clean(render(SendCard, { props: { tab, onopen: () => {} } }).body);
const viewCard = (tab: FoundryTab) =>
  clean(render(ViewCard, { props: { tab } }).body);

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
    expect(body).toContain('entries on the Send to Foundry page');
    for (const action of ['prepare-again', 'looks-right', 'text-only'])
      expect(isDisabled(actionTag(body, action))).toBe(true);
    expect(hasAction(body, 'stop')).toBe(false);
  });

  it("shows its own run's phase and Stop, and what went wrong in it", async () => {
    state = { phase: 'saving', running: 'fury' };
    const running = prepareCard(await tabOf('prepare'));
    expect(running).toContain('Saving…');
    expect(hasAction(running, 'stop')).toBe(true);
    expect(running).not.toContain('You can start this when');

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

describe("Prepare's list of what was saved from Foundry", () => {
  const edit = (
    heading: string,
    what: string,
    value: string,
    more: Partial<SavedEdit> = {},
  ): SavedEdit => ({
    id: `${heading} ${what}`,
    at: '',
    doc: 'class|fury',
    row: 'fury',
    part: [],
    worlds: {},
    heading,
    what,
    value,
    changes: [{ path: 'system.range', was: '30', now: '60' }],
    marks: [],
    ...more,
  });
  const RANGE = edit('Guild of Fury › Hot Wax › Flare', 'Range', '60 ft');
  const USES = edit('Long Wick', 'Uses', '3');
  const NAME = edit('Guild of Fury', 'Name', 'Guild of Ash');
  const saved = (...all: [edit: SavedEdit, aside?: boolean][]) => {
    const edits = all.map(([e]) => e);
    state = {
      edits,
      editsOf: () => all.map(([e, aside = false]) => ({ edit: e, aside })),
      changeEdits: async ({ remove }: { remove: string[] }) => {
        state.changed = remove;
      },
    };
  };
  /** The items of the list, without tags. */
  const items = (body: string) =>
    body
      .split('<li')
      .slice(1)
      .map((li) => li.split('</li>')[0].replace(/^[^>]*>|<[^>]*>/g, ' '))
      .map((li) => li.replace(/\s+/g, ' ').trim());

  it('has each under its feature, and one of the entry itself under that', async () => {
    saved([RANGE], [USES], [NAME]);
    const body = prepareCard(await tabOf('prepare'));
    expect(items(body)).toEqual([
      'Hot Wax Ready From Foundry: Flare: Range 60 ft Remove',
      'Long Wick Ready From Foundry: Uses 3 Remove',
      'Guild of Fury From Foundry: Name Guild of Ash Remove',
    ]);
    expect(actionTag(body, 'remove-edit')).toContain(
      'aria-label="Remove Flare: Range 60 ft"',
    );
    // Which one Update picks then depends on whether an update had the edit.
    expect(body).toContain('Remove changes nothing in Foundry yet.');
    expect(body).not.toContain('puts');
  });

  it('one set aside says why', async () => {
    const effect = 'keptBurned000000';
    saved([RANGE, true], [{ ...USES, needs: [effect] }, true]);
    const [wax, wick] = items(prepareCard(await tabOf('prepare')));
    expect(wax).toContain('Not used: the file changed since.');
    expect(wick).toContain("needs something that isn't saved in the app");
  });

  it('has them before anything is prepared, and when there is nothing to', async () => {
    saved([RANGE]);
    parts = [part('Hot Wax', 'new')];
    const unread = prepareCard(await tabOf('prepare'));
    expect(items(unread)).toEqual([
      'Guild of Fury From Foundry: Hot Wax › Flare: Range 60 ft Remove',
    ]);
    expect(hasAction(unread, 'prepare')).toBe(true);
    parts = [];
    const tab = await tabOf('prepare');
    expect(tab.cards.find((c) => c.id === 'prepare')).toMatchObject({
      line: '1 edit saved from Foundry',
      off: false,
      next: false,
    });
    const none = prepareCard(tab);
    expect(hasAction(none, 'remove-edit')).toBe(true);
    for (const action of ['prepare', 'prepare-again'])
      expect(hasAction(none, action)).toBe(false);
  });

  it('Remove is off, and does nothing, while the entry is being sent', async () => {
    saved([RANGE]);
    const tab = await tabOf('prepare');
    (tab.page as { sending: string | null }).sending = 'fury';
    expect(isDisabled(actionTag(prepareCard(tab), 'remove-edit'))).toBe(true);
    await tab.removeEdit(RANGE.id);
    expect(state.changed).toBeUndefined();
  });
});

describe('a request to answer by hand', () => {
  const call = {
    id: 'c1',
    label: 'Guild of Fury',
    records: [
      { id: 'Hot Wax', key: { name: 'Hot Wax' } },
      { id: 'Long Wick', key: { name: 'Long Wick' } },
    ],
  };
  const byHand = (more: object = {}) => {
    parts = [part('Hot Wax', 'new'), part('Long Wick', 'new')];
    state = { byHand: true, waitingOf: () => [call], ...more };
    return tabOf('prepare');
  };

  it('counts features, and offers Prepare again once its file is missing', async () => {
    const body = prepareCard(await byHand());
    expect(body).toContain('2 features');
    expect(hasAction(body, 'prepare')).toBe(false);
    const tab = await byHand();
    tab.page!.promptMissing = true;
    expect(hasAction(prepareCard(tab), 'prepare')).toBe(true);
  });

  it('what a copy did stays with the card it was pressed on', async () => {
    const tab = await byHand();
    tab.page!.note = 'Copied. Paste it into a chat.';
    tab.page!.promptMissing = true;
    expect(prepareCard(tab)).toContain('Copied.');
    tab.open = null;
    tab.open = 'prepare';
    expect(prepareCard(tab)).not.toContain('Copied.');
    expect(hasAction(prepareCard(tab), 'prepare')).toBe(false);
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
      hasPrepared: () => false,
    };
    parts = [part('Hot Wax', 'new'), part('Long Wick', 'ready')];
    const body = sendCard(await tabOf('send'));
    expect(body).toContain('Cinder Lash');
    expect(body).toContain('Send it first, or update this one after.');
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

  it('one that goes as text says there is nothing to press, prepared before or not', async () => {
    const said = async (stand: RowPart['stand'], hasPrepared: boolean) => {
      parts = [part('Hot Wax', stand)];
      state = { hasPrepared: () => hasPrepared, prepared: () => stand };
      return sendCard(await tabOf('send'));
    };
    const text = 'goes as text, with nothing to press';
    expect(await said('new', false)).toContain(
      `It isn't prepared, so it ${text}`,
    );
    expect(await said('text-only', false)).toContain(`It ${text}`);
    // One whose new answer failed was prepared.
    expect(await said('look', false)).toContain(
      'It needs a look, so for now it goes as text.',
    );
    expect(await said('look', true)).not.toContain('as text');
    expect(await said('changed', false)).toContain(text);
    // It goes with what was made of the earlier text.
    const earlier = await said('changed', true);
    expect(earlier).toContain('prepared for the earlier text');
    expect(earlier).not.toContain(text);
  });

  it('one last sent to a module goes to the world, without a word of Update', async () => {
    const docs = ['Compendium.tallow-road.classes.Item.a'];
    there = { is: 'sent', at: '2026-12-20T10:00:00Z' };
    state = {
      lineOf: () => ({ at: '', hash: 'v1', docs }),
      present: { uuids: new Set(docs) },
    };
    const body = sendCard(await tabOf('send'));
    expect(body).toMatch(
      /It's in a module\. This puts a copy in .* greyhollow/,
    );
    expect(hasAction(body, 'send')).toBe(true);
    for (const action of ['go-to-update', 'replace'])
      expect(hasAction(body, action)).toBe(false);
  });

  it('says beside Replace what a newer module would do', async () => {
    there = { is: 'sent', at: '2026-12-20T10:00:00Z' };
    const said = 'Update would keep them';
    expect(sendCard(await tabOf('send'))).toContain(said);
    bridge.clients = [world('greyhollow', Object.values(BRIDGE_FEATURES))];
    expect(sendCard(await tabOf('send'))).not.toContain(said);
  });

  it('says where the notes are on what is left to do by hand, for this entry', async () => {
    const send = async (entry: string, manualSteps: boolean) => {
      state = { manual: [{ id: entry, name: 'Hot Wax', notes: ['Roll it.'] }] };
      sendOnly.mockResolvedValue({
        packs: [],
        failed: [],
        warnings: [],
        ...(manualSteps && { manualSteps }),
      });
      const tab = await tabOf('send');
      await tab.send();
      return sendCard(tab);
    };
    expect(await send('fury-1', true)).toContain('Manual Steps journal');
    expect(await send('ember-1', true)).not.toContain('Manual Steps');
    // It couldn't be written: a warning says so.
    expect(await send('fury-1', false)).not.toContain('Manual Steps journal');
  });

  it('still says what the send did once its world is closed, and that none is open', async () => {
    const tab = await tabOf('send');
    await tab.send();
    bridge.clients = [];
    const body = sendCard(tab);
    expect(body).toContain('2 documents sent to greyhollow.');
    expect(body).toContain('No world is open.');
    expect(viewCard(tab)).toContain('No world is open.');
    // In another world it's nothing to go by.
    bridge.clients = [world('saltmarsh')];
    tab.page!.world.choose(bridge.clients[0]);
    expect(sendCard(tab)).not.toContain('documents sent');
  });

  describe('says what a send came to', () => {
    const LISTS = 'Spell Lists (Tallow)';
    const after = async (more: object, written = 0) => {
      bridge.clients = [world('greyhollow', Object.values(BRIDGE_FEATURES))];
      sendOnly.mockResolvedValue({
        packs: [{ written, failed: [], reload: false }],
        failed: [],
        warnings: [],
        ...more,
      });
      const tab = await tabOf('send');
      await tab.send();
      return { tab, body: sendCard(tab) };
    };
    const OWN = { row: 'fury', name: 'Guild of Fury' };

    it.each<[string, object, RegExp]>([
      [
        'nothing had changed',
        {},
        /Nothing had changed, so nothing was sent\. </,
      ],
      [
        'edits there alone',
        { kept: [OWN] },
        /Nothing had changed in the file, so nothing was sent\. The edits made in Foundry were kept\./,
      ],
      [
        'changed in both',
        { both: [OWN] },
        /Nothing was sent to greyhollow\..*Changed in the file and in Foundry\. Foundry's version was kept\./,
      ],
      [
        'left alone',
        { left: [{ ...OWN, why: 'It has no copy.' }] },
        /Nothing was sent to greyhollow\..*It has no copy\./,
      ],
      [
        'not taken',
        { failed: [{ key: '', name: 'Hot Wax', error: 'No icon.' }] },
        /Nothing was sent to greyhollow\..*No icon\./,
      ],
    ])('with nothing written: %s', async (_, more, said) => {
      const { body } = await after(more);
      expect(body).toMatch(said);
      expect(body).not.toMatch(/0 documents|documents? sent/);
    });

    it('names what else kept its edits beside what was written', async () => {
      const lists = { row: 'fury', name: LISTS };
      const { body } = await after({ kept: [lists] }, 2);
      expect(body).toContain('2 documents sent to greyhollow.');
      expect(body).toContain(
        `The edits made in Foundry to ${LISTS} were kept.`,
      );
      expect(hasAction(body, 'go-to-update')).toBe(true);
      expect((await after({ kept: [OWN, lists] }, 2)).body).toContain(
        'The edits made in Foundry were kept.',
      );
    });

    it("goes to the Update card of each entry that has something to settle, and to none for what isn't an entry's", async () => {
      const why = 'Undo there puts it back.';
      const { tab, body } = await after({
        both: [OWN, { row: 'fury', name: LISTS }],
        left: [
          { row: 'ember', name: 'Drip', why },
          { row: 'gone', name: 'Soot', why },
        ],
      });
      expect(actionTags(body, 'go-to-update')).toHaveLength(1);
      expect(actionTags(body, 'go-to-update-of')).toHaveLength(1);
      expect(body).toContain('Go to Update of Guild of Embers');
      tab.openUpdateOf('ember');
      expect([tab.open, tab.row?.id]).toEqual(['update', 'ember']);
      const journal = await after({
        left: [{ name: 'Manual Steps (Tallow)', why }],
      });
      expect(journal.body).toContain('Manual Steps (Tallow)');
      expect(journal.body).not.toContain('go-to-update');
    });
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
    expect(body).toContain('entries on the Send to Foundry page');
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
    expect(busy).toContain('Prepare is off until');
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
    for (const body of [sendCard(other), prepareCard(other)])
      expect(body).toContain('Sending Guild of Fury.');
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

describe('View', () => {
  const SENT_ID = 'Compendium.world.classes.Item.a';
  const LINE = {
    at: `${new Date().getFullYear()}-12-20T12:00:00Z`,
    hash: 'v1',
    docs: [SENT_ID],
  };
  const copy = (uuid: string, more: Partial<FoundCopy> = {}): FoundCopy => ({
    uuid,
    name: 'Guild of Fury',
    type: 'subclass',
    where: { kind: 'world', label: 'World items', folder: 'Testing' },
    ours: false,
    neptunium: false,
    ...more,
  });
  const OWN = copy(SENT_ID, {
    where: {
      kind: 'compendium',
      label: 'Classes',
      path: ['The Tallow Road'],
      packageType: 'world',
    },
    ours: true,
  });
  const LOOSE = copy('Item.b', { book: 'TTR' });

  /** The world answers when told to, one look after another. */
  let looks: {
    client: string;
    name: string;
    answer: (copies: FoundCopy[], unread?: string[]) => Promise<void>;
    fail: (why: string) => Promise<void>;
  }[];
  const REST = 500;
  /** The pane is on screen, and the cursor rests. */
  const rest = async (tab: FoundryTab, ms = REST) => {
    const callOff = tab.lookSoon();
    await vi.advanceTimersByTimeAsync(ms);
    return callOff;
  };
  const line = (tab: FoundryTab) => tab.cards.find((c) => c.id === 'view')!;
  const goTo = (tab: FoundryTab, entity: Record<string, unknown>) =>
    tab.follow({ prop: 'subclass', entity, dirty: false });
  /** A tab that has found these. */
  const found = async (...copies: FoundCopy[]) => {
    const tab = await tabOf(null);
    await rest(tab);
    await looks[0].answer(copies);
    return tab;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    looks = [];
    openInFoundry.mockReset().mockResolvedValue({ ok: true });
    findFoundryCopies.mockReset().mockImplementation(
      (client: string, [{ name }]: { name: string }[]) =>
        new Promise((resolve, reject) => {
          const settle = async () =>
            void (await vi.advanceTimersByTimeAsync(0));
          looks.push({
            client,
            name,
            answer: (copies, unread = []) => (
              resolve({ copies, unread }),
              settle()
            ),
            fail: (why) => (reject(new Error(why)), settle()),
          });
        }),
    );
  });
  afterEach(() => vi.useRealTimers());

  it('looks once the cursor has rested, and once for an entry', async () => {
    const tab = await tabOf(null);
    const callOff = await rest(tab, REST - 1);
    expect(looks).toHaveLength(0);
    callOff();
    await vi.advanceTimersByTimeAsync(REST);
    expect(looks).toHaveLength(0);
    await rest(tab);
    expect(looks).toHaveLength(1);
    expect(findFoundryCopies).toHaveBeenCalledWith('greyhollow', [
      { name: 'Guild of Fury', documentName: 'Item', type: 'subclass' },
    ]);
    expect(line(tab).line).toBe('Looking in greyhollow…');
    // Still under way, then answered: not asked again.
    await rest(tab);
    await looks[0].answer([OWN, LOOSE, copy('Item.c')]);
    await rest(tab);
    expect(looks).toHaveLength(1);
    expect(line(tab)).toMatchObject({
      line: '3 found in greyhollow',
      off: false,
    });
    goTo(tab, EMBER);
    await rest(tab);
    await looks[1].answer([]);
    expect(line(tab).line).toBe('Not in greyhollow');
    goTo(tab, FURY);
    await rest(tab);
    expect(line(tab).line).toBe('3 found in greyhollow');
    expect(looks).toHaveLength(2);
  });

  it('lists each copy with where and what it is, the one sent from here first', async () => {
    state = { lineOf: () => LINE };
    const tab = await found(LOOSE, OWN);
    tab.open = 'view';
    const body = viewCard(tab);
    expect(actionTags(body, 'open-copy')).toHaveLength(2);
    const order = [
      'The Tallow Road › Classes',
      'Sent from here, Dec 20',
      'World items › Testing',
      'Same name, from TTR',
    ].map((text) => body.indexOf(text));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('a click opens that uuid', async () => {
    const tab = await found(OWN, LOOSE);
    tab.open = 'view';
    await tab.openCopy(tab.copies![1]);
    expect(openInFoundry.mock.calls).toEqual([['greyhollow', 'Item.b']]);
    expect(tab.openProblem).toBe('');
    expect(viewCard(tab)).toContain('Opened in Foundry.');
  });

  it('an older bridge says it needs updating', async () => {
    bridge.clients = [world('greyhollow', [BRIDGE_FEATURES.packLayout])];
    const tab = await tabOf(null);
    expect(line(tab)).toMatchObject({
      line: "Update this world's module in Settings",
      off: false,
    });
    await rest(tab);
    tab.open = 'view';
    const body = viewCard(tab);
    expect(body).toContain('too old');
    expect(hasAction(body, 'open-copy')).toBe(false);
    expect(looks).toHaveLength(0);
  });

  it('is off with no world open or chosen', async () => {
    bridge.clients = [];
    const tab = await tabOf(null);
    expect(line(tab)).toMatchObject({ line: 'No world is open', off: true });
    bridge.clients = [world('greyhollow'), world('saltmarsh')];
    expect(line(tab)).toMatchObject({
      line: 'Choose a world first',
      off: true,
    });
    await rest(tab);
    expect(looks).toHaveLength(0);
  });

  it("a late answer for another entry isn't shown", async () => {
    const tab = await tabOf(null);
    await rest(tab);
    goTo(tab, EMBER);
    await looks[0].answer([OWN]);
    expect(line(tab).line).toBe('Looking in greyhollow…');
    expect(tab.copies).toBeNull();
    await rest(tab);
    await looks[1].answer([]);
    expect(line(tab).line).toBe('Not in greyhollow');
  });

  it('asks a slow world one thing at a time, and only about the entry it ends on', async () => {
    const tab = await tabOf(null);
    await rest(tab);
    goTo(tab, EMBER);
    await rest(tab);
    goTo(tab, FURY);
    await rest(tab);
    goTo(tab, EMBER);
    await rest(tab);
    expect(looks).toHaveLength(1);
    expect(tab.looking).toBe(true);
    // The first one failing is nothing to the entry that waited.
    await looks[0].fail('Foundry took too long.');
    expect(looks.map((l) => l.name)).toEqual([
      'Guild of Fury',
      'Guild of Embers',
    ]);
    expect(tab.lookProblem).toBe('');
    await looks[1].answer([OWN]);
    expect(line(tab).line).toBe('1 found in greyhollow');
    expect(looks).toHaveLength(2);
    expect(tab.looking).toBe(false);
  });

  it('"Try again" does nothing while it looks', async () => {
    const tab = await tabOf('view');
    await looks[0].fail('Foundry went away.');
    void tab.look();
    void tab.look();
    expect(looks).toHaveLength(2);
    await looks[1].fail('Foundry went away.');
    expect(looks).toHaveLength(2);
    expect(tab.looking).toBe(false);
  });

  it("doesn't build a large book anew for an entry the cursor rests in, only for its open card", async () => {
    const documentOf = vi.fn(() => ({
      name: 'Guild of Fury',
      documentName: 'Item',
      type: 'consumable',
    }));
    state = { documentOf, copyNeedsBuild: () => true };
    const tab = await tabOf(null);
    await rest(tab);
    expect(documentOf).not.toHaveBeenCalled();
    expect(looks).toHaveLength(0);
    expect(line(tab)).toMatchObject({
      line: 'Open to look in greyhollow',
      off: false,
    });
    tab.open = 'view';
    expect(line(tab).line).toBe('Looking in greyhollow…');
    await looks[0].answer([OWN]);
    tab.open = null;
    expect(line(tab).line).toBe('1 found in greyhollow');
    // The world reloads with the card open: nobody else will ask.
    tab.open = 'view';
    await looks[1].answer([OWN]);
    bridge.clients = [{ ...world('greyhollow'), clientId: 'reloaded' }];
    await rest(tab);
    expect(looks[2].client).toBe('reloaded');
  });

  it('nor for a card that was closed while a slow world answered', async () => {
    const documentOf = vi.fn(() => ({
      name: 'Guild of Fury',
      documentName: 'Item',
      type: 'consumable',
    }));
    state = {
      documentOf,
      copyNeedsBuild: (r: SendRow) => r.id === 'ember',
    };
    const tab = await tabOf('view');
    tab.open = null;
    goTo(tab, EMBER);
    tab.open = 'view';
    tab.open = null;
    documentOf.mockClear();
    await looks[0].answer([]);
    expect(documentOf).not.toHaveBeenCalled();
    expect(looks).toHaveLength(1);
    expect(line(tab).line).toBe('Open to look in greyhollow');
  });

  it('asks a world of its own, and drops what another one says late', async () => {
    bridge.clients = [world('greyhollow'), world('saltmarsh')];
    const tab = await tabOf(null);
    tab.page!.world.choose(bridge.clients[0]);
    await rest(tab);
    tab.page!.world.choose(bridge.clients[1]);
    await looks[0].answer([OWN]);
    expect(line(tab).line).toBe('Looking in saltmarsh…');
    await rest(tab);
    expect(looks[1].client).toBe('saltmarsh');
    await looks[1].answer([OWN]);
    expect(line(tab).line).toBe('1 found in saltmarsh');
  });

  it('asks again when the entry is renamed, though it keeps its row', async () => {
    const rows = [...ROWS];
    state = { rows };
    const tab = await found(OWN);
    const was = tab.toFind;
    rows[0] = { ...ROWS[0], name: 'Guild of Wrath' };
    expect(tab.toFind).not.toBe(was);
    expect(line(tab).line).toBe('Looking in greyhollow…');
    await rest(tab);
    expect(looks[1].name).toBe('Guild of Wrath');
  });

  it('asks again after a send, also one that failed, showing the earlier list meanwhile', async () => {
    const tab = await found(OWN);
    for (const outcome of ['sent', 'failed']) {
      if (outcome === 'failed') sendOnly.mockRejectedValue(new Error('no'));
      const was = tab.toFind;
      const n = looks.length;
      tab.open = 'send';
      await tab.send();
      // What the pane follows.
      expect(tab.toFind).not.toBe(was);
      expect(line(tab).line).toBe(`${n} found in greyhollow`);
      await rest(tab);
      expect(looks).toHaveLength(n + 1);
      await looks[n].answer([OWN, LOOSE]);
      expect(line(tab).line).toBe('2 found in greyhollow');
    }
  });

  it('works while the entry is being sent, and drops an answer from before the send was done', async () => {
    let done!: (v: unknown) => void;
    sendOnly.mockImplementation(() => new Promise((r) => (done = r)));
    const tab = await tabOf('send');
    const run = tab.send();
    await vi.advanceTimersByTimeAsync(0);
    tab.open = 'view';
    await looks[0].answer([LOOSE]);
    expect(actionTags(viewCard(tab), 'open-copy')).toHaveLength(1);
    expect(isDisabled(actionTag(viewCard(tab), 'open-copy'))).toBe(false);
    void tab.look();
    done({ packs: [], failed: [], warnings: [] });
    await run;
    await rest(tab);
    expect(looks).toHaveLength(2);
    await looks[1].answer([]);
    expect(tab.copies).toHaveLength(1);
    expect(looks).toHaveLength(3);
  });

  it('asks again each time the card is opened, with the earlier list up meanwhile', async () => {
    const tab = await found(OWN, LOOSE);
    tab.open = 'view';
    expect(looks).toHaveLength(2);
    const body = viewCard(tab);
    expect(actionTags(body, 'open-copy')).toHaveLength(2);
    expect(body).toContain('Looking again…');
    await looks[1].answer([OWN]);
    expect(actionTags(viewCard(tab), 'open-copy')).toHaveLength(1);
    expect(viewCard(tab)).not.toContain('Looking again…');
    // The cursor moves; the card stays on its entry.
    goTo(tab, EMBER);
    expect(tab.copies).toHaveLength(1);
  });

  it('says a look failed, not that there are none, and tries again', async () => {
    const tab = await tabOf('view');
    await looks[0].fail('Foundry went away.');
    expect(line(tab)).toMatchObject({
      line: "Couldn't look in greyhollow",
      tone: 'warning',
      off: false,
    });
    const body = viewCard(tab);
    expect(body).toContain('Foundry went away.');
    expect(body).not.toContain('Not in greyhollow');
    expect(hasAction(body, 'look-again')).toBe(true);
    void tab.look();
    await looks[1].answer([]);
    const after = viewCard(tab);
    expect(after).toContain('Not in greyhollow');
    expect(after).not.toContain('Foundry went away.');
    expect(hasAction(after, 'look-again')).toBe(false);
  });

  it('a failed look doesn\'t leave an earlier "Not in" standing', async () => {
    const tab = await found();
    expect(line(tab).line).toBe('Not in greyhollow');
    tab.open = 'view';
    await looks[1].fail('Foundry went away.');
    expect(viewCard(tab)).not.toContain('Not in greyhollow');
    // Nor while it looks again, nor when another entry was looked for since.
    void tab.look();
    expect(viewCard(tab)).not.toContain('Not in greyhollow');
    await looks[2].fail('Foundry went away.');
    tab.open = null;
    goTo(tab, EMBER);
    await rest(tab);
    await looks[3].fail('Foundry went away.');
    goTo(tab, FURY);
    expect(line(tab).line).toBe("Couldn't look in greyhollow");
    expect(tab.copies).toBeNull();
  });

  it('nor when the look fails after the cursor has left', async () => {
    const tab = await found();
    tab.open = 'view';
    tab.open = null;
    goTo(tab, EMBER);
    await looks[1].fail('Foundry went away.');
    expect(tab.lookProblem).toBe('');
    goTo(tab, FURY);
    expect(line(tab).line).toBe("Couldn't look in greyhollow");
    await rest(tab);
    expect(looks).toHaveLength(3);
  });

  it('nor after a send, before the world has answered again', async () => {
    const tab = await found();
    tab.open = 'send';
    await tab.send();
    expect(line(tab).line).toBe('Looking in greyhollow…');
    tab.open = 'view';
    expect(viewCard(tab)).not.toContain('Not in greyhollow');
    await looks[1].fail('Foundry went away.');
    const body = viewCard(tab);
    expect(body).not.toContain('Not in greyhollow');
    expect(body).toContain("Couldn't look in greyhollow: Foundry went away.");
  });

  it("says which compendia it couldn't look in, and not that there are none", async () => {
    const tab = await tabOf('view');
    await looks[0].answer([], ['Gear', 'Loot']);
    const body = viewCard(tab);
    expect(body).toContain("Couldn't look in Gear, Loot.");
    expect(actionTags(body, 'look-again')).toHaveLength(1);
    expect(body).not.toContain('Not in greyhollow');
    expect(line(tab)).toMatchObject({
      line: "None found in greyhollow, 2 compendiums couldn't be read",
      tone: 'warning',
    });
    void tab.look();
    await looks[1].answer([LOOSE], ['Gear']);
    expect(actionTags(viewCard(tab), 'open-copy')).toHaveLength(1);
    expect(line(tab).line).toBe(
      "1 found in greyhollow, 1 compendium couldn't be read",
    );
    void tab.look();
    await looks[2].answer([LOOSE]);
    expect(viewCard(tab)).not.toContain("Couldn't look in");
  });

  it("a copy isn't called gone while a compendium is unread", async () => {
    const tab = await tabOf('view');
    await looks[0].answer([OWN]);
    openInFoundry.mockRejectedValue(new Error('Nothing has that id.'));
    const press = tab.openCopy(tab.copies![0]);
    await vi.advanceTimersByTimeAsync(0);
    await looks[1].answer([], ['Classes']);
    await press;
    expect(tab.openProblem).toBe('Nothing has that id.');
  });

  it('a press on a copy looks again after a look that is under way', async () => {
    const tab = await tabOf('view');
    await looks[0].answer([OWN]);
    openInFoundry.mockRejectedValue(new Error('Nothing has that id.'));
    const [own] = tab.copies!;
    void tab.look();
    const press = tab.openCopy(own);
    await vi.advanceTimersByTimeAsync(0);
    // Asked before the press, so it can still have it.
    expect(looks).toHaveLength(2);
    await looks[1].answer([OWN]);
    await looks[2].answer([]);
    await press;
    expect(tab.openProblem).toContain("isn't there any more");
  });

  it.each<[string, (tab: FoundryTab) => void]>([
    [
      'the world was changed',
      (tab) => tab.page!.world.choose(bridge.clients[1]),
    ],
    [
      'the card was left and opened again',
      (tab) => {
        tab.open = null;
        tab.open = 'view';
      },
    ],
  ])('says nothing of a press once %s', async (_what, meanwhile) => {
    bridge.clients = [world('greyhollow'), world('saltmarsh')];
    const tab = await tabOf(null);
    tab.page!.world.choose(bridge.clients[0]);
    tab.open = 'view';
    await looks[0].answer([OWN]);
    openInFoundry.mockRejectedValue(new Error('Nothing has that id.'));
    const press = tab.openCopy(tab.copies![0]);
    await vi.advanceTimersByTimeAsync(0);
    meanwhile(tab);
    await looks[1].answer([]);
    for (const l of looks.slice(2)) await l.answer([]);
    await press;
    expect(tab.openProblem).toBe('');
    // Nor in the world the press was in.
    tab.page!.world.choose(bridge.clients[0]);
    expect(tab.openProblem).toBe('');
  });

  it('says so when the copy to open is gone, and lists what is left', async () => {
    const tab = await found(OWN, LOOSE);
    tab.open = 'view';
    await looks[1].answer([OWN, LOOSE]);
    openInFoundry.mockRejectedValue(new Error('Nothing has the id Item.b.'));
    const loose = tab.copies![1];
    const open = () => tab.openCopy(loose);
    const gone = open();
    await vi.advanceTimersByTimeAsync(0);
    await looks[2].answer([OWN]);
    await gone;
    const body = viewCard(tab);
    expect(body).toContain(
      "The copy in World items › Testing isn't there any more.",
    );
    expect(actionTags(body, 'open-copy')).toHaveLength(1);

    // Still there: Foundry's own reason.
    const refused = open();
    await vi.advanceTimersByTimeAsync(0);
    await looks[3].answer([OWN, LOOSE]);
    await refused;
    expect(tab.openProblem).toBe('Nothing has the id Item.b.');
    tab.open = null;
    tab.open = 'view';
    expect(tab.openProblem).toBe('');
  });
});

describe('the pane', () => {
  const paneOf = (tab: FoundryTab, ctl: Partial<ParserController> = {}) =>
    clean(
      render(FoundryTabPane, {
        props: { ctl: ctl as ParserController, tab, index: null },
      }).body,
    );

  it('says while there are unsaved edits that the cards are about the saved file', async () => {
    const tab = await tabOf(null);
    const said = 'You have unsaved edits.';
    expect(paneOf(tab, { dirty: true })).toContain(said);
    expect(paneOf(tab, { dirty: false })).not.toContain(said);
  });

  it("offers to read a world again that couldn't be, and claims no send", async () => {
    state = { checkProblem: 'Foundry went away.', present: null };
    const body = paneOf(await tabOf(null));
    expect(body).toContain('Foundry went away.');
    expect(body).not.toContain('last send');
    expect(hasAction(body, 'check-world')).toBe(true);
    state = {};
    expect(hasAction(paneOf(await tabOf(null)), 'check-world')).toBe(false);
  });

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
