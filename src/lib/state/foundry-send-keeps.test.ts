/**
 * What a send must never write over: an edit made in Foundry. Three ways in, all
 * through the fake world: `sendTicked` (lib/foundry-send.ts), a plain Send
 * from the editor's tab, whose own idea of what the world has can be wrong, and
 * the Send to Foundry page.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'svelte/server';
import { actionTags, hasAction } from '../__tests__/actions.ts';
import {
  BRIDGE_FEATURES,
  type BridgeClientInfo,
} from '../engine/foundry/types.ts';
import { inWorldText } from '../engine/foundry/send-log.ts';
import type { ExportIo, ExportOutcome } from '../foundry-export.ts';
import type { TickedSend } from '../foundry-send.ts';
import type { Obj } from '../util.ts';
import {
  catalog,
  disk,
  fakeApi,
  readableWorld,
  resetDisk,
  world as fakeWorld,
} from './fake-world.ts';

const open = vi.hoisted(() => ({
  io: null as unknown as ExportIo,
  clients: [] as unknown[],
}));
vi.mock('#lib/state/foundry.svelte.ts', () => ({
  foundry: {
    get status() {
      return {
        connected: true,
        clients: open.clients,
        allowedOrigins: [],
        refused: [],
      };
    },
  },
}));
vi.mock('#lib/api/index.ts', async (original) => {
  const { emptyIntakeState, emptyOverlay } =
    await import('../engine/intake/index.ts');
  return {
    ...(await original<object>()),
    ...(await import('./fake-world.ts')).fakeApi,
    readHomebrewFile: (file: string) => open.io.read(file),
    getFoundryWorldInfo: (c: string) => open.io.worldInfo(c),
    openFoundryPack: (...ask: Parameters<ExportIo['openPack']>) =>
      open.io.openPack(...ask),
    writeFoundryPack: (...ask: Parameters<ExportIo['writePack']>) =>
      open.io.writePack(...ask),
    readFoundryPack: (...ask: Parameters<NonNullable<ExportIo['readPack']>>) =>
      open.io.readPack!(...ask),
    getFoundryBridgeFeatures: async () =>
      (open.clients[0] as BridgeClientInfo).features,
    getItemPrices: async () => null,
    getIntakeOverlay: async () => null,
    getSettings: async () => ({ app: {} }),
    getPreviewData: async () => ({ indexes: {} }),
    getPreviewSiteFiles: async () => ({}),
    copyFoundryPictures: async () => ({}),
    saveTicked: async () => undefined,
    getIntakeFiles: async () => ({
      state: emptyIntakeState(),
      problems: [],
      calls: [],
      results: {},
      replied: [],
      overlay: emptyOverlay(),
      canUndo: false,
    }),
    getIntakeRun: async () => ({ state: emptyIntakeState(), calls: [] }),
    getIntakeReplies: async () => ({}),
  };
});

const { SendPage } = await import('./send-page.svelte.ts');
const { BookSend } = await import('./book-send.svelte.ts');
const { default: SendProblems } =
  await import('../components/foundry-send/SendProblems.svelte');
const { default: SendCard } =
  await import('../components/parser/foundry-tab/SendCard.svelte');
const { default: UpdateCard } =
  await import('../components/parser/foundry-tab/UpdateCard.svelte');
const { AgentPick } = await import('./agent-pick.svelte.ts');
const { FoundryTab } = await import('./foundry-tab.svelte.ts');
const api = await import('../api/index.ts');
const { sendBook, sendTicked } = await import('../foundry-send.ts');
const { compareEntry } = await import('../foundry-compare.ts');
const { updateEntry } = await import('../foundry-update.ts');
const { undoUpdate } = await import('../foundry-undo.ts');
const { editsLost } = await import('../foundry-keep.ts');

const S = 'TestBook';
const client: BridgeClientInfo = {
  clientId: 'c',
  world: 'Greyhollow',
  worldId: 'g',
  system: 'dnd5e',
  systemVersion: '6',
  foundryVersion: '14',
  user: 'GM',
  connectedAt: 1,
  origin: 'http://localhost:30000',
  moduleVersion: '1.20.0',
  features: Object.values(BRIDGE_FEATURES),
};
const WORLD = { key: 'g|http://localhost:30000', name: 'Greyhollow' };
const spell = (name: string, text: string): Obj => ({
  name,
  source: S,
  level: 1,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 30 } },
  components: { v: true },
  duration: [{ type: 'instant' }],
  entries: [text],
  classes: { fromClassList: [{ name: 'Chandler', source: S }] },
});
const of = { source: S, className: 'Chandler', classSource: S };
/** A class with two features and a page of spells, two spells, a feat and a deck. */
const book = (): Obj => ({
  _meta: { sources: [{ json: S, abbreviation: 'TB', full: 'Test Book' }] },
  class: [
    {
      name: 'Chandler',
      source: S,
      hd: { number: 1, faces: 8 },
      proficiency: ['int', 'wis'],
      spellcastingAbility: 'int',
      casterProgression: 'full',
      classFeatures: [`Wick|Chandler|${S}|1`, `Glow|Chandler|${S}|2`],
    },
  ],
  classFeature: [
    { ...of, name: 'Wick', level: 1, entries: ['You glow.'] },
    { ...of, name: 'Glow', level: 2, entries: ['You glow more.'] },
  ],
  spell: [spell('Spark', 'It is hot.'), spell('Bloom', 'It grows.')],
  feat: [{ name: 'Waxy', source: S, entries: ['You are waxy.'] }],
  deck: [
    {
      name: 'Soot Deck',
      source: S,
      cards: [`Ash|Soot Deck|${S}`, `Coal|Soot Deck|${S}`],
      entries: ['Draw one.'],
    },
  ],
  card: [
    { name: 'Ash', source: S, set: 'Soot Deck', entries: ['You sneeze.'] },
    { name: 'Coal', source: S, set: 'Soot Deck', entries: ['You are warm.'] },
  ],
});

let w: ReturnType<typeof readableWorld>;
beforeEach(() => {
  resetDisk();
  w = readableWorld(book());
  open.io = w.io;
  open.clients = [client];
});

const inFile = (prop: string, name: string): Obj =>
  (w.file.brew[prop] as Obj[]).find((e) => e.name === name)!;
const idOf = (name: string): string =>
  sendBook(w.file.brew, []).rows.find((r) => r.name === name)!.id;
const text = (d: Obj): string =>
  String(((d.system as Obj).description as Obj).value);
const texts = (name: string): string[] => w.named(name).map(text);
const EDIT = '<p>As the GM wrote it.</p>';
const edit = (name: string, value = EDIT) =>
  w.edit(
    name,
    (d) => void (((d.system as Obj).description as Obj).value = value),
  );
/** How far a spell reaches, in the file and in Foundry. */
const reachTo = (name: string, amount: number) =>
  void (inFile('spell', name).range = {
    type: 'point',
    distance: { type: 'feet', amount },
  });
const reach = (name: string) =>
  String(((w.named(name)[0].system as Obj).range as Obj).value);
const journal = () =>
  [...w.docs.values()].find((d) => String(d.name).startsWith('Spell Lists'))!;
const pages = () => (journal().pages as Obj[]).map((p) => p.name);
const inPack = (pack: string): Obj[] =>
  [...w.docs].filter(([k]) => k.startsWith(`${pack}/`)).map(([, d]) => d);
const contents = () => JSON.stringify([...w.docs]);
/** As another computer, or an app from before the copies, leaves it: nothing here says what went. */
const forget = () => {
  disk.log = { ...disk.log, worlds: {} };
  disk.copies = {};
};

const send = (
  names: string[] | 'all',
  more: Partial<TickedSend> = {},
): Promise<ExportOutcome> =>
  sendTicked(
    {
      file: 'f',
      clientId: 'c',
      clear: false,
      world: WORLD,
      ticked: names === 'all' ? names : new Set(names.map(idOf)),
      ...more,
    },
    w.io,
  );

/** Sends, and answers the question that comes back, for what it was about. */
const answered = async (
  names: string[] | 'all',
  withoutCopy: 'replace' | 'leave',
  more: Partial<TickedSend> = {},
): Promise<ExportOutcome> => {
  const { asks } = await send(names, more);
  expect(asks).toBeDefined();
  return send(names, { ...more, withoutCopy, asked: asks!.stamps });
};
const steps = (...notes: string[]) => ({
  manualSteps: [{ id: 'bloom', name: 'Bloom', notes }],
});
const stepsJournal = (): Obj | undefined =>
  [...w.docs.values()].find((d) => String(d.name).startsWith('Manual Steps'));
const stepsText = () =>
  String(((stepsJournal()!.pages as Obj[])[0].text as Obj).content);
const editSteps = (content = EDIT) =>
  w.edit(
    String(stepsJournal()!.name),
    (d) => void (((d.pages as Obj[])[0].text as Obj).content = content),
  );
/** Foundry closes between the delete and the create of the first write that `when`. */
const closing = async (
  doing: () => Promise<unknown>,
  when = (_pack: string) => true,
) => {
  w.hooks.deleted = (pack) => void (w.state.closed ||= when(pack));
  await doing().catch(() => undefined);
  expect(w.state.closed).toBe(true);
  w.hooks.deleted = () => undefined;
  w.state.closed = false;
};
/** What "Replace everything" shows before its yes. */
const countOf = (names: string[]) =>
  editsLost(
    {
      file: 'f',
      clientId: 'c',
      world: WORLD,
      rows: new Set(names.map(idOf)),
    },
    {},
    w.io,
  );
const failedOf = (out: ExportOutcome) =>
  out.packs.flatMap((p) => p.failed).map((f) => f.name);

const newPage = () =>
  new SendPage(
    'f',
    {},
    new AgentPick({
      agent: async () => null,
      setAgent: async () => undefined,
      options: async () => [],
      ask: async () => ({ text: '', stopReason: 'end_turn' }),
      stop: async () => undefined,
      end: async () => undefined,
    } as never),
  );

