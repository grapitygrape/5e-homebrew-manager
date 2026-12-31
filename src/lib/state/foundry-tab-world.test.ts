/**
 * The Foundry tab over the real Send to Foundry page, the app's files, the real
 * comparison and a made-up world: what Update may change of an entry once
 * nothing that was prepared for it is left, what the send noted of that, and an
 * edit made in Foundry on its way into the app and out again.
 */
import {
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
  type Mock,
} from 'vitest';
import { render } from 'svelte/server';
import { emptyOverlay } from '../engine/intake/overlay.ts';
import {
  emptyIntakeState,
  recordHash,
  recordKeyId,
} from '../engine/intake/state.ts';
import { SIDE_ARRAY } from '../engine/intake/families.ts';
import type { IntakeOverlay, IntakeState } from '../engine/intake/index.ts';
import {
  BRIDGE_FEATURES,
  type BridgeClientInfo,
} from '../engine/foundry/types.ts';
import type { SavedEdit } from '../engine/foundry/saved-edits.ts';
import { planFields } from '../engine/foundry/json-edit.ts';
import { movedHashes, type MovedRecord } from '../engine/intake/index.ts';
import type { FieldsEditor } from './foundry-tab.svelte.ts';
import type { Obj } from '../util.ts';
import {
  catalog,
  disk,
  fakeApi,
  readableWorld,
  resetDisk,
} from './fake-world.ts';

const GREYHOLLOW = {
  clientId: 'c',
  world: 'Greyhollow',
  worldId: 'greyhollow',
  origin: 'http://localhost:30000',
  features: Object.values(BRIDGE_FEATURES),
} as BridgeClientInfo;

vi.mock('#lib/state/foundry.svelte.ts', () => ({
  foundry: {
    status: {
      connected: true,
      clients: [GREYHOLLOW],
      allowedOrigins: [],
      refused: [],
    },
  },
}));

vi.mock(
  '#lib/components/parser/codemirror-host.ts',
  () => import('./fake-editor.ts'),
);

const intake = vi.hoisted(() => ({
  overlay: null as unknown,
  state: null as unknown,
  results: {} as Record<string, unknown>,
  calls: [] as unknown[],
  /** Its files can't be written. */
  isFull: false,
}));
vi.mock('#lib/api/index.ts', async (original) => {
  const { fakeApi: api } = await import('./fake-world.ts');
  return {
    ...(await original<object>()),
    ...api,
    isTauri: () => false,
    getCapabilities: async () => null,
    TAURI_CAPABILITIES: {},
    getIntakeFiles: async () =>
      structuredClone({
        ...intake,
        problems: [],
        replied: Object.keys(intake.results),
        canUndo: false,
      }),
    getIntakeOverlay: async () => structuredClone(intake.overlay),
    applyIntakeDecisions: async (
      _f: string,
      overlay: unknown,
      state: unknown,
    ) => Object.assign(intake, { overlay, state }),
    keepIntakePrepared: async (_f: string, moved: MovedRecord) => {
      if (intake.isFull) throw new Error('The disk is full.');
      const { overlay, state } = intake as {
        overlay: IntakeOverlay;
        state: IntakeState;
      };
      Object.assign(intake, movedHashes(overlay, state, [moved]));
    },
    readHomebrewText: async () => typed.text,
    saveHomebrewFile: async (_f: string, text: string) => {
      if (!typed.cut) return type(text);
      typed.text = text.slice(0, typed.cut);
      throw new Error('The disk is full.');
    },
    homebrewRepoFolder: async () => null,
    listBrewDrafts: async () => [],
    getSettings: async () => ({ app: {} }),
    getPreviewData: async () => ({ indexes: {} }),
    getPreviewSiteFiles: async () => ({}),
    findFoundryCopies: async () => ({ copies: [], unread: [] }),
  };
});

/** The file as the creator typed it, for the tests that write to it. */
const typed = {
  text: '',
  /** Why it can't be written; '' when it can. */
  no: '',
  /** It's written, but the editor can't tell. */
  unsure: false,
  /** The editor only shows it. */
  readOnly: false,
  /** How much of it a save writes before the disk is full; 0: all of it. */
  cut: 0,
  /** Runs once it's known whether it can. */
  asked: (): void => undefined,
};
/** As the editor does it (`ParserController.fields`), on `typed`. */
const plan: (
  ...of: Parameters<FieldsEditor['change']>
) => ReturnType<typeof planFields> | { no: string } = (_file, record, sets) =>
  typed.no || typed.readOnly
    ? { no: typed.no || "This file can't be changed from here." }
    : (planFields(typed.text, record, sets) ?? { no: "It isn't as it was." });
const fields: FieldsEditor = {
  canSave: () => !typed.readOnly,
  isWhole: () => true,
  whyNot: async (...of) => {
    const got = plan(...of)!;
    typed.asked();
    return 'no' in got ? got.no : '';
  },
  change: async (...of) => {
    const got = plan(...of)!;
    if ('no' in got) return got;
    type(got.text);
    if (typed.unsure) return { no: 'The server went away.', unsure: true };
    return { before: got.before, after: got.after };
  },
};
/** Save this text as the file. */
function type(text: string): void {
  typed.text = text;
  w.file.brew = JSON.parse(text) as Obj;
}

const { updateEntry } = await import('../foundry-update.ts');
const { backText, stayText } = await import('./entry-update.svelte.ts');
const { FoundryTab } = await import('./foundry-tab.svelte.ts');
const { ParserController } = await import('./parser-controller.svelte.ts');
const { SendPage } = await import('./send-page.svelte.ts');
const { default: UpdateCard } =
  await import('#lib/components/parser/foundry-tab/UpdateCard.svelte');

const AT = '2026-12-20T12:00:00Z';
const SPARK = { prop: 'spell', name: 'Tallow Spark', source: 'TTR' };
const CANDLE = { prop: 'item', name: 'Cinderwax Candle', source: 'TTR' };
type Key = typeof SPARK;
/** Its two features are what's prepared of it. */
const CHANDLER = { prop: 'class', name: 'Chandler', source: 'TTR' };
const FEATURES = ['Hot Wax', 'Snuff'].map((name, i) => ({
  prop: 'classFeature',
  name,
  source: 'TTR',
  className: CHANDLER.name,
  classSource: 'TTR',
  level: i + 1,
}));
/** A subclass can add spells to its class's list, in the Spell Lists journal. */
const FURY = {
  prop: 'subclass',
  name: 'Guild of Fury',
  source: 'TTR',
  className: CHANDLER.name,
  classSource: 'TTR',
};
const RAGE = {
  prop: 'subclassFeature',
  name: 'Waxen Rage',
  source: 'TTR',
  className: CHANDLER.name,
  classSource: 'TTR',
  subclassShortName: 'Fury',
  subclassSource: 'TTR',
  level: 3,
};
/** What is asked about of an entry, when that isn't the entry alone. */
const PARTS = new Map<Key, Key[]>([
  [CHANDLER, FEATURES],
  [FURY, [FURY, RAGE]],
]);

const spark = (text: string, more: Obj = {}): Obj => ({
  name: SPARK.name,
  source: 'TTR',
  level: 1,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 30 } },
  components: { v: true },
  duration: [{ type: 'instant' }],
  entries: [text],
  ...more,
});
/** The exporter makes a save of this by itself. */
const burning = (start: string, dice = '2d6') =>
  spark(
    `${start} The target makes a Dexterity saving throw, taking {@damage ${dice}} fire damage on a failed save.`,
    { savingThrow: ['dexterity'], damageInflict: ['fire'] },
  );
const candle = (text: string, more: Obj = {}): Obj => ({
  name: CANDLE.name,
  source: 'TTR',
  rarity: 'uncommon',
  wondrous: true,
  entries: [text],
  ...more,
});

let w: ReturnType<typeof readableWorld>;
beforeEach(() => {
  resetDisk();
  w = readableWorld({
    _meta: {
      sources: [{ json: 'TTR', abbreviation: 'TTR', full: 'The Tallow Road' }],
    },
  });
  const { io } = w;
  fakeApi.readHomebrewFile.mockImplementation(io.read);
  fakeApi.getItemPrices.mockResolvedValue({ rows: [] });
  fakeApi.getFoundryWorldInfo.mockImplementation(io.worldInfo);
  fakeApi.openFoundryPack.mockImplementation(io.openPack);
  fakeApi.writeFoundryPack.mockImplementation(io.writePack);
  fakeApi.readFoundryPack.mockImplementation(io.readPack!);
  Object.assign(intake, {
    overlay: emptyOverlay(),
    state: emptyIntakeState(),
    results: {},
    calls: [],
    isFull: false,
  });
  Object.assign(typed, {
    text: '',
    no: '',
    unsure: false,
    readOnly: false,
    cut: 0,
    asked: () => undefined,
  });
});

/** The one entry the file has. */
let key: Key;
const write = (of: Key, record: Obj): void => {
  key = of;
  w.file.brew[of.prop] = [record];
};
const record = () => (w.file.brew[key.prop] as Obj[])[0];
/** The class, each feature with this text. */
const writeClass = (text: string): void => {
  write(CHANDLER, {
    name: CHANDLER.name,
    source: 'TTR',
    hd: { number: 1, faces: 8 },
    proficiency: ['con', 'wis'],
    startingProficiencies: {},
    classFeatures: FEATURES.map((f) => `${f.name}|Chandler|TTR|${f.level}`),
  });
  w.file.brew.classFeature = FEATURES.map(({ prop: _, ...f }) => ({
    ...f,
    entries: [text],
  }));
};

/** What of the entry is asked about, with its text as it is now. */
const asked = () =>
  (PARTS.get(key) ?? [key]).map((k) => {
    const all = w.file.brew[k.prop] as Obj[];
    const hash = recordHash(all.find((r) => r.name === k.name)!);
    return { id: recordKeyId(k), key: k, hash };
  });

/** How the last request about it went. */
function answered(status: 'accepted' | 'invalid'): void {
  const records = asked();
  const ids = records.map((r) => r.id);
  intake.state = {
    ...emptyIntakeState(),
    records: Object.fromEntries(
      records.map((r) => [r.id, { ...r, status, call: 'c1', at: AT }]),
    ),
    calls: { c1: { id: 'c1', records: ids, sentAt: AT, repliedAt: AT } },
  } as unknown as IntakeState;
  intake.calls = [
    { id: 'c1', kind: key.prop, label: 'All', families: [], records },
  ];
  const verdict = status === 'invalid' ? 'invalid' : 'change';
  const none = {
    errors: [],
    warnings: [],
    flags: [],
    leftOut: [],
    quotes: [],
    proposed: {},
  };
  intake.results = {
    c1: {
      call: 'c1',
      checkedAt: AT,
      errors: [],
      records: records.map((r) => ({
        id: r.id,
        key: r.key,
        verdict,
        why: '',
        ...none,
      })),
    },
  };
}
/** It was prepared, with this for Foundry in each part. */
function prepared(data: Obj): void {
  answered('accepted');
  const made = { call: 'c1', dnd5e: '6.1.2', acceptedAt: AT, why: '' };
  const records = asked().map((r) => {
    const { prop, ...named } = r.key;
    const side = { array: SIDE_ARRAY[prop], entry: { ...named, ...data } };
    return [r.id, { ...r, ...made, side }];
  });
  intake.overlay = {
    ...emptyOverlay(),
    records: Object.fromEntries(records),
  } as IntakeOverlay;
}
const COLD_SAVE = {
  type: 'save',
  foundryId: 'drip',
  save: { ability: ['con'], dc: { calculation: 'spellcasting' } },
  damage: {
    onSave: 'half',
    parts: [{ number: 4, denomination: 6, types: ['cold'] }],
  },
};
const DRIP = { activities: [{ ...COLD_SAVE, name: 'Drip' }] };
/** Only its values tell it from the save the exporter makes. */
const NAMELESS = { activities: [COLD_SAVE] };

const settle = () => new Promise((r) => setTimeout(r, 5));
/** The tab with the cursor in the entry, and the world read. */
async function resting(
  editor: Pick<
    ConstructorParameters<typeof FoundryTab>[0],
    'saveFirst' | 'fields'
  > = { saveFirst: async () => '', ...(typed.text && { fields }) },
) {
  const page = new SendPage('Tallow.json');
  const tab = new FoundryTab({ page, ...editor });
  await tab.read(1);
  await page.checkWorld(GREYHOLLOW);
  tab.follow({ prop: key.prop, entity: record(), dirty: false });
  return tab;
}
/** The same with its Update card open, compared. */
async function opened(...of: Parameters<typeof resting>) {
  const tab = await resting(...of);
  tab.open = 'update';
  await tab.updating.compareOnce();
  expect(tab.updating.problem).toBe('');
  return tab;
}
type Tab = Awaited<ReturnType<typeof opened>>;
/** All of it, whatever is there. `says`: why it stops. */
async function send(says = '') {
  const tab = await opened();
  tab.open = 'send';
  await tab.send([], { replace: true });
  await settle();
  expect(tab.sendError).toContain(says);
  if (!says) expect(tab.sendError).toBe('');
}
async function update(says = '') {
  const tab = await opened();
  expect(tab.updating.canUpdate).toBe(true);
  await tab.updating.update();
  await settle();
  expect(tab.updating.result?.error).toContain(says);
  if (!says) expect(tab.updating.result?.error).toBe('');
}
/** What the open Update card says, without tags. */
const cardText = (tab: Tab) =>
  render(UpdateCard, { props: { tab, onopen: () => {} } })
    .body.replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ');
