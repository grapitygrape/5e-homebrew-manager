/**
 * The Foundry tab over the real Send to Foundry page, the app's files and a
 * made-up world: what Update may take away of an entry once nothing that was
 * prepared for it is left, and an edit made in Foundry on its way into the app
 * and out again.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyOverlay } from '../engine/intake/overlay.ts';
import {
  emptyIntakeState,
  recordHash,
  recordKeyId,
} from '../engine/intake/state.ts';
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

const { FoundryTab } = await import('./foundry-tab.svelte.ts');
const { SendPage } = await import('./send-page.svelte.ts');

const AT = '2026-12-20T12:00:00Z';
const spark = (text: string): Obj => ({
  name: 'Tallow Spark',
  source: 'TTR',
  level: 1,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 30 } },
  components: { v: true },
  duration: [{ type: 'instant' }],
  entries: [text],
});
const KEY = { prop: 'spell', name: 'Tallow Spark', source: 'TTR' };
const ID = recordKeyId(KEY);

let w: ReturnType<typeof readableWorld>;
beforeEach(() => {
  resetDisk();
  w = readableWorld({
    _meta: {
      sources: [{ json: 'TTR', abbreviation: 'TTR', full: 'The Tallow Road' }],
    },
    spell: [spark('Wax drips on a creature.')],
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

const write = (text: string) => void (w.file.brew.spell = [spark(text)]);
/** How the last request about it went, for its text as it is now. */
function answered(status: 'accepted' | 'invalid') {
  const hash = recordHash((w.file.brew.spell as Obj[])[0]);
  intake.state = {
    ...emptyIntakeState(),
    records: { [ID]: { key: KEY, hash, status, call: 'c1', at: AT } },
    calls: { c1: { id: 'c1', records: [ID], sentAt: AT, repliedAt: AT } },
  } as unknown as IntakeState;
  intake.calls = [
    {
      id: 'c1',
      kind: 'spell',
      label: 'Spells',
      families: [],
      records: [{ id: ID, key: KEY, hash }],
    },
  ];
  intake.results = {
    c1: {
      call: 'c1',
      checkedAt: AT,
      errors: [],
      records: [
        {
          id: ID,
          key: KEY,
          verdict: status === 'invalid' ? 'invalid' : 'change',
          why: '',
          errors: [],
          warnings: [],
          flags: [],
          leftOut: [],
          quotes: [],
          proposed: {},
        },
      ],
    },
  };
  return hash;
}
/** It was prepared, with a button. */
function prepared() {
  const hash = answered('accepted');
  const entry = {
    name: KEY.name,
    source: KEY.source,
    activities: [
      {
        type: 'save',
        foundryId: 'drip',
        name: 'Drip',
        save: { ability: ['dex'], dc: { calculation: 'spellcasting' } },
      },
    ],
  };
  intake.overlay = {
    ...emptyOverlay(),
    records: {
      [ID]: {
        id: ID,
        key: KEY,
        hash,
        call: 'c1',
        dnd5e: '6.1.2',
        acceptedAt: AT,
        why: '',
        side: { array: 'foundrySpell', entry },
      },
    },
  } as IntakeOverlay;
}

const settle = () => new Promise((r) => setTimeout(r, 5));
/** The tab with the spell's Update card open, compared. */
async function opened() {
  const page = new SendPage('Tallow.json');
  const tab = new FoundryTab({ page, saveFirst: async () => '' });
  await tab.read(1);
  await page.checkWorld(GREYHOLLOW);
  tab.follow({
    prop: 'spell',
    entity: (w.file.brew.spell as Obj[])[0],
    dirty: false,
  });
  tab.open = 'update';
  await tab.updating.compareOnce();
  return tab;
}
type Tab = Awaited<ReturnType<typeof opened>>;
async function send(tab: Tab) {
  tab.open = 'send';
  await tab.send([], { replace: true });
  await settle();
  expect(tab.sendError).toBe('');
}
const updateLine = (tab: Tab) => tab.cards.find((c) => c.id === 'update')!.line;
const buttons = () =>
  Object.values((w.named(KEY.name)[0].system as Obj).activities as Obj).map(
    (a) => (a as Obj).name,
  );

it('Update takes no button away that was sent, once the answer to its new text failed', async () => {
  prepared();
  await send(await opened());
  expect(buttons()).toEqual(['Drip']);
  write('Hot wax drips on a creature.');
  answered('invalid');

  const tab = await opened();
  // The page itself dropped what was prepared.
  expect((intake.overlay as IntakeOverlay).records).toEqual({});
  expect(tab.updating.comparison!.differences.map((d) => d.what)).toContain(
    'Not in this file any more',
  );
  expect(updateLine(tab)).toBe('Look over the new text first');
  expect(tab.updating.canUpdate).toBe(false);
  await tab.updating.update();
  expect(buttons()).toEqual(['Drip']);

  // Sent as text since, it has no button to lose.
  await send(tab);
  expect(buttons()).not.toContain('Drip');
  write('Cold wax drips on a creature.');
  answered('invalid');
  const later = await opened();
  expect(updateLine(later)).toBe('1 change to send');
  await later.updating.update();
  expect(JSON.stringify(w.named(KEY.name)[0])).toContain('Cold wax');
});

describe('an edit made in Foundry', () => {
  const doc = () => w.named(KEY.name)[0];
  const range = () => ((doc().system as Obj).range as Obj).value;
  const reach = (feet: string) =>
    w.edit(
      KEY.name,
      (d) => void (((d.system as Obj).range as Obj).value = feet),
    );
  /** Sent, then its range changed in Foundry. */
  async function edited() {
    await send(await opened());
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

    write('Hot wax drips on a creature.');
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

  it("isn't written to Foundry nor called saved when the app can't save it", async () => {
    const tab = await edited();
    write('Hot wax drips on a creature.');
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
    await send(await opened());
    const [button, effect] = ['gmDrip0000000000', 'gmBurned00000000'];
    w.edit(KEY.name, (d) => {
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
    expect(tab.comparison!.added).toEqual([]);

    // Without the effect, the button isn't used either.
    const { edit } = tab.savedEdits.find(
      (e) => e.edit.part[0].kind === 'effects',
    )!;
    await tab.removeEdit(edit.id);
    expect(tab.savedEdits).toMatchObject([{ aside: true }]);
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
  });

  it('and Undo leaves it saved, which it knows of the update that saved it', async () => {
    write('Hot wax drips on a creature.');
    const tab = await edited();
    write('Cold wax drips on a creature.');
    await tab.read(2);
    await tab.updating.compareOnce();
    tick(tab, 'Range');
    await update(tab);
    await tab.updating.readUndo();
    expect(tab.updating.undoLeavesEdits).toBe(true);
    await tab.undo();
    expect(disk.edits).toHaveLength(1);
    expect(tab.updating.result).toMatchObject({ did: 'undo', saved: 1 });
    // An update that saved none.
    await update(tab);
    await tab.updating.readUndo();
    expect(tab.updating.undoLeavesEdits).toBe(false);
  });
});