describe('a plain Send from the editor', () => {
  /** The tab over the page, as one window has them. */
  async function appOf() {
    const page = newPage();
    const tab = new FoundryTab({ page, saveFirst: async () => '' });
    await page.checkWorld(client);
    await tab.read(1);
    expect(page.loadError).toBe('');
    const go = (prop: string, name: string) =>
      tab.follow({ prop, entity: inFile(prop, name), dirty: false });
    return { page, tab, go };
  }

  it("keeps the edits in the book's Spell Lists journal, which goes with every class and feat", async () => {
    const { page, tab, go } = await appOf();
    go('class', 'Chandler');
    await tab.send();
    w.edit(
      String(journal().name),
      (d) => void ((d.pages as Obj[])[0].name = 'Tricks of the trade'),
    );
    await page.checkWorld(client);
    go('feat', 'Waxy');
    await tab.send();
    expect(w.named('Waxy')).toHaveLength(1);
    expect(pages()).toEqual(['Tricks of the trade']);
  });

  it('keeps the edits in an entry another window sent since', async () => {
    const [one, two] = [await appOf(), await appOf()];
    one.go('spell', 'Bloom');
    two.go('spell', 'Bloom');
    await two.tab.send();
    edit('Bloom');
    await one.tab.send();
    expect(texts('Bloom')).toEqual([EDIT]);
  });

  it("writes nothing over an entry another computer sent, and asks as for one that's there", async () => {
    const { tab, go } = await appOf();
    go('spell', 'Bloom');
    await send(['Bloom']);
    forget();
    edit('Bloom');
    await tab.send();
    expect(texts('Bloom')).toEqual([EDIT]);
    expect([tab.replacing, tab.outcome, tab.sendError]).toEqual([
      true,
      null,
      '',
    ]);
    await tab.send([], { replace: true });
    expect(texts('Bloom')[0]).toContain('It grows.');
  });

  it("keeps the edits in the world's own copy after an export as a module that's off now", async () => {
    const { page, tab, go } = await appOf();
    go('spell', 'Bloom');
    await tab.send();
    edit('Bloom');
    const inModule = new Map<string, Record<string, unknown>>();
    await sendTicked(
      {
        file: 'f',
        clientId: 'c',
        clear: false,
        world: WORLD,
        ticked: 'all',
        module: true,
        at: new Date(Date.now() + 5).toISOString(),
      },
      {
        ...w.io,
        openPack: async (_c, label, _kind, _clear, _folder, o) => ({
          pack: `my-book.${o!.key}`,
          label,
          existed: true,
          cleared: 0,
          makesFolders: true,
        }),
        writePack: async (_c, pack, documents) => {
          for (const d of documents)
            inModule.set(`${pack}/${String(d._id)}`, d);
          return { written: documents.length, replaced: 0, failed: [] };
        },
        readPack: async (_c, pack, ids) => ({
          stored: ids
            .map((id) => inModule.get(`${pack}/${id}`))
            .filter((d) => d !== undefined),
          missing: [],
          unreadable: [],
          forms: [],
        }),
      },
    );
    expect(texts('Bloom')).toEqual([EDIT]);
    await page.checkWorld(client);
    await tab.send();
    expect(texts('Bloom')).toEqual([EDIT]);
  });

  it("writes nothing over a class's edited features when only the class itself was deleted: it can only be replaced", async () => {
    const { page, tab, go } = await appOf();
    go('class', 'Chandler');
    await tab.send();
    forget();
    edit('Glow');
    w.remove('Chandler');
    await page.checkWorld(client);
    const sent = tab.outcome;
    await tab.send();
    expect(texts('Glow')).toEqual([EDIT]);
    expect(w.named('Chandler')).toEqual([]);
    expect([tab.stand, tab.outcome]).toEqual(['there', sent]);
  });

  it('a second Replace is for what the first one found, before the card has compared again', async () => {
    const { page, tab, go } = await appOf();
    go('spell', 'Bloom');
    await tab.send();
    await page.checkWorld(client);
    tab.replacing = true;
    await tab.updating.compareAnew();
    edit('Bloom');
    await tab.send([], { replace: true });
    expect(tab.replacing).toBe(true);
    expect(tab.updating.isCurrent).toBe(false);
    const newer = '<p>Another thought.</p>';
    edit('Bloom', newer);
    await tab.send([], { replace: true });
    expect(texts('Bloom')).toEqual([newer]);
    await tab.send([], { replace: true });
    expect(texts('Bloom')[0]).toContain('It grows.');
  });

  it("Replace writes nothing when Foundry's version changed after the question, and asks again", async () => {
    const { page, tab, go } = await appOf();
    go('spell', 'Bloom');
    await tab.send();
    await page.checkWorld(client);
    tab.replacing = true;
    await tab.updating.compareAnew();
    edit('Bloom');
    await tab.send([], { replace: true });
    expect(texts('Bloom')).toEqual([EDIT]);
    expect(tab.replacing).toBe(true);
    await vi.waitFor(() =>
      expect(tab.comparison?.differences.map((d) => d.what)).toEqual([
        'Description',
      ]),
    );
    await tab.send([], { replace: true });
    expect(texts('Bloom')[0]).toContain('It grows.');
  });

  describe('one that a send took out without meaning to', () => {
    const comparing = async (prop: string, name: string) => {
      const app = await appOf();
      app.go(prop, name);
      await app.tab.updating.compareOnce();
      await app.tab.updating.readUndo();
      return app.tab;
    };

    it('goes back with Undo, also when nothing here says it was ever sent', async () => {
      await send(['Bloom']);
      forget();
      edit('Bloom');
      await closing(() => send(['Bloom'], { existing: 'replace' }));
      const tab = await comparing('spell', 'Bloom');
      expect([tab.stand, tab.isLost]).toEqual(['there', true]);
      expect(tab.comparison!.lost).toMatchObject([
        { name: 'Bloom', bySend: true },
      ]);
      // Send would leave it as it is.
      const lineOf = (id: string) => tab.cards.find((c) => c.id === id)!;
      expect([lineOf('send').line, lineOf('update').off]).toEqual([
        'Lost by a send',
        false,
      ]);
      expect(tab.updating.undoesSend).toBe(true);
      await tab.undo();
      expect(texts('Bloom')).toEqual([EDIT]);
    });

    it("isn't Undo's to put back once its compendium was deleted, and a send says so", async () => {
      await send(['Bloom', 'Spark']);
      reachTo('Bloom', 60);
      await closing(() => send(['Bloom']));
      const undo = async () =>
        (await comparing('spell', 'Bloom')).comparison!.lost.map((l) => l.undo);
      expect(await undo()).toEqual(['can']);
      w.drop('world.spell');
      expect(await undo()).toEqual(['stuck']);
      const { left } = await send(['Bloom']);
      expect(left?.[0].why).toMatch(
        /A send that stopped .* Undo can't put it back while a compendium is missing in Foundry\. Replace everything sends/,
      );
    });
  });

  /** The card is at Replace, and couldn't compare: the entry's undo file can't be read. */
  const unableToCompare = async ({ tab }: App, name: string) => {
    disk.locked.add(`${WORLD.key} ${idOf(name)}`);
    tab.replacing = true;
    await tab.updating.compareAnew();
    expect(tab.updating.isCurrent).toBe(false);
  };
  type App = Awaited<ReturnType<typeof appOf>>;
  const withNotes = ({ page }: App) =>
    vi.spyOn(page, 'manual', 'get').mockReturnValue(steps('one').manualSteps);
  const renamePage = () =>
    w.edit(
      String(journal().name),
      (d) => void ((d.pages as Obj[])[0].name = 'Tricks of the trade'),
    );

  describe('a yes to replacing one entry is for its own documents', () => {
    it.each([true, false])(
      'the Manual Steps journal keeps its edits, compared: %s',
      async (isCompared) => {
        const app = await appOf();
        const { page, tab, go } = app;
        withNotes(app);
        go('spell', 'Bloom');
        await tab.send();
        editSteps();
        edit('Bloom');
        await page.checkWorld(client);
        if (!isCompared) await unableToCompare(app, 'Bloom');
        else {
          tab.replacing = true;
          await tab.updating.compareAnew();
          expect(tab.updating.isCurrent).toBe(true);
        }
        await tab.send([], { replace: true });
        expect(texts('Bloom')[0]).toContain('It grows.');
        expect(stepsText()).toBe(EDIT);
        expect(tab.outcome?.kept).toEqual([
          { name: String(stepsJournal()!.name) },
        ]);
      },
    );

    it('the Spell Lists journal keeps its edits when the class could not be compared', async () => {
      const app = await appOf();
      const { page, tab, go } = app;
      go('class', 'Chandler');
      await tab.send();
      renamePage();
      edit('Glow');
      await page.checkWorld(client);
      // Nor does the card list them as lost: only the entry's own documents are.
      expect(
        [...page.ownDocsOf(tab.row!)].map((key) => key.split('|')[0]),
      ).toEqual(['class', 'class', 'class']);
      await unableToCompare(app, 'Chandler');
      await tab.send([], { replace: true });
      expect(texts('Glow')[0]).toContain('You glow more.');
      expect(pages()).toEqual(['Tricks of the trade']);
      expect(tab.outcome?.kept?.map((k) => k.name)).toEqual([
        String(journal().name),
      ]);
    });

    it('both journals are left and named when they have no copy', async () => {
      const app = await appOf();
      const { page, tab, go } = app;
      withNotes(app);
      go('class', 'Chandler');
      await tab.send();
      forget();
      renamePage();
      editSteps();
      edit('Glow');
      await page.checkWorld(client);
      await unableToCompare(app, 'Chandler');
      await tab.send([], { replace: true });
      expect(texts('Glow')[0]).toContain('You glow more.');
      expect([pages(), stepsText()]).toEqual([['Tricks of the trade'], EDIT]);
      expect(tab.outcome?.left?.map((l) => l.name).sort()).toEqual([
        String(stepsJournal()!.name),
        String(journal().name),
      ]);
      for (const { why } of tab.outcome!.left!)
        expect(why).toContain('from the Send to Foundry page');
      expect(disk.log.worlds[WORLD.key].rows[idOf('Chandler')]).toBeDefined();
    });

    it('covers those the question did not name either, once it could not be compared', async () => {
      const app = await appOf();
      const { page, tab, go } = app;
      go('class', 'Chandler');
      await tab.send();
      forget();
      edit('Glow');
      await page.checkWorld(client);
      disk.locked.add(`${WORLD.key} ${idOf('Chandler')}`);
      // Another window sent it: this one asks.
      const other = await appOf();
      vi.spyOn(other.tab, 'stand', 'get').mockReturnValue('new');
      other.go('class', 'Chandler');
      await other.tab.send();
      expect(other.tab.replacing).toBe(true);
      inFile('classFeature', 'Wick').entries = ['You glow a bit.'];
      await other.tab.send([], { replace: true });
      expect(texts('Glow')[0]).toContain('You glow more.');
      expect(texts('Wick')[0]).toContain('a bit');
      expect(failedOf(other.tab.outcome!)).toEqual([]);
      expect(disk.log.worlds[WORLD.key].rows[idOf('Chandler')]).toBeDefined();
    });
  });

  it("asks nothing about a journal alone: a new entry goes, and the journal's edits stay", async () => {
    await send(['Bloom'], steps('one'));
    forget();
    editSteps();
    const app = await appOf();
    withNotes(app);
    app.go('spell', 'Spark');
    await app.tab.send();
    expect([app.tab.replacing, w.named('Spark').length]).toEqual([false, 1]);
    expect(stepsText()).toBe(EDIT);
    expect(app.tab.outcome?.left).toEqual([
      {
        name: String(stepsJournal()!.name),
        why: expect.stringContaining('from the Send to Foundry page'),
      },
    ]);
    // Which it does.
    const { asks } = await send(['Spark'], steps('one'));
    expect(asks?.documents).toEqual([{ name: String(stepsJournal()!.name) }]);
  });

  it("with an older module, only the entry's own documents are replaced", async () => {
    open.clients = [
      {
        ...client,
        features: client.features!.filter(
          (f) => f !== BRIDGE_FEATURES.packRead,
        ),
      },
    ];
    await send(['Chandler'], steps('one'));
    renamePage();
    editSteps();
    const app = await appOf();
    withNotes(app);
    app.go('feat', 'Waxy');
    await app.tab.send();
    expect([app.tab.replacing, w.named('Waxy').length]).toEqual([false, 1]);
    expect([pages(), stepsText()]).toEqual([['Tricks of the trade'], EDIT]);
    expect(app.tab.outcome?.left?.map((l) => l.name).sort()).toEqual([
      String(stepsJournal()!.name),
      String(journal().name),
    ]);
  });
});

