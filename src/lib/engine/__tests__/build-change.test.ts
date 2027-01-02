/**
 * "Make changes" after a Build New Source run: the prompt for the picked
 * records, and applying the model's reply to the finished brew. The fake io
 * keeps the brew's text and the run's state in memory; what it answers is
 * keyed by file name and content, never by call order.
 */
import { describe, it, expect, vi } from 'vitest';
import { emptyIntakeState, emptyOverlay, type IntakeCallMeta, type IntakeState } from '#lib/engine/intake/index.ts';
import type { BuildSource, BuildState } from '#lib/engine/build/index.ts';
import { changePrompt, guidesForProps } from '#lib/engine/build/change.ts';

const intakeRun = vi.hoisted(() => ({
  checkIntakeReplies: vi.fn(async () => ({ checked: 0, change: 0, keep: 0, invalid: 0, schema: false })),
  planIntakeRun: vi.fn(async (_file: string, _opts?: unknown) => ({ calls: 0, written: 0, reused: 0, gated: 0, fixes: 0, retired: 0, callTokens: 32000 })),
  applyIntakeStaged: vi.fn(async () => ({ accepted: 0, rejected: 0, redo: 0, skipped: [], backup: null })),
  acceptReady: vi.fn(async () => 0),
  secondReadRun: vi.fn(async () => ({ read: 0, again: 0, wrong: 0, errors: [] as string[] })),
  previewApplyToFile: vi.fn(async () => ({ plan: { changed: false, marked: 0 }, expected: '', schema: false })),
  applyToFile: vi.fn(async () => ({ written: 0, marked: 0, backup: null, path: null })),
}));
vi.mock('#lib/intake-run.ts', () => ({ ...intakeRun, apiIntakeIo: {} }));
vi.mock('#lib/api/index.ts', () => ({
  createHomebrewFile: vi.fn(),
  listHomebrewFiles: vi.fn(),
  getGuide: vi.fn(),
  getPreviewSiteFiles: vi.fn(),
  getBuildSource: vi.fn(),
  saveBuildSource: vi.fn(),
  saveBuildResult: vi.fn(),
  getBuildResults: vi.fn(),
  saveHomebrewFile: vi.fn(),
  saveChangeBackup: vi.fn(),
}));

const { applyChange, applyPassageChange, applyRemoval, advanceBuild, checkBuild } = await import('#lib/build-run.ts');
type BuildIo = import('#lib/build-run.ts').BuildIo;

const SOURCE: BuildSource = {
  json: 'TestBook',
  abbreviation: 'TB',
  full: 'Test Book',
  author: 'Tester',
  rules: '2014',
  file: 'Tester; Test Book.json',
};

const BREW = `${JSON.stringify(
  {
    _meta: { sources: [{ json: 'TestBook', abbreviation: 'TB', full: 'Test Book', authors: ['Tester'], version: '1.0.0' }] },
    item: [
      { name: 'Ember Rod', source: 'TestBook', rarity: 'rare' },
      { name: 'Cinder Staff', source: 'TestBook', rarity: 'uncommon' },
    ],
  },
  null,
  '\t',
)}\n`;

const fence = (v: unknown): string => `Here you go.\n\`\`\`json\n${JSON.stringify(v)}\n\`\`\`\n`;