const updateLine = (tab: Tab) => tab.cards.find((c) => c.id === 'update')!.line;
const system = () => w.named(key.name)[0].system as Obj;
const buttons = () =>
  Object.values((system().activities ?? {}) as Obj) as Obj[];
const line = () => Object.values(Object.values(disk.log.worlds)[0].rows)[0];

/** Update waits for Prepare, and pressed all the same it writes nothing. */
async function isHeld() {
  const before = structuredClone([...w.docs]);
  const tab = await opened();
  // The page itself dropped what was prepared.
  expect((intake.overlay as IntakeOverlay).records).toEqual({});
  expect(updateLine(tab)).toBe('Look over the new text first');
  expect(tab.updating.canUpdate).toBe(false);
  await tab.updating.update();
  expect([...w.docs]).toEqual(before);
  return tab;
}

describe('an entry sent with what was prepared, once the answer to its new text failed', () => {
  it.each([
    {
      // The exporter makes its own version of it, so nothing would go missing.
      what: 'its save and damage',
      of: SPARK,
      data: NAMELESS as Obj,
      texts: [burning('Wax drips.'), burning('Hot wax drips.')],
      sent: {
        activities: { dripxxxxxxxxxxxx: { save: { ability: ['con'] } } },
      },
      lists: ['Save', 'Damage'],
    },
    {
      what: 'its uses',
      of: CANDLE,
      data: {
        system: {
          uses: { max: '3', recovery: [{ period: 'lr', type: 'recoverAll' }] },
        },
      } as Obj,
      texts: [candle('It burns.'), candle('It burns hot.')],
      sent: { uses: { max: '3' } },
      lists: ['Charges'],
    },
    {
      what: 'its type',
      of: CANDLE,
      data: { system: { type: { value: 'trinket' } } } as Obj,
      texts: [candle('It burns.'), candle('It burns hot.')],
      sent: { type: { value: 'trinket' } },
      lists: ['Type'],
    },
  ])('keeps $what until it is to go as text', async (c) => {
    write(c.of, c.texts[0]);
    prepared(c.data);
    await send();
    expect(system()).toMatchObject(c.sent);
    write(c.of, c.texts[1]);
    answered('invalid');
    const tab = await isHeld();

    await tab.asTextOnly(recordKeyId(key));
    await tab.updating.compareOnce();
    expect(updateLine(tab)).toMatch(/changes to send/);
    expect(tab.updating.comparison!.differences.map((d) => d.what)).toEqual(
      expect.arrayContaining(c.lists),
    );
    await update();
    expect(system()).not.toMatchObject(c.sent);
  });
});

describe('an entry sent as text, then prepared, of which not all was noted', () => {
  const burns = (start: string) =>
    `${start} A creature makes a DC 13 Dexterity saving throw, taking {@damage 2d6} fire damage on a failed save.`;
  /** Sent as text, then prepared; the line it has. */
  const ready = async () => {
    writeClass(burns('Wax drips.'));
    await send();
    prepared({
      system: { uses: { max: '3' } },
      activities: [
        {
          ...COLD_SAVE,
          save: { ability: ['con'], dc: { calculation: '', formula: '15' } },
        },
      ],
    });
    expect(line().prepared).toBe(false);
    return structuredClone(line());
  };
  const refused = () => void w.refuse.add('Snuff');
  /** Foundry goes away once it has written, before it says so. */
  const lost = () =>
    void (w.hooks.written = () => void (w.state.closed = true));
  const AWAY = 'Foundry went away.';
  it.each([
    { what: 'a send Foundry took part of', go: send, fails: refused },
    { what: 'an update Foundry took part of', go: update, fails: refused },
    {
      what: "an update whose copies couldn't be saved",
      go: update,
      fails: () => void (disk.noCopies = true),
    },
    { what: 'a send without an answer', go: send, fails: lost, says: AWAY },
    { what: 'an update without one', go: update, fails: lost, says: AWAY },
  ])('$what: only the mark on its line is new', async (c) => {
    const before = await ready();
    c.fails();
    await c.go(c.says);
    w.refuse.clear();
    disk.noCopies = false;
    w.hooks.written = () => undefined;
    w.state.closed = false;
    expect(w.named('Hot Wax')[0].system).toMatchObject({ uses: { max: '3' } });
    expect(line()).toStrictEqual({ ...before, prepared: true });

    writeClass(burns('Hot wax drips.'));
    answered('invalid');
    await isHeld();
  });

  it.each([
    { what: 'a send', go: send },
    { what: 'an update', go: update },
  ])("$what writes nothing when that can't be noted", async ({ go }) => {
    const before = await ready();
    const docs = structuredClone([...w.docs]);
    disk.noLog = true;
    await go('The disk is full.');
    expect([...w.docs]).toEqual(docs);
    expect(line()).toStrictEqual(before);
  });

  it('an update that leaves everything as it is adds no mark', async () => {
    await ready();
    const { comparison } = (await opened()).updating;
    const none = comparison!.differences.map((d) => [d.id, 'foundry']);
    await updateEntry(comparison!, Object.fromEntries(none));
    expect(line().prepared).toBe(false);
  });
});

describe('an update that writes only the spells a subclass adds', () => {
  const adds = (...names: string[]) => [
    { expanded: { s1: names.map((n) => `${n}|TTR`) } },
  ];
  const writeFury = (text: string, more: Obj = {}): void => {
    const { prop: _, ...named } = FURY;
    const { prop: __, ...feature } = RAGE;
    write(FURY, {
      ...named,
      shortName: 'Fury',
      subclassFeatures: ['Waxen Rage|Chandler|TTR|Fury|TTR|3'],
      ...more,
    });
    w.file.brew.subclassFeature = [{ ...feature, entries: [text] }];
    w.file.brew.spell = ['Tallow Spark', 'Snuff Out'].map((name) => ({
      ...spark('Wax drips.'),
      name,
    }));
  };
  const USES = { uses: { max: '3' } };
  /** How many spells the journal adds. */
  const added = () => {
    const pages = w.named('Spell Lists').flatMap((d) => d.pages as Obj[]);
    return pages.flatMap((p) => (p.system as Obj).spells).length;
  };
  /** What it wrote, by compendium. */
  async function updated(): Promise<string[]> {
    w.log.length = 0;
    await update();
    return w.log.filter((l) => l.action === 'write').map((l) => l.pack);
  }
  async function isSent(): Promise<void> {
    const { page, updating, row } = await opened();
    expect(page!.inWorld(row!).is).toBe('sent');
    expect(updating.comparison!.differences).toEqual([]);
  }

  it.each([
    {
      what: 'no mark',
      ready: async () => {
        prepared({ system: USES });
        await send();
        delete line().prepared;
      },
    },
    {
      what: 'the mark of text',
      ready: async () => {
        await send();
        expect(line().prepared).toBe(false);
        // The GM had made by hand what is prepared now, so nothing of it is left to write.
        for (const { name } of [FURY, RAGE])
          w.edit(name, ({ system: s }) => {
            const its = s as Obj;
            its.uses = { ...(its.uses as Obj), ...USES.uses };
          });
        prepared({ system: USES });
      },
    },
  ])('keeps its new line, which had $what', async ({ ready }) => {
    writeFury('It burns.', { additionalSpells: adds('Tallow Spark') });
    await ready();
    const before = structuredClone(line());
    writeFury('It burns.', {
      additionalSpells: adds('Tallow Spark', 'Snuff Out'),
    });
    // Spells written by hand are asked about first, as an answer could go over them.
    expect((await opened()).updating.canUpdate).toBe(false);
    prepared({ system: USES });
    expect(await updated()).toEqual(['world.spellList']);
    expect(added()).toBe(2);
    expect(line().hash).not.toBe(before.hash);
    expect(line().at > before.at).toBe(true);
    expect(line().prepared).toBe(true);
    await isSent();
  });

  it('marks the new line too: the spells can be what was prepared', async () => {
    writeFury('It burns.');
    await send();
    prepared({});
    const { records } = intake.overlay as IntakeOverlay;
    const value = adds('Tallow Spark');
    Object.assign(records[recordKeyId(FURY)], {
      native: [{ field: 'additionalSpells', value, quote: '' }],
    });
    expect(await updated()).toEqual(['world.spellList']);
    expect(added()).toBe(1);
    await isSent();

    writeFury('It burns hot.');
    answered('invalid');
    await isHeld();
    expect(added()).toBe(1);
  });
});

describe('an entry sent as text', () => {
  const types = () => buttons().map((a) => a.type);
  it.each([
    {
      what: 'a spell whose damage is gone',
      of: SPARK,
      sent: [burning('Wax drips.'), ['save']] as const,
      now: [spark('Wax drips.'), ['utility']] as const,
    },
    {
      what: 'an item whose spells are gone',
      of: CANDLE,
      sent: [
        candle('You can cast a spell.', { attachedSpells: ['light'] }),
        ['utility'],
      ] as const,
      now: [candle('It is just wax.'), []] as const,
    },
  ])('can be updated as text: $what', async ({ of, sent, now }) => {
    write(of, sent[0]);
    await send();
    expect(types()).toEqual(sent[1]);
    write(of, now[0]);
    const tab = await opened();
    expect(updateLine(tab)).toMatch(/changes to send/);
    expect(tab.updating.wentAsText).toBe(true);
    await update();
    expect(types()).toEqual(now[1]);
  });
});

it('a line from before sends noted it: only what would go for good is kept', async () => {
  const unmarked = () => delete line().prepared;
  write(SPARK, spark('Wax drips.'));
  prepared(DRIP);
  await send();
  unmarked();
  write(SPARK, spark('Hot wax drips.'));
  answered('invalid');
  const held = await isHeld();
  expect(held.updating.wentAsText).toBe(false);

  write(SPARK, burning('Wax drips.'));
  prepared(NAMELESS);
  await send();
  unmarked();
  write(SPARK, burning('Hot wax drips.'));
  answered('invalid');
  await update();
  expect(line()).not.toHaveProperty('prepared');
});

it('the note outlasts an update, comes with one that takes what was prepared, and is made anew by a send', async () => {
  write(SPARK, spark('Wax drips.'));
  await send();
  expect(line().prepared).toBe(false);
  write(SPARK, spark('Hot wax drips.'));
  await update();
  expect(line().prepared).toBe(false);

  prepared(DRIP);
  await update();
  expect(line().prepared).toBe(true);
  const { updating } = await opened();
  await updating.readUndo();
  await updating.undo();
  expect(line().prepared).toBe(false);
  await update();
  expect(line().prepared).toBe(true);
  write(SPARK, spark('Cold wax drips.'));
  intake.overlay = emptyOverlay();
  intake.state = emptyIntakeState();
  intake.results = {};
  intake.calls = [];
  expect((await opened()).updating.canUpdate).toBe(false);
  await send();
  expect(line().prepared).toBe(false);
});

