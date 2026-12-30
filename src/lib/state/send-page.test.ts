/**
 * state/send-page.svelte.ts — Send to Foundry from Start to ready, with fake
 * files and an agent that answers from a script: what it accepts by itself, what
 * it stops for, what a decision does, and picking up after Stop or an edit.
 * Made-up records; the synced exporter.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentAsk } from '#lib/agent-answer.ts';
import { emptySendLog, withSent, type Present, type SendLog, type SentUpdate } from '#lib/engine/foundry/send-log.ts';
import { changedEdits, type SavedEdit } from '#lib/engine/foundry/saved-edits.ts';
import type { ExportOutcome } from '#lib/foundry-export.ts';
import type { TickedSend } from '#lib/foundry-send.ts';
import type { BridgeClientInfo } from '#lib/engine/foundry/types.ts';
import type { IntakeFiles, IntakeOverlay, IntakeState } from '#lib/engine/intake/index.ts';
import type { Obj } from '#lib/util.ts';

const disk = vi.hoisted(() => ({
  brew: {} as Record<string, unknown>,
  state: null as unknown,
  overlay: null as unknown,
  edits: [] as SavedEdit[],
  noEdits: false,
  noEditSaves: false,
  calls: [] as { id: string }[],
  prompts: {} as Record<string, string>,
  replies: {} as Record<string, string>,
  results: {} as Record<string, unknown>,
  backups: [] as [unknown, unknown][],
  log: null as unknown,
  /** Puts back the file, overlay and state as they were before fixes were written into the file. */
  unwrite: null as null | (() => void),
}));

vi.mock('#lib/api/index.ts', () => {
  const copy = <T>(x: T): T => structuredClone(x);
  return {
    isTauri: () => true,
    getCapabilities: async () => null,
    TAURI_CAPABILITIES: {},
    readHomebrewFile: async () => copy(disk.brew),
    readHomebrewText: async () => JSON.stringify(disk.brew, null, 2),
    writeIntakeIntoFile: async (_f: string, w: { text: string; overlay: unknown; state: unknown }) => {
      const was = copy([disk.brew, disk.overlay, disk.state]);
      disk.unwrite = () => ([disk.brew, disk.overlay, disk.state] = was as [Record<string, unknown>, unknown, unknown]);
      [disk.brew, disk.overlay, disk.state] = [JSON.parse(w.text), w.overlay, w.state];
      return { backup: 'app-data/backups/1-to-file', path: 'Tallow.json' };
    },
    getPreviewData: async () => ({ indexes: {} }),
    getPreviewSiteFiles: async () => ({}),
    getSchemaMap: async () => {
      throw new Error('no schema here');
    },
    getIntakeFiles: async () => ({
      state: copy(disk.state),
      problems: [],
      calls: copy(disk.calls),
      results: copy(disk.results),
      replied: Object.keys(disk.replies),
      overlay: copy(disk.overlay),
      canUndo: disk.backups.length > 0,
    }),
    getIntakeRun: async () => ({ state: copy(disk.state), calls: copy(disk.calls) }),
    getIntakeReplies: async (_f: string, ids: string[]) => Object.fromEntries(ids.map((id) => [id, disk.replies[id] ?? null])),
    getIntakeCallPrompt: async (_f: string, id: string) => disk.prompts[id] ?? null,
    saveIntakePlan: async (_f: string, calls: { meta: { id: string }; prompt: string }[], state: unknown) => {
      for (const c of calls) {
        disk.prompts[c.meta.id] = c.prompt;
        disk.calls = [...disk.calls.filter((x) => x.id !== c.meta.id), c.meta];
      }
      disk.state = state;
    },
    saveIntakeCheck: async (_f: string, results: { call: string }[], state: unknown) => {
      for (const r of results) disk.results[r.call] = r;
      disk.state = state;
    },
    saveIntakeFixes: async () => undefined,
    savePastedIntakeReply: async (_f: string, id: string, text: string) => {
      disk.replies[id] = text;
      return { path: '' };
    },
    retireIntakeCalls: async (_f: string, ids: string[]) => {
      disk.calls = disk.calls.filter((c) => !ids.includes(c.id));
    },
    setAsideIntakeReplies: async (_f: string, ids: string[]) => {
      for (const id of ids) {
        delete disk.replies[id];
        delete disk.results[id];
      }
    },
    applyIntakeDecisions: async (_f: string, overlay: unknown, state: unknown) => {
      disk.backups.push([copy(disk.overlay), copy(disk.state)]);
      disk.overlay = overlay;
      disk.state = state;
      return { backup: 'b' };
    },
    recordSent: async (_f: string, update: SentUpdate) => {
      disk.log = withSent(disk.log as SendLog, update);
    },
    undoIntakeApply: async () => {
      if (disk.unwrite) {
        disk.unwrite();
        disk.unwrite = null;
        return { restored: 'b', file: { restored: true, edited: false, path: 'Tallow.json', backup: 'b' } };
      }
      const last = disk.backups.pop();
      if (last) [disk.overlay, disk.state] = last;
      return { restored: last ? 'b' : null };
    },
    getSavedEdits: async () => {
      if (disk.noEdits) throw new Error("foundry-edits.json couldn't be read.");
      return copy(disk.edits);
    },
    changeSavedEdits: async (_f: string, change: { add?: SavedEdit[]; remove?: string[] }) => {
      if (disk.noEditSaves) throw new Error('The disk is full.');
      disk.edits = changedEdits(disk.edits, change);
    },
    getSendLog: async () => copy(disk.log),
    saveTicked: async (_f: string, ticked: object) => {
      disk.log = { ...(disk.log as object), ...copy(ticked) };
    },
    askAgent: async () => null,
    // lib/foundry-export.ts names these when it loads; nothing here sends.
    getItemPrices: undefined,
    getFoundryWorldInfo: undefined,
    openFoundryPack: undefined,
    writeFoundryPack: undefined,
    stopAgentRun: async () => undefined,
    openExternalTarget: async () => undefined,
  };
});
// AgentPick names these when it loads; each test gives it its own.
vi.mock('#lib/api/intake.ts', () => ({
  askAgent: undefined,
  endAgentRun: undefined,
  getAgentOptions: undefined,
  getIntakeAgent: undefined,
  setIntakeAgent: undefined,
  stopAgentRun: undefined,
}));

const { SendPage, runText } = await import('./send-page.svelte.ts');
const { AgentPick } = await import('./agent-pick.svelte.ts');
const { applyIntakeOverlay, decide, dropCall, emptyIntakeState, emptyOverlay } = await import('#lib/engine/intake/index.ts');
const { getIntakeFiles } = await import('#lib/api/index.ts');
const { readIntakeContext } = await import('#lib/intake-run.ts');
const { planIntakeRun, previewApplyToFile, startOver } = await import('#lib/intake-run.ts');
const { versionHash } = await import('#lib/engine/foundry/send-rows.ts');

const item = (name: string, text: string) => ({ name, source: 'TTR', rarity: 'uncommon', wondrous: true, entries: [text] });
const BOOTS = item('Fenwalker Boots', 'You have Resistance to poison damage while you wear these boots.');
const CANDLE = item('Cinderwax Candle', 'As a Bonus Action, you can light this candle. It sheds bright light for 1 hour.');

const SPARK = {
  name: 'Tallow Spark', source: 'TTR', level: 1, school: 'V', time: [{ number: 1, unit: 'action' }], range: { type: 'point', distance: { type: 'feet', amount: 30 } },
  components: { v: true }, duration: [{ type: 'instant' }], entries: ['The target takes {@damage 1d6} fire damage.'],
};

/** What the agent answers for each item, and what the second read says. */
let answers: Record<string, unknown>;
let verdicts: Record<string, { verdict: string; why: string }>;
let asked: string[];
/** The second read's prompts. */
let seen: string[];
/** Names the agent refuses to answer about. */
let refused: string[];
/** Called while the agent is answering. */
let during: (() => void) | null;

const fenced = (v: unknown) => `\`\`\`json\n${JSON.stringify(v)}\n\`\`\``;

async function ask({ prompt }: AgentAsk) {
  during?.();
  if (prompt.includes('You check a finished translation')) {
    asked.push('read');
    seen.push(prompt);
    const out: Record<string, unknown> = {};
    for (const [, n, name] of prompt.matchAll(/===== ENTRY (\d+): (.+)/g)) out[n] = verdicts[name] ?? { verdict: 'fine', why: '' };
    return { text: fenced(out), stopReason: 'end_turn' };
  }
  const about = [...prompt.matchAll(/^key: (.+)$/gm)].map((m) => JSON.parse(m[1]) as { name: string });
  asked.push(about.map((r) => r.name).join('+'));
  if (about.some((r) => refused.includes(r.name))) return { text: '', stopReason: 'refusal' };
  const records = about.map((key) => ({ key, ...(answers[key.name] as object) }));
  return { text: fenced({ records }), stopReason: 'end_turn' };
}

const pick = () =>
  new AgentPick({
    agent: async () => ({ id: 'claude-acp' }),
    setAgent: async () => undefined,
    options: async () => [],
    ask: async () => ({ text: '', stopReason: 'end_turn' }),
    stop: async () => undefined,
    end: async () => undefined,
  });

/** What the open world has; null: it can't be read. */
let present: Present | null;
/** What was sent, and whether the send then stops halfway. */
let sends: TickedSend[];
let cutOff: boolean;

/** The page as it opens, with what was ticked last time. */
async function reopened() {
  const agent = pick();
  await agent.load();
  const page = new SendPage(
    'Tallow.json',
    {
      files: getIntakeFiles as () => Promise<IntakeFiles>,
      context: (f) => readIntakeContext(f),
      ask,
      stop: async () => undefined,
      present: async () => {
        if (!present) throw new Error('Foundry went away.');
        return present;
      },
      send: async (req) => {
        sends.push(req);
        if (cutOff) throw new Error('Foundry closed.');
        return { packs: [] } as unknown as ExportOutcome;
      },
    },
    agent,
  );
  await page.open();
  return page;
}

/** The page with the whole book ticked. */
async function opened() {
  const page = await reopened();
  page.tickAll(true);
  return page;
}

type Page = Awaited<ReturnType<typeof reopened>>;
const rowOf = (page: Page, name: string) => {
  const row = page.rows.find((r) => r.name === name);
  if (!row) throw new Error(`no row ${name}`);
  return row;
};
const tick = (page: Page, names: string[], on = true) => page.tick(names.map((n) => rowOf(page, n).id), on);


beforeEach(() => {
  Object.assign(disk, { brew: { _meta: { sources: [{ json: 'TTR', abbreviation: 'TTR', full: 'The Tallow Road' }] }, item: [BOOTS, CANDLE] }, state: emptyIntakeState(), overlay: emptyOverlay(), edits: [], noEdits: false, noEditSaves: false, calls: [], prompts: {}, replies: {}, results: {}, backups: [], log: emptySendLog(), unwrite: null });
  present = null;
  sends = [];
  cutOff = false;
  answers = {
    'Fenwalker Boots': { verdict: 'change', why: 'Worn.', effects: [{ foundryId: 'fenwalker', quote: 'Resistance to poison damage', name: 'Fenwalker', transfer: true, changes: [{ key: 'system.traits.dr.value', mode: 'add', value: 'poison' }] }] },
    'Cinderwax Candle': { verdict: 'change', why: 'Lit.', activities: [{ new: true, quote: 'As a Bonus Action, you can light this candle', type: 'utility', name: 'Light', activation: { type: 'bonus' } }], leftOut: [{ quote: 'sheds bright light', reason: 'Turn on its light by hand.' }] },
  };
  verdicts = {};
  asked = [];
  seen = [];
  refused = [];
  during = null;
});