/** A run that finished: landed, proposals written, Foundry version saved. */
function fakeIo() {
  const build: BuildState = {
    stage: 'done',
    source: SOURCE,
    inputHash: 'h',
    types: {},
    calls: {},
    failed: [],
    landingAt: '2026-12-16T10:00:00.000Z',
    landedAt: '2026-12-16T10:00:00.000Z',
    appliedAt: '2026-12-16T10:05:00.000Z',
    savedAt: '2026-12-16T10:06:00.000Z',
  };
  const disk = {
    state: { ...emptyIntakeState(), build } as IntakeState,
    calls: [] as IntakeCallMeta[],
    /** Brew texts by file name. */
    text: { [SOURCE.file]: BREW } as Record<string, string>,
    /** Backups by the path the io returned. */
    backups: {} as Record<string, string>,
    /** What happened, in order. */
    log: [] as string[],
  };
  const saveSnapshot = vi.fn(async (_file: string) => undefined);
  const io = {
    files: async () => ({
      state: structuredClone(disk.state),
      problems: [],
      calls: structuredClone(disk.calls),
      results: {},
      replied: [] as string[],
      overlay: emptyOverlay(),
      canUndo: false,
    }),
    state: async () => structuredClone(disk.state),
    savePlan: async (_f: string, _calls: unknown, state: IntakeState) => {
      disk.state = structuredClone(state);
    },
    // the run's kept input, for measuring the changed file
    loadSource: async () => ({ markdown: '' }),
    readText: async (file: string) => {
      if (!(file in disk.text)) throw new Error('not found');
      return disk.text[file];
    },
    saveText: async (file: string, text: string) => {
      disk.log.push('save');
      disk.text[file] = text;
    },
    backupText: async (file: string, text: string) => {
      disk.log.push('backup');
      const path = `intake/${file}/backups/change-0.json`;
      disk.backups[path] = text;
      return path;
    },
    saveSnapshot,
  } as unknown as BuildIo;
  return { disk, io, saveSnapshot };
}

describe('change prompt', () => {
  it('carries the records and the note', () => {
    const prompt = changePrompt(
      { item: [{ name: 'Ember Rod', source: 'TestBook', rarity: 'rare' }] },
      [{ prop: 'item', name: 'Ember Rod', note: 'Make it very rare and add a charge.' }],
      '',
      SOURCE,
      { 'item-conversion.md': 'ITEM GUIDE', 'magicvariant-conversion.md': 'VARIANT GUIDE' },
    );
    expect(prompt).toContain('"Ember Rod"');
    expect(prompt).toContain('Make it very rare and add a charge.');
    expect(prompt).toContain('ITEM GUIDE');
    expect(prompt).toContain('VARIANT GUIDE');
    expect(prompt).toMatch(/changed records only/);
    expect(prompt).toMatch(/one fenced json block/);
    expect(prompt).toContain('{"_renamed": {"spell": {"Old Name": "New Name"}}}');
    expect(prompt).toContain('"source": "TestBook"');
  });

  it('names the guide of every picked type once', () => {
    expect(guidesForProps(['monster', 'item', 'monster'])).toEqual([
      'monster-conversion.md',
      'item-conversion.md',
      'magicvariant-conversion.md',
    ]);
  });
});