describe('an entry resting under the cursor', () => {
  const comparisons = () => fakeApi.getFoundryWorldInfo.mock.calls.length;
  /** As long as the pane has it compared once more. How many comparisons that took. */
  async function rested(tab: Tab): Promise<number> {
    const start = comparisons();
    for (let before = -1; before < comparisons() && before < start + 9;) {
      before = comparisons();
      await tab.updating.compareOnce();
    }
    return comparisons() - start;
  }
  /** Compendiums are found by the book's first source, as the bridge does. */
  const bySource = () =>
    fakeApi.openFoundryPack.mockImplementation((...ask) => {
      const { source, key: type } = ask[5];
      const own = source === 'TTR' ? type : `${type}-${source}`;
      return w.io.openPack(ask[0], ask[1], ask[2], ask[3], ask[4], {
        ...ask[5],
        key: own,
      });
    });
  const sources = (...all: string[]) =>
    void (w.file.brew._meta = {
      sources: all.map((json) => ({ json, abbreviation: json, full: json })),
    });

  /** The cursor on the spell, whose compendium is another by the log than by its line. */
  async function inTwo(): Promise<Tab> {
    bySource();
    write(SPARK, spark('Wax drips.'));
    await send();
    const other = { ...spark('It is dark.'), name: 'Snuff Out' };
    sources('NEW', 'TTR');
    write({ ...SPARK, name: other.name }, other);
    w.file.brew.spell = [other, spark('Wax drips.')];
    await send();
    expect(new Set([...w.docs.keys()].map((k) => k.split('/')[0]))).toEqual(
      new Set(['world.spell', 'world.spell-NEW']),
    );

    key = SPARK;
    w.file.brew.spell = [
      spark('Hot wax drips.'),
      other,
      { ...spark('It smells of honey.'), name: 'Beeswax Balm' },
    ];
    return resting();
  }

  it('whose compendium is another by the log than by its line is compared, and that is it', async () => {
    const tab = await inTwo();
    const read = vi.spyOn(tab.page!, 'checkWorld');
    expect(await rested(tab)).toBeLessThanOrEqual(2);
    expect(read).toHaveBeenCalledTimes(1);
    expect(tab.updating.isCurrent).toBe(true);
    expect(tab.cards.map((c) => c.line)).toEqual(
      expect.arrayContaining([
        'Removed in Foundry',
        'Not in Greyhollow any more',
      ]),
    );
    // Nor once the world was read again.
    await tab.page!.checkWorld(GREYHOLLOW);
    expect(await rested(tab)).toBe(0);
    expect(tab.updating.isCurrent).toBe(true);

    // Without the second one, it's looked for in the first.
    w.drop('world.spell-NEW');
    await tab.page!.checkWorld(GREYHOLLOW);
    expect(await rested(tab)).toBe(1);
    expect(updateLine(tab)).toBe('2 changes to send');
  });

  const slow = (fn: Mock, ms: number) => {
    const answer = fn.getMockImplementation()!;
    fn.mockImplementation(async (...ask) => {
      await new Promise((r) => setTimeout(r, ms));
      return answer(...ask);
    });
  };
  /** The pane is on screen for a while: only another text to compare is news to it. */
  async function watched(tab: Tab, forMs = 12_000): Promise<void> {
    let asked = '';
    let callOff = () => {};
    for (let ms = 0; ms < forMs; ms += 20) {
      if (asked !== tab.updating.toCompare) {
        callOff();
        asked = tab.updating.toCompare;
        callOff = tab.updating.compareSoon();
      }
      await vi.advanceTimersByTimeAsync(20);
    }
  }

  it("isn't left on Checking… when a slow list of the world comes in while it's compared", async () => {
    const tab = await inTwo();
    const page = tab.page!;
    await rested(tab);
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    slow(catalog.packs, 700);
    slow(fakeApi.getFoundryWorldInfo, 500);
    const balm = page.rows.find((r) => r.name === 'Beeswax Balm')!;
    void page.sendOnly(balm, GREYHOLLOW);
    const start = comparisons();
    await watched(tab);
    expect(w.named(balm.name)).toHaveLength(1);
    expect(tab.updating.isCurrent).toBe(true);
    expect(updateLine(tab)).toBe('Not in Greyhollow any more');
    // The send's own, and at most three of the entry.
    expect(comparisons() - start).toBeLessThanOrEqual(4);
  });

  it('nor when one comes in while its version is noted', async () => {
    write(SPARK, spark('Wax drips.'));
    await send();
    line().hash = 'as it was';
    const tab = await resting();
    const page = tab.page!;
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    slow(catalog.packs, 700);
    const noting = vi.spyOn(page, 'noting');
    const { noting: note } = SendPage.prototype;
    noting.mockImplementation((to, about, fn) =>
      note.call(page, to, about, async () => {
        await fn();
        // Someone deletes it, and the world is read again.
        if (w.named(SPARK.name).length) w.remove(SPARK.name);
        await page.checkWorld(GREYHOLLOW);
      }),
    );
    const start = comparisons();
    await watched(tab);
    expect(noting).toHaveBeenCalledTimes(1);
    expect(tab.updating.isCurrent).toBe(true);
    expect(updateLine(tab)).toBe('Not in Greyhollow any more');
    // The first, the one that notes, and once more.
    const all = comparisons() - start;
    expect(all).toBeLessThanOrEqual(3);
    await watched(tab);
    expect(comparisons() - start).toBe(all);
  });
});

describe('a book whose first source or edition is another now', () => {
  const isAbout = (edition: string | undefined, ...all: string[]) =>
    void (w.file.brew._meta = {
      ...(edition && { edition }),
      sources: [...new Set(all)].map((json) => ({
        json,
        abbreviation: json,
        full: json,
      })),
    });
  /** How each entry stands, once the file is read again. */
  async function stand() {
    const tab = await resting();
    return Object.fromEntries(
      tab.page!.rows.map((r) => [r.name, tab.page!.inWorld(r).is]),
    );
  }
  beforeEach(async () => {
    isAbout(undefined, 'TTR', 'NEW');
    writeClass('Wax drips.');
    // The older rules, whatever the book is for.
    w.file.brew.item = [candle('It burns.', { edition: 'classic' })];
    w.file.brew.table = [
      {
        name: 'Drips',
        source: 'TTR',
        colLabels: ['d2', 'Drip'],
        rows: [
          ['1', 'Hot'],
          ['2', 'Cold'],
        ],
      },
    ];
    write(SPARK, spark('Wax drips.'));
    const { page } = await resting();
    page!.tickAll(true);
    await page!.send(GREYHOLLOW);
    await settle();
  });

  it.each([
    {
      what: 'first source',
      edition: undefined,
      first: 'NEW',
      candleIs: 'changed',
      has: { book: 'NEW', rules: '2014' },
    },
    {
      what: 'edition',
      edition: 'one',
      first: 'TTR',
      candleIs: 'sent',
      has: { book: 'TTR', rules: '2024' },
    },
  ])(
    'has the entries whose documents name another $what changed since sent, until they went again',
    async ({ edition, first, candleIs, has }) => {
      const all = {
        [SPARK.name]: 'sent',
        Chandler: 'sent',
        [CANDLE.name]: 'sent',
        Drips: 'sent',
      };
      expect(await stand()).toEqual(all);
      isAbout(edition, first, 'TTR', 'NEW');
      const changed = { ...all, Chandler: 'changed', [CANDLE.name]: candleIs };
      expect(await stand()).toEqual({ ...changed, [SPARK.name]: 'changed' });
      expect(updateLine(await opened())).toBe('1 change to send');
      await update();
      expect(system().source).toMatchObject(has);
      expect(await stand()).toEqual(changed);
    },
  );

  it.each([
    ['first source', undefined, 'NEW'],
    ['edition', 'one', 'TTR'],
  ])(
    'with another %s, what the last send and update came to are of an earlier version',
    async (_what, edition, first) => {
      const did = {
        send: (tab: Tab) => tab.send([], { replace: true }),
        update: (tab: Tab) => tab.updating.update(),
      };
      for (const [card, press] of Object.entries(did)) {
        isAbout(undefined, 'TTR', 'NEW');
        w.file.brew.spell = [spark(`Wax drips, before the ${card}.`)];
        const tab = await opened();
        tab.open = card as keyof typeof did;
        await press(tab);
        await settle();
        expect(tab.lastWritten?.did).toBe(card);
        isAbout(edition, first, 'TTR', 'NEW');
        await tab.read(2);
        expect(tab.lastWritten).toBeNull();
      }
    },
  );

  it('changes nothing for one that was sent before the log knew it', async () => {
    for (const l of Object.values(Object.values(disk.log.worlds)[0].rows))
      delete l.source;
    isAbout('one', 'NEW', 'TTR');
    expect(new Set(Object.values(await stand()))).toEqual(new Set(['sent']));
  });
});

describe('a creature that brings a feature which summons it', () => {
  const HOUND = { prop: 'monster', name: 'Tin Hound', source: 'TTR' };
  const hound = (): Obj => ({
    name: HOUND.name,
    source: 'TTR',
    size: ['M'],
    type: 'construct',
    ac: [13],
    hp: { special: '5 + five times your chandler level' },
    speed: { walk: 40 },
    ...{ str: 14, dex: 14, con: 12, int: 3, wis: 10, cha: 1 },
    passive: 10,
    cr: '1',
  });
  const feature = () => w.named('Summon Tin Hound');
  const button = () =>
    Object.values((feature()[0].system as Obj).activities as Obj)[0] as Obj;
  const hp = () => (button().bonuses as Obj).hp;

  it('has an edit of that feature saved, and sent again with it', async () => {
    const summons = {
      type: 'summon',
      foundryId: 'call',
      activation: { type: 'action' },
      profiles: [{ uuid: '@creature[Tin Hound|TTR]' }],
      bonuses: { hp: '5 + 5 * @classes.chandler.levels' },
    };
    write(HOUND, hound());
    prepared({ activities: [summons] });
    await send();
    expect(hp()).toBe('5 + 5 * @classes.chandler.levels');
    // The creature it places is the one that was sent.
    const [{ uuid }] = button().profiles as Obj[];
    expect(uuid).toContain(String(w.named(HOUND.name)[0]._id));

    w.edit('Summon Tin Hound', (d) => {
      const [a] = Object.values((d.system as Obj).activities as Obj) as Obj[];
      (a.bonuses as Obj).hp = '7 + 5 * @classes.chandler.levels';
    });
    const tab = await opened();
    const { differences } = tab.comparison!;
    expect(differences.map((d) => [d.under, d.pick])).toEqual([
      ['foundry', 'foundry'],
    ]);
    tab.updating.keepInApp(differences[0].id, true);
    await tab.update();
    await settle();
    expect(tab.updating.result).toMatchObject({ error: '', saved: 1 });
    await send();
    expect(hp()).toBe('7 + 5 * @classes.chandler.levels');
    expect(feature()).toHaveLength(1);
  });
});