describe('a send of the ticked entries', () => {
  it("keeps an edit made in Foundry and brings the file's change", async () => {
    await send(['Bloom', 'Spark']);
    edit('Bloom');
    reachTo('Bloom', 60);
    reachTo('Spark', 90);
    const out = await send(['Bloom', 'Spark']);
    expect([texts('Bloom'), reach('Bloom'), reach('Spark')]).toEqual([
      [EDIT],
      '60',
      '90',
    ]);
    expect([out.asks, out.both, out.left]).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    // It stays the GM's: the next send of the same file leaves it too.
    await send(['Bloom', 'Spark']);
    expect(texts('Bloom')).toEqual([EDIT]);
  });

  it("changed in both keeps Foundry's and is listed with its entry", async () => {
    await send(['Bloom', 'Spark']);
    edit('Bloom');
    inFile('spell', 'Bloom').entries = ['It grows fast.'];
    inFile('spell', 'Spark').entries = ['It is very hot.'];
    const out = await send(['Bloom', 'Spark']);
    expect(texts('Bloom')).toEqual([EDIT]);
    expect(texts('Spark')[0]).toContain('very hot');
    expect(out.both).toEqual([{ row: idOf('Bloom'), name: 'Bloom' }]);
  });

  describe('without a copy', () => {
    beforeEach(async () => {
      await send(['Bloom', 'Waxy', 'Chandler']);
      forget();
      edit('Bloom');
      edit('Waxy');
    });

    it('writes nothing and names what it would write over; what is the same as the file is no question', async () => {
      w.log.length = 0;
      const before = contents();
      reachTo('Spark', 90);
      const out = await send(['Bloom', 'Waxy', 'Spark', 'Chandler']);
      expect(out.asks).toMatchObject({
        why: 'no-copy',
        documents: [
          { name: 'Bloom', row: idOf('Bloom') },
          { name: 'Waxy', row: idOf('Waxy') },
        ],
      });
      expect(out.packs).toEqual([]);
      expect([w.log, contents()]).toEqual([[], before]);
      expect(disk.log.worlds).toEqual({});
    });

    it('Leave them writes none of them, and sends the rest', async () => {
      const [bloom, waxy] = [w.named('Bloom')[0], w.named('Waxy')[0]];
      await answered(['Bloom', 'Waxy', 'Spark', 'Chandler'], 'leave');
      expect([w.named('Bloom'), w.named('Waxy')]).toEqual([[bloom], [waxy]]);
      expect(w.named('Spark')).toHaveLength(1);
      // Asked about again the next time: nothing says yet whose their differences are.
      expect(
        (await send(['Bloom', 'Spark'])).asks?.documents.map((d) => d.name),
      ).toEqual(['Bloom']);
    });

    it("Replace these writes the file's version of them, and keeps the edits that can be told", async () => {
      await send(['Spark']);
      edit('Spark');
      await answered(['Bloom', 'Waxy', 'Spark'], 'replace');
      expect([texts('Bloom')[0], texts('Waxy')[0]]).toEqual([
        expect.stringContaining('It grows.'),
        expect.stringContaining('You are waxy.'),
      ]);
      expect(texts('Spark')).toEqual([EDIT]);
    });

    it.each(['replace', 'leave'] as const)(
      '%s is for what the question named: what is edited meanwhile is asked about, and nothing is written before',
      async (withoutCopy) => {
        // As the file has it, so the first question leaves it out.
        await send(['Waxy'], { existing: 'replace' });
        forget();
        const { asks } = await send(['Bloom', 'Waxy']);
        expect(asks?.documents.map((d) => d.name)).toEqual(['Bloom']);
        edit('Waxy');
        const before = contents();
        const again = await send(['Bloom', 'Waxy'], {
          withoutCopy,
          asked: asks!.stamps,
        });
        expect(again.asks).toMatchObject({
          again: true,
          documents: [{ name: 'Bloom' }, { name: 'Waxy' }],
        });
        expect(contents()).toBe(before);
        const out = await send(['Bloom', 'Waxy'], {
          withoutCopy,
          asked: again.asks!.stamps,
        });
        expect(out.asks).toBeUndefined();
        expect(texts('Waxy')[0] === EDIT).toBe(withoutCopy === 'leave');
      },
    );

    it('Replace these asks again about one that was edited once more', async () => {
      const { asks } = await send(['Bloom']);
      edit('Bloom', '<p>Another thought.</p>');
      const out = await send(['Bloom'], {
        withoutCopy: 'replace',
        asked: asks!.stamps,
      });
      expect(out.asks?.documents.map((d) => d.name)).toEqual(['Bloom']);
      expect(texts('Bloom')).toEqual(['<p>Another thought.</p>']);
    });
  });

  describe('two feats that hand out one item, edited there and without a copy', () => {
    const feats = ['Wick Eater', 'Wax Eater'];
    beforeEach(async () => {
      w.file.brew.feat = feats.map((name) => ({
        name,
        source: S,
        entries: ['You eat.'],
      }));
      w.file.brew.foundryFeat = feats.map((name) => ({
        name,
        source: S,
        subEntities: {
          item: [
            {
              name: 'Tallow',
              source: S,
              type: 'G',
              rarity: 'none',
              entries: ['It is soft.'],
            },
          ],
        },
      }));
      await send(['Wick Eater']);
      forget();
      edit('Tallow');
    });

    it("Leave them sends the one that isn't there yet, without the item, and names that", async () => {
      const wick = w.named('Wick Eater')[0];
      expect((await send(feats)).asks?.documents).toEqual([
        { name: 'Tallow', row: idOf('Wick Eater'), entry: 'Wick Eater' },
      ]);
      const out = await answered(feats, 'leave');
      expect(w.named('Wax Eater')).toHaveLength(1);
      expect([w.named('Wick Eater')[0], texts('Tallow')]).toEqual([
        wick,
        [EDIT],
      ]);
      expect(out.left?.map((l) => l.name)).toEqual(['Tallow']);
      // It's logged, as it went.
      expect(Object.keys(disk.log.worlds[WORLD.key].rows)).toEqual([
        idOf('Wax Eater'),
      ]);
    });

    it("Leave them brings the file's change to the other, when its own documents can be told", async () => {
      await answered(feats, 'leave');
      (w.file.brew.feat as Obj[])[1].entries = ['You eat a lot.'];
      const out = await answered(feats, 'leave');
      expect(texts('Wax Eater')[0]).toContain('a lot');
      expect([texts('Tallow'), out.left?.map((l) => l.name)]).toEqual([
        [EDIT],
        ['Tallow'],
      ]);
    });

    it("names a conflict in an entry's own documents beside the item it goes without", async () => {
      await answered(feats, 'leave');
      (w.file.brew.feat as Obj[])[1].entries = ['You eat a lot.'];
      edit('Wax Eater');
      const out = await answered(feats, 'leave');
      expect([texts('Wax Eater'), texts('Tallow')]).toEqual([[EDIT], [EDIT]]);
      expect(out.both).toEqual([{ row: idOf('Wax Eater'), name: 'Wax Eater' }]);
      expect(out.left?.map((l) => l.name)).toEqual(['Tallow']);
    });

    it('Replace for one of them leaves the item both have, names it and logs the entry', async () => {
      edit('Wick Eater');
      const out = await send(['Wick Eater'], {
        one: true,
        existing: 'replace',
      });
      expect(texts('Wick Eater')[0]).toContain('You eat.');
      expect(texts('Tallow')).toEqual([EDIT]);
      expect(out.left?.map((l) => l.name)).toEqual(['Tallow']);
      expect(Object.keys(disk.log.worlds[WORLD.key].rows)).toEqual([
        idOf('Wick Eater'),
      ]);
    });

    it('Replace for one of them keeps the edits in the item both have, and brings its change', async () => {
      await send(feats, { existing: 'replace' });
      w.edit('Tallow', (d) => void ((d.system as Obj).quantity = 7));
      for (const feat of w.file.brew.foundryFeat as Obj[])
        ((feat.subEntities as Obj).item as Obj[])[0].entries = ['It is hard.'];
      const out = await send(['Wick Eater'], {
        one: true,
        existing: 'replace',
      });
      expect(texts('Tallow')[0]).toContain('It is hard.');
      expect((w.named('Tallow')[0].system as Obj).quantity).toBe(7);
      expect([out.left, out.kept?.map((k) => k.name)]).toEqual([
        undefined,
        ['Tallow'],
      ]);
    });
  });

  describe('Replace for one entry, without what a GM deleted that only goes along with it', () => {
    const replace = (name: string) =>
      send([name], { one: true, existing: 'replace' });
    /** With no class there's no journal, which would go along too. */
    const shareTallow = (...feats: string[]) => {
      w.file.brew.class = [];
      w.file.brew.classFeature = [];
      w.file.brew.feat = feats.map((name) => ({
        name,
        source: S,
        entries: ['You eat.'],
      }));
      w.file.brew.foundryFeat = feats.map((name) => ({
        name,
        source: S,
        subEntities: { item: [{ name: 'Tallow', source: S, type: 'G' }] },
      }));
    };

    it('the Spell Lists journal stays deleted and is named, as with a plain Send', async () => {
      await send(['Chandler', 'Spark', 'Bloom']);
      w.remove(String(journal().name));
      const plain = await send(['Chandler'], { one: true });
      expect(journal()).toBeUndefined();
      edit('Wick');
      const out = await replace('Chandler');
      expect(journal()).toBeUndefined();
      expect(texts('Wick')[0]).toContain('You glow.');
      expect(out.kept?.map((k) => k.name)).toEqual(['Spell Lists']);
      expect(plain.kept).toEqual(out.kept);
    });

    it('also when its whole compendium was deleted', async () => {
      await send(['Chandler', 'Spark', 'Bloom']);
      w.remove(String(journal().name));
      w.kinds.delete('world.spellList');
      const out = await replace('Chandler');
      expect(journal()).toBeUndefined();
      expect(out.kept?.map((k) => k.name)).toEqual(['Spell Lists']);
    });

    it('so does an item another entry has too', async () => {
      shareTallow('Wick Eater', 'Wax Eater');
      await send(['Wick Eater', 'Wax Eater']);
      w.remove('Tallow');
      const out = await replace('Wick Eater');
      expect(w.named('Tallow')).toEqual([]);
      expect(out.kept).toEqual([{ row: idOf('Wick Eater'), name: 'Tallow' }]);
      // Also when only the log says it went.
      disk.copies = {};
      await replace('Wax Eater');
      expect(w.named('Tallow')).toEqual([]);
    });

    it('it comes with the entry when that is new there, or was deleted whole', async () => {
      shareTallow('Wick Eater', 'Wax Eater');
      await replace('Wick Eater');
      expect(w.named('Tallow')).toHaveLength(1);
      w.remove('Tallow');
      w.remove('Wick Eater');
      const out = await replace('Wick Eater');
      expect(w.named('Tallow')).toHaveLength(1);
      expect([out.kept, out.left]).toEqual([undefined, undefined]);
    });
  });

  describe('the Manual Steps journal', () => {
    it('is written by a send that merges', async () => {
      await send(['Bloom'], steps('one'));
      const out = await send(['Bloom'], steps('two'));
      expect(out.warnings).toEqual([]);
      expect(stepsText()).toContain('two');
      expect(out.manualSteps).toBeDefined();
    });

    it("keeps a GM's edits when only new entries go, and names it", async () => {
      await send(['Bloom'], steps('one'));
      editSteps();
      const out = await send(['Spark'], steps('one'));
      expect(stepsText()).toBe(EDIT);
      expect(w.named('Spark')).toHaveLength(1);
      expect([out.asks, out.both, out.kept?.map((k) => k.name)]).toEqual([
        undefined,
        undefined,
        [String(stepsJournal()!.name)],
      ]);
    });

    it("keeps Foundry's when both changed, and names it", async () => {
      await send(['Bloom'], steps('one'));
      editSteps();
      const out = await send(['Bloom'], steps('two'));
      expect(stepsText()).toBe(EDIT);
      expect(out.both).toEqual([{ name: String(stepsJournal()!.name) }]);
    });

    it('is part of the question when it differs and has no copy', async () => {
      await send(['Bloom'], steps('one'));
      forget();
      editSteps();
      const name = String(stepsJournal()!.name);
      const before = contents();
      const out = await send(['Spark'], steps('one'));
      expect(out.asks?.documents).toEqual([{ name }]);
      expect(contents()).toBe(before);
      const left = await answered(['Spark'], 'leave', steps('one'));
      expect([stepsText(), w.named('Spark').length]).toEqual([EDIT, 1]);
      expect(left.asks).toBeUndefined();
      await answered(['Spark'], 'replace', steps('one'));
      expect(stepsText()).toContain('one');
    });

    it('deleted there, it stays away until it has something new to say', async () => {
      await send(['Bloom'], steps('one'));
      w.remove(String(stepsJournal()!.name));
      await send(['Bloom'], steps('one'));
      expect(stepsJournal()).toBeUndefined();
      await send(['Bloom'], steps('two'));
      expect(stepsText()).toContain('two');
    });

    it('one that a send lost comes back with its edits', async () => {
      await send(['Bloom'], steps('one'));
      w.edit(
        String(stepsJournal()!.name),
        (d) => void ((d.pages as Obj[])[0].name = 'To do'),
      );
      await closing(
        () => send(['Bloom'], steps('two')),
        (pack) => pack.endsWith('manual-steps'),
      );
      expect(stepsJournal()).toBeUndefined();
      await send(['Bloom'], steps('two'));
      expect((stepsJournal()!.pages as Obj[])[0].name).toBe('To do');
      expect(stepsText()).toContain('two');
    });
  });

  describe('a send that stopped between the delete and the create', () => {
    const undone = async (name: string) => {
      const target = {
        file: 'f',
        clientId: 'c',
        world: WORLD,
        row: idOf(name),
      };
      expect(await undoUpdate(target, {}, w.io)).toBe('done');
    };

    it("isn't the creator's removal: it's named as lost, and the entry's Undo has it with its edits", async () => {
      await send(['Chandler']);
      edit('Glow');
      inFile('class', 'Chandler').hd = { number: 1, faces: 10 };
      inFile('classFeature', 'Glow').page = 12;
      await closing(() => send(['Chandler']));
      const missing = ['Chandler', 'Glow'];
      expect(missing.flatMap(w.named)).toEqual([]);
      const out = await send(['Chandler']);
      for (const name of missing)
        expect(out.left).toContainEqual({
          row: idOf('Chandler'),
          name,
          why: expect.stringContaining('A send that stopped partway'),
        });
      expect(JSON.stringify(out.left)).not.toContain('removed in Foundry');
      await undone('Chandler');
      expect(texts('Glow')).toEqual([EDIT]);
      expect(w.named('Chandler')).toHaveLength(1);
    });

    it('says so again when only a feature is lost, however often it is sent', async () => {
      await send(['Chandler']);
      inFile('classFeature', 'Wick').entries = ['You glow a bit.'];
      await closing(() => send(['Chandler']));
      expect(w.named('Wick')).toEqual([]);
      for (let i = 0; i < 2; i++)
        expect(
          (await send(['Chandler'])).left?.map((l) => [l.name, l.why]),
        ).toEqual([['Wick', expect.stringContaining('stopped partway')]]);
    });

    it("the same for one Foundry refused and couldn't put back", async () => {
      await send(['Bloom']);
      edit('Bloom');
      reachTo('Bloom', 60);
      w.refuse.add('Bloom');
      w.lost.add('Bloom');
      await send(['Bloom']);
      expect(w.named('Bloom')).toEqual([]);
      w.refuse.clear();
      w.lost.clear();
      const out = await send(['Bloom']);
      expect(out.left?.[0].why).toContain('stopped partway');
      await undone('Bloom');
      expect(texts('Bloom')).toEqual([EDIT]);
    });

    it('the same for Replace everything and Replace these', async () => {
      for (const how of ['everything', 'these']) {
        await send(['Bloom'], { existing: 'replace' });
        if (how === 'these') forget();
        edit('Bloom');
        await closing(() =>
          how === 'these'
            ? answered(['Bloom'], 'replace')
            : send(['Bloom'], { existing: 'replace' }),
        );
        expect(w.named('Bloom')).toEqual([]);
        expect((await send(['Bloom'])).left?.map((l) => l.name)).toEqual([
          'Bloom',
        ]);
        await undone('Bloom');
        expect(texts('Bloom')).toEqual([EDIT]);
      }
    });

    it("one that goes along with many entries comes back with any one's Undo", async () => {
      w.file.brew.foundryFeat = ['Waxy', 'Wick Eater'].map((name) => ({
        name,
        source: S,
        subEntities: { item: [{ name: 'Tallow', source: S, type: 'G' }] },
      }));
      (w.file.brew.feat as Obj[]).push({ name: 'Wick Eater', source: S });
      await send(['Waxy', 'Wick Eater']);
      for (const name of ['Tallow', 'Spell Lists']) {
        const id = w.named(name)[0]._id;
        w.refuse.add(name);
        w.lost.add(name);
        await send(['Waxy'], { existing: 'replace' });
        w.refuse.clear();
        w.lost.clear();
        expect(w.named(name)).toEqual([]);
        await undone('Wick Eater');
        expect(w.named(name).map((d) => d._id)).toEqual([id]);
      }
    });

    it('writes nothing over a document it cannot keep first', async () => {
      await send(['Bloom', 'Spark']);
      reachTo('Bloom', 60);
      (w.file.brew.spell as Obj[]).push(spell('Drip', 'It drips.'));
      disk.noUndo = true;
      const out = await send(['Bloom', 'Drip', 'Waxy']);
      expect([reach('Bloom'), w.named('Waxy').length]).toEqual(['30', 1]);
      // Nor what's new beside it; what goes to another compendium does.
      expect(failedOf(out)).toEqual(['Bloom', 'Drip']);
      expect(w.named('Drip')).toEqual([]);
      const all = await send(['Bloom'], { existing: 'replace' });
      expect([reach('Bloom'), failedOf(all)]).toEqual(['30', ['Bloom']]);
    });

    it("keeps an undo that's there: it's the next press", async () => {
      await send(['Bloom']);
      edit('Bloom');
      reachTo('Bloom', 60);
      const target = {
        file: 'f',
        clientId: 'c',
        world: WORLD,
        row: idOf('Bloom'),
      };
      await updateEntry(await compareEntry(target, w.io), {}, w.io);
      reachTo('Bloom', 90);
      await closing(() => send(['Bloom']));
      await undone('Bloom');
      expect([reach('Bloom'), texts('Bloom')]).toEqual(['60', [EDIT]]);
      await undone('Bloom');
      expect([reach('Bloom'), texts('Bloom')]).toEqual(['30', [EDIT]]);
    });

    it("two sends that each lost something leave the update's own undo", async () => {
      await send(['Chandler']);
      const wick = inFile('classFeature', 'Wick');
      const target = {
        file: 'f',
        clientId: 'c',
        world: WORLD,
        row: idOf('Chandler'),
      };
      wick.entries = ['You glow a bit.'];
      const picks = Object.fromEntries(
        (await compareEntry(target, w.io)).differences.map((d) => [
          d.id,
          'file' as const,
        ]),
      );
      await updateEntry(await compareEntry(target, w.io), picks, w.io);
      expect(texts('Wick')[0]).toContain('a bit');
      const losing = async (name: string) => {
        inFile('classFeature', name).entries = [`${name} is lost.`];
        w.refuse.add(name);
        w.lost.add(name);
        await send(['Chandler']);
        w.refuse.clear();
        w.lost.clear();
        expect(w.named(name)).toEqual([]);
      };
      await losing('Wick');
      await losing('Glow');
      await undone('Chandler');
      expect(texts('Wick')[0]).toContain('a bit');
      expect(texts('Glow')[0]).toContain('You glow more.');
      await undone('Chandler');
      expect(texts('Wick')[0]).toContain('You glow.');
    });

    it('one a GM removes once it is back is a removal again', async () => {
      await send(['Chandler']);
      inFile('classFeature', 'Wick').entries = ['You glow a bit.'];
      await closing(() => send(['Chandler']));
      await undone('Chandler');
      await send(['Chandler']);
      w.remove('Wick');
      const out = await send(['Chandler']);
      expect([w.named('Wick'), out.left]).toEqual([[], undefined]);
    });
  });

  it('a yes to replacing is for what was there then: what changed since is left alone and named', async () => {
    await send(['Bloom', 'Spark']);
    edit('Bloom');
    const { stamps } = await countOf(['Bloom', 'Spark']);
    const newer = '<p>Another thought.</p>';
    edit('Bloom', newer);
    reachTo('Spark', 90);
    const out = await send(['Bloom', 'Spark'], {
      existing: 'replace',
      asked: stamps,
    });
    expect([texts('Bloom'), reach('Spark')]).toEqual([[newer], '90']);
    expect(failedOf(out)).toEqual(['Bloom']);
  });

  it('Replace everything leaves alone what is edited while it runs, and names it', async () => {
    await send(['Bloom']);
    edit('Bloom');
    const { stamps } = await countOf(['Bloom']);
    const newer = '<p>Another thought.</p>';
    w.hooks.before = (action) => {
      if (action !== 'open') return;
      w.hooks.before = () => undefined;
      edit('Bloom', newer);
    };
    const out = await send(['Bloom'], {
      existing: 'replace',
      asked: stamps,
    });
    expect([texts('Bloom'), failedOf(out)]).toEqual([[newer], ['Bloom']]);
  });

  it("a document that can't be read stops only itself", async () => {
    const more = Array.from({ length: 60 }, (_, i) =>
      spell(`Drip ${i}`, 'It drips.'),
    );
    (w.file.brew.spell as Obj[]).push(...more);
    await send('all');
    edit('Bloom');
    reachTo('Drip 3', 60);
    const bad = String(w.named('Drip 40')[0]._id);
    const { readPack } = w.io;
    w.io.readPack = async (c, pack, ids, documents) => {
      if (ids.includes(bad)) throw new Error('It took too long.');
      return readPack!(c, pack, ids, documents);
    };
    const out = await send('all');
    expect([reach('Drip 3'), texts('Bloom')]).toEqual(['60', [EDIT]]);
    expect(out.left?.map((l) => l.name)).toEqual(['Drip 40']);
  });

  /** Foundry can't open this one now. */
  const unreadable = (id: string) => {
    const { readPack } = w.io;
    w.io.readPack = async (c, pack, ids, documents) => {
      if (ids.includes(id)) throw new Error('It took too long.');
      return readPack!(c, pack, ids, documents);
    };
    return () => void (w.io.readPack = readPack);
  };

  it("Replace everything leaves one that can't be read, names it with the reason, and brings the rest", async () => {
    const more = Array.from({ length: 30 }, (_, i) =>
      spell(`Drip ${i}`, 'It drips.'),
    );
    (w.file.brew.spell as Obj[]).push(...more);
    await send('all');
    for (const d of more) reachTo(String(d.name), 60);
    edit('Drip 20');
    const readable = unreadable(String(w.named('Drip 20')[0]._id));
    const { stamps, untold } = await editsLost(
      { file: 'f', clientId: 'c', world: WORLD, rows: 'all' },
      {},
      w.io,
    );
    expect(untold).toEqual(['Drip 20']);
    const why = (out: ExportOutcome) =>
      out.packs.flatMap((p) => p.failed).map((f) => [f.name, f.error]);
    const yes = { existing: 'replace', asked: stamps } as const;
    expect(why(await send('all', yes))).toEqual([
      ['Drip 20', expect.stringContaining('It took too long.')],
    ]);
    expect(more.filter((d) => reach(String(d.name)) !== '60')).toEqual([
      more[20],
    ]);
    // Read again, it still isn't what was asked about.
    readable();
    expect(
      why(await send(['Drip 20'], yes)).map(([name, error]) => [
        name,
        error.includes('while this ran'),
      ]),
    ).toEqual([['Drip 20', false]]);
    expect(texts('Drip 20')).toEqual([EDIT]);
  });

  it("the count goes on when the Manual Steps journal can't be read, and names it", async () => {
    await send(['Bloom'], steps('one'));
    edit('Bloom');
    unreadable(String(stepsJournal()!._id));
    const lost = await editsLost(
      {
        file: 'f',
        clientId: 'c',
        world: WORLD,
        rows: new Set([idOf('Bloom')]),
        ...steps('one'),
      },
      {},
      w.io,
    );
    expect(lost).toMatchObject({
      edits: 1,
      untold: [String(stepsJournal()!.name)],
    });
  });

  it('makes the folders though the whole first batch is left alone', async () => {
    // As many as one batch takes.
    const names = Array.from({ length: 25 }, (_, i) => `Drip ${i}`);
    w.file.brew.spell = names.map((name) => spell(name, 'It drips.'));
    await send(names);
    const { stamps } = await countOf(names);
    for (const name of names) edit(name);
    (w.file.brew.spell as Obj[]).push({
      ...spell('Zephyr', 'It blows.'),
      level: 5,
    });
    const out = await send([...names, 'Zephyr'], {
      existing: 'replace',
      asked: stamps,
    });
    expect(failedOf(out)).toEqual(names);
    const level = String(w.named('Zephyr')[0].folder);
    expect(w.folders.has(`world.spell/${level}`)).toBe(true);
  });

  it('Empty first empties nothing once something changed after the count, and asks for another', async () => {
    await send('all');
    const target = {
      file: 'f',
      clientId: 'c',
      world: WORLD,
      rows: 'all' as const,
      emptied: true,
    };
    const { stamps: asked } = await editsLost(target, {}, w.io);
    edit('Bloom');
    const before = contents();
    const out = await send('all', { clear: true, asked });
    expect([contents(), out.packs, out.asks?.why]).toEqual([
      before,
      [],
      'changed',
    ]);
    const again = await editsLost(target, {}, w.io);
    await send('all', { clear: true, asked: again.stamps });
    expect(texts('Bloom')[0]).toContain('It grows.');
  });

  it('a Spell Lists journal changed in both is named itself', async () => {
    await send(['Chandler', 'Waxy']);
    w.edit(
      String(journal().name),
      (d) => void ((d.pages as Obj[])[0].name = 'Tricks of the trade'),
    );
    const renamed = JSON.stringify(w.file.brew).replaceAll(
      '"name":"Chandler"',
      '"name":"Chandlers"',
    );
    w.file.brew = JSON.parse(renamed) as Obj;
    const out = await send(['Waxy']);
    expect(pages()).toEqual(['Tricks of the trade']);
    expect(out.both?.map((b) => b.name)).toEqual([journal().name]);
  });

  it("Replace everything writes the file's version, also of what was deleted in Foundry", async () => {
    await send(['Bloom', 'Chandler']);
    edit('Bloom');
    w.remove('Glow');
    const out = await send(['Bloom', 'Chandler'], { existing: 'replace' });
    expect(texts('Bloom')[0]).toContain('It grows.');
    expect(w.named('Glow')).toHaveLength(1);
    expect(out.both).toBeUndefined();
  });

  it("an entry that isn't there yet is sent whole, beside one that is", async () => {
    await send(['Bloom']);
    edit('Bloom');
    const out = await send(['Bloom', 'Soot Deck']);
    expect([inPack('world.deck').length, inPack('world.card').length]).toEqual([
      1, 1,
    ]);
    expect(texts('Bloom')).toEqual([EDIT]);
    expect(Object.keys(disk.log.worlds[WORLD.key].rows).sort()).toEqual(
      [idOf('Bloom'), idOf('Soot Deck')].sort(),
    );
    expect(out.packs.flatMap((p) => p.failed)).toEqual([]);
  });

  it('what was removed in Foundry stays removed, until nothing of the entry is left', async () => {
    await send(['Chandler', 'Bloom']);
    w.remove('Glow');
    w.remove('Bloom');
    inFile('classFeature', 'Wick').entries = ['You glow a bit.'];
    await send(['Chandler', 'Bloom']);
    expect([w.named('Glow'), w.named('Bloom').length]).toEqual([[], 1]);
    expect(texts('Wick')[0]).toContain('a bit');
  });

  it("a deck whose cards were deleted there isn't gone: the edits in its own text stay", async () => {
    await send(['Soot Deck']);
    const [key, deck] = [...w.docs].find(([k]) => k.startsWith('world.deck/'))!;
    w.docs.set(key, { ...deck, description: EDIT });
    for (const k of w.docs.keys())
      if (k.startsWith('world.card/')) w.docs.delete(k);
    await send(['Soot Deck']);
    expect(inPack('world.deck').map((d) => d.description)).toEqual([EDIT]);
    expect(inPack('world.card')).toEqual([]);
  });

  it("the whole book keeps every entry's edits, and brings what is new", async () => {
    await send('all');
    edit('Bloom');
    edit('Glow');
    (w.file.brew.spell as Obj[]).push(spell('Drip', 'It drips.'));
    reachTo('Bloom', 60);
    await send('all');
    expect([
      texts('Bloom'),
      texts('Glow'),
      reach('Bloom'),
      w.named('Drip').length,
    ]).toEqual([[EDIT], [EDIT], '60', 1]);
  });

  it("one that can't be compared is left alone and named, and the others go", async () => {
    const unread = () => ({
      ...w.io,
      readPack: (async (c, pack, ids, documents = []) => {
        const got = await w.io.readPack!(c, pack, ids, documents);
        return {
          ...got,
          forms: got.forms.map((f, i) =>
            documents[i].name === 'Bloom' ? null : f,
          ),
        };
      }) as ExportIo['readPack'],
    });
    await send(['Bloom', 'Spark']);
    edit('Bloom');
    reachTo('Bloom', 60);
    reachTo('Spark', 90);
    const out = await sendTicked(
      {
        file: 'f',
        clientId: 'c',
        clear: false,
        world: WORLD,
        ticked: new Set([idOf('Bloom'), idOf('Spark')]),
      },
      unread(),
    );
    expect([texts('Bloom'), reach('Bloom'), reach('Spark')]).toEqual([
      [EDIT],
      '30',
      '90',
    ]);
    expect(out.left).toEqual([
      {
        row: idOf('Bloom'),
        name: 'Bloom',
        why: expect.stringContaining("Foundry can't read"),
      },
    ]);
  });

  it('one Foundry lists and cannot open is left alone and named', async () => {
    await send(['Bloom', 'Spark']);
    const id = w.named('Bloom')[0]._id;
    const read = w.io.readPack!;
    w.io.readPack = async (...ask) => {
      const got = await read(...ask);
      return { ...got, stored: got.stored.filter((d) => d._id !== id) };
    };
    w.log.length = 0;
    const out = await send(['Bloom', 'Spark']);
    expect(w.log.flatMap((l) => l.documents)).not.toContain('Bloom');
    expect(out.left?.map((l) => l.name)).toEqual(['Bloom']);
  });

  it('an edit made after the comparison is left alone and named', async () => {
    await send(['Bloom', 'Spark']);
    reachTo('Bloom', 60);
    reachTo('Spark', 90);
    w.hooks.before = (action) => {
      if (action !== 'open') return;
      w.hooks.before = () => undefined;
      edit('Bloom');
    };
    const out = await send(['Bloom', 'Spark']);
    expect([texts('Bloom'), reach('Bloom'), reach('Spark')]).toEqual([
      [EDIT],
      '30',
      '90',
    ]);
    expect(out.packs.flatMap((p) => p.failed).map((f) => f.name)).toEqual([
      'Bloom',
    ]);
  });

  describe('a document an update lost', () => {
    beforeEach(async () => {
      await send(['Bloom', 'Spark']);
      edit('Bloom');
      reachTo('Bloom', 60);
      const c = await compareEntry(
        { file: 'f', clientId: 'c', world: WORLD, row: idOf('Bloom') },
        w.io,
      );
      w.hooks.deleted = () => void (w.state.closed = true);
      await expect(updateEntry(c, {}, w.io)).rejects.toThrow();
      w.hooks.deleted = () => undefined;
      w.state.closed = false;
      expect(w.named('Bloom')).toEqual([]);
    });

    it("isn't the creator's removal: it's left as it is, and named with the entry whose Undo has it", async () => {
      reachTo('Spark', 90);
      const out = await send(['Bloom', 'Spark']);
      expect([w.named('Bloom'), reach('Spark')]).toEqual([[], '90']);
      expect(out.left).toEqual([
        {
          row: idOf('Bloom'),
          name: 'Bloom',
          why: expect.stringContaining('Undo'),
        },
      ]);
    });

    it("is left and named with the file when what the update kept can't be read", async () => {
      disk.locked.add(`${WORLD.key} ${idOf('Bloom')}`);
      const out = await send(['Bloom']);
      expect(w.named('Bloom')).toEqual([]);
      expect(out.left?.[0].why).toContain(`${WORLD.key} ${idOf('Bloom')}.json`);
    });

    it('is written by Replace everything', async () => {
      await send(['Bloom'], { existing: 'replace' });
      expect(reach('Bloom')).toBe('60');
    });
  });

  it("goes only on a yes when the module can't say what was edited there", async () => {
    await send(['Bloom']);
    edit('Bloom');
    const older: ExportIo = { ...w.io, readPack: undefined };
    const of = {
      file: 'f',
      clientId: 'c',
      clear: false,
      world: WORLD,
      ticked: new Set([idOf('Bloom'), idOf('Spark')]),
    };
    const out = await sendTicked(of, older);
    expect(out.asks).toMatchObject({
      why: 'old-module',
      documents: [{ name: 'Bloom' }],
    });
    expect([texts('Bloom'), w.named('Spark')]).toEqual([[EDIT], []]);
    await sendTicked({ ...of, existing: 'replace' }, older);
    expect(texts('Bloom')[0]).toContain('It grows.');
  });

  it("writes nothing when what the world has can't be read", async () => {
    await send(['Bloom']);
    edit('Bloom');
    catalog.packs.mockRejectedValueOnce(new Error('It took too long.'));
    await expect(send(['Bloom'])).rejects.toThrow('It took too long.');
    expect(texts('Bloom')).toEqual([EDIT]);
  });
});