const added = () => Object.values((disk.overlay as { records: Record<string, { key: { name: string } }> }).records).map((r) => r.key.name);

const status = () => Object.fromEntries(Object.values((disk.state as IntakeState).records).map((r) => [r.key.name, r.status]));

describe('Send to Foundry', () => {
  it('translates, reads again, accepts what passes and goes on to Send', async () => {
    const page = await opened();
    expect(page.title).toBe('The Tallow Road');
    expect(page.progress).toEqual([{ id: 'item', label: 'Items', total: 2, done: 0 }]);
    expect(page.step).toBe(0);

    await page.start();
    expect(page.problem).toBe('');
    expect(asked.at(-1)).toBe('read');
    expect(status()).toEqual({ 'Fenwalker Boots': 'accepted', 'Cinderwax Candle': 'accepted' });
    expect(page.step).toBe(2);
    expect(page.manual).toMatchObject([{ name: 'Cinderwax Candle', notes: ['Turn on its light by hand.'] }]);
    // From its step to the entry, whichever list was open, to ask again.
    page.step = 2;
    page.openEntry(page.manual[0].id);
    expect([page.step, page.current?.name]).toEqual([1, 'Cinderwax Candle']);
    expect(page.shown.map((e) => e.name)).toContain('Cinderwax Candle');
    expect(page.parts(page.list.find((e) => e.name === 'Fenwalker Boots')!.id)).toContainEqual({ label: 'Fenwalker', value: 'Resistance to poison, always on' });
  });

  it('asks again what the second read calls wrong, and stops for it only when it stays wrong', async () => {
    verdicts['Fenwalker Boots'] = { verdict: 'wrong', why: 'It gives acid resistance.' };
    const page = await opened();
    await page.start();
    expect(asked.filter((a) => a.includes('Fenwalker Boots'))).toHaveLength(2);
    expect(page.step).toBe(1);
    expect(page.look.map((e) => [e.name, e.why])).toEqual([['Fenwalker Boots', 'It gives acid resistance.']]);
    expect(status()['Fenwalker Boots']).toBe('proposed');

    const { id } = page.look[0];
    await page.looksRight(id);
    expect(status()['Fenwalker Boots']).toBe('accepted');
    expect(page.look).toHaveLength(0);
    await page.undo();
    expect(page.look).toHaveLength(1);
    await page.asTextOnly(id);
    expect(page.textOnly.map((e) => e.name)).toEqual(['Fenwalker Boots']);
  });

  it("asks for one again with the creator's note", async () => {
    verdicts['Fenwalker Boots'] = { verdict: 'wrong', why: 'It gives acid resistance.' };
    const page = await opened();
    await page.start();
    verdicts = {};
    await page.askAgain(page.look[0].id, 'It is poison, not acid');
    const last = disk.calls.at(-1)!;
    expect(disk.prompts[last.id]).toContain('It is poison, not acid');
    expect(status()['Fenwalker Boots']).toBe('accepted');
  });

  it('says why it stopped, keeps what was answered, and goes on from there', async () => {
    const agent = pick();
    await agent.load();
    let signedIn = false;
    const page = new SendPage(
      'Tallow.json',
      {
        files: getIntakeFiles as () => Promise<IntakeFiles>,
        context: (f) => readIntakeContext(f),
        ask: async (a) => {
          if (!signedIn) throw new Error('Not signed in.');
          return ask(a);
        },
        stop: async () => undefined,
      },
      agent,
    );
    await page.open();
    page.tickAll(true);
    await page.start();
    expect(page.problem).toBe('Not signed in.');
    expect(page.step).toBe(0);
    signedIn = true;
    await page.start();
    expect(page.problem).toBe('');
    expect(page.step).toBe(2);
  });

  it('asks only about an entry edited since', async () => {
    await (await opened()).start();
    (disk.brew.item as unknown[])[0] = item('Fenwalker Boots', 'You have Resistance to poison damage while you wear these fine boots.');
    asked = [];
    const page = await opened();
    expect(page.step).toBe(0);
    expect(page.todo).toMatchObject([{ name: 'Fenwalker Boots', is: 'changed' }]);
    await page.start();
    expect(asked[0]).toBe('Fenwalker Boots');
  });
});

describe('picking entries', () => {
  it('starts with nothing ticked, and Start asks for nothing', async () => {
    const page = await reopened();
    expect(page.rows.map((r) => r.name).sort()).toEqual(['Cinderwax Candle', 'Fenwalker Boots']);
    expect([page.tickedRows, page.todo, page.total, page.step]).toEqual([[], [], 0, 0]);
    await page.start();
    expect(asked).toEqual([]);
    expect(page.step).toBe(0);
  });

  it('asks only about the ticked entry', async () => {
    const page = await reopened();
    tick(page, ['Fenwalker Boots']);
    expect(page.untranslated).toBe(1);
    await page.start();
    expect(asked).toEqual(['Fenwalker Boots', 'read']);
    expect(status()).toEqual({ 'Fenwalker Boots': 'accepted' });
    expect([page.step, page.total, page.done, page.untranslated]).toEqual([2, 1, 1, 0]);
    expect(page.rows.map((r) => [r.name, page.prepared(r)]).sort()).toEqual([['Cinderwax Candle', 'new'], ['Fenwalker Boots', 'ready']]);
  });

  it('has the same ones ticked when it opens again, and with the whole book ticked a new entry too', async () => {
    tick(await reopened(), ['Fenwalker Boots']);
    const again = await reopened();
    expect(again.tickedRows.map((r) => r.name)).toEqual(['Fenwalker Boots']);
    // Every one by itself is the whole book.
    tick(again, ['Cinderwax Candle']);
    expect(again.allTicked).toBe(true);
    disk.brew.spell = [SPARK];
    const later = await reopened();
    expect(later.tickedRows).toHaveLength(3);
    tick(later, ['Cinderwax Candle'], false);
    expect(later.allTicked).toBe(false);
    expect((await reopened()).tickedRows.map((r) => r.name).sort()).toEqual(['Fenwalker Boots', 'Tallow Spark']);
  });

  it("knows what isn't listed, and why", async () => {
    expect((await reopened()).notListed).toEqual([]);
    disk.brew.spell = [{ name: 'Lost Spark', source: 'TTR', _copy: { name: 'Gone', source: 'TTR' } }];
    const page = await reopened();
    expect(page.rows.map((r) => r.name)).not.toContain('Lost Spark');
    expect(page.notListed).toEqual([{ name: 'Lost Spark', error: expect.stringContaining('Gone') }]);
  });

  it('leaves an entry deleted from the file out of the counts', async () => {
    tick(await reopened(), ['Fenwalker Boots']);
    disk.brew.item = [CANDLE];
    const page = await reopened();
    expect([page.tickedRows, page.total, page.todo]).toEqual([[], 0, []]);
  });

  it('keeps the decision on an entry left unticked, and its manual steps', async () => {
    verdicts['Fenwalker Boots'] = { verdict: 'wrong', why: 'It gives acid resistance.' };
    const page = await opened();
    await page.start();
    page.tickAll(false);
    tick(page, ['Cinderwax Candle']);
    expect([page.look, page.list.length]).toEqual([[], 1]);
    await page.start();
    expect(status()['Fenwalker Boots']).toBe('proposed');
    tick(page, ['Cinderwax Candle'], false);
    tick(page, ['Fenwalker Boots']);
    expect(page.look.map((e) => e.name)).toEqual(['Fenwalker Boots']);
    expect(page.prepared(rowOf(page, 'Fenwalker Boots'))).toBe('look');
    // The journal is replaced whole, so it has every entry's.
    expect(page.manual.map((m) => m.name)).toEqual(['Cinderwax Candle']);
  });

  it('translates a finished entry again as the first time', async () => {
    const page = await opened();
    await page.start();
    page.tickAll(false);
    tick(page, ['Fenwalker Boots']);
    expect(page.again).toBe(1);
    const first = disk.prompts[(disk.state as IntakeState).records[rowOf(page, 'Fenwalker Boots').records[0]].call!];
    asked = [];
    await page.startOver();
    expect(asked).toEqual(['Fenwalker Boots', 'read']);
    const { call } = (disk.state as IntakeState).records[rowOf(page, 'Fenwalker Boots').records[0]];
    // The first request had both entries in it.
    expect(disk.prompts[call!]).not.toBe(first);
    expect(disk.prompts[call!]).not.toContain('your last answer');
    expect(status()).toEqual({ 'Fenwalker Boots': 'accepted', 'Cinderwax Candle': 'accepted' });
  });
});

describe('checking the whole book', () => {
  /** The boots were set up and accepted before results were checked; the candle never was. */
  const bootsFromBefore = async () => {
    const page = await reopened();
    tick(page, ['Fenwalker Boots']);
    await page.start();
    for (const r of Object.values((disk.state as IntakeState).records)) delete r.second;
    asked = [];
    return reopened();
  };

  it('translates the rest, and holds what is in use against the book too', async () => {
    const page = await bootsFromBefore();
    expect(page.uncheckedInBook).toBe(2);
    await page.checkAll();
    expect(asked).toEqual(['Cinderwax Candle', 'read']);
    expect(status()).toEqual({ 'Fenwalker Boots': 'accepted', 'Cinderwax Candle': 'accepted' });
    expect(Object.values((disk.state as IntakeState).records).map((r) => r.second?.verdict)).toEqual(['fine', 'fine']);
    expect([page.allTicked, page.uncheckedInBook, page.step]).toEqual([true, 0, 2]);
  });

  it('asks again for one in use that is wrong, keeps it in use until then, and shows it when it stays wrong', async () => {
    const page = await bootsFromBefore();
    verdicts['Fenwalker Boots'] = { verdict: 'wrong', why: 'It gives acid resistance.' };
    await page.checkAll();
    expect(asked.filter((a) => a === 'Fenwalker Boots')).toHaveLength(1);
    expect(page.look.map((e) => [e.name, e.why])).toEqual([['Fenwalker Boots', 'It gives acid resistance.']]);
    expect(added()).toContain('Fenwalker Boots');
    expect(page.step).toBe(1);
  });

  it('is only done when asked for: Start leaves what is in use alone', async () => {
    const page = await bootsFromBefore();
    page.tickAll(true);
    await page.start();
    expect(asked).toEqual(['Cinderwax Candle', 'read']);
    expect(page.uncheckedInBook).toBe(1);
  });
});

it("reads an agent's change that lands while the page is reading", async () => {
  let done!: () => void;
  const reading = new Promise<void>((go) => (done = go));
  const page = new SendPage('Tallow.json', { files: getIntakeFiles as () => Promise<IntakeFiles>, context: async (f) => (await reading, readIntakeContext(f)) });
  const open = page.open();
  await vi.waitFor(() => expect(page.files).not.toBeNull());
  disk.backups.push([emptyOverlay(), emptyIntakeState()]);
  await page.refresh();
  done();
  await open;
  expect([page.files!.canUndo, page.busy]).toEqual([true, false]);
});