describe('an edit made in Foundry', () => {
  beforeEach(() => write(SPARK, spark('Wax drips on a creature.')));
  const doc = () => w.named(SPARK.name)[0];
  const range = () => ((doc().system as Obj).range as Obj).value;
  const reach = (feet: string) =>
    w.edit(
      SPARK.name,
      (d) => void (((d.system as Obj).range as Obj).value = feet),
    );
  /** Sent, then its range changed in Foundry. */
  async function edited() {
    await send();
    reach('60');
    return opened();
  }
  const listed = (tab: Tab) =>
    tab.comparison!.differences.map((d) => [d.what, d.under, d.pick]);
  const tick = (tab: Tab, what: string) =>
    tab.updating.keepInApp(
      tab.comparison!.differences.find((d) => d.what === what)!.id,
      true,
    );
  const update = async (tab: Tab) => {
    await tab.update();
    await settle();
    await tab.updating.compareOnce();
  };

  it('is saved in the app, goes with every later update, and leaves with Remove', async () => {
    const tab = await edited();
    expect(listed(tab)).toEqual([['Range', 'foundry', 'foundry']]);
    expect([tab.keep, tab.updating.canUpdate]).toEqual([{}, false]);
    tick(tab, 'Range');
    expect(Object.values(tab.keep)).toEqual([true]);
    w.log.length = 0;
    await update(tab);
    expect(tab.updating.result).toMatchObject({ error: '', saved: 1 });
    expect(disk.edits).toHaveLength(1);
    // Foundry has it already.
    expect(w.log).toEqual([]);
    expect(tab.page!.inWorld(tab.row!).is).toBe('sent');
    // Not an edit any more: the file has it too.
    expect(listed(tab)).toEqual([]);
    expect(updateLine(tab)).toBe('Up to date');

    write(SPARK, spark('Hot wax drips on a creature.'));
    const later = await opened();
    expect(listed(later).map(([what]) => what)).toEqual(['Description']);
    await update(later);
    expect(JSON.stringify(doc())).toContain('Hot wax');
    expect(range()).toBe('60');

    expect(later.savedEdits).toMatchObject([
      { edit: { what: 'Range' }, aside: false },
    ]);
    await later.removeEdit(later.savedEdits[0].edit.id);
    expect([later.savedEdits, disk.edits]).toEqual([[], []]);
    // The last update had it, so now it's the file that differs.
    await later.updating.compareOnce();
    expect(listed(later)).toEqual([['Range', 'file', 'file']]);
    expect(updateLine(later)).toBe('1 change to send');
    await update(later);
    expect(range()).toBe('30');
    expect(updateLine(later)).toBe('Up to date');
  });

  it('is undone too when the update stopped before Foundry', async () => {
    const tab = await edited();
    tick(tab, 'Range');
    w.hooks.before = () => {
      if (disk.edits.length) throw new Error('Foundry went away.');
    };
    await tab.update();
    w.hooks.before = () => undefined;
    await settle();
    await tab.updating.readUndo();
    expect(tab.updating.takesBack).toMatchObject({ saved: 1 });
    await tab.undo();
    await settle();
    expect(tab.updating.result).toMatchObject({ error: '', saved: 1 });
    expect(disk.edits).toEqual([]);
    expect(range()).toBe('60');
  });

  it("stays saved when the update stops after that, and is Foundry's again once removed", async () => {
    const tab = await edited();
    tick(tab, 'Range');
    w.hooks.before = () => {
      if (disk.edits.length) throw new Error('Foundry went away.');
    };
    await tab.update();
    expect(tab.updating.result).toMatchObject({
      error: 'Foundry went away.',
      saved: 1,
    });
    expect(disk.edits).toHaveLength(1);
    w.hooks.before = () => undefined;
    await tab.removeEdit(disk.edits[0].id);
    await tab.updating.compareOnce();
    expect(listed(tab)).toEqual([['Range', 'foundry', 'foundry']]);
    expect(updateLine(tab)).toBe('Up to date');
  });

  /** Nothing is left to press, and nothing says there is. */
  const isSettled = (tab: Tab) => {
    expect(tab.page!.inWorld(tab.row!).is).toBe('sent');
    expect(updateLine(tab)).toBe('Up to date');
    expect(tab.updating.canUpdate).toBe(false);
  };

  describe('needs no press once the file has nothing left to send', () => {
    it('when Foundry went away after it was saved', async () => {
      const tab = await edited();
      const { at } = tab.page!.inWorld(tab.row!);
      tick(tab, 'Range');
      w.hooks.before = () => {
        if (disk.edits.length) throw new Error('Foundry went away.');
      };
      await tab.update();
      await settle();
      w.hooks.before = () => undefined;
      w.log.length = 0;
      await tab.updating.compareOnce();
      isSettled(tab);
      expect(w.log).toEqual([]);
      // It wasn't sent again.
      expect(tab.page!.inWorld(tab.row!).at).toBe(at);
      // What the update came to is still told.
      expect(tab.updating.result).toMatchObject({ saved: 1 });
      expect(range()).toBe('60');
    });

    it('when something else was edited in Foundry between the save and the write', async () => {
      const tab = await edited();
      tick(tab, 'Range');
      w.hooks.before = () => {
        if (disk.edits.length && (doc().system as Obj).level !== 2)
          w.edit(SPARK.name, (d) => void ((d.system as Obj).level = 2));
      };
      await tab.update();
      await settle();
      w.hooks.before = () => undefined;
      expect(tab.updating.moved).toBe('foundry');
      const were = listed(tab);
      expect(were).toEqual([['Level', 'foundry', 'foundry']]);
      w.log.length = 0;
      // And once more while that is noted: then that is listed first.
      w.hooks.before = () => {
        if (tab.page!.sending !== null)
          w.edit(SPARK.name, (d) => void ((d.system as Obj).level = 3));
        w.hooks.before = () => undefined;
      };
      const asked = tab.updating.toCompare;
      await tab.updating.compareOnce();
      expect(tab.page!.inWorld(tab.row!).is).toBe('changed');
      expect(tab.comparison!.differences[0].foundry).toContain('3');
      expect(tab.updating.moved).toBe('foundry');
      expect(tab.updating.movedAfter.saved).toBe(1);
      expect(tab.updating.toCompare).toBe(asked);
      await tab.updating.compareOnce();
      isSettled(tab);
      expect(w.log).toEqual([]);
      expect(tab.updating.moved).toBe('foundry');
      expect(listed(tab)).toEqual(were);
      // The same when it's looked at again.
      expect(listed(await opened())).toEqual(were);
    });

    it('when an edit that was no longer used is removed', async () => {
      const tab = await edited();
      tick(tab, 'Range');
      await update(tab);
      const range45 = { type: 'point', distance: { type: 'feet', amount: 45 } };
      write(SPARK, spark('Wax drips on a creature.', { range: range45 }));
      const later = await opened();
      later.updating.pick(later.comparison!.differences[0].id, 'file');
      await update(later);
      expect(range()).toBe('45');
      expect(later.page!.inWorld(later.row!).is).toBe('sent');
      await later.removeEdit(later.savedEdits[0].edit.id);
      w.log.length = 0;
      await later.updating.compareOnce();
      isSettled(later);
      expect(w.log).toEqual([]);
      // Undo is still of the update before, and has nothing to ask.
      await later.updating.readUndo();
      await later.undo();
      expect(later.updating.asksUndo).toBe(false);
      expect(range()).toBe('60');
    });
  });

  describe('and the version the log has of the entry is another', () => {
    /** Sent and edited, in a log that has an older version of it. */
    const outdated = async () => {
      await send();
      reach('60');
      line().hash = 'older';
    };
    const standsAs = (tab: Tab) => tab.page!.inWorld(tab.row!).is;

    it("says nothing else when that can't be noted, and tries at the next comparison", async () => {
      await outdated();
      for (const no of ['noLog', 'noCopies', 'noUndo'] as const) {
        disk[no] = true;
        const tab = await opened();
        expect([standsAs(tab), updateLine(tab)]).toEqual([
          'changed',
          'Up to date',
        ]);
        expect([tab.problem, tab.updating.result]).toEqual(['', null]);
        disk[no] = false;
        // Not over and over.
        const asked = tab.updating.toCompare;
        await tab.updating.compareOnce();
        expect([standsAs(tab), tab.updating.toCompare]).toEqual([
          'changed',
          asked,
        ]);
        await tab.compare();
        isSettled(tab);
        line().hash = 'older';
      }
    });

    it('is tried once more when Foundry changed meanwhile, not for as long as it does', async () => {
      await outdated();
      let feet = 60;
      const tab = await resting();
      w.hooks.before = () => {
        if (tab.page!.sending !== null) reach(String(++feet));
      };
      for (let n = 0; n < 6; n++) await tab.updating.compareOnce();
      const asked = tab.updating.toCompare;
      const edits = feet;
      await tab.updating.compareOnce();
      expect([feet, tab.updating.toCompare]).toEqual([edits, asked]);
      expect(updateLine(tab)).toBe('Up to date');
      w.hooks.before = () => undefined;
      await tab.compare();
      isSettled(tab);
    });

    it('waits for what runs in the book', async () => {
      await outdated();
      const tab = await resting();
      const page = tab.page!;
      page.phase = 'translating';
      await tab.updating.compareOnce();
      expect([standsAs(tab), updateLine(tab)]).toEqual([
        'changed',
        'Up to date',
      ]);
      const asked = tab.updating.toCompare;
      page.phase = '';
      // The pane follows this.
      expect(tab.updating.toCompare).not.toBe(asked);
      await tab.updating.compareOnce();
      isSettled(tab);
    });

    it.each([false, true])(
      'has the world read again when a part of it was removed meanwhile (after a failed comparison: %s)',
      async (hasFailed) => {
        writeClass('Wax drips.');
        await send();
        line().hash = 'older';
        const before = structuredClone(line());
        const tab = await resting();
        expect(standsAs(tab)).toBe('changed');
        if (hasFailed) {
          w.state.closed = true;
          await tab.updating.compareOnce();
          expect(tab.updating.problem).not.toBe('');
          w.state.closed = false;
          await tab.page!.checkWorld(GREYHOLLOW);
        }
        w.remove('Snuff');
        await tab.updating.compareOnce();
        expect(line()).toEqual(before);
        expect(standsAs(tab)).toBe('removed');
      },
    );
  });

  describe('counts what the app has after it', () => {
    it('none when Foundry has the value of the file again', async () => {
      const tab = await edited();
      tick(tab, 'Range');
      await update(tab);
      reach('30');
      await tab.compare();
      tick(tab, 'Range');
      await update(tab);
      expect(disk.edits).toEqual([]);
      expect(tab.updating.result).toMatchObject({ saved: 0, taken: 1 });
      isSettled(tab);
    });

    it('what is left of one when only part of it has the value of the file again', async () => {
      const tab = await edited();
      const units = (of: string) =>
        w.edit(
          SPARK.name,
          (d) => void (((d.system as Obj).range as Obj).units = of),
        );
      units('mi');
      await tab.compare();
      tick(tab, 'Range');
      await update(tab);
      expect(tab.savedEdits[0].edit.value).toBe('60 mi');
      units('ft');
      await tab.compare();
      tick(tab, 'Range');
      await update(tab);
      expect(tab.updating.result).toMatchObject({ saved: 0, taken: 0, cut: 1 });
      // Prepare lists it as it is now.
      expect(tab.savedEdits).toMatchObject([
        { edit: { what: 'Range', value: '60 feet away' }, aside: false },
      ]);
      isSettled(tab);
    });

    it('as Prepare lists them when several go into one', async () => {
      const button = 'gmDrip0000000000';
      write(SPARK, burning('Wax drips.'));
      await send();
      const buttonsOf = (d: Obj) => (d.system as Obj).activities as Obj;
      w.edit(SPARK.name, (d) => {
        buttonsOf(d)[button] = { _id: button, type: 'utility', name: 'Drip' };
      });
      const tab = await opened();
      tab.updating.keepInApp(tab.comparison!.added[0].id, true);
      await update(tab);
      expect(tab.savedEdits).toHaveLength(1);

      w.edit(SPARK.name, (d) => {
        const all = buttonsOf(d);
        for (const id of Object.keys(all)) if (id !== button) delete all[id];
        const range = { override: true, value: '90', units: 'ft' };
        Object.assign(all[button] as Obj, {
          name: 'Splash',
          img: 'icons/magic/fire/orb-small-red.webp',
          range,
        });
      });
      write(SPARK, burning('Hot wax drips.'));
      await tab.read(2);
      await tab.updating.compareOnce();
      for (const d of tab.comparison!.differences)
        if (d.under === 'foundry') tick(tab, d.what);
      expect(tab.updating.toSave).toBe(4);
      await update(tab);
      expect(tab.savedEdits).toHaveLength(2);
      expect(tab.updating.result).toMatchObject({ error: '', saved: 2 });
      await tab.updating.readUndo();
      await tab.undo();
      expect(tab.updating.result).toMatchObject({ did: 'undo', saved: 2 });
    });
  });

  it("isn't written to Foundry nor called saved when the app can't save it", async () => {
    const tab = await edited();
    write(SPARK, spark('Hot wax drips on a creature.'));
    await tab.read(2);
    await tab.updating.compareOnce();
    tick(tab, 'Range');
    disk.noEditSaves = true;
    w.log.length = 0;
    await tab.update();
    expect(tab.updating.result!.error).toContain('The disk is full.');
    expect(tab.updating.result!.saved).toBe(0);
    expect(w.log).toEqual([]);
    expect(JSON.stringify(doc())).not.toContain('Hot wax');
  });

  it('is saved as it was shown: changed since, nothing is, and the new one is listed', async () => {
    const tab = await edited();
    tick(tab, 'Range');
    reach('90');
    await tab.update();
    expect(disk.edits).toEqual([]);
    expect(tab.updating.moved).toBe('foundry');
    expect(tab.comparison!.differences[0].foundry).toContain('90');
    // What was ticked had another value.
    expect(tab.keep).toEqual({});
  });

  it('that the file has moved on from is not used, and says so', async () => {
    const tab = await edited();
    tick(tab, 'Range');
    await update(tab);
    w.file.brew.spell = [
      {
        ...spark('Wax drips on a creature.'),
        range: { type: 'point', distance: { type: 'feet', amount: 45 } },
      },
    ];
    const later = await opened();
    expect(later.savedEdits).toMatchObject([{ aside: true }]);
    expect(listed(later)).toEqual([['Range', 'both', 'foundry']]);
    expect(updateLine(later)).toBe('1 to pick');
  });

  it('that adds a button takes the effect it applies with it', async () => {
    await send();
    const [button, effect] = ['gmDrip0000000000', 'gmBurned00000000'];
    w.edit(SPARK.name, (d) => {
      d.effects = [
        { _id: effect, type: 'base', name: 'Burned', disabled: false },
      ];
      (d.system as Obj).activities = {
        [button]: {
          _id: button,
          type: 'utility',
          name: 'Drip',
          effects: [{ _id: effect }],
        },
      };
    });
    const tab = await opened();
    const [drip, burned] = [button, effect].map(
      (id) => tab.comparison!.added.find((a) => a.part[0].id === id)!.id,
    );
    expect(tab.updating.savings[drip].takes).toHaveLength(1);
    tab.updating.keepInApp(drip, true);
    expect(tab.keep).toEqual({ [drip]: true, [burned]: true });
    tab.updating.keepInApp(burned, false);
    expect(tab.keep).toEqual({});
    // Nor does the button come back with the effect.
    tab.updating.keepInApp(burned, true);
    expect(tab.keep).toEqual({ [burned]: true });
    tab.updating.keepInApp(drip, true);
    await update(tab);
    expect(tab.savedEdits.map(({ aside }) => aside)).toEqual([false, false]);
    expect(
      cardText(tab).match(/Saved (?!in)[^.]*? This file Not there/g),
    ).toHaveLength(2);
    expect(tab.comparison!.added).toEqual([]);

    // Without the effect, the button isn't used either.
    const { edit } = tab.savedEdits.find(
      (e) => e.edit.part[0].kind === 'effects',
    )!;
    await tab.removeEdit(edit.id);
    expect(tab.savedEdits).toMatchObject([{ aside: true }]);
    // And that is what the update says too: the file is as it was.
    await tab.updating.compareOnce();
    await update(tab);
    const { warnings } = tab.updating.result!.outcome!;
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatch(/isn't saved in the app any more.*Drip/);
  });

  it("can't be read: nothing is prepared, sent or updated, and it says so once, with the file", async () => {
    const tab = await edited();
    disk.noEdits = true;
    w.log.length = 0;
    await tab.send([], { replace: true });
    await tab.update();
    await tab.prepare();
    expect(w.log).toEqual([]);
    expect(tab.open).toBeNull();
    expect(tab.nothing).toBe("foundry-edits.json couldn't be read.");
    expect(tab.cards.map((c) => c.id)).toEqual(['image']);
    // The same while it's read again.
    const again = tab.page!.load();
    expect(tab.nothing).toBe("foundry-edits.json couldn't be read.");
    await again;
    disk.noEdits = false;
    await tab.page!.load();
    expect(tab.nothing).toBe('');
  });

  it("is told as saved also when the edits can't be read back after it", async () => {
    const tab = await edited();
    tick(tab, 'Range');
    const noEdits = { configurable: true, enumerable: true };
    Object.defineProperty(disk, 'noEdits', {
      ...noEdits,
      get: () => disk.edits.length > 0,
    });
    await tab.update();
    Object.defineProperty(disk, 'noEdits', {
      ...noEdits,
      value: false,
      writable: true,
    });
    expect(tab.updating.result).toMatchObject({
      error: "foundry-edits.json couldn't be read.",
      saved: 1,
    });
  });

  it('that takes a button out is listed with the one the file has', async () => {
    write(SPARK, burning('Wax drips.'));
    await send();
    w.edit(SPARK.name, (d) => void ((d.system as Obj).activities = {}));
    const tab = await opened();
    tick(tab, 'Removed in Foundry');
    await update(tab);
    expect(cardText(tab)).toMatch(
      /Saved Not there This file Action, Dexterity save/,
    );
  });

  describe('and Undo', () => {
    /** Changed in the file too, so the update writes something. */
    const reword = async (tab: Tab, start: string, dice: string) => {
      write(SPARK, burning(start, dice));
      await tab.read(++reads);
      await tab.updating.compareOnce();
    };
    let reads: number;
    beforeEach(() => void (reads = 1));
    const undo = async (tab: Tab, sure = false) => {
      await tab.updating.readUndo();
      await tab.updating.undo({ evenIfChanged: sure });
      await settle();
      await tab.updating.readUndo();
      await tab.updating.compareOnce();
    };
    /** Sent, its range set to `feet` in Foundry and its damage in the file, then both kept by an update. */
    const saved = async (feet = '60') => {
      write(SPARK, burning('Wax drips.', '2d6'));
      await send();
      reach(feet);
      const tab = await opened();
      await reword(tab, 'Wax drips.', '3d6');
      tick(tab, 'Range');
      await update(tab);
      expect(tab.updating.result).toMatchObject({ error: '', saved: 1 });
      return tab;
    };
    const BOTH = [
      ['Damage', 'file', 'file'],
      ['Range', 'foundry', 'foundry'],
    ];
    const lists = (tab: Tab) =>
      listed(tab)
        .filter(([what]) => what !== 'Description')
        .sort();

    it('takes it back with the rest, so it is listed as edited in Foundry again', async () => {
      const tab = await saved();
      await tab.updating.readUndo();
      expect(tab.updating.takesBack).toMatchObject({ saved: 1, back: 0 });
      await undo(tab);
      expect(disk.edits).toEqual([]);
      expect(range()).toBe('60');
      expect(tab.updating.result).toMatchObject({
        did: 'undo',
        error: '',
        saved: 1,
      });
      expect(lists(tab)).toEqual(BOTH);
      expect(tab.savedEdits).toEqual([]);
    });

    it('has the one it took the place of back as it was', async () => {
      const tab = await saved();
      const before = structuredClone(disk.edits);
      const { hash } = line();
      reach('90');
      await reword(tab, 'Wax drips.', '4d6');
      tick(tab, 'Range');
      await update(tab);
      // The file's own, not that of the edit that was on it.
      expect(disk.edits).toMatchObject([{ value: '90 feet away' }]);
      expect(cardText(tab)).toContain(
        'Saved 90 feet away This file 30 feet away',
      );
      await undo(tab);
      expect(disk.edits).toEqual(before);
      expect(tab.updating.result).toMatchObject({ saved: 1, back: 1 });
      expect(line().hash).toBe(hash);
      expect(lists(tab)).toEqual(BOTH);
    });

    it('leaves one that was removed or saved again since', async () => {
      const tab = await saved();
      await tab.removeEdit(disk.edits[0].id);
      await undo(tab);
      expect(tab.updating.result).toMatchObject({ saved: 0, back: 0 });
      expect(disk.edits).toEqual([]);

      const again = await saved();
      const later = { ...disk.edits[0], at: new Date().toISOString() };
      disk.edits = [later];
      await again.page!.load();
      await undo(again);
      expect(disk.edits).toEqual([later]);
    });

    it('that is refused, or is of what a send took out, touches none', async () => {
      const tab = await saved();
      const { edits } = disk;
      reach('75');
      await undo(tab);
      expect(tab.updating.asksUndo).toBe(true);
      expect(disk.edits).toEqual(edits);
      reach('60');

      w.hooks.deleted = () => void (w.state.closed = true);
      await send('Foundry went away.');
      Object.assign(w.hooks, { deleted: () => undefined });
      w.state.closed = false;
      expect(w.named(SPARK.name)).toEqual([]);
      const back = await opened();
      await back.updating.readUndo();
      expect(back.updating.undoesSend).toBe(true);
      expect(back.updating.takesBack).toMatchObject({ saved: 0, back: 0 });
      await undo(back);
      expect(w.named(SPARK.name)).toHaveLength(1);
      expect(disk.edits).toEqual(edits);
      // The update's own is still there after it.
      expect(back.updating.undoesSend).toBe(false);
      await undo(back, true);
      expect(back.updating.result).toMatchObject({ error: '', saved: 1 });
      expect(disk.edits).toEqual([]);
    });

    it('that goes on after a later send leaves it, as that send has it', async () => {
      const tab = await saved();
      const { edits } = disk;
      await send();
      await tab.page!.load();
      await undo(tab);
      expect(tab.updating.asksUndo).toBe(true);
      expect(tab.updating.takesBack).toEqual({ saved: 0, back: 0, stay: 1 });
      await undo(tab, true);
      expect(tab.updating.result).toMatchObject({
        did: 'undo',
        error: '',
        saved: 0,
        stay: 1,
      });
      expect(disk.edits).toEqual(edits);
      expect(tab.savedEdits).toMatchObject([{ aside: false }]);
      // The range isn't the file's to write over.
      const after = await opened();
      expect(listed(after).filter(([what]) => what === 'Range')).toEqual([]);
      expect(range()).toBe('60');
    });

    const ONE_STAYS =
      /1 of the edits it saved in the app is taken back too\. 1 stays, as what it's in was sent or updated since\./;
    const STAY =
      "The edits it saved in the app stay, as what they're in was sent or updated since.";
    const usesOf = (name: string) =>
      ((w.named(name)[0].system as Obj).uses as Obj).max;
    const limit = (name: string) =>
      w.edit(name, (d) => {
        (d.system as Obj).uses = { max: '3', spent: 0, recovery: [] };
      });
    const updated = async (tab: Tab) => {
      await update(tab);
      expect(tab.updating.result!.error).toBe('');
    };

    it('leaves the one in what a later send got to, though Foundry refused the rest of that', async () => {
      const names = FEATURES.map((f) => f.name);
      writeClass('You glow.');
      await send();
      names.forEach(limit);
      writeClass('You glow more.');
      const tab = await opened();
      for (const d of tab.comparison!.differences)
        if (d.what === 'Uses') tab.updating.keepInApp(d.id, true);
      await updated(tab);
      expect(disk.edits).toHaveLength(2);

      writeClass('You glow a lot.');
      w.refuse.add('Snuff');
      const { at } = line();
      await send();
      w.refuse.clear();
      // It was taken for part of it only, so nothing logs it.
      expect(line().at).toBe(at);
      const later = await opened();
      await later.updating.readUndo();
      expect(cardText(later)).toMatch(ONE_STAYS);
      await undo(later, true);
      expect(later.updating.result).toMatchObject({
        error: '',
        saved: 1,
        stay: 1,
      });
      expect(disk.edits.map((e) => e.heading)).toEqual(['Hot Wax']);
      // The one that went is Foundry's again, and the next update writes over neither.
      const uses = later.comparison!.differences.filter(
        (d) => d.what === 'Uses',
      );
      expect(uses.map((d) => [d.heading, d.under, d.pick])).toEqual([
        ['Snuff', 'foundry', 'foundry'],
      ]);
      await update(later);
      expect(names.map(usesOf)).toEqual(['3', '3']);
    });

    it('leaves it after a later send that could not be logged', async () => {
      const tab = await saved();
      disk.noLog = true;
      const sending = await opened();
      await sending.send([], { replace: true });
      await settle();
      disk.noLog = false;
      await tab.page!.load();
      await undo(tab, true);
      expect(tab.updating.result).toMatchObject({ error: '', stay: 1 });
      expect(disk.edits).toHaveLength(1);
      expect(listed(tab).filter(([what]) => what === 'Range')).toEqual([]);
    });

    describe('in an item that another entry shares', () => {
      const [WICK, WAX] = ['Wick Eater', 'Wax Eater'].map((name) => ({
        prop: 'feat',
        name,
        source: 'TTR',
      }));
      /** The two feats that hand out the item, the one the cursor is in first. */
      const feats = (first: Key, says = 'Eat.') => {
        key = first;
        const all = [first, first === WICK ? WAX : WICK];
        const of = ({ name, source }: Key) => ({ name, source });
        const item = {
          name: 'Tallow',
          source: 'TTR',
          type: 'G',
          rarity: 'none',
          weight: 1,
          entries: ['Yum.'],
        };
        w.file.brew.feat = all.map((k) => ({ ...of(k), entries: [says] }));
        w.file.brew.foundryFeat = all.map((k) => ({
          ...of(k),
          subEntities: { item: [item] },
        }));
      };
      const weight = () =>
        ((w.named('Tallow')[0].system as Obj).weight as Obj).value;
      /** Both sent, then the item's weight kept by an update of Wick Eater. */
      const kept = async () => {
        for (const one of [WAX, WICK]) {
          feats(one);
          await send();
        }
        w.edit(
          'Tallow',
          (d) => void (((d.system as Obj).weight as Obj).value = 5),
        );
        feats(WICK, 'Eat more.');
        const tab = await opened();
        tick(tab, 'Weight');
        await updated(tab);
        expect(disk.edits).toMatchObject([{ what: 'Weight' }]);
      };
      const undone = async () => {
        feats(WICK, 'Eat more.');
        const tab = await opened();
        await tab.updating.readUndo();
        expect(cardText(tab)).toContain(STAY);
        await undo(tab, true);
        expect(tab.updating.result).toMatchObject({ error: '', stay: 1 });
        expect(cardText(tab)).toContain(STAY);
        expect(disk.edits).toHaveLength(1);
        return tab;
      };

      it('leaves it once that one was sent since', async () => {
        await kept();
        feats(WAX, 'Eat more.');
        await send();
        const tab = await undone();
        expect(listed(tab).filter(([what]) => what === 'Weight')).toEqual([]);
        await update(tab);
        expect(weight()).toBe(5);
      });

      it('leaves it once that one was updated since, whose own Undo then has it too', async () => {
        await kept();
        feats(WAX, 'Eat more.');
        await updated(await opened());
        await undone();
        feats(WAX, 'Eat more.');
        const other = await opened();
        await undo(other, true);
        expect(other.updating.result!.error).toBe('');
        expect(listed(other)).toEqual([['Description', 'file', 'file']]);
      });

      /** Of Wick Eater: it saves an edit of the feat itself, and Foundry has all of it. */
      const onlySaves = async () => {
        w.edit(WICK.name, (d) => {
          (d.system as Obj).prerequisites = { level: 4 };
        });
        feats(WICK, 'Eat more.');
        const tab = await opened();
        const { what } = tab.comparison!.differences[0];
        expect(what).toMatch(/Prerequisite/);
        tick(tab, what);
        w.log.length = 0;
        await updated(tab);
        expect(w.log).toEqual([]);
        expect(disk.edits).toHaveLength(2);
      };
      /** That one undone, which leaves Foundry and the edit of the weight as they are. */
      const undoSaves = async () => {
        feats(WICK, 'Eat more.');
        const tab = await opened();
        w.log.length = 0;
        await undo(tab);
        expect(tab.updating.result).toMatchObject({
          error: '',
          saved: 1,
          stay: 0,
        });
        expect(w.log).toEqual([]);
        expect(disk.edits).toMatchObject([{ what: 'Weight' }]);
        return tab;
      };
      /** All undone, the edit of the weight is still there, and an update keeps the 5. */
      const undoAll = async () => {
        const tab = await undoSaves();
        await undo(tab, true);
        expect(tab.updating.result).toMatchObject({ error: '', stay: 1 });
        feats(WAX, 'Eat more.');
        const other = await opened();
        await undo(other, true);
        expect(other.updating.result!.error).toBe('');
        expect(listed(other)).toEqual([['Description', 'file', 'file']]);
        await update(other);
        expect(weight()).toBe(5);
      };

      it('leaves it once that one was updated since, also with an update of its own after that which wrote nothing', async () => {
        await kept();
        feats(WAX, 'Eat more.');
        await updated(await opened());
        await onlySaves();
        await undoAll();
      });

      it('leaves it the same when the update of that one could not be logged', async () => {
        await kept();
        feats(WAX, 'Eat more.');
        disk.noLog = true;
        await (await opened()).update();
        disk.noLog = false;
        await onlySaves();
        await undoAll();
      });

      it.each([
        { what: 'before', first: WICK, then: WAX },
        { what: 'after', first: WAX, then: WICK },
      ])(
        'never has it written over when that one only changed the app since, undone $what',
        async ({ first, then }) => {
          await kept();
          // Of the other feat now: its own edit, and nothing goes to Foundry.
          w.edit(WAX.name, (d) => {
            (d.system as Obj).prerequisites = { level: 4 };
          });
          feats(WAX);
          const other = await opened();
          tick(other, other.comparison!.differences[0].what);
          w.log.length = 0;
          await updated(other);
          expect(w.log).toEqual([]);
          for (const one of [first, then]) {
            feats(one, one === WICK ? 'Eat more.' : 'Eat.');
            const tab = await opened();
            await undo(tab, true);
            expect(tab.updating.result!.error).toBe('');
            const its = listed(tab).filter(([what]) => what === 'Weight');
            expect(its.map(([, , pick]) => pick)).not.toContain('file');
          }
          feats(WICK, 'Eat a lot.');
          await updated(await opened());
          expect(weight()).toBe(5);
        },
      );

      it('takes it back when that one was only looked at since', async () => {
        await kept();
        const { rows } = Object.values(disk.log.worlds)[0];
        const before = structuredClone(rows);
        // Its text changed, and nothing of that shows in Foundry.
        feats(WAX);
        (w.file.brew.feat as Obj[])[0].traitTags = ['Waxen'];
        w.log.length = 0;
        const other = await opened();
        await settle();
        expect(w.log).toEqual([]);
        // Its version is noted by itself, which moves the item's copy on.
        expect(Object.values(disk.log.worlds)[0].rows).not.toEqual(before);
        expect(listed(other)).toEqual([]);
        feats(WICK, 'Eat more.');
        const tab = await opened();
        await tab.updating.readUndo();
        expect(cardText(tab)).toContain(
          'The edits it saved in the app are taken back too.',
        );
        await undo(tab, true);
        expect(tab.updating.result).toMatchObject({ saved: 1, stay: 0 });
        expect(disk.edits).toEqual([]);
        expect(listed(tab)).toContainEqual(['Weight', 'foundry', 'foundry']);
      });

      it.each([
        { what: 'takes it back', shared: false },
        { what: 'leaves it', shared: true },
      ])(
        'still $what when it is tried again, as the edits could not be saved',
        async ({ shared }) => {
          await kept();
          if (shared) {
            feats(WAX, 'Eat more.');
            await updated(await opened());
          }
          await onlySaves();
          const tab = await undoSaves();
          const { takesBack } = tab.updating;
          expect(takesBack.stay).toBe(shared ? 1 : 0);
          disk.noEditSaves = true;
          await undo(tab, true);
          expect(tab.updating.result!.error).toContain('The disk is full.');
          disk.noEditSaves = false;
          expect(tab.updating.takesBack).toEqual(takesBack);
          await undo(tab, true);
          expect(tab.updating.result).toMatchObject({
            error: '',
            ...takesBack,
          });
        },
      );

      it('leaves it once an update of that one lost the item, which this leaves alone', async () => {
        await kept();
        feats(WAX, 'Eat more.');
        w.file.brew.foundryFeat = structuredClone(w.file.brew.foundryFeat);
        for (const f of w.file.brew.foundryFeat as Obj[])
          ((f.subEntities as Obj).item as Obj[])[0].entries = ['Divine.'];
        const other = await opened();
        w.hooks.deleted = (pack) =>
          void (w.state.closed = pack.endsWith('.item'));
        await update(other);
        Object.assign(w.hooks, { deleted: () => undefined });
        w.state.closed = false;
        expect(w.named('Tallow')).toEqual([]);
        await undone();
      });
    });

    it('takes back an update that wrote nothing by itself, then the one before it', async () => {
      const tab = await saved();
      w.edit(SPARK.name, (d) => void ((d.system as Obj).level = 2));
      await tab.compare();
      tick(tab, 'Level');
      w.log.length = 0;
      await updated(tab);
      expect(w.log).toEqual([]);
      expect(disk.edits.map((e) => e.what)).toEqual(['Range', 'Level']);
      await undo(tab);
      expect(w.log).toEqual([]);
      expect(tab.updating.result).toMatchObject({ error: '', saved: 1 });
      expect(disk.edits.map((e) => e.what)).toEqual(['Range']);
      expect(listed(tab)).toEqual([['Level', 'foundry', 'foundry']]);
      await undo(tab, true);
      expect(tab.updating.result).toMatchObject({ saved: 1, stay: 0 });
      expect(disk.edits).toEqual([]);
      expect(tab.updating.undoable).toBe('');
    });

    const reaching = (amount: number, type = 'feet') =>
      write(SPARK, {
        ...burning('Wax drips.', '3d6'),
        range: { type: 'point', distance: { type, amount } },
      });

    it('is listed with both values as they are, once another field of its value changed in the file', async () => {
      await saved();
      reaching(30, 'miles');
      const tab = await opened();
      expect(tab.savedEdits).toMatchObject([{ aside: false }]);
      expect(cardText(tab)).toContain('Saved 60 mi This file 30 mi');
      await updated(tab);
      expect(updateLine(tab)).toBe('Up to date');
      expect(cardText(tab)).toContain('Saved 60 mi This file 30 mi');
    });

    it("that leaves one which wasn't used doesn't say that a send had it", async () => {
      await saved();
      reaching(45);
      await send();
      const tab = await opened();
      expect(tab.savedEdits).toMatchObject([{ aside: true }]);
      await tab.updating.readUndo();
      expect(cardText(tab)).toContain(STAY);
      expect(cardText(tab)).toContain(
        'Saved 60 feet away This file 45 feet away',
      );
      await undo(tab, true);
      expect(cardText(tab)).toContain(`was undone. ${STAY}`);
    });

    it('has one back that another window saved while this one was saving its own', async () => {
      const tab = await saved();
      await undo(tab);
      tick(tab, 'Range');
      // Of the file as it was once, so it isn't used and the list is the same.
      const [path] = tab.comparison!.differences.find(
        (d) => d.what === 'Range',
      )!.paths;
      const other = {
        id: 'other',
        at: AT,
        doc: tab.comparison!.differences[0].doc,
        part: [],
        worlds: {},
        heading: SPARK.name,
        what: 'Range',
        value: '90 feet away',
        changes: [{ path, was: '45', now: '90' }],
        marks: [[]],
      } as SavedEdit;
      // While Update looks at Foundry once more.
      w.hooks.before = (action) =>
        void (
          action === 'read' &&
          !disk.edits.length &&
          disk.edits.push(other)
        );
      await tab.update();
      w.hooks.before = () => undefined;
      await settle();
      expect(tab.updating.result).toMatchObject({ error: '', saved: 1 });
      expect(disk.edits.map((e) => e.id)).not.toContain('other');
      await undo(tab);
      expect(disk.edits).toEqual([other]);
    });

    it.each([
      { what: 'its own', sent: false },
      { what: 'none after a later send', sent: true },
    ])(
      'of the update before one that stopped halfway then takes back $what',
      async ({ sent }) => {
        const tab = await saved();
        const [first] = structuredClone(disk.edits);
        reach('90');
        await reword(tab, 'Wax drips.', '4d6');
        tick(tab, 'Range');
        w.hooks.written = () => void (w.state.closed = true);
        await tab.update();
        w.hooks.written = () => undefined;
        w.state.closed = false;
        const [second] = structuredClone(disk.edits);
        expect(second.value).toBe('90 feet away');
        if (sent) await send();
        const later = await opened();
        await undo(later, true);
        expect(later.updating.result!.error).toBe('');
        expect(disk.edits).toEqual([sent ? second : first]);
        expect(later.updating.undoable).not.toBe('');
        await undo(later, true);
        expect(later.updating.result!.error).toBe('');
        expect(disk.edits).toEqual(sent ? [second] : []);
        expect(later.updating.undoable).toBe('');
      },
    );

    it("can be tried again when they can't be taken back, or it can't be dropped after that", async () => {
      const tab = await saved();
      disk.noEditSaves = true;
      await undo(tab);
      expect(tab.updating.result!.error).toMatch(
        /edits saved in the app.*couldn't be taken back.*The disk is full/,
      );
      expect([range(), disk.edits.length]).toEqual(['60', 1]);
      expect(tab.updating.undoable).not.toBe('');
      disk.noEditSaves = false;

      const noUndo = { configurable: true, enumerable: true };
      Object.defineProperty(disk, 'noUndo', {
        ...noUndo,
        get: () => !disk.edits.length,
      });
      await undo(tab);
      Object.defineProperty(disk, 'noUndo', {
        ...noUndo,
        value: false,
        writable: true,
      });
      expect(tab.updating.result).toMatchObject({
        error: 'The disk is full.',
        saved: 1,
      });
      await undo(tab);
      expect(tab.updating.result!.error).toBe('');
      expect(tab.updating.undoable).toBe('');
      expect(disk.edits).toEqual([]);
      expect(lists(tab)).toEqual(BOTH);
    });

    it('of an update by an older app, which kept only their ids, takes those out', async () => {
      const tab = await saved();
      const [at] = Object.keys(disk.undo);
      const { edits: _, ...older } = disk.undo[at]!;
      disk.undo[at] = { ...older, saved: disk.edits.map((e) => e.id) };
      await undo(tab);
      expect(disk.edits).toEqual([]);
      expect(lists(tab)).toEqual(BOTH);
    });
  });
});

describe("a value of Foundry's that the file has a field for", () => {
  /** Its own layout, so nothing else in it may move. */
  const layout = (feet: number, more = '') => `{
  "_meta": { "sources": [{ "json": "TTR", "abbreviation": "TTR", "full": "The Tallow Road" }] },
  "spell": [
\t{ "name": "Tallow Spark", "source": "TTR", "level": 1, "school": "V",
\t  "time": [{ "number": 1, "unit": "action" }],
\t  "range": { "type": "point", "distance": { "type": "feet", "amount": ${feet} } },
\t  "components": { "v": true }, "duration": [{ "type": "instant" }],
\t  "entries": ["Wax drips on a creature."]${more} }
  ]
}
`;
  const doc = () => w.named(SPARK.name)[0];
  const change = (fn: (system: Obj) => void) =>
    w.edit(SPARK.name, (d) => fn(d.system as Obj));
  const reach = (value: string) =>
    change((s) => void ((s.range as Obj).value = value));
  const reachNow = () => ((doc().system as Obj).range as Obj).value;
  /** Edited in Foundry, and the file has no field for it. */
  const widen = () =>
    change((s) => {
      ((s.target as Obj).template as Obj).type = 'sphere';
      ((s.target as Obj).template as Obj).size = '20';
    });
  const listed = (tab: Tab) =>
    tab.comparison!.differences.map((d) => [d.what, d.under, d.pick]);
  const RANGE = ['Range', 'foundry', 'foundry'];
  const idOf = (tab: Tab, what: string) =>
    tab.comparison!.differences.find((d) => d.what === what)!.id;
  const tick = (tab: Tab, ...whats: string[]) => {
    for (const what of whats) tab.updating.keepInApp(idOf(tab, what), true);
  };
  const press = async (tab: Tab) => {
    await tab.update();
    await settle();
    await tab.updating.readUndo();
    await tab.updating.compareOnce();
  };
  const undo = async (tab: Tab, sure = false) => {
    await tab.updating.readUndo();
    await tab.updating.undo({ evenIfChanged: sure });
    await settle();
    await tab.updating.readUndo();
    await tab.updating.compareOnce();
  };
  /** All that's outside the file. */
  const world = () =>
    structuredClone([
      [...w.docs],
      disk.edits,
      Object.values(disk.undo).filter(Boolean),
      disk.log,
    ]);

  /** Sent with a range of 120 feet, which is 60 in Foundry since. */
  async function edited() {
    key = SPARK;
    type(layout(120));
    await send();
    reach('60');
    return opened();
  }

  it("goes into the file with a tick and Update, and nothing else there moves; Undo has the file's back", async () => {
    const tab = await edited();
    expect(listed(tab)).toEqual([RANGE]);
    expect(tab.updating.savings[idOf(tab, 'Range')]).toMatchObject({
      label: 'Change it in this file too',
      on: false,
    });
    tick(tab, 'Range');
    expect(updateLine(tab)).toBe('1 edit for this file');
    expect(cardText(tab)).toContain('Change 1 value in this file');
    w.log.length = 0;
    await press(tab);
    expect(tab.updating.result!.error).toBe('');
    expect(typed.text).toBe(layout(60));
    expect(disk.edits).toEqual([]);
    // Foundry has it already.
    expect(w.log).toEqual([]);
    expect(cardText(tab)).toContain('Range is 60 feet away in this file now.');
    expect(listed(tab)).toEqual([]);
    expect(updateLine(tab)).toBe('Up to date');
    expect(tab.page!.inWorld(tab.row!).is).toBe('sent');
    expect(cardText(tab)).toContain(
      'Range goes back to 120 feet away in this file.',
    );

    await undo(tab);
    expect(tab.updating.result!.error).toBe('');
    expect(typed.text).toBe(layout(120));
    expect(w.log).toEqual([]);
    expect(reachNow()).toBe('60');
    expect(cardText(tab)).toContain(
      'Range is 120 feet away in this file again.',
    );
    expect(listed(tab)).toEqual([RANGE]);
    expect(updateLine(tab)).toBe('Up to date');
    expect(tab.page!.inWorld(tab.row!).is).toBe('sent');
    expect(tab.updating.undoable).toBe('');
  });

  // The button keeps its own time open, as the spell's is used (`isUnused`).
  it("a button deleted in Foundry is only Foundry's change, also after the file's casting time was", async () => {
    const tab = await edited();
    type(layout(120).replace('"action"', '"bonus"'));
    await tab.read(2);
    await tab.updating.compareOnce();
    await press(tab);
    change((s) => void (s.activities = {}));
    await tab.compare();
    expect(listed(tab)).toContainEqual([
      'Removed in Foundry',
      'foundry',
      'foundry',
    ]);
    expect(updateLine(tab)).toBe('Up to date');
  });

  it('is saved in the app when the entry would not come out as Foundry has it', async () => {
    const tab = await edited();
    // The exporter then makes the caster the target too.
    change((s) => void (s.range = { value: '', units: 'self' }));
    await tab.compare();
    expect(tab.updating.savings[idOf(tab, 'Range')].label).toBe(
      'Use this in every send to Foundry',
    );
    tick(tab, 'Range');
    await press(tab);
    expect(tab.updating.result).toMatchObject({ error: '', saved: 1 });
    expect(disk.edits).toMatchObject([{ what: 'Range' }]);
    expect(typed.text).toBe(layout(120));
  });

  /** The tab with the real Homebrew Builder on this file. `follow`: as the pane does after each save. */
  async function inBuilder() {
    vi.stubGlobal('window', {
      addEventListener() {},
      removeEventListener() {},
    });
    vi.stubGlobal('document', {
      visibilityState: 'hidden',
      addEventListener() {},
      removeEventListener() {},
    });
    const ctl = new ParserController({ file: 'Tallow.json', repo: '' });
    const close = ctl.mount({} as HTMLElement);
    onTestFinished(() => {
      close();
      vi.unstubAllGlobals();
    });
    await vi.waitFor(() => expect(ctl.canSave).toBe(true));
    const tab = await opened(ctl);
    const follow = async () => {
      await tab.read(ctl.diskVersion);
      await tab.updating.compareOnce();
    };
    await follow();
    return { ctl, tab, follow };
  }

  it('goes through the Homebrew Builder itself, there and back', async () => {
    await edited();
    const { ctl, tab, follow } = await inBuilder();
    tick(tab, 'Range');
    await press(tab);
    await follow();
    expect(tab.updating.result!.error).toBe('');
    expect(typed.text).toBe(layout(60));
    expect(listed(tab)).toEqual([]);
    expect([ctl.dirty, ctl.diskChanged]).toEqual([false, false]);

    // Another program has it open too: nothing is undone until that is looked at.
    const before = world();
    type(layout(60).replace('Wax drips', 'Hot wax drips'));
    await undo(tab);
    expect(tab.updating.result!.error).toMatch(
      /nothing was undone. Tallow.json changed on disk/,
    );
    expect(world()).toEqual(before);
    await follow();
    await undo(tab);
    await follow();
    expect(tab.updating.result!.error).toBe('');
    expect(typed.text).toBe(layout(120).replace('Wax drips', 'Hot wax drips'));
    expect(listed(tab)).toContainEqual(RANGE);
    expect(tab.updating.undoable).toBe('');
  });

  it.each(['Update', 'Undo'])(
    'promises no Undo of a file that %s left half written, until the whole book is saved again',
    async (by) => {
      await edited();
      const { ctl, tab, follow } = await inBuilder();
      tick(tab, 'Range');
      if (by === 'Undo') {
        await press(tab);
        await follow();
      }
      const [act, whole] =
        by === 'Undo' ? [undo, layout(60)] : [press, layout(120)];
      typed.cut = 60;
      await act(tab);
      typed.cut = 0;
      expect(typed.text).toBe(whole.slice(0, 60));
      expect(tab.updating.result!.error).toMatch(/Keep my edits/);
      expect(cardText(tab)).not.toMatch(/Undo puts it back|goes back to 120/);
      expect(tab.updating.undoable).not.toBe('');

      await ctl.checkDisk();
      await undo(tab);
      expect(tab.problem).toContain('Reload it or keep your edits first.');
      expect(typed.text).toBe(whole.slice(0, 60));

      ctl.keepEdits();
      await ctl.save();
      expect(typed.text).toBe(whole);
      await follow();
      await undo(tab);
      await follow();
      expect(tab.updating.result!.error).toBe('');
      expect(typed.text).toBe(layout(120));
      expect(reachNow()).toBe('60');
      expect(listed(tab)).toEqual([RANGE]);
      expect(tab.updating.undoable).toBe('');
    },
  );

  it("is saved in the app while the editor can't save the file, and offered for it once it can", async () => {
    await edited();
    typed.readOnly = true;
    const shown = await opened();
    expect(shown.updating.savings[idOf(shown, 'Range')].label).toBe(
      'Use this in every send to Foundry',
    );
    tick(shown, 'Range');
    await press(shown);
    expect(shown.updating.result).toMatchObject({ error: '', saved: 1 });
    expect(disk.edits).toMatchObject([{ what: 'Range' }]);
    expect(typed.text).toBe(layout(120));

    await undo(shown);
    typed.readOnly = false;
    await shown.updating.compareOnce();
    expect(shown.updating.savings[idOf(shown, 'Range')].label).toBe(
      'Change it in this file too',
    );
  });

  it('goes with one for the app and one for Foundry in one press, and one Undo takes all of it back', async () => {
    const tab = await edited();
    widen();
    type(layout(120).replace('Wax drips', 'Hot wax drips'));
    await tab.read(2);
    await tab.updating.compareOnce();
    tick(tab, 'Range', 'Area');
    const before = typed.text;
    await press(tab);
    expect(tab.updating.result).toMatchObject({ error: '', saved: 1 });
    expect(typed.text).toBe(layout(60).replace('Wax drips', 'Hot wax drips'));
    expect(disk.edits).toMatchObject([{ what: 'Area' }]);
    expect(JSON.stringify(doc())).toContain('Hot wax');
    expect([reachNow(), listed(tab)]).toEqual(['60', []]);

    await undo(tab);
    expect(tab.updating.result).toMatchObject({ error: '', saved: 1 });
    expect(typed.text).toBe(before);
    expect(disk.edits).toEqual([]);
    expect(JSON.stringify(doc())).not.toContain('Hot wax');
    expect(listed(tab)).toContainEqual(RANGE);
  });

  it('takes the place of an edit saved in the app for it, which Undo has back', async () => {
    const tab = await edited();
    typed.text = '';
    const without = await opened();
    tick(without, 'Range');
    await press(without);
    const { edits } = disk;
    expect(edits).toMatchObject([{ value: '60 feet away' }]);

    type(layout(120));
    reach('90');
    const later = await opened();
    tick(later, 'Range');
    await press(later);
    expect(typed.text).toBe(layout(90));
    expect(disk.edits).toEqual([]);
    expect(cardText(later)).toContain('1 edit was taken out of the app');
    expect(listed(later)).toEqual([]);
    await undo(later);
    expect(typed.text).toBe(layout(120));
    expect(disk.edits).toEqual(edits);
    expect(listed(later)).toEqual([RANGE]);
    expect(tab.updating.isLocked).toBe(false);
  });

  it('leaves a prepared entry prepared, also after Undo', async () => {
    key = SPARK;
    type(layout(120));
    prepared(DRIP);
    await send();
    reach('60');
    const tab = await opened();
    const standing = () => tab.page!.prepared(tab.row!);
    expect(standing()).toBe('ready');
    tick(tab, 'Range');
    await press(tab);
    expect(typed.text).toBe(layout(60));
    expect([standing(), listed(tab)]).toEqual(['ready', []]);
    expect(tab.page!.inWorld(tab.row!).is).toBe('sent');
    await undo(tab);
    expect(typed.text).toBe(layout(120));
    expect([standing(), listed(tab)]).toEqual(['ready', [RANGE]]);
  });

  it('changes nothing anywhere when the file changed on disk, and keeps the ticks and the Undo there was', async () => {
    const tab = await edited();
    const hot = layout(120).replace('Wax drips', 'Hot wax drips');
    type(hot);
    await tab.read(2);
    await tab.updating.compareOnce();
    await press(tab);
    const { undoable } = tab.updating;
    expect(undoable).not.toBe('');
    widen();
    await tab.compare();
    tick(tab, 'Range', 'Area');
    const before = world();
    typed.no = 'Tallow.json changed on disk.';
    await press(tab);
    expect(tab.updating.result!.error).toMatch(
      /nothing was changed in Foundry either. Tallow.json changed on disk/,
    );
    expect(world()).toEqual(before);
    expect(typed.text).toBe(hot);
    expect(tab.updating.undoable).toBe(undoable);
    expect(tab.updating.toFile).toBe(1);
  });

  it("leaves what another window can undo when the file can't be written", async () => {
    const tab = await edited();
    widen();
    await tab.compare();
    tick(tab, 'Range');
    const theirs = await opened();
    tick(theirs, 'Area');
    const change = vi.spyOn(fields, 'change');
    change.mockImplementationOnce(async () => {
      await press(theirs);
      return { no: 'Tallow.json changed on disk.' };
    });
    await press(tab);
    change.mockRestore();
    expect(tab.updating.result!.error).toMatch(/changed on disk/);
    expect(disk.edits).toHaveLength(1);
    await undo(theirs);
    expect(theirs.updating.result).toMatchObject({ error: '', saved: 1 });
    expect(disk.edits).toEqual([]);
  });

  it("can be undone when it isn't known whether the file was written", async () => {
    const tab = await edited();
    tick(tab, 'Range');
    typed.unsure = true;
    await press(tab);
    typed.unsure = false;
    expect(tab.updating.result!.error).toMatch(
      /^Nothing was changed in Foundry, and the app can't tell/,
    );
    expect(typed.text).toBe(layout(60));
    await undo(tab);
    expect(tab.updating.result!.error).toBe('');
    expect(typed.text).toBe(layout(120));
    expect(listed(tab)).toEqual([RANGE]);
  });

  it('stays in the file when Foundry goes away after that, and the card says so and can undo it', async () => {
    const tab = await edited();
    tick(tab, 'Range');
    w.hooks.before = () => {
      if (typed.text !== layout(120)) throw new Error('Foundry went away.');
    };
    await tab.update();
    await settle();
    w.hooks.before = () => undefined;
    expect(tab.updating.result!.error).toBe('Foundry went away.');
    expect(cardText(tab)).toContain('Range is 60 feet away in this file now.');
    expect(typed.text).toBe(layout(60));
    await tab.updating.compareOnce();
    await undo(tab);
    expect(tab.updating.result!.error).toBe('');
    expect(typed.text).toBe(layout(120));
    expect(listed(tab)).toEqual([RANGE]);
    expect(tab.updating.undoable).toBe('');
  });

  it('is left by Undo once it was changed in the file again, which the card says; the rest goes back', async () => {
    const tab = await edited();
    change((s) => void (s.level = 2));
    await tab.compare();
    tick(tab, 'Range', 'Level');
    await press(tab);
    expect(typed.text).toBe(layout(60).replace('"level": 1', '"level": 2'));
    // Not sent, so the update is still the last.
    type(layout(45).replace('"level": 1', '"level": 2'));
    await tab.read(3);
    await tab.updating.readUndo();
    const STAYS = 'Range was changed in this file since, so that stays.';
    expect(cardText(tab)).toContain(STAYS);
    await undo(tab, true);
    expect(tab.updating.result!.error).toBe('');
    expect(cardText(tab)).toContain(STAYS);
    expect(typed.text).toBe(layout(45));
  });

  it("stays when the app can't tell which entry it was in, and the card doesn't say it was changed", async () => {
    const tab = await edited();
    tick(tab, 'Range');
    await press(tab);
    const twice = JSON.parse(typed.text) as { spell: Obj[] };
    twice.spell.push({ ...twice.spell[0], level: 3 });
    type(JSON.stringify(twice));
    await tab.read(3);
    await tab.updating.readUndo();
    const STAYS =
      "Range stays as it is in this file, as the app can't tell which entry by this name it changed.";
    expect(cardText(tab)).toContain(STAYS);
    expect(cardText(tab)).not.toContain('was changed in this file since');
    const before = typed.text;
    await undo(tab, true);
    expect(cardText(tab)).toContain(STAYS);
    expect(typed.text).toBe(before);
  });

  it('is told of in the plural where its name is one', () => {
    const points = {
      what: 'Hit points',
      foundry: '20',
      file: '11',
      sets: [],
    };
    expect(backText([points])).toBe('Hit points go back to 11 in this file.');
    expect(stayText([points], [])).toBe(
      'Hit points were changed in this file since, so those stay.',
    );
    expect(stayText([{ ...points, what: 'Armor Class' }], [])).toBe(
      'Armor Class was changed in this file since, so that stays.',
    );
  });

  describe('after that Undo', () => {
    const STAYS =
      'Range stays 60 feet away in this file, as this entry was sent or updated since.';
    /** The file has 60 by an update, which also wrote the description. */
    const updated = async () => {
      const tab = await edited();
      change((s) => void (s.level = 2));
      type(layout(120).replace('Wax drips', 'Hot wax drips'));
      await tab.read(2);
      await tab.updating.compareOnce();
      tick(tab, 'Range');
      await press(tab);
      expect(typed.text).toContain('"amount": 60');
    };

    it.each([
      { what: 'a later send', noLog: false },
      { what: "a later send that couldn't be logged", noLog: true },
    ])(
      'it stays when $what has it, and the next Update keeps it',
      async (c) => {
        await updated();
        disk.noLog = c.noLog;
        const sending = await opened();
        await sending.send([], { replace: true });
        await settle();
        disk.noLog = false;

        const tab = await opened();
        await tab.updating.readUndo();
        expect(cardText(tab)).toContain(STAYS);
        expect(cardText(tab)).not.toContain('goes back');
        await undo(tab, true);
        expect(tab.updating.result!.error).toBe('');
        expect(typed.text).toContain('"amount": 60');
        expect(cardText(tab)).toContain(`was undone. ${STAYS}`);
        expect(listed(tab).map(([what]) => what)).not.toContain('Range');

        type(typed.text.replace('"school": "V"', '"school": "A"'));
        const later = await opened();
        await press(later);
        expect(later.updating.result!.error).toBe('');
        expect((doc().system as Obj).school).toBe('abj');
        expect(reachNow()).toBe('60');
      },
    );

    it('it goes back when a version was only noted since', async () => {
      await updated();
      // Nothing of that shows in Foundry.
      type(typed.text.replace('"level": 1', '"level": 1, "miscTags": ["SGT"]'));
      const { rows } = Object.values(disk.log.worlds)[0];
      const before = structuredClone(rows);
      const tab = await opened();
      await settle();
      expect(Object.values(disk.log.worlds)[0].rows).not.toEqual(before);
      await undo(tab, true);
      expect(tab.updating.result!.error).toBe('');
      expect(typed.text).toContain('"amount": 120');
    });

    it('each update before it can still be undone, also when a version was noted after several that wrote nothing in Foundry', async () => {
      await updated();
      const tab = await opened();
      tick(tab, 'Level');
      await press(tab);
      widen();
      await tab.compare();
      tick(tab, 'Area');
      await press(tab);
      const { rows } = Object.values(disk.log.worlds)[0];
      const before = structuredClone(rows);
      type(typed.text.replace('"level": 2', '"level": 2, "miscTags": ["SGT"]'));
      const later = await opened();
      await settle();
      expect(Object.values(disk.log.worlds)[0].rows).not.toEqual(before);

      const has = () => [
        disk.edits.length,
        typed.text.includes('"level": 2'),
        typed.text.includes('"amount": 60'),
        JSON.stringify(doc()).includes('Hot wax'),
      ];
      expect(has()).toEqual([1, true, true, true]);
      await undo(later);
      expect(has()).toEqual([0, true, true, true]);
      await undo(later);
      expect(has()).toEqual([0, false, true, true]);
      // The area was edited in Foundry since that one, so it asks.
      await undo(later, true);
      expect(has()).toEqual([0, false, false, false]);
      expect(later.updating.undoable).toBe('');
    });

    it("an update of the same entry that only changed the app doesn't count as sent since, nor the one before it", async () => {
      await updated();
      const tab = await opened();
      tick(tab, 'Level');
      w.log.length = 0;
      await press(tab);
      expect(w.log).toEqual([]);
      expect(typed.text).toContain('"level": 2');

      // Neither asks first.
      await undo(tab);
      expect(tab.updating.result!.error).toBe('');
      expect(typed.text).toContain('"level": 1');
      expect(typed.text).toContain('"amount": 60');
      expect(w.log).toEqual([]);
      await undo(tab);
      expect(tab.updating.asksUndo).toBe(false);
      expect(tab.updating.result!.error).toBe('');
      expect(typed.text).toBe(
        layout(120).replace('Wax drips', 'Hot wax drips'),
      );
      expect(JSON.stringify(doc())).not.toContain('Hot wax');
      expect(tab.updating.undoable).toBe('');
    });
  });

  it("isn't undone in part: a file that can't be written stops Undo before Foundry", async () => {
    const tab = await edited();
    type(layout(120).replace('Wax drips', 'Hot wax drips'));
    await tab.read(2);
    await tab.updating.compareOnce();
    tick(tab, 'Range');
    await press(tab);
    const before = world();
    typed.no = 'Tallow.json changed on disk.';
    await undo(tab);
    expect(tab.updating.result!.error).toMatch(/nothing was undone/);
    expect(world()).toEqual(before);
    typed.no = '';
    await undo(tab);
    expect(tab.updating.result!.error).toBe('');
    expect(typed.text).toContain('"amount": 120');
    expect(JSON.stringify(doc())).not.toContain('Hot wax');
  });

  describe('and an Undo that stops partway', () => {
    /** The file and Foundry have 60 by an update, which also wrote the description, unless `alone`. */
    const updated = async (alone = false) => {
      const tab = await edited();
      if (!alone) {
        type(layout(120).replace('Wax drips', 'Hot wax drips'));
        await tab.read(2);
        await tab.updating.compareOnce();
      }
      tick(tab, 'Range');
      await press(tab);
      expect(tab.updating.result!.error).toBe('');
      expect(typed.text).toContain('"amount": 60');
      return tab;
    };
    /** The file is as the creator chose it, so the next Update leaves Foundry's. */
    const keepsRange = async () => {
      expect(typed.text).toContain('"amount": 60');
      type(typed.text.replace('"school": "V"', '"school": "A"'));
      const later = await opened();
      expect(listed(later).map(([what]) => what)).not.toContain('Range');
      await press(later);
      expect(later.updating.result!.error).toBe('');
      expect((doc().system as Obj).school).toBe('abj');
      expect(reachNow()).toBe('60');
    };
    const STILL = 'Range is still 60 feet away in this file.';
    const GOES = 'Range goes back to 120 feet away in this file.';

    it('asks before it touches the file when Foundry changed just then', async () => {
      const tab = await updated();
      // Between the two looks at Foundry.
      typed.asked = () => change((s) => void (s.level = 3));
      await undo(tab);
      expect(tab.updating.asksUndo).toBe(true);
      expect(cardText(tab)).toMatch(new RegExp(`Foundry changed.*${GOES}`));
      tab.updating.dropQuestion();
      await keepsRange();
    });

    it('says what it did to the file when told to go on after that', async () => {
      const tab = await updated();
      typed.asked = () => change((s) => void (s.level = 3));
      await undo(tab);
      typed.asked = () => undefined;
      await undo(tab, true);
      expect(tab.updating.result!.error).toBe('');
      expect(cardText(tab)).toContain(
        'Range is 120 feet away in this file again.',
      );
      expect(typed.text).toContain('"amount": 120');
      expect(listed(tab)).toContainEqual(RANGE);
    });

    it.each([
      {
        what: 'Foundry goes away',
        alone: false,
        stop: () =>
          void (w.hooks.before = (action) => {
            if (action === 'write') throw new Error('Foundry went away.');
          }),
        go: () => void (w.hooks.before = () => undefined),
      },
      {
        what: "the copies can't be saved",
        alone: true,
        stop: () => void (disk.noCopies = true),
        go: () => void (disk.noCopies = false),
      },
    ])(
      'leaves the file when $what, says so, and can be tried again',
      async ({ alone, stop, go }) => {
        const tab = await updated(alone);
        const file = typed.text;
        stop();
        await undo(tab);
        go();
        expect(tab.updating.result!.error).not.toBe('');
        expect(cardText(tab)).toContain(STILL);
        expect(typed.text).toBe(file);
        expect(listed(tab).map(([what]) => what)).not.toContain('Range');

        await undo(tab);
        expect(tab.updating.result!.error).toBe('');
        expect(typed.text).toContain('"amount": 120');
        expect(listed(tab)).toContainEqual(RANGE);
        expect(tab.updating.undoable).toBe('');
      },
    );

    it.each([
      { what: 'Foundry goes away', isAway: true },
      { what: "the file can't be written after all", isAway: false },
    ])('the next Update keeps the value when $what', async ({ isAway }) => {
      const tab = await updated();
      if (isAway)
        w.hooks.before = (action) => {
          if (action === 'write') throw new Error('Foundry went away.');
        };
      else typed.asked = () => void (typed.no = 'It changed on disk.');
      await undo(tab);
      w.hooks.before = () => undefined;
      typed.no = '';
      expect(tab.updating.result!.error).not.toBe('');
      expect(cardText(tab)).toContain(STILL);
      await keepsRange();
    });
  });

  it("stops before Foundry when what was prepared can't move along, and Undo makes that right", async () => {
    key = SPARK;
    type(layout(120));
    prepared(DRIP);
    await send();
    reach('60');
    const tab = await opened();
    tick(tab, 'Range');
    intake.isFull = true;
    await press(tab);
    expect(tab.updating.result!.error).toMatch(/What was prepared/);
    expect(typed.text).toBe(layout(60));
    // The file goes back, and with it what was prepared still counts.
    await undo(tab);
    expect(tab.updating.result!.error).toMatch(/Undo has to be tried again/);
    expect(typed.text).toBe(layout(120));
    intake.isFull = false;
    await undo(tab);
    expect(tab.updating.result!.error).toBe('');
    expect(tab.page!.prepared(tab.row!)).toBe('ready');
    expect(tab.updating.undoable).toBe('');
  });

  it("is still undone when the app can't save its own edits after it", async () => {
    const tab = await edited();
    widen();
    await tab.compare();
    tick(tab, 'Range', 'Area');
    disk.noEditSaves = true;
    await press(tab);
    expect(tab.updating.result).toMatchObject({ saved: 0 });
    expect(cardText(tab)).toMatch(
      /Couldn't save the edits in the app.*Range is 60 feet away in this file now/,
    );
    disk.noEditSaves = false;
    await undo(tab);
    expect(typed.text).toBe(layout(120));
  });
});