describe('what an Undo can still put back, once a compendium was deleted', () => {
  const update = async (name: string) => {
    const target = {
      file: 'f',
      clientId: 'c',
      world: WORLD,
      row: idOf(name),
    };
    const c = await compareEntry(target, w.io);
    const picks = c.differences.map((d) => [d.id, 'file'] as const);
    return updateEntry(c, Object.fromEntries(picks), w.io);
  };
  /** The entry with a card open, compared; nothing else was read for it. */
  const cardOf = async (
    prop: string,
    name: string,
    card: 'send' | 'update',
  ) => {
    const page = newPage();
    const tab = new FoundryTab({ page, saveFirst: async () => '' });
    await page.checkWorld(client);
    await tab.read(1);
    tab.follow({ prop, entity: inFile(prop, name), dirty: false });
    tab.open = card;
    await tab.updating.compareOnce();
    await tab.updating.readUndo();
    return tab;
  };
  const shown = (tab: InstanceType<typeof FoundryTab>): string =>
    render(tab.open === 'send' ? SendCard : UpdateCard, {
      props: { tab, onopen: () => {} },
    })
      .body.replace(/<!--[\s\S]*?-->/g, '')
      .replace(/\s+/g, ' ');

  describe("an update lost the journal, a send the class with a GM's edit, and the journal's compendium is gone", () => {
    beforeEach(async () => {
      await send('all');
      inFile('classFeature', 'Wick').entries = ['You glow anew.'];
      (w.file.brew.spell as Obj[]).push(spell('Flare', 'It is hot.'));
      await closing(
        () => update('Chandler'),
        (pack) => pack === 'world.spellList',
      );
      edit('Wick');
      await closing(
        () => send(['Chandler'], { existing: 'replace' }),
        (pack) => pack === 'world.class',
      );
      expect(w.named('Wick')).toEqual([]);
      w.drop('world.spellList');
    });

    it('the Send card, opened first, points to Undo, and names the edit before Replace', async () => {
      const tab = await cardOf('class', 'Chandler', 'send');
      const body = shown(tab);
      expect(body).not.toMatch(/Undo can't/);
      expect(body).toContain('Update can put it back as it was.');
      expect(hasAction(body, 'go-to-update')).toBe(true);
      // Replace leaves the journal away, and would write over what Undo has.
      expect(body).toMatch(/doesn't bring back Spell Lists/);
      expect(body).not.toContain('Replacing it sends');
      tab.replacing = true;
      await vi.waitFor(() => expect(tab.updating.isCurrent).toBe(true));
      expect(shown(tab)).toMatch(/<li>\s*Wick: Description/);
      expect(shown(tab)).not.toContain('No changes made in Foundry were found');
    });

    it('and that Undo puts the edit back', async () => {
      const tab = await cardOf('class', 'Chandler', 'send');
      tab.open = 'update';
      const body = shown(tab);
      expect(body).toMatch(
        /A send took [^.]*Wick[^.]* out .* Undo puts them back/,
      );
      expect(body).toMatch(
        /Spell Lists[^.]* out .* Undo can't put it back while a compendium is missing in Foundry\. Replace everything/,
      );
      expect(actionTags(body, 'undo-update')).toHaveLength(1);
      await tab.undo();
      expect(tab.lastWritten).toMatchObject({ did: 'undo', error: '' });
      expect(texts('Wick')).toEqual([EDIT]);
    });
  });

  it("isn't what an update lost, when it also wrote to that compendium: Replace brings it", async () => {
    await send(['Soot Deck']);
    inFile('card', 'Ash').entries = ['You sneeze twice.'];
    inFile('deck', 'Soot Deck').entries = ['Draw two.'];
    // The deck went first.
    await closing(
      () => update('Soot Deck'),
      (pack) => pack === 'world.card',
    );
    w.drop('world.deck');
    const tab = await cardOf('deck', 'Soot Deck', 'update');
    const body = shown(tab);
    expect(body).not.toMatch(/Undo puts/);
    expect(hasAction(body, 'undo-update')).toBe(false);
    expect(body).toMatch(
      /Undo can't put it back while a compendium is missing in Foundry\. Replace with a new copy, on the Send card/,
    );
    expect(hasAction(body, 'go-to-send')).toBe(true);
    tab.open = 'send';
    expect(shown(tab)).toMatch(
      /Undo can't put it back while a compendium is missing in Foundry\. Replacing it sends/,
    );
    await tab.send([], { replace: true });
    const now = [inPack('world.deck'), inPack('world.card')];
    expect(now.map((docs) => docs.length)).toEqual([1, 1]);
  });
});

describe('what a Replace takes with it, on the card and by the count of the page', () => {
  const target = () => ({
    file: 'f',
    clientId: 'c',
    world: WORLD,
    row: idOf('Chandler'),
  });
  const update = async () => {
    const c = await compareEntry(target(), w.io);
    const picks = c.differences
      .filter((d) => d.under === 'file')
      .map((d) => [d.id, 'file'] as const);
    return updateEntry(c, Object.fromEntries(picks), w.io);
  };
  const reword = (text: string) =>
    void (inFile('classFeature', 'Wick').entries = [text]);
  /** The Send card at its question. */
  const asking = async () => {
    const tab = new FoundryTab({ page: newPage(), saveFirst: async () => '' });
    await tab.page!.checkWorld(client);
    await tab.read(1);
    tab.follow({
      prop: 'class',
      entity: inFile('class', 'Chandler'),
      dirty: false,
    });
    tab.open = 'send';
    await tab.updating.compareOnce();
    tab.replacing = true;
    await vi.waitFor(() =>
      expect(tab.updating.isCurrent || !!tab.updating.problem).toBe(true),
    );
    const { body } = render(SendCard, { props: { tab, onopen: () => {} } });
    const list = /<ul>.*?<\/ul>/s.exec(body)?.[0] ?? '';
    return {
      tab,
      body: body.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' '),
      listed: list.match(/<li>/g)?.length ?? 0,
    };
  };
  const replaceIt = async (tab: Awaited<ReturnType<typeof asking>>['tab']) => {
    await tab.send([], { replace: true });
    expect(tab.lastWritten?.error).toBe('');
    expect(texts('Wick')).not.toEqual([EDIT]);
  };
  const undo = () => undoUpdate(target(), { evenIfChanged: true }, w.io);
  /** After a Replace the app still has Wick's edit, until an update of something else. */
  const nextUpdate = async () => {
    const kept = () => JSON.stringify(disk.undo).includes(EDIT);
    const { tab } = await asking();
    await replaceIt(tab);
    expect(kept()).toBe(true);
    inFile('classFeature', 'Glow').entries = ['You glow anew.'];
    await update();
    expect(kept()).toBe(false);
  };

  beforeEach(async () => {
    await send(['Chandler']);
    edit('Wick');
    edit('Glow');
    inFile('classFeature', 'Wick').page = 12;
  });

  /**
   * THE RULE: a Replace counts an edit in a lost document as lost, unless an Undo
   * can bring back that very version as things stand. Each state, for each way
   * to replace: what is counted, and whether an edit that wasn't is really back
   * once every Undo the creator can reach was pressed.
   */
  describe('counts every edit that no Undo brings back, however it was taken out', () => {
    const LATER = '<p>As the GM wrote it later.</p>';
    const bySend = () =>
      closing(() => send(['Chandler'], { existing: 'replace' }));
    /** A send took the class out, and an update since has it in its undo. */
    const takenAlong = async () => {
      await bySend();
      (w.file.brew.spell as Obj[]).push(spell('Flare', 'It is hot.'));
      await update();
    };
    const lock = () => `${WORLD.key} ${idOf('Chandler')}`;
    interface State {
      set: () => Promise<unknown>;
      /** How many edits count as lost; on the card, when that differs or it can't tell (null). */
      counted: number;
      card?: number | null;
      /** What the page names as only the app's. */
      held?: string[];
      /** What the page names as kept by an Undo of Chandler, until its next update. */
      kept?: string[];
      said: RegExp;
      /** The card points to Update, whose Undo can put it back before the Replace. */
      first?: boolean;
      edits?: [name: string, text: string][];
    }
    const kept =
      /Undo last update can put back [^.]*Wick[^.]*, until the next update of Chandler\./;
    const onlyApp =
      /Only the app still has [^.]*Wick[^.]*, and this loses that\./;
    const STATES: [string, State][] = [
      [
        'a send, and no update since: there is nothing to undo',
        {
          set: bySend,
          counted: 2,
          held: ['Glow', 'Wick'],
          said: onlyApp,
          first: true,
        },
      ],
      [
        'an update, whose Undo works',
        {
          set: async () => {
            reword('You glow anew.');
            inFile('classFeature', 'Wick').page = 14;
            w.edit(
              'Wick',
              (d) => void ((d.system as Obj).identifier = 'my-wick'),
            );
            await closing(() => update());
            expect(w.named('Wick')).toEqual([]);
          },
          counted: 1,
          kept: ['Wick'],
          said: kept,
        },
      ],
      [
        'a send, and an update since took it along: that Undo works',
        { set: takenAlong, counted: 0, kept: ['Glow', 'Wick'], said: kept },
      ],
      [
        'an update whose answer was lost, then an edit, then a send: the Undo is older than the loss',
        {
          set: async () => {
            reword('You glow anew.');
            w.hooks.written = () => void (w.state.closed = true);
            const c = await compareEntry(target(), w.io);
            await updateEntry(c, {}, w.io).catch(() => undefined);
            w.hooks.written = () => undefined;
            w.state.closed = false;
            edit('Wick', LATER);
            inFile('classFeature', 'Wick').page = 13;
            await closing(
              () => send(['Chandler'], { existing: 'replace' }),
              (pack) => pack === 'world.class',
            );
          },
          // Wick's text and its page, and Glow's text.
          counted: 3,
          held: ['Glow', 'Wick'],
          said: onlyApp,
          first: true,
          edits: [
            ['Wick', LATER],
            ['Glow', EDIT],
          ],
        },
      ],
      [
        'taken along by an update whose Undo is stuck: a compendium it writes to is gone',
        {
          set: async () => {
            await takenAlong();
            w.drop('world.spellList');
            // Nor does a send make it again.
            for (const s of w.file.brew.spell as Obj[]) delete s.classes;
          },
          counted: 2,
          held: ['Glow', 'Wick'],
          said: onlyApp,
        },
      ],
      [
        'the same, where the send happens to make that compendium again',
        {
          set: async () => {
            await takenAlong();
            w.drop('world.spellList');
          },
          // The whole book also brings back the journal that went with its compendium.
          counted: 3,
          card: 2,
          held: ['Glow', 'Wick'],
          said: onlyApp,
        },
      ],
      [
        "taken along by an update whose undo file can't be read",
        {
          set: async () => {
            await takenAlong();
            disk.locked.add(lock());
          },
          counted: 2,
          card: null,
          held: ['Glow', 'Wick'],
          said: /changes you made to it in Foundry will be lost\..*Couldn't look for them: /,
        },
      ],
    ];
    const page = async (emptied: boolean) => {
      const lost = await editsLost(
        { file: 'f', clientId: 'c', world: WORLD, rows: 'all', emptied },
        {},
        w.io,
      );
      expect(lost.untold).toEqual([]);
      const how = emptied ? { clear: true } : { existing: 'replace' as const };
      const out = await send('all', { ...how, asked: lost.stamps });
      expect([out.asks, out.failed]).toEqual([undefined, []]);
      expect(lost.kept?.map((k) => k.entry) ?? ['Chandler']).toEqual([
        'Chandler',
      ]);
      // Two entries can have one name: the page tells them apart by this.
      expect(lost.kept?.map((k) => k.id) ?? [idOf('Chandler')]).toEqual([
        idOf('Chandler'),
      ]);
      return {
        counted: lost.edits,
        held: lost.held?.sort(),
        kept: lost.kept?.[0].docs.sort(),
      };
    };

    describe.each(STATES)('%s', (_, state) => {
      const { set, counted, held, said } = state;
      const edits = state.edits ?? [
        ['Wick', EDIT],
        ['Glow', EDIT],
      ];
      /** Every Undo there is, pressed until nothing is left of it. */
      const undoAll = async () => {
        disk.locked.delete(lock());
        for (let i = 0; i < 3; i++) await undo().catch(() => undefined);
        return edits.filter(([name, text]) => !texts(name).includes(text));
      };

      it('Replace on the card', async () => {
        await set();
        const { tab, body, listed } = await asking();
        const onCard = state.card === undefined ? counted : state.card;
        expect(body).toMatch(said);
        if (onCard !== null) expect(listed).toBe(onCard);
        expect(body).not.toContain('No changes made');
        expect(body.includes('Update can put')).toBe(!!state.first);
        await tab.send([], { replace: true });
        expect(tab.lastWritten?.error).toBe('');
        expect((await undoAll()).length).toBeLessThanOrEqual(onCard ?? 2);
      });

      it.each([
        ['Replace everything', false],
        ['Empty first', true],
      ])('%s', async (__, emptied) => {
        await set();
        expect(await page(emptied)).toEqual({
          counted,
          held,
          kept: state.kept,
        });
        expect((await undoAll()).length).toBeLessThanOrEqual(counted);
      });
    });
  });

  it("one whose edits can't be told is named by both, and not as something Update lists", async () => {
    await closing(() => send(['Chandler'], { existing: 'replace' }));
    disk.copies = {};
    for (const one of Object.values(disk.undo)) one!.copies = {};
    const { body } = await asking();
    const { held } = await countOf(['Chandler']);
    expect(held).toContain('Wick');
    expect(body).toMatch(/Only the app still has [^.]*Wick/);
    expect(body).not.toMatch(/Update lists|No changes made/);
  });

  it('nothing is listed of one nobody edited', async () => {
    await send(['Chandler'], { existing: 'replace' });
    await closing(() => send(['Chandler'], { existing: 'replace' }));
    const { body, listed } = await asking();
    expect([listed, (await countOf(['Chandler'])).edits]).toEqual([0, 0]);
    expect(body).toContain('No changes made in Foundry were found.');
    expect(body).not.toMatch(/Only the app|Undo/);
  });

  it('nor does the app keep what an Undo can still put back after a Replace, once the entry is updated again', async () => {
    reword('You glow more.');
    await closing(() => update());
    await nextUpdate();
  });

  it("an entry's Update card promises no Undo that only another entry has", async () => {
    await closing(
      () => send(['Chandler'], { existing: 'replace' }),
      (pack) => pack === 'world.spellList',
    );
    (w.file.brew.feat as Obj[]).push({
      name: 'Tallow',
      source: S,
      entries: ['You are greasy.'],
    });
    await send(['Tallow']);
    // That update takes the journal along in its undo.
    reword('You glow anew.');
    await update();
    const tab = new FoundryTab({ page: newPage(), saveFirst: async () => '' });
    await tab.page!.checkWorld(client);
    await tab.read(1);
    tab.follow({
      prop: 'feat',
      entity: inFile('feat', 'Tallow'),
      dirty: false,
    });
    tab.open = 'update';
    await tab.updating.compareOnce();
    await tab.updating.readUndo();
    const lost = tab.comparison!.lost;
    const { body } = render(UpdateCard, { props: { tab, onopen: () => {} } });
    expect(lost.filter((l) => l.undo)).toEqual([]);
    expect(body).not.toMatch(/Undo puts/);
    // Another entry's can, so it says no more than is true.
    expect(body).toContain("This entry's Undo can't put it back.");
    expect(hasAction(body, 'undo-update')).toBe(false);
  });

  it('nor is one an update took along passed over when a send since lost another', async () => {
    await closing(() => send(['Chandler'], { existing: 'replace' }));
    (w.file.brew.spell as Obj[]).push(spell('Flare', 'It is hot.'));
    await update();
    await send(['Waxy']);
    await closing(
      () => send(['Waxy'], { existing: 'replace' }),
      (pack) => pack === 'world.spellList',
    );
    const { tab, body } = await asking();
    const lost = tab.comparison!.lost.map((l) => l.name);
    expect(lost).toEqual(expect.arrayContaining(['Wick', 'Spell Lists']));
    await tab.updating.readUndo();
    expect(tab.updating.undoesSend).toBe(true);
    expect(body).toMatch(/Undo last update can put back [^.]*Wick/);
  });
});

describe('an entry lost whole, then exported as a module', () => {
  const target = () => ({
    file: 'f',
    clientId: 'c',
    world: WORLD,
    row: idOf('Bloom'),
  });
  const replaceIt = () => send(['Bloom'], { existing: 'replace' });
  const update = async () => {
    const c = await compareEntry(target(), w.io);
    return updateEntry(c, {}, w.io);
  };
  const exported = async (name = 'Bloom') => {
    const m = fakeWorld(w.file.brew, 'test-book');
    // The world that's open has its own documents.
    w.open();
    await sendTicked(
      {
        file: 'f',
        clientId: 'c',
        clear: false,
        world: WORLD,
        ticked: 'all',
        module: true,
      },
      m.io,
    );
    return disk.log.worlds[WORLD.key].rows[idOf(name)].docs[0];
  };
  /** Bloom's Update card, compared. */
  const tabOf = async () => {
    const tab = new FoundryTab({ page: newPage(), saveFirst: async () => '' });
    await tab.page!.checkWorld(client);
    await tab.read(1);
    const entity = inFile('spell', 'Bloom');
    tab.follow({ prop: 'spell', entity, dirty: false });
    tab.open = 'update';
    await tab.updating.compareOnce();
    await tab.updating.readUndo();
    return tab;
  };
  const OWN = /^Compendium\.world\./;
  const MODULE = /^Compendium\.test-book\./;

  beforeEach(async () => {
    await send(['Bloom']);
    edit('Bloom');
    reachTo('Bloom', 60);
  });

  it.each([
    ['a send', replaceIt],
    ['an update', update],
  ])(
    'by %s: the line stays, so the cards still lead to its Undo, and to Update after that',
    async (_, losing) => {
      await closing(losing);
      expect(await exported()).toMatch(OWN);
      const tab = await tabOf();
      expect([tab.isLost, tab.updating.inModule]).toEqual([true, false]);
      await tab.undo();
      if (tab.updating.asksUndo)
        await tab.updating.undo({ evenIfChanged: true });
      expect(texts('Bloom')).toEqual([EDIT]);
      await tab.page!.checkWorld(client);
      await tab.updating.compareOnce();
      expect(tab.updating.comparison?.differences.map((d) => d.under)).toEqual(
        expect.arrayContaining(['file', 'foundry']),
      );
    },
  );

  it.each([
    ['a send', replaceIt],
    ['an update', update],
  ])(
    "by %s, and its compendium was deleted: the line stays, and Undo and Update work once that's there again",
    async (_, losing) => {
      await closing(losing);
      w.drop('world.spell');
      expect(await exported()).toMatch(OWN);
      await send(['Spark']);
      const tab = await tabOf();
      expect([tab.isLost, tab.updating.inModule]).toEqual([true, false]);
      await tab.undo();
      if (tab.updating.asksUndo)
        await tab.updating.undo({ evenIfChanged: true });
      expect(texts('Bloom')).toEqual([EDIT]);
      await tab.page!.checkWorld(client);
      await tab.updating.compareOnce();
      expect(tab.updating.comparison?.differences.map((d) => d.under)).toEqual(
        expect.arrayContaining(['file', 'foundry']),
      );
    },
  );

  it("one a GM removed is the module's, though an ordinary update's Undo could take that back", async () => {
    await update();
    w.remove('Bloom');
    expect(await exported()).toMatch(MODULE);
  });

  it('nor does it stay for one that was lost, sent again, and removed after that', async () => {
    await closing(update);
    await replaceIt();
    w.remove('Bloom');
    expect(await exported()).toMatch(MODULE);
  });

  it('the line stays for one whose Spell Lists journal a send took out, which no line names', async () => {
    await send('all');
    await closing(
      () => send('all', { existing: 'replace' }),
      (pack) => pack === 'world.spellList',
    );
    w.remove('Waxy');
    expect(await exported('Waxy')).toMatch(OWN);
    // One that has no page in it has moved.
    w.remove('Spark');
    expect(await exported('Spark')).toMatch(MODULE);
  });

  it("the line stays when an undo file can't be read", async () => {
    await update();
    w.remove('Bloom');
    disk.locked.add(`${WORLD.key} ${idOf('Bloom')}`);
    expect(await exported()).toMatch(OWN);
  });

  it("reads the app's records as often for many such entries as for one", async () => {
    const reads = async () => {
      const [log, losses, undos, copies] = (
        ['getSendLog', 'getLostDocs', 'getEntryUndo', 'getSentCopies'] as const
      ).map((name) => vi.spyOn(api, name));
      await exported();
      const n = [log, losses, undos, copies].map((s) => s.mock.calls.length);
      for (const s of [log, losses, undos, copies]) s.mockRestore();
      return n;
    };
    await closing(update);
    const one = await reads();
    // As a file for each, in the same compendium.
    const { rows } = disk.log.worlds[WORLD.key];
    const [id, undoAt] = [idOf('Bloom'), `${WORLD.key} ${idOf('Bloom')}`];
    for (let i = 0; i < 5; i++) {
      rows[`${id} ${i}`] = structuredClone(rows[id]);
      disk.undo[`${undoAt} ${i}`] = {
        ...structuredClone(disk.undo[undoAt]!),
        row: `${id} ${i}`,
      };
    }
    expect(await reads()).toEqual(one);
  });
});

it('a loss that comes to light while a version is noted leaves Replace to press', async () => {
  await send(['Bloom']);
  edit('Bloom');
  // Another version, with nothing of it for Foundry.
  disk.log.worlds[WORLD.key].rows[idOf('Bloom')].hash = 'as it was';
  const page = newPage();
  const tab = new FoundryTab({ page, saveFirst: async () => '' });
  await page.checkWorld(client);
  await tab.read(1);
  const entity = inFile('spell', 'Bloom');
  tab.follow({ prop: 'spell', entity, dirty: false });
  expect(page.inWorld(tab.row!).is).toBe('changed');
  tab.open = 'send';
  // Another window's send stops partway just then.
  const { noting } = page;
  page.noting = async (...ask) => {
    page.noting = noting;
    await closing(() => send(['Bloom'], { existing: 'replace' }));
    return noting.apply(page, ask);
  };
  tab.replacing = true;
  await vi.waitFor(() => expect(tab.comparison?.lost).toHaveLength(1));
  await vi.waitFor(() => expect(tab.updating.isCurrent).toBe(true));
  expect(tab.comparison!.lost[0].undo).toBe('can');
  expect(tab.replacing).toBe(true);
});

describe('what an Undo still has after a Replace is that very edit', () => {
  const LATER = '<p>As the GM wrote it later.</p>';
  const target = (row = idOf('Chandler')) => ({
    file: 'f',
    clientId: 'c',
    world: WORLD,
    row,
  });
  /** For the whole book, by the page. */
  const count = async (emptied: boolean) => {
    const { edits, held } = await editsLost(
      { file: 'f', clientId: 'c', world: WORLD, rows: 'all', emptied },
      {},
      w.io,
    );
    return [edits, held];
  };

  it('an edit since an update whose answer was lost: what the send lost counts, not the older version its undo has', async () => {
    await send(['Chandler']);
    inFile('classFeature', 'Wick').entries = ['You glow anew.'];
    w.hooks.written = () => void (w.state.closed = true);
    const c = await compareEntry(target(), w.io);
    await updateEntry(c, {}, w.io).catch(() => undefined);
    w.hooks.written = () => undefined;
    w.state.closed = false;
    expect(texts('Wick')[0]).toContain('You glow anew.');
    edit('Wick', LATER);
    inFile('classFeature', 'Wick').page = 13;
    await closing(
      () => send(['Chandler'], { existing: 'replace' }),
      (pack) => pack === 'world.class',
    );
    const { lost } = await compareEntry(target(), w.io);
    const wick = lost.find((l) => l.name === 'Wick')!;
    // As the card lists them, and as the page counts them.
    expect([wick.bySend, wick.drops?.differences.length]).toEqual([true, 1]);
    expect(await count(false)).toEqual([1, ['Wick']]);
    expect(await count(true)).toEqual([1, ['Wick']]);
    expect(await undoUpdate(target(), {}, w.io)).toBe('done');
    expect(texts('Wick')).toEqual([LATER]);
  });

  describe.each([
    ['is still in the file', () => undefined, false],
    [
      'left the file',
      () => void (w.file.brew.feat as Obj[]).splice(0, 1),
      true,
    ],
    ['was renamed', () => void (inFile('feat', 'Waxy').name = 'Waxen'), true],
  ])('the entry whose Undo has a lost journal %s', (_, change, isGone) => {
    const MINE = 'As the GM named it';
    const loseIt = (doing: () => Promise<unknown>) =>
      closing(doing, (pack) => pack === 'world.spellList');
    const updateWaxy = async () => {
      inFile('feat', 'Waxy').entries = ['You are waxier.'];
      const c = await compareEntry(target(idOf('Waxy')), w.io);
      return updateEntry(c, {}, w.io);
    };
    beforeEach(async () => {
      await send('all');
      w.edit(
        String(journal().name),
        (d) => void ((d.pages as Obj[])[0].name = MINE),
      );
      (w.file.brew.spell as Obj[]).push(spell('Flare', 'It is hot.'));
    });

    it.each([
      [
        'a send lost it, and an update took it along',
        true,
        async () => {
          await loseIt(() => send('all', { existing: 'replace' }));
          await updateWaxy();
        },
      ],
      ['an update lost it', false, () => loseIt(updateWaxy)],
    ])('%s', async (__, isSends, lose) => {
      await lose();
      const waxy = idOf('Waxy');
      change();
      // In whatever order the files are found.
      disk.undo = Object.fromEntries(Object.entries(disk.undo).reverse());
      const { lost } = await compareEntry(target(), w.io);
      const { drops, bySend, row } = lost.find((l) =>
        l.name.startsWith('Spell Lists'),
      )!;
      expect([bySend, row]).toEqual(
        isSends ? [true, undefined] : [undefined, waxy],
      );
      const [edits, held] = isGone
        ? [1, [expect.stringContaining('Spell Lists')]]
        : [0, undefined];
      expect(drops?.differences.length ?? 0).toBe(edits);
      expect(await count(false)).toEqual([edits, held]);
      expect(await count(true)).toEqual([edits, held]);
      await send('all', { existing: 'replace' });
      expect(pages()).not.toContain(MINE);
      if (isGone) return;
      await undoUpdate(target(waxy), { evenIfChanged: true }, w.io);
      expect(pages()).toContain(MINE);
    });
  });
});

describe('the editor opens at the entry an address names', () => {
  const tabAt = (row: string) => {
    const tab = new FoundryTab({ page: newPage(), saveFirst: async () => '' });
    tab.openAt(row);
    return tab;
  };

  it('with its Update card, once the file is read, and only once', async () => {
    await send(['Soot Deck']);
    const [key, deck] = [...w.docs].find(([k]) => k.startsWith('world.deck/'))!;
    w.docs.set(key, { ...deck, description: EDIT });
    const tab = tabAt(idOf('Soot Deck'));
    expect(tab.open).toBeNull();
    tab.follow({
      prop: 'spell',
      entity: inFile('spell', 'Spark'),
      dirty: false,
    });
    await tab.page!.checkWorld(client);
    await tab.read(1);
    expect([tab.open, tab.row?.name]).toEqual(['update', 'Soot Deck']);
    await vi.waitFor(() => expect(tab.comparison?.differences).toHaveLength(1));
    tab.open = null;
    await tab.read(2);
    expect([tab.open, tab.row?.name]).toEqual([null, 'Spark']);
  });

  it("says so when that entry isn't in the file any more", async () => {
    const tab = tabAt('spell|gone');
    await tab.read(1);
    expect([tab.open, tab.problem]).toEqual([
      null,
      "This entry isn't in the saved file any more.",
    ]);
  });
});

describe('Send to Foundry, the page', () => {
  /** The page at Send with these ticked, and its Send button. */
  async function pageOf(names: string[]) {
    const page = newPage();
    await page.open();
    page.tickAll(false);
    page.tick(names.map(idOf), true);
    await page.checkWorld(open.clients[0] as BridgeClientInfo);
    return { page, sending: new BookSend(page) };
  }
  type Sending = InstanceType<typeof BookSend>;
  const press = (sending: Sending, options = {}) =>
    sending.send(open.clients[0] as BridgeClientInfo, options);
  const names = (sending: Sending) =>
    sending.asks?.documents.map((d) => d.entry ?? d.name);

  it("a send keeps an edit made in Foundry and brings the file's change", async () => {
    await send(['Bloom', 'Spark']);
    edit('Bloom');
    reachTo('Bloom', 60);
    const { sending } = await pageOf(['Bloom', 'Spark']);
    expect(await press(sending)).toBe(true);
    expect([texts('Bloom'), reach('Bloom')]).toEqual([[EDIT], '60']);
    expect([sending.error, sending.asks, sending.sentTo]).toEqual([
      '',
      null,
      'Greyhollow',
    ]);
  });

  it("changed in both keeps Foundry's and is listed with a link", async () => {
    await send(['Bloom', 'Spark']);
    edit('Bloom');
    inFile('spell', 'Bloom').entries = ['It grows fast.'];
    edit('Spark');
    const { page, sending } = await pageOf(['Bloom', 'Spark']);
    await press(sending);
    expect([texts('Bloom'), texts('Spark')]).toEqual([[EDIT], [EDIT]]);
    const { body } = render(SendProblems, {
      props: {
        outcome: sending.outcome!,
        one: 'entry',
        many: 'entries',
        file: page.file,
      },
    });
    const links = actionTags(body, 'open-changed');
    // Spark was changed in Foundry alone.
    expect(links).toHaveLength(1);
    const { searchParams, pathname } = new URL(
      /href="([^"]+)"/.exec(links[0])![1].replaceAll('&amp;', '&'),
      'http://app',
    );
    expect([
      pathname,
      searchParams.get('file'),
      searchParams.get('at'),
    ]).toEqual(['/parser', 'f', idOf('Bloom')]);
  });

  describe('with entries that were sent before the app kept copies', () => {
    beforeEach(async () => {
      await send(['Bloom', 'Waxy']);
      forget();
      edit('Bloom');
      edit('Waxy');
    });

    it('asks once for entries without a copy, and Leave them writes none of them', async () => {
      const { sending } = await pageOf(['Bloom', 'Waxy', 'Spark']);
      const before = contents();
      expect(await press(sending)).toBe(false);
      expect(names(sending)?.sort()).toEqual(['Bloom', 'Waxy']);
      expect([contents(), sending.outcome]).toEqual([before, null]);
      expect(await sending.answer('leave')).toBe(true);
      expect([texts('Bloom'), texts('Waxy')]).toEqual([[EDIT], [EDIT]]);
      expect(w.named('Spark')).toHaveLength(1);
      expect(sending.asks).toBeNull();
    });

    it('Replace these writes them, with the options Send was pressed with', async () => {
      const { sending } = await pageOf(['Bloom', 'Waxy']);
      await press(sending, { folderName: 'Mine' });
      const opened = vi.spyOn(w.io, 'openPack');
      expect(await sending.answer('replace')).toBe(true);
      expect(texts('Bloom')[0]).toContain('It grows.');
      expect(texts('Waxy')[0]).toContain('You are waxy.');
      expect(JSON.stringify(opened.mock.calls[0])).toContain('Mine');
    });

    it('drops the question when it is about other entries, or the book went since', async () => {
      const { page, sending } = await pageOf(['Bloom']);
      await press(sending);
      page.tick([idOf('Waxy')], true);
      expect(sending.asks).toBeNull();
      expect(await sending.answer('replace')).toBe(false);
      await press(sending);
      expect(names(sending)?.sort()).toEqual(['Bloom', 'Waxy']);
      await page.writing(client, '', async () => undefined);
      expect(sending.asks).toBeNull();
      expect([texts('Bloom'), texts('Waxy')]).toEqual([[EDIT], [EDIT]]);
    });
  });

  it("Replace everything writes the file's version", async () => {
    await send(['Bloom', 'Spark', 'Chandler']);
    edit('Bloom');
    inFile('spell', 'Spark').entries = ['It is hotter.'];
    edit('Spark');
    w.edit(
      String(journal().name),
      (d) => void ((d.pages as Obj[])[0].name = 'Tricks of the trade'),
    );
    const { sending } = await pageOf(['Bloom', 'Spark', 'Chandler']);
    await sending.look(client);
    // Each spell's text, and the name of the page of spells that goes along.
    expect([sending.lost, sending.lookProblem]).toEqual([
      expect.objectContaining({ edits: 3, untold: [] }),
      '',
    ]);
    await press(sending, { existing: 'replace' });
    expect(texts('Bloom')[0]).toContain('It grows.');
    expect(texts('Spark')[0]).toContain('It is hotter.');
    expect(pages()).not.toContain('Tricks of the trade');
  });

  it('counts the edits to what left the file only when the compendium is emptied', async () => {
    await send(['Bloom', 'Chandler']);
    edit('Glow');
    edit('Bloom');
    w.file.brew.classFeature = (w.file.brew.classFeature as Obj[]).filter(
      (f) => f.name !== 'Glow',
    );
    (inFile('class', 'Chandler').classFeatures as string[]).pop();
    const { sending } = await pageOf(['Bloom', 'Chandler']);
    await sending.look(client);
    expect(sending.lost).toMatchObject({ edits: 1, untold: [] });
    await sending.look(client, { emptied: true });
    expect(sending.lost).toMatchObject({ edits: 2, untold: [] });
  });

  it('counts the edits to an entry that left the file, and names one without a copy, when the compendium is emptied', async () => {
    await send(['Bloom', 'Spark', 'Waxy']);
    edit('Spark');
    w.file.brew.spell = [inFile('spell', 'Bloom')];
    const { sending } = await pageOf(['Bloom', 'Waxy']);
    await sending.look(client);
    expect(sending.lost).toMatchObject({ edits: 0, untold: [] });
    await sending.look(client, { emptied: true });
    expect(sending.lost).toMatchObject({ edits: 1, untold: [] });
    disk.copies = {};
    await sending.look(client, { emptied: true });
    expect(sending.lost?.untold).toContain('Spark');
  });

  it('counts and names what stayed for its edit after it left the file, when the compendium is emptied', async () => {
    await send('all');
    edit('Glow');
    w.file.brew.classFeature = (w.file.brew.classFeature as Obj[]).filter(
      (f) => f.name !== 'Glow',
    );
    (inFile('class', 'Chandler').classFeatures as string[]).pop();
    await send('all');
    expect(texts('Glow')).toEqual([EDIT]);
    const { page, sending } = await pageOf([]);
    page.tickAll(true);
    await sending.look(client);
    expect(sending.lost).toMatchObject({ edits: 0, untold: [] });
    expect(sending.lost?.others).toBeUndefined();
    await sending.look(client, { emptied: true });
    expect(sending.lost).toMatchObject({
      edits: 1,
      untold: [],
      others: ['Glow'],
    });
    await press(sending, { clear: true, asked: sending.lost!.stamps });
    expect(texts('Glow')).toEqual([]);
  });

  describe('what stays in Foundry once it has left the file', () => {
    const target = () => ({
      file: 'f',
      clientId: 'c',
      world: WORLD,
      row: idOf('Chandler'),
    });
    const GLOW = `Glow|Chandler|${S}|2`;
    const refs = () => inFile('class', 'Chandler').classFeatures as string[];
    const leaves = () => {
      w.file.brew.classFeature = (w.file.brew.classFeature as Obj[]).filter(
        (f) => f.name !== 'Glow',
      );
      refs().splice(refs().indexOf(GLOW), 1);
    };
    const returns = (more = 'You glow more.') => {
      (w.file.brew.classFeature as Obj[]).push({
        ...of,
        name: 'Glow',
        level: 2,
        entries: [more],
      });
      refs().push(GLOW);
    };
    const idOfGlow = () => String(w.named('Glow')[0]._id);
    const copies = () => disk.copies[`${WORLD.key} world.class`];
    /** What "Empty first" says goes: how many edits, and what it names. */
    const emptying = async () => {
      const { edits, untold, others } = await editsLost(
        { file: 'f', clientId: 'c', world: WORLD, rows: 'all', emptied: true },
        {},
        w.io,
      );
      return { edits, untold, others: others ?? [] };
    };
    const NOTHING = { edits: 0, untold: [], others: [] };
    const GLOWS = { edits: 1, untold: [], others: ['Glow'] };
    beforeEach(() => send('all'));

    it.each([
      ['a send', () => send('all')],
      ['a send that replaces', () => send('all', { existing: 'replace' })],
      [
        'an update',
        async () => updateEntry(await compareEntry(target(), w.io), {}, w.io),
      ],
    ])('nobody edited it, so %s leaves nothing to warn of', async (_, go) => {
      leaves();
      expect(await emptying()).toEqual(NOTHING);
      await go();
      expect(texts('Glow')).toHaveLength(1);
      expect(await emptying()).toEqual(NOTHING);
      // An edit since is one.
      edit('Glow');
      expect(await emptying()).toEqual(GLOWS);
    });

    it('nor does another name for it', async () => {
      inFile('classFeature', 'Glow').name = 'Gleam';
      refs()[1] = GLOW.replace('Glow', 'Gleam');
      await send('all');
      expect([w.named('Glow').length, w.named('Gleam').length]).toEqual([1, 1]);
      expect(await emptying()).toEqual(NOTHING);
    });

    it('an edit to it is counted and named, before a send without it and after more', async () => {
      edit('Glow');
      leaves();
      for (let sends = 0; sends < 3; sends++) {
        expect(await emptying()).toEqual(GLOWS);
        await send('all');
      }
    });

    it("without a copy that tells, it's named and not counted", async () => {
      leaves();
      await send('all');
      delete copies()[idOfGlow()];
      expect(await emptying()).toEqual({ ...NOTHING, untold: ['Glow'] });
    });

    it("a copy that didn't count isn't kept, or it would pass for what went last", async () => {
      copies()[idOfGlow()].at = '2020-01-01T00:00:00.000Z';
      leaves();
      await send('all');
      expect(await emptying()).toEqual({ ...NOTHING, untold: ['Glow'] });
    });

    it('is listed no more, by a comparison or a send', async () => {
      edit('Glow');
      leaves();
      await send('all');
      expect((await compareEntry(target(), w.io)).differences).toEqual([]);
      const out = await send('all');
      expect([out.both, out.kept, out.left]).toEqual([
        undefined,
        undefined,
        undefined,
      ]);
    });

    it("back in the file, it's merged like anything else", async () => {
      edit('Glow');
      leaves();
      await send('all');
      returns();
      const out = await send('all');
      expect([out.asks, out.kept?.map((k) => k.name)]).toEqual([
        undefined,
        ['Chandler'],
      ]);
      expect(texts('Glow')).toEqual([EDIT]);
    });

    it('deleted there meanwhile, it stays so when it is back in the file', async () => {
      leaves();
      await send('all');
      w.remove('Glow');
      expect(await emptying()).toEqual(NOTHING);
      returns('You glow again.');
      await send('all');
      expect(w.named('Glow')).toEqual([]);
    });

    it('gone with its compendium, it is new too when it is back in the file', async () => {
      leaves();
      await send('all');
      w.drop('world.class');
      await send('all');
      expect(w.named('Chandler')).toHaveLength(1);
      returns();
      await send('all');
      expect(w.named('Glow')).toHaveLength(1);
    });

    it('picked for removal, its copy goes too, and back in the file it is new', async () => {
      leaves();
      const id = idOfGlow();
      const c = await compareEntry(target(), w.io);
      const picks = Object.fromEntries(
        c.differences.map((d) => [d.id, 'file' as const]),
      );
      await updateEntry(c, picks, w.io);
      expect([w.named('Glow'), copies()[id]]).toEqual([[], undefined]);
      returns();
      await send('all');
      expect(w.named('Glow')).toHaveLength(1);
    });

    it('Undo of the update that left it lists it again, and still tells an edit', async () => {
      leaves();
      inFile('classFeature', 'Wick').entries = ['You glow brightly.'];
      await updateEntry(await compareEntry(target(), w.io), {}, w.io);
      edit('Glow');
      expect(await undoUpdate(target(), {}, w.io)).toBe('done');
      const { differences } = await compareEntry(target(), w.io);
      expect(
        differences.filter((d) => d.heading === 'Glow').map((d) => d.under),
      ).toEqual(['both']);
      expect(await emptying()).toEqual(GLOWS);
    });

    it("lost by a send before it left, it isn't counted: its copy stays in the app", async () => {
      edit('Glow');
      await closing(() => send(['Chandler'], { existing: 'replace' }));
      expect(texts('Glow')).toEqual([]);
      leaves();
      expect(await emptying()).toEqual(NOTHING);
      await send('all', { clear: true });
      expect(JSON.stringify(disk.undo)).toContain(EDIT);
    });

    it("is known by the world's own id too", async () => {
      leaves();
      await send('all');
      const HERE = { key: 'g|uid', name: WORLD.name, was: WORLD.key };
      const at = {
        file: 'f',
        clientId: 'c',
        world: HERE,
        rows: 'all' as const,
        emptied: true,
      };
      await fakeApi.getSendLog('f', HERE);
      expect(await editsLost(at, {}, w.io)).toMatchObject({
        edits: 0,
        untold: [],
      });
      edit('Glow');
      expect((await editsLost(at, {}, w.io)).others).toEqual(['Glow']);
    });
  });

  it("says how many it can't open that aren't the file's, as those have no name", async () => {
    await send('all');
    for (const n of [0, 1]) {
      const _id = `gmowndocument00${n}`;
      const name = `My ${n}`;
      w.docs.set(`world.spell/${_id}`, { _id, name, type: 'spell' });
      w.unreadable.add(name);
    }
    const { page, sending } = await pageOf([]);
    page.tickAll(true);
    await sending.look(client, { emptied: true });
    expect(sending.lost).toMatchObject({
      edits: 0,
      untold: ["2 documents in Spells that can't be opened"],
    });
  });

  it('names a Manual Steps journal only the app still has, and says a plain send puts it back', async () => {
    await send('all', steps('Do it.'));
    editSteps();
    const pack = [...w.docs.keys()]
      .find((k) => w.docs.get(k) === stepsJournal())!
      .split('/')[0];
    const twice = steps('Do it twice.');
    await closing(
      () => send('all', { ...twice, existing: 'replace' }),
      (p) => p === pack,
    );
    expect(stepsJournal()).toBeUndefined();
    const lost = await editsLost(
      { file: 'f', clientId: 'c', world: WORLD, rows: 'all', ...twice },
      {},
      w.io,
    );
    expect(lost).toMatchObject({
      edits: 1,
      held: [expect.stringContaining('Manual Steps')],
      heldNotes: true,
    });
    await send('all', twice);
    expect(stepsText()).toBe(EDIT);
  });

  it('counts and names what was made there, when the compendium is emptied', async () => {
    await send('all');
    const make = (id: string, name: string) =>
      w.docs.set(`world.spell/${id}`, {
        _id: id,
        name,
        type: 'spell',
        system: { description: { value: EDIT } },
      });
    make('gmowndocument000', 'My own');
    const { page, sending } = await pageOf([]);
    page.tickAll(true);
    await sending.look(client, { emptied: true });
    expect(sending.lost).toMatchObject({ edits: 1, others: ['My own'] });
    // One that's made after the count wasn't said to go.
    make('gmowndocument001', 'My second');
    const asked = sending.lost!.stamps;
    expect(await press(sending, { clear: true, asked })).toBe(false);
    expect(sending.changed).toBe(true);
    expect(w.named('My own')).toHaveLength(1);
  });

  describe('the only copy of an edit is what a send that stopped has', () => {
    beforeEach(async () => {
      await send('all');
      edit('Bloom');
      reachTo('Bloom', 60);
      edit('Spark');
    });
    const look = (emptied: boolean) =>
      editsLost(
        { file: 'f', clientId: 'c', world: WORLD, rows: 'all', emptied },
        {},
        w.io,
      );
    const heldNow = () =>
      Object.keys(disk.undo[`${WORLD.key} every send`]?.before ?? {}).length;

    it.each([false, true])(
      'it counts, and is named, as replacing drops it (emptied: %s)',
      async (emptied) => {
        const before = await look(emptied);
        expect([before.edits, before.held]).toEqual([2, undefined]);
        await closing(() => send(['Bloom']));
        const lost = await look(emptied);
        expect(lost).toMatchObject({ edits: 2, untold: [], held: ['Bloom'] });
        await send('all', {
          existing: 'replace',
          asked: lost.stamps,
          clear: emptied,
        });
        expect(heldNow()).toBe(0);
        expect(await look(emptied)).toMatchObject({ edits: 0, untold: [] });
        expect((await look(emptied)).held).toBeUndefined();
      },
    );

    it("one nobody edited doesn't count", async () => {
      reachTo('Bloom', 30);
      await send('all', { existing: 'replace' });
      reachTo('Bloom', 60);
      await closing(() => send(['Bloom']));
      const lost = await look(false);
      expect([lost.edits, lost.held]).toEqual([0, undefined]);
    });

    it("one whose edits can't be told is named", async () => {
      await closing(() => send(['Bloom']));
      disk.copies = {};
      for (const one of Object.values(disk.undo)) one!.copies = {};
      const lost = await look(false);
      expect([lost.held, lost.untold]).toEqual([['Bloom'], ['Spark']]);
    });

    it('one that left the file stays kept, so it does not count', async () => {
      await closing(() => send(['Bloom']));
      w.file.brew.spell = [inFile('spell', 'Spark')];
      const lost = await look(true);
      expect([lost.edits, lost.held]).toEqual([1, undefined]);
      await send('all', { clear: true, asked: lost.stamps });
      expect(heldNow()).toBe(1);
    });

    it('nor does one an update lost: its Undo still puts that back', async () => {
      const target = {
        file: 'f',
        clientId: 'c',
        world: WORLD,
        row: idOf('Bloom'),
      };
      const c = await compareEntry(target, w.io);
      await closing(() => updateEntry(c, {}, w.io));
      for (const how of [
        { existing: 'replace', one: true },
        { existing: 'replace' },
        { clear: true },
      ] as const) {
        const lost = await look('clear' in how);
        expect(lost.held).toBeUndefined();
        await send('one' in how ? ['Bloom'] : 'all', how);
        expect(texts('Bloom')[0]).toContain('It grows.');
      }
      expect(await undoUpdate(target, { evenIfChanged: true }, w.io)).toBe(
        'done',
      );
      expect(texts('Bloom')).toEqual([EDIT]);
    });

    it('Replace for that entry: the comparison says what goes with it', async () => {
      await closing(() => send(['Bloom']));
      const target = {
        file: 'f',
        clientId: 'c',
        world: WORLD,
        row: idOf('Bloom'),
      };
      const { lost } = await compareEntry(target, w.io);
      const bloom = lost.find((l) => l.name === 'Bloom')!;
      expect(bloom.drops?.differences.map((d) => [d.what, d.under])).toEqual([
        ['Description', 'foundry'],
      ]);
      await send(['Bloom'], { existing: 'replace', one: true });
      expect(heldNow()).toBe(0);
    });
  });

  it('Empty first says so when Foundry changed after the count, and goes with another', async () => {
    await send('all');
    const { page, sending } = await pageOf([]);
    page.tickAll(true);
    const empty = () =>
      press(sending, { clear: true, asked: sending.lost!.stamps });
    await sending.look(client, { emptied: true });
    edit('Bloom');
    expect(await empty()).toBe(false);
    expect([sending.changed, sending.asks, sending.outcome]).toEqual([
      true,
      null,
      null,
    ]);
    expect(texts('Bloom')).toEqual([EDIT]);
    await sending.look(client, { emptied: true });
    expect(sending.lost?.edits).toBe(1);
    expect(await empty()).toBe(true);
    expect([sending.changed, texts('Bloom')[0]]).toEqual([
      false,
      expect.stringContaining('It grows.'),
    ]);
  });

  it('counts the edits to the Manual Steps journal', async () => {
    await send(['Bloom'], steps('one'));
    editSteps();
    const { page, sending } = await pageOf(['Bloom']);
    vi.spyOn(page, 'manual', 'get').mockReturnValue(steps('one').manualSteps);
    await sending.look(client);
    expect(sending.lost).toMatchObject({ edits: 1, untold: [] });
  });

  it('one a send lost reads as missing, not as removed', async () => {
    await send(['Bloom', 'Spark']);
    reachTo('Bloom', 60);
    await closing(() => send(['Bloom']));
    w.remove('Spark');
    const { page } = await pageOf(['Bloom', 'Spark']);
    const reads = (name: string) =>
      inWorldText(page.inWorld(page.rows.find((r) => r.name === name)!));
    expect([reads('Bloom'), reads('Spark')]).toEqual([
      'Missing in Foundry',
      'Removed in Foundry',
    ]);
  });

  it("names the entries whose edits it can't tell", async () => {
    await send(['Bloom', 'Spark']);
    forget();
    edit('Bloom');
    const { sending } = await pageOf(['Bloom', 'Spark', 'Waxy']);
    await sending.look(client);
    expect(sending.lost).toMatchObject({ edits: 0, untold: ['Bloom'] });
  });

  it('says why it could not look for edits, and an answer that comes late is dropped', async () => {
    await send(['Bloom']);
    edit('Bloom');
    const { sending } = await pageOf(['Bloom']);
    catalog.packs.mockRejectedValueOnce(new Error('It took too long.'));
    await sending.look(client);
    expect([sending.lost, sending.lookProblem]).toEqual([
      null,
      'It took too long.',
    ]);
    const looking = sending.look(client);
    sending.dropLook();
    await looking;
    expect([sending.lost, sending.looking]).toEqual([null, false]);
  });

  it("an entry that isn't there yet is sent whole", async () => {
    await send(['Bloom']);
    edit('Bloom');
    const { sending } = await pageOf(['Bloom', 'Soot Deck']);
    await press(sending);
    expect([inPack('world.deck').length, inPack('world.card').length]).toEqual([
      1, 1,
    ]);
    expect(texts('Bloom')).toEqual([EDIT]);
  });

  describe('with an older bridge', () => {
    beforeEach(() => {
      open.clients = [
        {
          ...client,
          features: client.features!.filter(
            (f) => f !== BRIDGE_FEATURES.packRead,
          ),
        },
      ];
    });

    it('an older bridge replaces, and says so before', async () => {
      await send(['Bloom', 'Chandler']);
      edit('Bloom');
      const { sending } = await pageOf(['Bloom', 'Chandler', 'Spark']);
      expect(sending.overwrites.map((r) => r.name).sort()).toEqual([
        'Bloom',
        'Chandler',
      ]);
      await press(sending);
      expect(texts('Bloom')[0]).toContain('It grows.');
      expect([sending.asks, sending.outcome?.failed]).toEqual([null, []]);
    });

    it('names one with some of it left, and none that is gone', async () => {
      await send(['Soot Deck', 'Bloom']);
      w.remove('Bloom');
      for (const k of w.docs.keys())
        if (k.startsWith('world.card/')) w.docs.delete(k);
      const { sending } = await pageOf(['Soot Deck', 'Bloom']);
      expect(sending.overwrites.map((r) => r.name)).toEqual(['Soot Deck']);
    });

    it("asks first about a deck's edited cards when only they are left, beside a class it did name", async () => {
      await send(['Soot Deck', 'Chandler']);
      forget();
      const [key, card] = [...w.docs].find(([k]) =>
        k.startsWith('world.card/'),
      )!;
      (card.pages as Obj[])[0].name = 'Mine';
      w.docs.delete(
        [...w.docs.keys()].find((k) => k.startsWith('world.deck/'))!,
      );
      const { sending } = await pageOf(['Soot Deck', 'Chandler']);
      expect(sending.overwrites.map((r) => r.name)).toEqual(['Chandler']);
      await press(sending);
      expect(names(sending)).toContain('Soot Deck');
      expect((w.docs.get(key)!.pages as Obj[])[0].name).toBe('Mine');
    });

    it('asks first about what the warning did not name', async () => {
      await send(['Bloom']);
      const { sending } = await pageOf(['Bloom', 'Waxy']);
      // From another computer, since the page looked.
      await send(['Waxy']);
      edit('Bloom');
      edit('Waxy');
      await press(sending);
      expect([texts('Bloom'), texts('Waxy')]).toEqual([[EDIT], [EDIT]]);
      expect(names(sending)?.sort()).toContain('Waxy');
      await sending.answer('replace');
      expect(texts('Waxy')[0]).toContain('You are waxy.');
    });
  });

  it('a newer bridge gets no warning', async () => {
    await send(['Bloom']);
    const { sending } = await pageOf(['Bloom']);
    expect(sending.overwrites).toEqual([]);
  });

  it('says what stopped it, with the step', async () => {
    const { sending } = await pageOf(['Bloom']);
    w.hooks.before = () => {
      throw new Error('Foundry closed.');
    };
    expect(await press(sending)).toBe(false);
    expect(sending.error).toContain('Foundry closed.');
    expect(sending.working).toBe(false);
  });
});