describe('what a world has', () => {
  const client = { clientId: 'c1', world: 'Greyhollow', worldId: 'greyhollow', origin: 'http://localhost:30000' } as BridgeClientInfo;
  const uuid = (page: Page, name: string) => `Compendium.world.items.Item.${rowOf(page, name).docs[0].split('|')[1]}`;
  /** The boots as a send of the page as it is would log them. */
  const send = (page: Page) => {
    const row = rowOf(page, 'Fenwalker Boots');
    const line = { at: '2026-12-27T10:00:00Z', hash: versionHash(row, disk.overlay as IntakeOverlay), docs: [uuid(page, row.name)] };
    disk.log = withSent(disk.log as ReturnType<typeof emptySendLog>, { world: 'greyhollow|http://localhost:30000', name: 'Greyhollow', at: line.at, packs: {}, rows: { [row.id]: line } });
  };
  const has = (uuids: string[]) => {
    present = { uuids: new Set(uuids), ids: new Set(uuids.map((u) => u.split('.').at(-1)!)), packs: new Set() };
  };
  const stands = (page: Page) => Object.fromEntries(page.rows.map((r) => [r.name, page.inWorld(r).is]));

  it('reads "changed" after an edit or a new translation, and "removed" once it is gone there', async () => {
    const page = await opened();
    send(page);
    has([uuid(page, 'Fenwalker Boots'), uuid(page, 'Cinderwax Candle')]);
    await page.checkWorld(client);
    expect(stands(page)).toEqual({ 'Fenwalker Boots': 'sent', 'Cinderwax Candle': 'unknown-version' });
    await page.start();
    expect(stands(page)['Fenwalker Boots']).toBe('changed');
    send(page);
    (disk.brew.item as unknown[])[0] = item('Fenwalker Boots', 'You have Resistance to poison damage while you wear these fine boots.');
    const edited = await reopened();
    await edited.checkWorld(client);
    expect(stands(edited)['Fenwalker Boots']).toBe('changed');
    has([]);
    await edited.checkWorld(client);
    expect(stands(edited)).toEqual({ 'Fenwalker Boots': 'removed', 'Cinderwax Candle': 'not-sent' });
  });

  it("shows what was sent to the world's address before its bridge said its own id", async () => {
    const page = await opened();
    send(page);
    has([uuid(page, 'Fenwalker Boots')]);
    // Here the log isn't moved to the id: that can fail, and the page only shows it.
    await page.checkWorld({ ...client, worldUid: 'one' });
    expect(stands(page)['Fenwalker Boots']).toBe('sent');
    // Nor is it hidden by what the id has already.
    const log = disk.log as ReturnType<typeof emptySendLog>;
    disk.log = withSent(log, { world: 'greyhollow|one', name: 'Greyhollow', at: '2026-12-27T09:00:00Z', packs: {}, rows: {} });
    await page.checkWorld({ ...client, worldUid: 'one' });
    expect(stands(page)['Fenwalker Boots']).toBe('sent');
    // Moved, it's there at any address.
    disk.log = { ...log, worlds: { 'greyhollow|one': log.worlds['greyhollow|http://localhost:30000'] } };
    await page.checkWorld({ ...client, origin: 'https://table.example', worldUid: 'one' });
    expect(stands(page)['Fenwalker Boots']).toBe('sent');
  });

  it('shows the last send while no world is open, or when the world cannot be read, and says so', async () => {
    const page = await opened();
    send(page);
    await page.checkWorld(undefined);
    expect(stands(page)).toEqual({ 'Fenwalker Boots': 'sent', 'Cinderwax Candle': 'not-sent' });
    expect([page.worldName, page.worldOpen, page.checkProblem]).toEqual(['Greyhollow', false, '']);
    await page.checkWorld(client);
    expect(stands(page)).toEqual({ 'Fenwalker Boots': 'sent', 'Cinderwax Candle': 'not-sent' });
    expect([page.worldOpen, page.checkProblem]).toEqual([true, 'Foundry went away.']);
  });

  it('lists what a ticked entry links to, until that is ticked or in the world', async () => {
    (disk.brew.item as unknown[])[0] = item('Fenwalker Boots', 'They smell of a {@item Cinderwax Candle|TTR}.');
    const page = await reopened();
    tick(page, ['Fenwalker Boots']);
    expect(page.linksOut.map((l) => [l.row.name, l.from])).toEqual([['Cinderwax Candle', ['Fenwalker Boots']]]);
    has([uuid(page, 'Cinderwax Candle')]);
    await page.checkWorld(client);
    expect(page.linksOut).toEqual([]);
    has([]);
    await page.checkWorld(client);
    expect(page.linksOut).toHaveLength(1);
    page.tickAll(true);
    expect(page.linksOut).toEqual([]);
  });

  it('adds what a ticked entry links to, and goes back to step 1 only when it has to be translated', async () => {
    (disk.brew.item as unknown[])[0] = item('Fenwalker Boots', 'They smell of a {@item Cinderwax Candle|TTR}.');
    answers['Fenwalker Boots'] = { verdict: 'keep', why: 'Right as it is.' };
    const page = await reopened();
    tick(page, ['Fenwalker Boots']);
    await page.start();
    expect(page.step).toBe(2);
    page.addLinked();
    expect(page.allTicked).toBe(true);
    expect(page.step).toBe(0);

    await page.start();
    tick(page, ['Cinderwax Candle'], false);
    page.addLinked();
    expect(page.tickedRows.map((r) => r.name)).toEqual(['Fenwalker Boots', 'Cinderwax Candle']);
    expect(page.step).toBe(2);
  });

  it('sends the ticked entries, and the whole book as such', async () => {
    const page = await opened();
    await page.start();
    has([uuid(page, 'Cinderwax Candle')]);
    await page.checkWorld(client);
    tick(page, ['Fenwalker Boots'], false);
    await page.send(client, { folderName: 'Tallow' });
    expect(sends[0]).toMatchObject({ file: 'Tallow.json', clientId: client.clientId, world: { key: 'greyhollow|http://localhost:30000', name: 'Greyhollow' }, clear: false, folderName: 'Tallow' });
    expect(sends[0].ticked).toEqual(new Set([rowOf(page, 'Cinderwax Candle').id]));
    // The journal is of the whole book, but goes in no module.
    expect(sends[0].manualSteps).toEqual(page.manual);

    page.tickAll(true);
    await page.send(client, { module: true, clear: true });
    expect(sends[1]).toMatchObject({ ticked: 'all', clear: true, module: true });
    expect(sends[1].manualSteps).toBeUndefined();
  });

  it('shows what landed when a send stops halfway', async () => {
    const page = await opened();
    await page.start();
    has([]);
    await page.checkWorld(client);
    const boots = rowOf(page, 'Fenwalker Boots');
    expect(page.inWorld(boots).is).toBe('not-sent');
    // The send noted this much before Foundry closed.
    has([uuid(page, 'Fenwalker Boots')]);
    send(page);
    cutOff = true;
    await expect(page.send(client)).rejects.toThrow('Foundry closed.');
    await vi.waitFor(() => expect(page.inWorld(boots).is).toBe('sent'));
  });
});

describe('fixes to the book file', () => {
  const WAXBORN = { name: 'Waxborn', source: 'TTR', size: ['M'], speed: 30, entries: [{ type: 'entries', name: 'Slow Melt', entries: ['You have resistance to cold damage.'] }] };
  const id = 'race|waxborn|ttr';
  const key = { prop: 'race', name: 'Waxborn', source: 'TTR' };
  const world = 'greyhollow|http://localhost:30000';

  /** The species was translated and sent; its text gives a resistance the file has no field for. */
  const sent = async () => {
    disk.brew.race = [WAXBORN];
    disk.overlay = { ...emptyOverlay(), records: { [id]: { id, key, hash: '', call: 'c', dnd5e: '', acceptedAt: 't', why: '', native: [{ field: 'resist', value: ['cold'], quote: 'resistance to cold damage' }] } } };
    const page = await reopened();
    const row = rowOf(page, 'Waxborn');
    const line = { at: '2026-12-27T10:00:00Z', hash: versionHash(row, disk.overlay as IntakeOverlay), docs: ['Compendium.world.x.Item.aaaaaaaaaaaaaaaa'] };
    disk.log = withSent(disk.log as SendLog, { world, name: 'Greyhollow', at: line.at, packs: {}, rows: { [row.id]: line } });
    return reopened();
  };

  it('are all written at once, what was sent stays sent, and Undo puts the file back', async () => {
    const page = await sent();
    const stands = () => page.inWorld(rowOf(page, 'Waxborn')).is;
    expect([page.fixes.waiting, stands()]).toEqual([1, 'sent']);
    await page.fixes.write(await previewApplyToFile('Tallow.json'));
    expect((disk.brew.race as object[])[0]).toMatchObject({ resist: ['cold'] });
    expect(page.fixes.waiting).toBe(0);
    expect(page.fixes.written).toEqual({ entries: 1, backup: 'app-data/backups/1-to-file' });
    expect(stands()).toBe('sent');

    expect(page.fixes.canUndo).toBe(true);
    await page.fixes.undo();
    expect((disk.brew.race as object[])[0]).not.toHaveProperty('resist');
    expect([page.fixes.waiting, page.fixes.written, stands()]).toEqual([1, null, 'sent']);
  });

  it('are no longer undone once something else was saved', async () => {
    const page = await sent();
    await page.fixes.write(await previewApplyToFile('Tallow.json'));
    tick(page, ['Fenwalker Boots']);
    await page.start();
    expect(page.fixes.canUndo).toBe(false);
  });
});