describe('applying a change', () => {
  it('a change reply replaces the named record and leaves the rest', async () => {
    const { disk, io } = fakeIo();
    const out = await applyChange(
      SOURCE.file,
      fence({ item: [{ name: 'Ember Rod', source: 'TestBook', rarity: 'very rare' }] }),
      io,
    );
    expect(out.changed).toEqual(['item:Ember Rod']);
    expect(out.replaced).toEqual(['item:Ember Rod']);
    expect(out.added).toEqual([]);
    const brew = JSON.parse(disk.text[SOURCE.file]) as { item: { name: string; rarity: string }[] };
    expect(brew.item.map((i) => [i.name, i.rarity])).toEqual([
      ['Ember Rod', 'very rare'],
      ['Cinder Staff', 'uncommon'],
    ]);
    // The backup holds the brew as it was, and was made before the brew changed.
    expect(disk.backups[out.backup]).toBe(BREW);
    expect(disk.log).toEqual(['backup', 'save']);
  });

  it('a renamed record is added beside the old one, not reported as replaced', async () => {
    const { disk, io } = fakeIo();
    const out = await applyChange(SOURCE.file, fence({ item: [{ name: 'Ember Wand', source: 'TestBook', rarity: 'rare' }] }), io);
    expect(out.added).toEqual(['item:Ember Wand']);
    expect(out.replaced).toEqual([]);
    expect(out.changed).toEqual(['item:Ember Wand']);
    // The old one is still there.
    const names = (JSON.parse(disk.text[SOURCE.file]) as { item: { name: string }[] }).item.map((i) => i.name);
    expect(names).toEqual(['Ember Rod', 'Cinder Staff', 'Ember Wand']);
  });

  it('hands back the merge warnings', async () => {
    const { io } = fakeIo();
    const out = await applyChange(SOURCE.file, fence({ item: [{ name: 'Ember Rod', source: 'OtherBook' }] }), io);
    expect(out.warnings.join(' ')).toMatch(/OtherBook/);
  });

  it('a change sends the run back to the Foundry stage', async () => {
    const { disk, io } = fakeIo();
    // The planner asks about the changed record: one request waits on a reply.
    let brewAtPlan = '';
    intakeRun.planIntakeRun.mockImplementationOnce(async (file: string) => {
      brewAtPlan = disk.text[file];
      disk.calls = [{ id: 'foundry-1', kind: 'foundry', label: 'Items', families: [], records: [{ id: 'r1', key: {}, hash: 'x', reasons: [], gaps: [] }] } as unknown as IntakeCallMeta];
      disk.state = {
        ...disk.state,
        records: { r1: { key: {}, hash: 'x', status: 'sent', call: 'foundry-1', at: 'now' } },
      } as unknown as IntakeState;
      return { calls: 1, written: 1, reused: 0, gated: 1, fixes: 0, retired: 0, callTokens: 32000 };
    });
    await applyChange(SOURCE.file, fence({ item: [{ name: 'Ember Rod', source: 'TestBook', rarity: 'legendary' }] }), io);

    const build = disk.state.build!;
    expect(build.stage).toBe('foundry');
    expect(build.landedAt).toBe('2026-12-16T10:00:00.000Z');
    expect(build.appliedAt).toBeUndefined();
    expect(build.savedAt).toBeUndefined();
    // The planner read the brew with the change in it, and its request is waiting.
    expect(brewAtPlan).toContain('legendary');
    expect(disk.calls.map((c) => c.id)).toEqual(['foundry-1']);
  });

  it('a rename in the reply replaces the old record, and removing one needs no reply at all', async () => {
    const { disk, io } = fakeIo();
    const names = () => (JSON.parse(disk.text[SOURCE.file]) as { item: { name: string }[] }).item.map((i) => i.name);
    const out = await applyChange(SOURCE.file, fence({ item: [{ name: 'Ember Wand', source: 'TestBook', rarity: 'rare' }], _renamed: { item: { 'Ember Rod': 'Ember Wand' } } }), io);
    expect(names()).toEqual(['Cinder Staff', 'Ember Wand']);
    expect(out.removed).toEqual([{ prop: 'item', name: 'Ember Rod', to: 'Ember Wand' }]);

    const gone = await applyRemoval(SOURCE.file, [{ prop: 'item', index: 0, name: 'Cinder Staff' }], io);
    expect(names()).toEqual(['Ember Wand']);
    expect(disk.backups[gone.backup]).toContain('Cinder Staff');
    await expect(applyRemoval(SOURCE.file, [{ prop: 'item', index: 0, name: 'Cinder Staff' }], io)).rejects.toThrow(/was not removed/);
  });

  it("passes each record's change note on to the Foundry pass's plan", async () => {
    const { io } = fakeIo();
    const notes = [{ prop: 'item', name: 'Ember Rod', note: 'Takes an action to activate.' }];
    await applyChange(SOURCE.file, fence({ item: [{ name: 'Ember Rod', source: 'TestBook', rarity: 'legendary' }] }), io, notes);
    expect(intakeRun.planIntakeRun).toHaveBeenLastCalledWith(SOURCE.file, expect.objectContaining({ notes }));
  });

  it('re-applies and re-saves the Foundry version when no request waits', async () => {
    const { disk, io, saveSnapshot } = fakeIo();
    saveSnapshot.mockClear();
    await applyChange(SOURCE.file, fence({ item: [{ name: 'Ember Rod', source: 'TestBook', rarity: 'legendary' }] }), io);
    // Nothing waits on a model, so the run goes through its save step again.
    expect(saveSnapshot).toHaveBeenCalledTimes(1);
    expect(saveSnapshot).toHaveBeenCalledWith(SOURCE.file);
    expect(disk.state.build?.stage).toBe('done');
    expect(disk.state.build?.appliedAt).toBeTruthy();
    expect(disk.state.build?.appliedAt).not.toBe('2026-12-16T10:05:00.000Z');
    // And advancing again does not save a third time.
    await advanceBuild(SOURCE.file, io);
    expect(saveSnapshot).toHaveBeenCalledTimes(1);
  });

  it('a passage change splices its section and saves the Foundry version again', async () => {
    const { disk, io, saveSnapshot } = fakeIo();
    const book = { id: 'TestBook', source: 'TestBook', data: [{ type: 'section', name: 'Spells', entries: ['cure wounds, bless'] }] };
    disk.text[SOURCE.file] = `${JSON.stringify({ ...JSON.parse(BREW), bookData: [book] }, null, '\t')}\n`;
    const before = disk.text[SOURCE.file];
    saveSnapshot.mockClear();
    const out = await applyPassageChange(
      SOURCE.file,
      fence({ type: 'section', name: 'Spells', entries: [{ type: 'list', items: ['cure wounds', 'bless'] }] }),
      ['bookData', 0, 'data', 0],
      io,
    );
    expect(out.changed).toEqual(['bookData:Spells']);
    const brew = JSON.parse(disk.text[SOURCE.file]) as { bookData: { data: { entries: unknown[] }[] }[] };
    expect(brew.bookData[0].data[0].entries).toEqual([{ type: 'list', items: ['cure wounds', 'bless'] }]);
    expect(disk.backups[out.backup]).toBe(before);
    expect(disk.log).toEqual(['backup', 'save']);
    // The book's journal is written from the file, so the Foundry version is saved again.
    expect(saveSnapshot).toHaveBeenCalledTimes(1);
    expect(disk.state.build?.stage).toBe('done');
  });

  it('a planning failure after the file is written says so, with the backup, and leaves the run where it was', async () => {
    const { disk, io } = fakeIo();
    intakeRun.planIntakeRun.mockRejectedValueOnce(new Error('site data unreadable'));
    const err = await applyChange(SOURCE.file, fence({ item: [{ name: 'Ember Rod', source: 'TestBook', rarity: 'legendary' }] }), io).catch(
      (e: Error) => e,
    );
    expect(err).toBeInstanceOf(Error);
    const text = (err as Error).message;
    expect(text).toContain('site data unreadable');
    expect(text).toContain('intake/Tester; Test Book.json/backups/change-0.json');
    expect(text).toMatch(/file was changed/);
    expect(text).toMatch(/Apply the same reply again/);
    expect(disk.text[SOURCE.file]).toContain('legendary');
    // Nothing was asked, so the run doesn't claim a Foundry stage it can't finish properly.
    expect(disk.state.build?.stage).toBe('done');
    // What was done is still on the error, for the page to show.
    expect((err as { outcome?: { replaced: string[] } }).outcome?.replaced).toEqual(['item:Ember Rod']);
  });

  it('after a failed planning, a check does not save the Foundry version without asking again; applying again does', async () => {
    const { disk, io, saveSnapshot } = fakeIo();
    saveSnapshot.mockClear();
    const reply = fence({ item: [{ name: 'Ember Rod', source: 'TestBook', rarity: 'legendary' }] });
    intakeRun.planIntakeRun.mockRejectedValueOnce(new Error('site data unreadable'));
    await expect(applyChange(SOURCE.file, reply, io)).rejects.toThrow(/could not restart/);
    await checkBuild(SOURCE.file, {}, io);
    expect(saveSnapshot).not.toHaveBeenCalled();

    // Applied again: the planner asks about the changed record, and the run waits for it.
    intakeRun.planIntakeRun.mockImplementationOnce(async () => {
      disk.calls = [{ id: 'foundry-1', kind: 'item', label: 'Items', families: [], records: [{ id: 'r1', key: {}, hash: 'x', reasons: [], gaps: [] }] } as unknown as IntakeCallMeta];
      disk.state = { ...disk.state, records: { r1: { key: {}, hash: 'x', status: 'sent', call: 'foundry-1', at: 'now' } } } as unknown as IntakeState;
      return { calls: 1, written: 1, reused: 0, gated: 1, fixes: 0, retired: 0, callTokens: 32000 };
    });
    await applyChange(SOURCE.file, reply, io);
    expect(disk.state.build?.stage).toBe('foundry');
    expect(disk.state.build?.savedAt).toBeUndefined();
    expect(saveSnapshot).not.toHaveBeenCalled();
  });

  it('requests planned before the stage could be saved still send the run back to the Foundry stage', async () => {
    const { disk, io, saveSnapshot } = fakeIo();
    saveSnapshot.mockClear();
    intakeRun.planIntakeRun.mockImplementationOnce(async () => {
      disk.calls = [{ id: 'foundry-1', kind: 'item', label: 'Items', families: [], records: [{ id: 'r1', key: {}, hash: 'x', reasons: [], gaps: [] }] } as unknown as IntakeCallMeta];
      disk.state = { ...disk.state, records: { r1: { key: {}, hash: 'x', status: 'sent', call: 'foundry-1', at: 'now' } } } as unknown as IntakeState;
      return { calls: 1, written: 1, reused: 0, gated: 1, fixes: 0, retired: 0, callTokens: 32000 };
    });
    // The write of the stage fails once, after the plan.
    const savePlan = io.savePlan;
    let failed = false;
    io.savePlan = async (f, calls, state) => {
      if (!failed && state.build?.stage === 'foundry') {
        failed = true;
        throw new Error('disk full');
      }
      return savePlan(f, calls, state);
    };
    await expect(applyChange(SOURCE.file, fence({ item: [{ name: 'Ember Rod', source: 'TestBook', rarity: 'legendary' }] }), io)).rejects.toThrow(
      /Check replies will pick the run up/,
    );
    expect(disk.state.build?.stage).toBe('done');
    await checkBuild(SOURCE.file, {}, io);
    expect(disk.state.build?.stage).toBe('foundry');
    expect(saveSnapshot).not.toHaveBeenCalled();
  });

  it('a reply that changes nothing, or is not JSON, throws and writes nothing', async () => {
    const { disk, io } = fakeIo();
    // "table" is not a list in this brew, so the merge skips the reply's entry.
    disk.text[SOURCE.file] = BREW.replace('"item"', '"table": "oops",\n\t"item"');
    const before = disk.text[SOURCE.file];
    const stateBefore = structuredClone(disk.state);
    await expect(applyChange(SOURCE.file, '{"item": [', io)).rejects.toThrow(/isn't valid JSON/);
    // Words alone, or beside an empty block, are the agent's reason for changing nothing.
    await expect(applyChange(SOURCE.file, 'sorry, I cannot', io)).rejects.toMatchObject({ name: 'NothingChangedError', said: 'sorry, I cannot' });
    await expect(applyChange(SOURCE.file, 'It already has no CR.\n\n```json\n{}\n```', io)).rejects.toMatchObject({ name: 'NothingChangedError', said: 'It already has no CR.' });
    // A record in the wrong shape is a mistake, not a decision.
    await expect(applyChange(SOURCE.file, fence({ item: { name: 'Ember Rod' } }), io)).rejects.toThrow(/No entries found/);
    await expect(applyChange(SOURCE.file, fence({ table: [{ name: 'Loot', source: 'TestBook' }] }), io)).rejects.toThrow(
      /changes no records/,
    );
    expect(disk.log).toEqual([]);
    expect(disk.text[SOURCE.file]).toBe(before);
    expect(disk.state).toEqual(stateBefore);
  });
});
