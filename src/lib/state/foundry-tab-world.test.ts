/**
 * The Foundry tab over the real Send to Foundry page, the app's files, the real
 * comparison and a made-up world: what Update may change of an entry once
 * nothing that was prepared for it is left, and what the send noted of that.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
import type { Obj } from '../util.ts';
import { disk, fakeApi, readableWorld, resetDisk } from './fake-world.ts';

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

const intake = vi.hoisted(() => ({
  overlay: null as unknown,
  state: null as unknown,
  results: {} as Record<string, unknown>,
  calls: [] as unknown[],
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
    getSettings: async () => ({ app: {} }),
    getPreviewData: async () => ({ indexes: {} }),
    getPreviewSiteFiles: async () => ({}),
    findFoundryCopies: async () => ({ copies: [], unread: [] }),
  };
});

const { updateEntry } = await import('../foundry-update.ts');
const { FoundryTab } = await import('./foundry-tab.svelte.ts');
const { SendPage } = await import('./send-page.svelte.ts');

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
const burning = (start: string) =>
  spark(
    `${start} The target makes a Dexterity saving throw, taking {@damage 2d6} fire damage on a failed save.`,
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
/** The tab with the entry's Update card open, compared. */
async function opened() {
  const page = new SendPage('Tallow.json');
  const tab = new FoundryTab({ page, saveFirst: async () => '' });
  await tab.read(1);
  await page.checkWorld(GREYHOLLOW);
  tab.follow({ prop: key.prop, entity: record(), dirty: false });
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