describe('Send to Foundry when something goes wrong', () => {
  const KEEP = { verdict: 'keep', why: 'Right as it is.' };

  it('goes on past a request the agent refuses, and past an entry unticked after it', async () => {
    disk.brew.spell = [SPARK];
    answers['Tallow Spark'] = KEEP;
    refused = ['Tallow Spark'];
    const page = await opened();
    await page.start();
    // The items are read, accepted and ready to go.
    expect(status()).toMatchObject({ 'Fenwalker Boots': 'accepted', 'Cinderwax Candle': 'accepted', 'Tallow Spark': 'sent' });
    expect(page.problem).toContain('refusal');
    expect(page.problem).toContain('Tallow Spark');
    expect(page.halted).toBe(false);
    expect(asked.filter((a) => a === 'Tallow Spark')).toHaveLength(1);
    expect([page.step, page.todo.length]).toEqual([0, 1]);

    tick(page, ['Tallow Spark'], false);
    asked = [];
    await page.start();
    expect(asked).toEqual([]);
    expect(page.step).toBe(2);
  });

  it('sets up what was read before the agent gave out', async () => {
    disk.brew.spell = [SPARK];
    answers['Tallow Spark'] = KEEP;
    const page = await opened();
    tick(page, ['Tallow Spark'], false);
    await page.start();
    disk.overlay = emptyOverlay();
    for (const r of Object.values((disk.state as IntakeState).records)) r.status = 'proposed';
    await page.load();
    expect(page.ready).toHaveLength(2);
    // What the page calls set up is what a send has.
    await page.settle();
    expect(added().sort()).toEqual(['Cinderwax Candle', 'Fenwalker Boots']);
  });

  it('checks an answer kept just before the app closed', async () => {
    const page = await opened();
    await page.start();
    const { state } = structuredClone({ state: disk.state as IntakeState });
    for (const r of Object.values(state.records)) Object.assign(r, { status: 'sent', second: undefined });
    for (const c of Object.values(state.calls)) delete c.repliedAt;
    Object.assign(disk, { state, overlay: emptyOverlay(), results: {} });
    asked = [];
    const again = await opened();
    expect(again.todo).toHaveLength(2);
    await again.start();
    expect(asked).toEqual(['read']);
    expect(added()).toHaveLength(2);
  });

  it('sends nothing of an answer that no longer stands', async () => {
    const page = await opened();
    await page.start();
    const [boots, candle] = ['Fenwalker Boots', 'Cinderwax Candle'].map((n) => page.list.find((e) => e.name === n)!.id);
    // Text only after all.
    verdicts['Fenwalker Boots'] = { verdict: 'wrong', why: 'It gives acid resistance.' };
    await page.askAgain(boots, 'It is poison, not acid');
    expect(page.look.map((e) => e.id)).toEqual([boots]);
    await page.asTextOnly(boots);
    expect(added()).toEqual(['Cinderwax Candle']);
    // Right as the converter has it, this time.
    answers['Cinderwax Candle'] = KEEP;
    await page.askAgain(candle, 'It needs no button');
    expect(status()['Cinderwax Candle']).toBe('kept');
    expect(added()).toEqual([]);
  });

  it('brings the answer back when a change asked for passes no check, and says so', async () => {
    const page = await opened();
    await page.start();
    const { id } = page.list.find((e) => e.name === 'Cinderwax Candle')!;
    const good = answers['Cinderwax Candle'];
    answers['Cinderwax Candle'] = { ...(good as object), activities: [{ new: true, quote: 'words the book does not have', type: 'utility', name: 'Light', activation: { type: 'bonus' } }] };
    asked = [];
    await page.askAgain(id, 'It lasts 8 hours');
    expect(asked).toEqual(['Cinderwax Candle', 'Cinderwax Candle']);
    // Both tries had the note.
    for (const c of disk.calls.slice(-2)) expect(disk.prompts[c.id]).toContain('It lasts 8 hours');
    const back = page.look.find((e) => e.id === id)!;
    expect(back.why).toContain("Your change couldn't be made");
    expect(added()).toContain('Cinderwax Candle');
    await page.looksRight(id);
    expect(status()['Cinderwax Candle']).toBe('accepted');
  });

  it('asks again for one unticked since, and only for that one', async () => {
    disk.brew.spell = [SPARK];
    answers['Tallow Spark'] = KEEP;
    const page = await opened();
    tick(page, ['Tallow Spark'], false);
    await page.start();
    const { id } = page.list.find((e) => e.name === 'Cinderwax Candle')!;
    page.tickAll(false);
    tick(page, ['Tallow Spark']);
    asked = [];
    await page.askAgain(id, 'Again');
    expect(asked).toEqual(['Cinderwax Candle', 'read']);
  });

  it('forgets a request for an entry deleted since', async () => {
    refused = ['Cinderwax Candle'];
    const page = await opened();
    await page.start();
    expect(page.waiting).toHaveLength(1);
    disk.brew.item = [BOOTS];
    refused = [];
    asked = [];
    const again = await opened();
    await again.start();
    expect(again.problem).toBe('');
    expect(asked).toEqual(['Fenwalker Boots', 'read']);
    expect(again.step).toBe(2);
    disk.brew.item = [CANDLE];
    const other = await opened();
    // The boots were set up, but aren't in the file now.
    expect(other.ready).toEqual([]);
  });

  it('offers Undo only while a decision is the last thing saved', async () => {
    verdicts['Fenwalker Boots'] = { verdict: 'wrong', why: 'It gives acid resistance.' };
    const page = await opened();
    await page.start();
    const { id } = page.look[0];
    await page.looksRight(id);
    expect(page.decided).toBe(true);
    await page.askAgain(id, 'Again');
    expect(page.decided).toBe(false);
  });
});

describe('asking a failed answer again', () => {
  it('leaves the requests under way as they are', async () => {
    const many = Array.from({ length: 40 }, (_, i) => item(`Tallow Charm ${i + 1}`, `You have Resistance to poison damage while you wear charm ${i + 1}.`));
    disk.brew.item = many;
    const { askFailedAgain } = await import('#lib/intake-run.ts');
    await planIntakeRun('Tallow.json', { callTokens: 2000 });
    const before = disk.calls.map((c) => c.id);
    expect(before.length).toBeGreaterThan(2);
    const state = disk.state as IntakeState;
    const [failed] = Object.values(state.records);
    Object.assign(failed, { status: 'invalid', problems: 'x', retried: true });
    expect(await askFailedAgain('Tallow.json')).toBe(1);
    expect(disk.calls.map((c) => c.id).slice(0, before.length)).toEqual(before);
    expect(disk.calls).toHaveLength(before.length + 1);
  });
});

describe('one entry at a time', () => {
  const WARD = { ...SPARK, name: 'Wax Ward', entries: ['The target takes {@damage 1d4} cold damage.'] };
  const KEEP = { verdict: 'keep', why: 'Right as it is.' };
  const client = { clientId: 'c1', world: 'Greyhollow', worldId: 'greyhollow', origin: 'http://localhost:30000' } as BridgeClientInfo;
  const spells = () => {
    disk.brew.spell = [SPARK, WARD];
    answers['Tallow Spark'] = KEEP;
    answers['Wax Ward'] = KEEP;
  };
  const recordOf = (page: Page, name: string) => (disk.state as IntakeState).records[rowOf(page, name).records[0]];

  it('prepares one entry and leaves the ticks', async () => {
    spells();
    const page = await reopened();
    tick(page, ['Tallow Spark']);
    await page.prepareOnly(rowOf(page, 'Wax Ward'));
    expect(page.problem).toBe('');
    expect(asked).toEqual(['Wax Ward', 'read']);
    expect(status()).toEqual({ 'Wax Ward': 'kept' });
    expect((disk.log as SendLog).ticked).toEqual([rowOf(page, 'Tallow Spark').id]);
    expect(page.tickedRows.map((r) => r.name)).toEqual(['Tallow Spark']);
    expect(page.step).toBe(0);
  });

  it('prepares again as the first time', async () => {
    spells();
    const page = await reopened();
    const ward = rowOf(page, 'Wax Ward');
    await page.prepareOnly(ward);
    asked = [];
    await page.prepareOnly(ward);
    expect(asked).toEqual([]);
    await page.prepareOnly(ward, { again: true });
    expect(asked).toEqual(['Wax Ward', 'read']);
    expect(status()).toEqual({ 'Wax Ward': 'kept' });
  });

  it('names what it prepares, and others only when there are any', async () => {
    spells();
    const page = await reopened();
    const said = new Set<string>();
    during = () => said.add(runText(page));
    await page.prepareOnly(rowOf(page, 'Wax Ward'));
    expect([...said][0]).toBe('Preparing Wax Ward');
    said.clear();
    tick(page, ['Fenwalker Boots', 'Cinderwax Candle']);
    await page.start();
    expect([...said][0]).toMatch(/^Preparing .+ and others$/);
  });

  it('knows an entry whose text changed after it was prepared from one never prepared', async () => {
    const page = await reopened();
    await page.prepareOnly(rowOf(page, 'Cinderwax Candle'));
    disk.brew.item = [BOOTS, { ...CANDLE, entries: [`${CANDLE.entries[0]} It smells of tallow.`] }];
    const again = await reopened();
    expect(again.prepared(rowOf(again, 'Cinderwax Candle'))).toBe('changed');
    expect(again.hasPrepared(rowOf(again, 'Cinderwax Candle'))).toBe(true);
    expect(again.hasPrepared(rowOf(again, 'Fenwalker Boots'))).toBe(false);
  });

  it("offers Prepare for a request whose file is missing only until it's pressed", async () => {
    spells();
    refused = ['Wax Ward'];
    const page = await reopened();
    const ward = rowOf(page, 'Wax Ward');
    await page.prepareOnly(ward);
    disk.prompts = {};
    await page.copyPrompt(page.waitingOf(ward)[0].id, 'Prepare');
    expect(page.note).toContain('Press Prepare again.');
    expect(page.promptMissing).toBe(true);
    await page.prepareOnly(rowOf(page, 'Tallow Spark'));
    expect([page.note, page.promptMissing]).toEqual(['', false]);
  });

  it('leaves a waiting request of a ticked entry alone', async () => {
    spells();
    refused = ['Tallow Spark'];
    const page = await reopened();
    tick(page, ['Tallow Spark']);
    await page.start();
    expect(page.waiting).toHaveLength(1);
    refused = [];
    asked = [];
    await page.prepareOnly(rowOf(page, 'Fenwalker Boots'));
    expect(asked).toEqual(['Fenwalker Boots', 'read']);
    expect(status()['Tallow Spark']).toBe('sent');
    // The run is over, so the ticks count again.
    expect(page.waiting.flatMap((c) => c.records.map((r) => r.key.name))).toEqual(['Tallow Spark']);
  });

  it('leaves what the second read has not seen of other entries for later', async () => {
    spells();
    const page = await reopened();
    tick(page, ['Tallow Spark']);
    await page.start();
    disk.overlay = emptyOverlay();
    answers['Tallow Spark'] = answers['Cinderwax Candle'];
    Object.assign(recordOf(page, 'Tallow Spark'), { status: 'proposed', second: undefined });
    const again = await reopened();
    asked = [];
    await again.prepareOnly(rowOf(again, 'Wax Ward'));
    expect(asked).toEqual(['Wax Ward', 'read']);
    expect(recordOf(again, 'Tallow Spark').second).toBeUndefined();
  });

  it('takes an ask again made while it prepares another into the same run', async () => {
    spells();
    const page = await reopened();
    const [boots, ward] = ['Fenwalker Boots', 'Wax Ward'].map((n) => rowOf(page, n));
    await page.prepareOnly(boots);
    asked = [];
    const run = page.prepareOnly(ward);
    await page.askAgain(boots.records[0], 'Again');
    // Asked by the run under way, not by one of its own.
    await run;
    expect(asked.filter((a) => a === 'Fenwalker Boots')).toHaveLength(1);
  });

  it("tells a row's parts, and its open request also when it isn't ticked", async () => {
    disk.brew.race = [{ name: 'Waxborn', source: 'TTR', size: ['M'], speed: 30, entries: [{ type: 'entries', name: 'Slow Melt', entries: ['You have resistance to cold damage.'] }] }];
    const agent = new AgentPick({
      agent: async () => null,
      setAgent: async () => undefined,
      options: async () => [],
      ask: async () => ({ text: '', stopReason: 'end_turn' }),
      stop: async () => undefined,
      end: async () => undefined,
    });
    await agent.load();
    const page = new SendPage('Tallow.json', { files: getIntakeFiles as () => Promise<IntakeFiles>, context: (f) => readIntakeContext(f) }, agent);
    await page.open();
    const boots = rowOf(page, 'Fenwalker Boots');
    tick(page, ['Cinderwax Candle']);
    expect(page.partsOf(boots).map((p) => [p.name, p.stand])).toEqual([['Fenwalker Boots', 'new']]);
    await page.prepareOnly(boots);
    expect(page.waitingOf(boots)).toHaveLength(1);
    expect(page.waitingOf(rowOf(page, 'Cinderwax Candle'))).toEqual([]);

    // A paste for an entry that isn't ticked leaves the step where it is.
    const [call] = page.waitingOf(boots);
    const reply = fenced({ records: [{ key: { prop: 'item', name: 'Fenwalker Boots', source: 'TTR' }, ...(answers['Fenwalker Boots'] as object) }] });
    page.step = 0;
    tick(page, ['Cinderwax Candle'], false);
    await page.savePaste(call.id, reply);
    expect(page.problem).toBe('');
    expect(page.waitingOf(boots)).toEqual([]);
    expect(page.step).toBe(0);
    expect(page.partsOf(boots)).toMatchObject([{ id: boots.records[0], stand: 'ready' }]);
    expect(page.partsOf(boots)[0].parts).toContainEqual({ label: 'Fenwalker', value: 'Resistance to poison, always on' });
  });

  it('says why a part needs a look', async () => {
    verdicts['Fenwalker Boots'] = { verdict: 'wrong', why: 'It gives acid resistance.' };
    const page = await reopened();
    const boots = rowOf(page, 'Fenwalker Boots');
    await page.prepareOnly(boots);
    expect(page.partsOf(boots)).toMatchObject([{ stand: 'look', why: 'It gives acid resistance.' }]);
  });

  it('lists the parts of a species in the order of its row', async () => {
    disk.brew.race = [{ name: 'Waxborn', source: 'TTR', size: ['M'], speed: 30, entries: [{ type: 'entries', name: 'Slow Melt', entries: ['You have resistance to cold damage.'] }] }];
    const page = await reopened();
    const row = rowOf(page, 'Waxborn');
    expect(row.records.length).toBeGreaterThan(1);
    expect(page.partsOf(row).map((p) => p.id)).toEqual(row.records);
    expect(page.partsOf(row).map((p) => p.name)).toEqual(['Waxborn', 'Slow Melt']);
  });

  it('sends one entry and leaves the ticks', async () => {
    const page = await reopened();
    tick(page, ['Fenwalker Boots', 'Cinderwax Candle']);
    await page.start();
    tick(page, ['Cinderwax Candle'], false);
    page.step = 2;
    present = { uuids: new Set(), ids: new Set(), packs: new Set() };
    const boots = rowOf(page, 'Fenwalker Boots');
    expect(page.lineOf(boots)).toBeUndefined();
    const line = { at: '2026-12-27T10:00:00Z', hash: 'h', docs: ['Compendium.world.items.Item.aaaaaaaaaaaaaaaa'] };
    disk.log = withSent(disk.log as SendLog, { world: 'greyhollow|http://localhost:30000', name: 'Greyhollow', at: line.at, packs: {}, rows: { [boots.id]: line } });
    await page.sendOnly(boots, client, { folderName: 'Tallow' });
    expect(sends[0]).toMatchObject({ file: 'Tallow.json', clientId: 'c1', clear: false, folderName: 'Tallow', world: { key: 'greyhollow|http://localhost:30000', name: 'Greyhollow' } });
    expect(sends[0].ticked).toEqual(new Set([boots.id]));
    // The journal is replaced whole, so it has every entry's steps, ticked or not.
    expect(sends[0].manualSteps).toEqual(page.manual);
    expect(sends[0].manualSteps?.map((m) => m.name)).toEqual(['Cinderwax Candle']);
    expect([page.tickedRows.map((r) => r.name), page.step]).toEqual([['Fenwalker Boots'], 2]);
    await vi.waitFor(() => expect(page.lineOf(boots)).toEqual(line));
  });

  it('lists what one entry links to that stays behind, ticked or not', async () => {
    (disk.brew.item as unknown[])[0] = item('Fenwalker Boots', 'They smell of a {@item Cinderwax Candle|TTR}.');
    const page = await reopened();
    const boots = rowOf(page, 'Fenwalker Boots');
    expect(page.linksOutOf(boots).map((l) => [l.row.name, l.from])).toEqual([['Cinderwax Candle', ['Fenwalker Boots']]]);
    // Sent by itself, the candle stays behind even when both are ticked.
    page.tickAll(true);
    expect(page.linksOutOf(boots)).toHaveLength(1);
    expect(page.linksOutOf(rowOf(page, 'Cinderwax Candle'))).toEqual([]);
  });
});

describe('one send of a book at a time', () => {
  const client = { clientId: 'c1', world: 'Greyhollow', worldId: 'greyhollow', origin: 'http://localhost:30000' } as BridgeClientInfo;

  it('refuses a second send while one goes, and takes one again after it, also a failed one', async () => {
    const calls: TickedSend[] = [];
    let end!: (e?: Error) => void;
    const page = new SendPage('Tallow.json', {
      files: getIntakeFiles as () => Promise<IntakeFiles>,
      context: (f) => readIntakeContext(f),
      present: async () => {
        throw new Error('No world.');
      },
      send: (req) => {
        calls.push(req);
        return new Promise((done, fail) => (end = (e) => (e ? fail(e) : done({ packs: [] } as unknown as ExportOutcome))));
      },
    });
    await page.open();
    const boots = rowOf(page, 'Fenwalker Boots');
    expect(page.sending).toBeNull();
    const first = page.sendOnly(boots, client);
    // Said at once, before anything is awaited.
    expect(page.sending).toBe(boots.id);
    await expect(page.send(client)).rejects.toThrow('being sent');
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    end(new Error('Foundry closed.'));
    await expect(first).rejects.toThrow('Foundry closed.');
    expect(page.sending).toBeNull();
    const second = page.send(client);
    expect(page.sending).toBe('');
    await expect(page.sendOnly(boots, client)).rejects.toThrow('being sent');
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    end();
    await second;
    expect(page.sending).toBeNull();
  });

  it('an update holds the book as a send does, and has the world read again after, also a failed one', async () => {
    const present = vi.fn(async () => ({ uuids: new Set<string>(), ids: new Set<string>(), packs: new Set<string>() }));
    const send = vi.fn();
    const page = new SendPage('Tallow.json', { files: getIntakeFiles as () => Promise<IntakeFiles>, context: (f) => readIntakeContext(f), present, send });
    await page.open();
    const boots = rowOf(page, 'Fenwalker Boots');
    let fail!: (e: Error) => void;
    const update = page.writing(client, boots.id, () => new Promise((_, no) => (fail = no)));
    expect(page.sending).toBe(boots.id);
    await expect(page.send(client)).rejects.toThrow('being sent');
    expect(send).not.toHaveBeenCalled();
    present.mockClear();
    await vi.waitFor(() => expect(fail).toBeDefined());
    const before = page.written;
    fail(new Error('Foundry closed.'));
    await expect(update).rejects.toThrow('Foundry closed.');
    expect([page.sending, page.written]).toEqual([null, before + 1]);
    expect(present).toHaveBeenCalledTimes(1);
  });

  it('knows nothing of the world after a write until it is read again, so a card offers no plain send meanwhile', async () => {
    const none: Present = { uuids: new Set(), ids: new Set(), packs: new Set() };
    let read!: () => void;
    const reads = [Promise.resolve(none), new Promise<Present>((done) => (read = () => done(none)))];
    const page = new SendPage('Tallow.json', { files: getIntakeFiles as () => Promise<IntakeFiles>, context: (f) => readIntakeContext(f), present: () => reads.shift()!, send: async () => { throw new Error('Foundry closed.'); } });
    await page.open();
    await page.checkWorld(client);
    expect(page.present).toEqual(none);
    await expect(page.sendOnly(rowOf(page, 'Fenwalker Boots'), client)).rejects.toThrow('Foundry closed.');
    expect(page.present).toBeNull();
    read();
    await vi.waitFor(() => expect(page.present).toEqual(none));
  });

  it("says when the book is slow to build, so a rest of the cursor doesn't", async () => {
    const io = { files: getIntakeFiles as () => Promise<IntakeFiles>, context: (f: string) => readIntakeContext(f) };
    const quick = new SendPage('Tallow.json', io);
    await quick.open();
    expect(quick.slowToBuild).toBe(false);
    // 40 ms for the build alone, and more before and after it.
    let now = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (now += 40));
    const slow = new SendPage('Tallow.json', io);
    await slow.open();
    clock.mockRestore();
    expect(slow.slowToBuild).toBe(true);
  });
});

describe('the edits saved from Foundry', () => {
  const edit = (doc: string, was: string): SavedEdit => ({
    id: `edit-${was}`, at: '', doc, part: [], worlds: {}, heading: 'Fenwalker Boots', what: 'Attunement', value: 'Required', marks: [[]],
    changes: [{ path: 'system.attunement', was, now: 'required' }],
  });
  const REQUIRED = { label: 'Attunement', value: 'Required' };

  it('are not in what the second read sees', async () => {
    const page = await opened();
    await page.changeEdits({ add: [edit(rowOf(page, 'Fenwalker Boots').docs[0], '')] });
    await page.start();
    expect(seen.join()).toContain('Fenwalker Boots');
    expect(seen.join()).not.toContain('Attunement');
  });

  it('are in what the page shows and counts', async () => {
    const page = await opened();
    await page.start();
    const boots = rowOf(page, 'Fenwalker Boots');
    const candle = rowOf(page, 'Cinderwax Candle');
    const was = [page.versionOf(boots), page.versionOf(candle)];
    const kept = edit(boots.docs[0], '');
    await page.changeEdits({ add: [kept] });
    expect(page.editsOf(boots)).toEqual([{ edit: kept, aside: false }]);
    expect(page.editsOf(candle)).toEqual([]);
    expect(page.parts(boots.records[0])).toContainEqual(REQUIRED);
    expect(page.versionOf(boots)).not.toBe(was[0]);
    expect(page.versionOf(candle)).toBe(was[1]);

    // The same when it's opened, and gone once it's taken out.
    const again = await reopened();
    expect(again.versionOf(boots)).toBe(page.versionOf(boots));
    expect(again.parts(boots.records[0])).toContainEqual(REQUIRED);
    await again.changeEdits({ remove: [kept.id] });
    expect(again.versionOf(boots)).toBe(was[0]);
    expect(again.parts(boots.records[0])).not.toContainEqual(REQUIRED);
  });

  it('say when they no longer fit the file', async () => {
    const page = await reopened();
    const boots = rowOf(page, 'Fenwalker Boots');
    await page.changeEdits({ add: [edit(boots.docs[0], 'optional')] });
    expect(page.editsOf(boots)).toMatchObject([{ aside: true }]);
  });

  it('are saved, and that is what it says, also when the file read meanwhile fails', async () => {
    let fail: ((e: Error) => void) | undefined;
    let isBroken = false;
    const page = new SendPage('Tallow.json', {
      files: getIntakeFiles as () => Promise<IntakeFiles>,
      context: (f) => (isBroken ? new Promise((_, no) => (fail = no)) : readIntakeContext(f)),
    });
    await page.open();
    const boots = rowOf(page, 'Fenwalker Boots');
    isBroken = true;
    const reading = page.open();
    await vi.waitFor(() => expect(fail).toBeDefined());
    const saving = page.changeEdits({ add: [edit(boots.docs[0], '')] });
    await vi.waitFor(() => expect(page.edits).toHaveLength(1));
    fail!(new Error('The file is locked.'));
    await expect(saving).resolves.toBeUndefined();
    await reading;
    expect(page.loadError).toBe('The file is locked.');
    disk.noEditSaves = true;
    await expect(page.changeEdits({ remove: ['edit-'] })).rejects.toThrow('The disk is full.');
  });

  it("that can't be read are a problem the page tells, not none", async () => {
    disk.noEdits = true;
    expect((await reopened()).loadError).toContain('foundry-edits.json');
  });
});

describe('whose run it is', () => {
  const byHand = async () => {
    const agent = new AgentPick({
      agent: async () => null,
      setAgent: async () => undefined,
      options: async () => [],
      ask: async () => ({ text: '', stopReason: 'end_turn' }),
      stop: async () => undefined,
      end: async () => undefined,
    });
    await agent.load();
    const page = new SendPage('Tallow.json', { files: getIntakeFiles as () => Promise<IntakeFiles>, context: (f) => readIntakeContext(f) }, agent);
    await page.open();
    return page;
  };

  it('keeps the entry a run was about, and none for a run of the page', async () => {
    const page = await reopened();
    const boots = rowOf(page, 'Fenwalker Boots');
    const seen: (string | null)[] = [];
    during = () => seen.push(page.running);
    refused = ['Fenwalker Boots'];
    await page.prepareOnly(boots);
    expect(seen[0]).toBe(boots.id);
    expect([page.running, page.problemOf]).toEqual([null, boots.id]);
    expect(page.problem).not.toBe('');
    // A read of the file says nothing about it.
    await page.open();
    expect(page.problemOf).toBe(boots.id);
    tick(page, ['Cinderwax Candle']);
    await page.start();
    expect(page.problemOf).toBe('');
  });

  it("a pasted answer for one entry is its run, and leaves the page's step and other requests", async () => {
    const page = await byHand();
    tick(page, ['Cinderwax Candle']);
    await page.start();
    const boots = rowOf(page, 'Fenwalker Boots');
    await page.prepareOnly(boots);
    page.step = 2;
    const [call] = page.waitingOf(boots);
    await page.savePaste(call.id, fenced({ records: [{ key: { prop: 'item', name: 'Fenwalker Boots', source: 'TTR' }, verdict: 'keep', why: 'Right as it is.' }] }), { only: boots });
    expect(page.problemOf).toBe(boots.id);
    expect(page.waitingOf(boots)).toHaveLength(0);
    expect(page.waiting).toHaveLength(1);
    expect(page.step).toBe(2);
  });

  it('names the compendia one entry goes to, ticked or not', async () => {
    const page = await reopened();
    expect(page.compendiaOf(rowOf(page, 'Fenwalker Boots')).map((c) => c.key)).toEqual(['item']);
  });

  it('tells which decisions a part can take', async () => {
    const page = await reopened();
    const boots = rowOf(page, 'Fenwalker Boots');
    expect(page.partsOf(boots)[0].can).toEqual([]);
    await page.prepareOnly(boots);
    expect(page.partsOf(boots)[0].can).toEqual(['redo']);
  });
});

describe('one entry at a time, after review', () => {
  const byHand = async () => {
    const agent = new AgentPick({
      agent: async () => null,
      setAgent: async () => undefined,
      options: async () => [],
      ask: async () => ({ text: '', stopReason: 'end_turn' }),
      stop: async () => undefined,
      end: async () => undefined,
    });
    await agent.load();
    const page = new SendPage('Tallow.json', { files: getIntakeFiles as () => Promise<IntakeFiles>, context: (f) => readIntakeContext(f) }, agent);
    await page.open();
    return page;
  };
  const trait = (name: string, text: string) => ({ type: 'entries', name, entries: [text] });
  const waxborn = (...entries: object[]) => ({ name: 'Waxborn', source: 'TTR', size: ['M'], speed: 30, entries });
  const records = () => Object.values((disk.state as IntakeState).records);

  it('counts the progress of the entry being prepared, not of the ticked ones', async () => {
    const page = await reopened();
    const seen: number[][] = [];
    during = () => seen.push([page.total, page.done]);
    await page.prepareOnly(rowOf(page, 'Fenwalker Boots'));
    expect(seen).toEqual([[1, 0], [1, 1]]);
    expect(page.total).toBe(0);
  });

  it('asks again for a pasted answer that fails its check, also on a page opened since', async () => {
    const before = await byHand();
    await before.prepareOnly(rowOf(before, 'Fenwalker Boots'));
    const page = await byHand();
    const boots = rowOf(page, 'Fenwalker Boots');
    const [call] = page.waitingOf(boots);
    const effect = { foundryId: 'fenwalker', quote: 'words the book does not have', name: 'Fenwalker', transfer: true, changes: [{ key: 'system.traits.dr.value', mode: 'add', value: 'poison' }] };
    await page.savePaste(call.id, fenced({ records: [{ key: { prop: 'item', name: 'Fenwalker Boots', source: 'TTR' }, verdict: 'change', why: 'Worn.', effects: [effect] }] }));
    expect(records()).toMatchObject([{ status: 'sent', retried: true }]);
    expect(page.waitingOf(boots)).toHaveLength(1);
  });

  it('keeps an ask again from the tab to its own entry', async () => {
    disk.brew.spell = [SPARK];
    const page = await reopened();
    tick(page, ['Fenwalker Boots']);
    await page.start();
    refused = ['Tallow Spark'];
    tick(page, ['Tallow Spark']);
    await page.start();
    refused = [];
    const candle = rowOf(page, 'Cinderwax Candle');
    await page.prepareOnly(candle);
    // The boots have an answer the second read hasn't seen.
    disk.overlay = emptyOverlay();
    const boots = records().find((r) => r.key.name === 'Fenwalker Boots')!;
    Object.assign(boots, { status: 'proposed', second: undefined });
    await page.load();
    page.step = 2;
    asked = [];
    await page.askAgain(candle.records[0], 'It lasts 8 hours', { only: candle });
    expect(page.problem).toBe('');
    expect(asked).toEqual(['Cinderwax Candle', 'read']);
    expect(records().find((r) => r.key.name === 'Fenwalker Boots')!.second).toBeUndefined();
    expect(status()['Tallow Spark']).toBe('sent');
    expect(page.step).toBe(2);
  });

  it('prepares the entry as the file has it now', async () => {
    disk.brew.race = [waxborn(trait('Slow Melt', 'You have resistance to cold damage.'))];
    const page = await byHand();
    const row = rowOf(page, 'Waxborn');
    disk.brew.race = [waxborn(trait('Slow Melt', 'You have resistance to cold damage.'), trait('Bright Wick', 'You can light your hair.'))];
    await page.prepareOnly(row);
    const now = rowOf(page, 'Waxborn');
    expect(page.waitingOf(now).flatMap((c) => c.records.map((r) => r.key.name))).toContain('Bright Wick');
  });

  it('says that the last answer failed also when its request is planned again', async () => {
    disk.brew = { _meta: disk.brew._meta, race: [waxborn(trait('Bright Wick', 'Your hair is a wick.'))] };
    const page = await byHand();
    await page.prepareOnly(rowOf(page, 'Waxborn'));
    const wick = () => records().find((r) => r.key.name === 'Bright Wick')!;
    Object.assign(wick(), { status: 'invalid', problems: 'no quote', retried: true });
    for (const _ of [1, 2]) {
      await planIntakeRun('Tallow.json');
      expect(disk.prompts[wick().call!]).toContain('picked because: your last answer failed the checks');
    }
  });

  it('keeps its request when an entry whose answer failed is edited and planned twice', async () => {
    const page = await reopened();
    await page.prepareOnly(rowOf(page, 'Fenwalker Boots'));
    const [id] = page.rows.find((r) => r.name === 'Fenwalker Boots')!.records;
    const call = () => (disk.state as IntakeState).records[id].call;
    Object.assign((disk.state as IntakeState).records[id], { status: 'invalid', problems: 'no quote', retried: true });
    disk.brew.item = [{ ...BOOTS, rarity: 'rare' }];
    await planIntakeRun('Tallow.json');
    const first = call();
    await planIntakeRun('Tallow.json');
    expect(call()).toBe(first);
  });

  it('asks nothing for an entry gone from the file since', async () => {
    const page = await reopened();
    await page.prepareOnly(rowOf(page, 'Fenwalker Boots'));
    const boots = rowOf(page, 'Fenwalker Boots');
    disk.brew.item = [CANDLE];
    asked = [];
    await page.prepareOnly(boots, { again: true });
    expect([asked, page.problem]).toEqual([[], '']);
    expect(records()[0].redo).toBeUndefined();
  });
});

/** An entry whose own record goes along with its traits or features, and what an answer sets on it. */
const GOES_ALONG = [
  {
    what: 'species',
    prop: 'race',
    name: 'Waxborn',
    part: 'Guttering Tongue',
    says: '"entries":["You can speak Primordial."]',
    book: {
      race: [
        {
          name: 'Waxborn', source: 'TTR', size: ['M'], speed: 30,
          entries: [{ type: 'entries', name: 'Guttering Tongue', entries: ['You can speak Primordial.'] }],
        },
      ],
    },
    own: { speed: 35 },
    native: { field: 'languageProficiencies', value: [{ primordial: true }], quote: 'You can speak' },
    editPart: (r: Obj) => ({ ...r, entries: [{ type: 'entries', name: 'Guttering Tongue', entries: ['You can speak and read Primordial.'] }] }),
    partOf: 'race',
  },
  {
    what: 'background',
    prop: 'background',
    name: 'Wick Trader',
    part: 'Market Stall',
    says: '"entries":["You can speak Primordial."]',
    book: {
      background: [
        {
          name: 'Wick Trader', source: 'TTR', skillProficiencies: [{ history: true }],
          entries: [{ type: 'entries', name: 'Feature: Market Stall', entries: ['You can speak Primordial.'] }],
        },
      ],
    },
    own: { skillProficiencies: [{ insight: true }] },
    native: { field: 'languageProficiencies', value: [{ primordial: true }], quote: 'You can speak' },
    editPart: (r: Obj) => ({ ...r, entries: [{ type: 'entries', name: 'Feature: Market Stall', entries: ['You can speak and read Primordial.'] }] }),
    partOf: 'background',
  },
  {
    what: 'subclass',
    prop: 'subclass',
    name: 'Tallow Domain',
    part: 'Domain Spells',
    says: '"entries":["You always have {@spell bless} prepared."]',
    book: {
      subclass: [
        {
          name: 'Tallow Domain', shortName: 'Tallow', source: 'TTR', className: 'Cleric', classSource: 'PHB',
          subclassFeatures: ['Domain Spells|Cleric|PHB|Tallow|TTR|1'],
        },
      ],
      subclassFeature: [
        {
          name: 'Domain Spells', source: 'TTR', className: 'Cleric', classSource: 'PHB', subclassShortName: 'Tallow', subclassSource: 'TTR', level: 1,
          entries: ['You always have {@spell bless} prepared.'],
        },
      ],
    },
    own: { spellcastingAbility: 'wis' },
    native: { field: 'additionalSpells', value: [{ prepared: { 1: ['bless|phb'] } }], quote: 'You always have bless prepared.' },
    editPart: (r: Obj) => ({ ...r, entries: ['You always have {@spell bless} prepared, whatever you pray for.'] }),
    partOf: 'subclassFeature',
  },
  {
    what: 'class',
    prop: 'class',
    name: 'Chandler',
    part: 'Wick Casting',
    says: '"entries":["You prepare spells as a Cleric does."]',
    book: {
      class: [
        {
          name: 'Chandler', source: 'TTR', hd: { number: 1, faces: 8 }, proficiency: ['con', 'wis'], startingProficiencies: {},
          classFeatures: ['Wick Casting|Chandler|TTR|1'],
        },
      ],
      classFeature: [
        { name: 'Wick Casting', source: 'TTR', className: 'Chandler', classSource: 'TTR', level: 1, entries: ['You prepare spells as a Cleric does.'] },
      ],
    },
    own: { hd: { number: 1, faces: 10 } },
    native: { field: 'casterProgression', value: 'full', quote: 'You prepare spells as a Cleric does.' },
    editPart: (r: Obj) => ({ ...r, entries: ['You prepare spells as a Cleric does, by candlelight.'] }),
    partOf: 'classFeature',
  },
];

const KEEP = { verdict: 'keep', why: 'It has what the text says.' };
const edit = (at: string, to: (r: Obj) => Obj) => (disk.brew[at] = (disk.brew[at] as Obj[]).map(to));
const requests = () => asked.filter((a) => a !== 'read');

/** One of them prepared, with this answer for its own record. */
async function preparedAlong({ name, part, book }: (typeof GOES_ALONG)[number], answer: object) {
  disk.brew = { _meta: disk.brew._meta, ...structuredClone(book) };
  answers = { [name]: answer, [part]: KEEP };
  const page = await opened();
  await page.start();
  expect(page.problem).toBe('');
  expect(asked[0]).toBe(`${name}+${part}`);
  expect(page.prepared(page.rows[0])).toBe('ready');
  asked = [];
}

describe.each(GOES_ALONG)('the own record of a $what', (entry) => {
  const { prop, name, part, says, own, native, editPart, partOf } = entry;
  const HOLDS = { verdict: 'change', why: 'The text gives it.', native: [native] };
  const prepared = (answer: object) => preparedAlong(entry, answer);
  const held = () => Object.values((disk.overlay as IntakeOverlay).records).find((r) => r.key.prop === prop);

  it('asks nothing when nothing is edited', async () => {
    await prepared(HOLDS);
    const page = await reopened();
    expect([page.prepared(page.rows[0]), page.todo]).toEqual(['ready', []]);
    await page.prepareOnly(page.rows[0]);
    expect(requests()).toEqual([]);
  });

  it('has nothing to prepare when its answer held nothing and only its own fields are edited', async () => {
    await prepared(KEEP);
    edit(prop, (r) => ({ ...r, ...own }));
    const page = await reopened();
    expect([page.prepared(page.rows[0]), page.todo]).toEqual(['ready', []]);
    await page.prepareOnly(page.rows[0]);
    expect(requests()).toEqual([]);
    expect(page.prepared(page.rows[0])).toBe('ready');
  });

  it('is asked about again, with its parts to read, when its answer held something', async () => {
    await prepared(HOLDS);
    expect(held()?.native).toHaveLength(1);
    edit(prop, (r) => ({ ...r, ...own }));
    const page = await reopened();
    expect(page.prepared(page.rows[0])).toBe('changed');
    expect(page.todo.map((e) => e.name)).toEqual([name]);

    await page.prepareOnly(page.rows[0]);
    expect(requests()).toEqual([name]);
    const call = (disk.state as IntakeState).records[page.rows[0].records[0]].call!;
    // The part whose words its answer quotes.
    expect(disk.prompts[call]).toContain(says);
    expect(disk.prompts[call]).not.toContain('its traits are asked about');
    expect([page.prepared(page.rows[0]), page.todo]).toEqual(['ready', []]);
    expect(held()?.hash).toBe((disk.state as IntakeState).records[page.rows[0].records[0]].hash);
  });

  it('goes along with an edited part, whatever its last answer', async () => {
    await prepared(KEEP);
    edit(partOf, editPart);
    const page = await reopened();
    expect(page.prepared(page.rows[0])).toBe('changed');
    await page.prepareOnly(page.rows[0]);
    expect(requests()).toEqual([`${name}+${part}`]);
    expect(page.prepared(page.rows[0])).toBe('ready');
  });

  it('is nothing to prepare when it was never asked about and its parts are prepared', async () => {
    await prepared(KEEP);
    const { records } = disk.state as IntakeState;
    for (const id of Object.keys(records)) if (records[id].key.prop === prop) delete records[id];
    const page = await reopened();
    expect([page.prepared(page.rows[0]), page.todo]).toEqual(['ready', []]);
    await page.prepareOnly(page.rows[0]);
    expect(requests()).toEqual([]);
  });

  it('is asked about again with an edited part when its answer held something', async () => {
    await prepared(HOLDS);
    edit(partOf, editPart);
    const page = await reopened();
    expect(page.todo.map((e) => e.name)).toEqual([name, part]);
    await page.prepareOnly(page.rows[0]);
    expect(requests()).toEqual([`${name}+${part}`]);
    expect([page.prepared(page.rows[0]), page.todo]).toEqual(['ready', []]);
  });

  it('is in the same request when planned again before the answer', async () => {
    const requestsNow = () => disk.calls.filter((c) => !disk.replies[c.id]).map((c) => c.id);
    const twice = async () => {
      await planIntakeRun('Tallow.json');
      const first = requestsNow();
      expect(first).toHaveLength(1);
      const prompt = disk.prompts[first[0]];
      await planIntakeRun('Tallow.json');
      expect(requestsNow()).toEqual(first);
      expect(disk.prompts[first[0]]).toBe(prompt);
    };
    await prepared(HOLDS);
    edit(partOf, editPart);
    const page = await reopened();
    await page.prepareOnly(page.rows[0]);
    // Asked again for its part, then edited itself.
    edit(prop, (r) => ({ ...r, ...own }));
    await twice();

    // The same when it was to be translated again from scratch.
    await prepared(HOLDS);
    for (const c of requestsNow()) disk.calls = disk.calls.filter((x) => x.id !== c);
    await startOver('Tallow.json', new Set(Object.keys((disk.state as IntakeState).records)));
    edit(prop, (r) => ({ ...r, ...own }));
    await twice();
  });

  it('is still asked about when its answer failed and the next request is left out', async () => {
    await prepared(KEEP);
    const id = Object.entries((disk.state as IntakeState).records).find(([, r]) => r.key.prop === prop)![0];
    const at = (over: object) => {
      const state = disk.state as IntakeState;
      disk.state = { ...state, records: { ...state.records, [id]: { ...state.records[id], ...over } } };
    };
    at({ status: 'invalid', problems: 'no quote', retried: true });
    await planIntakeRun('Tallow.json');
    const sent = (disk.state as IntakeState).records[id];
    expect(sent.status).toBe('sent');
    disk.state = dropCall(disk.state as IntakeState, sent.call!, 't9');
    const page = await reopened();
    expect(page.todo.map((e) => [e.name, e.is])).toEqual([[name, 'new']]);
    await page.prepareOnly(page.rows[0]);
    expect(requests()).toEqual([name]);
    expect(page.todo).toEqual([]);
  });

  it('causes no request by itself when its failed answer was rejected, and still goes along with a part', async () => {
    await prepared(KEEP);
    const id = Object.entries((disk.state as IntakeState).records).find(([, r]) => r.key.prop === prop)![0];
    Object.assign((disk.state as IntakeState).records[id], { status: 'invalid', problems: 'no quote', retried: true });
    disk.state = decide(disk.state as IntakeState, id, 'rejected', 't9');
    edit(prop, (r) => ({ ...r, ...own }));
    const page = await reopened();
    expect([page.prepared(page.rows[0]), page.todo]).toEqual(['text-only', []]);
    await page.prepareOnly(page.rows[0]);
    expect(requests()).toEqual([]);
    edit(partOf, editPart);
    const later = await reopened();
    await later.prepareOnly(later.rows[0]);
    expect(requests()).toEqual([`${name}+${part}`]);
  });

  it('is asked again after a failed answer, also when that request is planned again', async () => {
    await prepared(KEEP);
    const at = () => Object.values((disk.state as IntakeState).records).find((r) => r.key.prop === prop)!;
    Object.assign(at(), { status: 'invalid', problems: 'no quote', retried: true });
    for (const _ of [1, 2]) {
      await planIntakeRun('Tallow.json', { gapsOnly: true });
      expect(at().status).toBe('sent');
      expect(disk.prompts[at().call!]).toContain('picked because: your last answer failed the checks');
    }
  });

  it('reads as changed, not new, when a request is left out and an earlier answer is in use', async () => {
    await prepared(HOLDS);
    edit(prop, (r) => ({ ...r, ...own }));
    await planIntakeRun('Tallow.json');
    const sent = Object.values((disk.state as IntakeState).records).find((r) => r.key.prop === prop)!;
    disk.state = dropCall(disk.state as IntakeState, sent.call!, 't9');
    expect((await reopened()).todo.map((e) => [e.name, e.is])).toEqual([[name, 'changed']]);
  });
});

const [SPECIES, BACKGROUND, SUBCLASS, CLASS] = GOES_ALONG;
const named = (name: string, ...entries: unknown[]) => ({ type: 'entries', name, entries });
const adds = (at: string, prop: string, ...more: unknown[]) => (book: Obj) => {
  const [first] = book[at] as Obj[];
  first[prop] = [...((first[prop] as unknown[] | undefined) ?? []), ...more];
};
/** A text only an entry's own record is asked about: nothing in Foundry is made from it, and no other record has it. */
const UNSHARED = [
  { what: "a species' trait without a document", entry: SPECIES, add: adds('race', 'entries', named('Languages', 'You can speak Common and Waxen.')) },
  { what: "a species' line beside its traits", entry: SPECIES, add: adds('race', 'entries', 'You can speak Common and Waxen.') },
  { what: "a background's line beside its feature", entry: BACKGROUND, add: adds('background', 'entries', { type: 'list', items: [{ type: 'item', name: 'Languages:', entry: 'Common and Waxen.' }] }) },
  {
    what: "a subclass's introduction",
    entry: SUBCLASS,
    add: (book: Obj) => {
      const [feature] = book.subclassFeature as Obj[];
      book.subclassFeature = [{ ...feature, name: 'Tallow Domain', entries: ['Your god speaks Waxen.', { type: 'refSubclassFeature', subclassFeature: 'Domain Spells|Cleric|PHB|Tallow|TTR|1' }] }, feature];
      (book.subclass as Obj[])[0].subclassFeatures = ['Tallow Domain|Cleric|PHB|Tallow|TTR|1'];
    },
  },
  {
    what: "a class's ability score improvement",
    entry: CLASS,
    add: (book: Obj) => {
      const [feature] = book.classFeature as Obj[];
      book.classFeature = [feature, { ...feature, name: 'Ability Score Improvement', level: 4, entries: ['You learn Waxen.'] }];
      adds('class', 'classFeatures', 'Ability Score Improvement|Chandler|TTR|4')(book);
    },
  },
  { what: "a class's words about multiclassing", entry: CLASS, add: (book: Obj) => ((book.class as Obj[])[0].multiclassing = { requirements: { wis: 13 }, proficienciesGained: {}, entries: ['You learn Waxen.'] }) },
];

describe.each(UNSHARED)('$what', ({ entry, add }) => {
  const prepared = async (answer: object) => {
    const book = structuredClone(entry.book) as Obj;
    add(book);
    await preparedAlong({ ...entry, book } as (typeof GOES_ALONG)[number], answer);
  };
  const rewrite = () => (disk.brew = JSON.parse(JSON.stringify(disk.brew).replace('Waxen', 'Waxen, and Primordial')) as Record<string, unknown>);
  const own = () => Object.values((disk.state as IntakeState).records).find((r) => r.key.prop === entry.prop)!;

  it.each(['kept', 'rejected'])('is asked about when it changed, by itself, though the last answer was %s', async (was) => {
    await prepared(KEEP);
    if (was === 'rejected') own().status = 'rejected';
    expect((await reopened()).todo).toEqual([]);
    rewrite();
    const page = await reopened();
    expect(page.todo.map((e) => [e.name, e.is])).toEqual([[entry.name, 'changed']]);
    expect(page.prepared(page.rows[0])).toBe('changed');
    await page.prepareOnly(page.rows[0]);
    expect(requests()).toEqual([entry.name]);
    expect(disk.prompts[own().call!].split('Waxen, and Primordial')).toHaveLength(2);
    expect(page.todo).toEqual([]);
    asked = [];
    await page.prepareOnly(page.rows[0]);
    expect(requests()).toEqual([]);
  });

  it.each(['its own text', 'any part'])('is nothing to prepare unedited, for an answer from before %s was kept', async (what) => {
    await prepared(KEEP);
    if (what === 'any part') delete own().parts;
    else delete own().parts!['own text'];
    expect((await reopened()).todo).toEqual([]);
  });

  it('is told from the next plan on, for an answer from before it was kept', async () => {
    await prepared(KEEP);
    delete own().parts!['own text'];
    await planIntakeRun('Tallow.json');
    rewrite();
    expect((await reopened()).todo.map((e) => e.name)).toEqual([entry.name]);
  });

  it('leaves a part with its own document to that part', async () => {
    await prepared(KEEP);
    edit(entry.partOf, (r) => JSON.parse(JSON.stringify(r).replace('speak Primordial', 'speak and read Primordial').replace('bless} prepared', 'bless} ready').replace('as a Cleric does', 'as a Druid does')) as Obj);
    const page = await reopened();
    const part = Object.entries((disk.state as IntakeState).records).find(([, r]) => r.key.name === entry.part)![0];
    await page.askAgain(part, 'Read it again.', { only: page.rows[0] });
    expect(requests()).toEqual([entry.part]);
    expect((await reopened()).todo).toEqual([]);
  });
});

describe('a table header written into the file', () => {
  const table = { type: 'table', colLabels: ['Roll (d6)', 'Scent'], rows: [['1-6', 'Waxen']] };
  it.each([
    { what: 'a background', entry: BACKGROUND, add: adds('background', 'entries', table), field: 'entries.1.colLabels.0' },
    { what: 'a trait without a document', entry: SPECIES, add: adds('race', 'entries', named('Languages', 'You can speak Common.', table)), field: 'entries.1.entries.1.colLabels.0' },
  ])('asks nothing about $what again', async ({ entry, add, field }) => {
    const book = structuredClone(entry.book) as Obj;
    add(book);
    await preparedAlong({ ...entry, book } as (typeof GOES_ALONG)[number], { verdict: 'change', why: 'The text gives it.', native: [entry.native] });
    const overlay = disk.overlay as IntakeOverlay;
    const [[id, r]] = Object.entries(overlay.records);
    disk.overlay = { ...overlay, records: { [id]: { ...r, native: [{ field, value: 'd6', from: 'Roll (d6)', quote: 'Roll (d6)' }] } } };
    Object.values((disk.state as IntakeState).records).find((x) => x.key.prop === entry.prop)!.status = 'kept';
    const write = await previewApplyToFile('Tallow.json', {});
    disk.brew = JSON.parse(write.plan.text) as Record<string, unknown>;
    disk.state = write.plan.state;
    expect(JSON.stringify(disk.brew)).toContain('["d6","Scent"]');
    expect((await reopened()).todo).toEqual([]);
  });
});

describe('the spells a subclass gives', () => {
  const entry = GOES_ALONG[2];
  const HOLDS = { verdict: 'change', why: 'The text gives it.', native: [entry.native] };
  const spellsUsed = () => ((applyIntakeOverlay(disk.brew, disk.overlay as IntakeOverlay).brew.subclass as Obj[])[0].additionalSpells);

  it('are asked about again when the creator writes them in the file, and then follow the file', async () => {
    await preparedAlong(entry, HOLDS);
    const command = [{ prepared: { 1: ['command|phb'] } }];
    edit('subclass', (r) => ({ ...r, additionalSpells: command }));
    const page = await reopened();
    expect(page.prepared(page.rows[0])).toBe('changed');
    answers[entry.name] = KEEP;
    await page.prepareOnly(page.rows[0]);
    expect(requests()).toEqual([entry.name]);
    expect(page.todo).toEqual([]);
    expect(spellsUsed()).toEqual(command);
  });

  it('are asked about again when no feature names a spell any more', async () => {
    await preparedAlong(entry, HOLDS);
    edit('subclassFeature', (r) => ({ ...r, entries: ['You always have a candle prepared.'] }));
    const page = await reopened();
    answers[entry.name] = KEEP;
    await page.prepareOnly(page.rows[0]);
    expect(requests()).toEqual([`${entry.name}+${entry.part}`]);
    expect(spellsUsed()).toBeUndefined();
  });

  it('are asked about again when a feature was edited and asked about by itself', async () => {
    await preparedAlong(entry, HOLDS);
    // As the answers from before the parts were kept.
    for (const r of Object.values((disk.state as IntakeState).records)) delete r.parts;
    edit('subclassFeature', entry.editPart);
    const page = await reopened();
    const feature = Object.entries((disk.state as IntakeState).records).find(([, r]) => r.key.name === entry.part)![0];
    await page.askAgain(feature, 'Read it again.', { only: page.rows[0] });
    asked = [];
    const later = await reopened();
    expect(later.todo.map((e) => e.name)).toEqual([entry.name]);
    await later.prepareOnly(later.rows[0]);
    expect(requests()).toEqual([entry.name]);
    expect(later.todo).toEqual([]);
  });

  /** Prepared with two features, the first naming a spell it only casts, and this answer for the subclass itself. */
  const twoFeatures = async (answer: object) => {
    const [subclass] = entry.book.subclass!;
    const [feature] = entry.book.subclassFeature!;
    const casts = { ...feature, entries: ['Once a day, you can cast {@spell bless}.'] };
    const lore = { ...feature, name: 'Candle Lore', entries: ['You can read by candlelight.'] };
    answers['Candle Lore'] = KEEP;
    const subclassFeatures = [...subclass.subclassFeatures, 'Candle Lore|Cleric|PHB|Tallow|TTR|1'];
    disk.brew = { _meta: disk.brew._meta, subclass: [{ ...subclass, subclassFeatures }], subclassFeature: [casts, lore] };
    answers = { ...answers, [entry.name]: answer, [entry.part]: KEEP };
    const page = await opened();
    await page.start();
    expect(asked[0].split('+').sort()).toEqual(['Candle Lore', entry.part, entry.name]);
    asked = [];
  };
  const teach = (says: string) => edit('subclassFeature', (r) => (r.name === 'Candle Lore' ? { ...r, entries: [says] } : r));
  const TEACHES = 'You always have {@spell command} prepared.';
  const own = () => Object.values((disk.state as IntakeState).records).find((r) => r.key.prop === 'subclass')!;

  it.each(['kept', 'kept, saved before the parts were', 'rejected'])('are asked about when a feature starts to teach one and the subclass was %s', async (was) => {
    await twoFeatures(KEEP);
    if (was === 'rejected') own().status = 'rejected';
    if (was.includes('saved before')) delete own().parts;
    expect((await reopened()).todo).toEqual([]);
    teach(TEACHES);
    const page = await reopened();
    expect(page.todo.map((e) => e.name)).toEqual([entry.name, 'Candle Lore']);
    answers[entry.name] = { verdict: 'change', why: 'It teaches it.', native: [{ field: 'additionalSpells', value: [{ prepared: { 1: ['command|phb'] } }], quote: 'You always have command prepared.' }] };
    await page.prepareOnly(page.rows[0]);
    expect(requests()).toEqual([`${entry.name}+Candle Lore`]);
    expect(spellsUsed()).toEqual([{ prepared: { 1: ['command|phb'] } }]);
    expect((await reopened()).todo).toEqual([]);
  });

  it('are read from every feature, also when the request is planned again before its answer', async () => {
    await twoFeatures(KEEP);
    const before = own().call;
    teach(TEACHES);
    await planIntakeRun('Tallow.json');
    const call = own().call!;
    expect(call).not.toBe(before);
    const prompt = disk.prompts[call];
    expect(prompt).toContain('Once a day, you can cast {@spell bless}.');
    await planIntakeRun('Tallow.json');
    expect([own().call, disk.prompts[call]]).toEqual([call, prompt]);
  });

  it('are asked about with any edited feature, also after a failed answer was rejected', async () => {
    await twoFeatures(KEEP);
    const id = Object.entries((disk.state as IntakeState).records).find(([, r]) => r === own())![0];
    Object.assign(own(), { status: 'invalid', problems: 'no quote', retried: true });
    disk.state = decide(disk.state as IntakeState, id, 'rejected', 't9');
    edit('subclassFeature', (r) => ({ ...r, entries: ['You can read by candlelight, and by moonlight.'] }));
    const page = await reopened();
    await page.prepareOnly(page.rows[0]);
    expect(requests()).toEqual([`${entry.name}+${entry.part}+Candle Lore`]);
  });

  it('need no new answer when a fix of a feature is written into the file', async () => {
    await preparedAlong(entry, HOLDS);
    const feature = Object.values((disk.state as IntakeState).records).find((r) => r.key.name === entry.part)!;
    const overlay = disk.overlay as IntakeOverlay;
    const id = 'feature-fix';
    const native = [{ field: 'skillProficiencies', value: [{ religion: true }], quote: 'You always have bless prepared.' }];
    disk.overlay = { ...overlay, records: { [id]: { ...Object.values(overlay.records)[0], id, key: feature.key, hash: feature.hash, native } } };
    const write = await previewApplyToFile('Tallow.json', {});
    disk.brew = JSON.parse(write.plan.text) as Record<string, unknown>;
    disk.state = write.plan.state;
    expect((disk.brew.subclassFeature as Obj[])[0].skillProficiencies).toBeDefined();
    expect((await reopened()).todo).toEqual([]);
  });
});
