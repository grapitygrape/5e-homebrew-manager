/**
 * lib/intake-agent.ts — the agent's steps on a Build New Source run, through
 * fake files: `build` starts one, `status` shows its stage and the requests
 * waiting, `check` carries it on. The fakes answer by what a request says
 * (its headings) and by call id, never by the order calls were written.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { emptyIntakeState, emptyOverlay, type IntakeCallMeta, type IntakeResultFile } from '#lib/engine/intake/index.ts';
import type { BuildSource } from '#lib/engine/build/index.ts';
import type { Obj } from '#lib/util.ts';

const held = vi.hoisted(() => ({ checkIntake: null as null | ((file: string, opts: unknown) => Promise<unknown>) }));
const intakeRun = vi.hoisted(() => ({
  planIntakeRun: vi.fn(async (_file: string, _opts?: unknown) => ({ calls: 0 })),
  checkIntakeReplies: vi.fn(async (file: string, opts: unknown) => held.checkIntake!(file, opts)),
  // As intake-run.ts does it: plan again only when a first answer failed.
  askFailedAgain: vi.fn(async (file: string, opts: { io: { state: (f: string) => Promise<{ records: Record<string, { status: string; problems?: string }> }> } }) =>
    Object.values((await opts.io.state(file)).records).some((r) => r.status === 'invalid' && r.problems)
      ? (await intakeRun.planIntakeRun(file, opts)).calls
      : 0,
  ),
  applyIntakeStaged: vi.fn(async () => ({ accepted: 0, rejected: 0, redo: 0, skipped: [], backup: null })),
  acceptReady: vi.fn(async () => 0),
  secondReadRun: vi.fn(async () => ({ read: 0, again: 0, wrong: 0, errors: [] as string[] })),
  previewApplyToFile: vi.fn(async () => ({ plan: { changed: false, marked: 0 }, expected: '', schema: false })),
  applyToFile: vi.fn(async () => ({ written: 0, marked: 0, backup: null, path: null })),
}));
vi.mock('../intake-run.ts', () => ({ ...intakeRun, apiIntakeIo: {} }));
vi.mock('#lib/api/index.ts', () => ({
  createHomebrewFile: vi.fn(),
  listHomebrewFiles: vi.fn(),
  undoIntakeApply: vi.fn(),
  getGuide: vi.fn(),
  getPreviewSiteFiles: vi.fn(),
  getBuildSource: vi.fn(),
  saveBuildSource: vi.fn(),
  saveBuildResult: vi.fn(),
  getBuildResults: vi.fn(),
}));
vi.mock('#lib/api/transport.ts', () => ({ backendCall: vi.fn(), listenEvent: vi.fn() }));

const { runIntakeAgentOp } = await import('../intake-agent.ts');
type BuildIo = import('../build-run.ts').BuildIo;
type BuildResult = import('../build-run.ts').BuildResult;
type BuildSourceFiles = import('../build-run.ts').BuildSourceFiles;
type AgentStatus = import('#lib/engine/intake/index.ts').AgentStatus;

const SOURCE: BuildSource = {
  json: 'TestBook',
  abbreviation: 'TB',
  full: 'Test Book',
  author: 'Tester',
  rules: '2014',
  file: 'Tester; Test Book.json',
};
const DIR = 'C:\\Data\\content\\intake\\Tester; Test Book.json';

const ITEMS = ['# Ember Rods', '', 'Rods of the deep.', '', '## Ember Rod', '', 'A rod.', '', '## Cinder Staff', '', 'A staff.'].join('\n');
const ONE = 'Rod of Embers. A wand that glows when struck.';

/** The app data folder and the homebrew folder, in memory. */
function fakeIo() {
  const disk = {
    state: emptyIntakeState(),
    calls: [] as IntakeCallMeta[],
    prompts: {} as Record<string, string>,
    replies: {} as Record<string, string>,
    results: {} as Record<string, IntakeResultFile>,
    source: undefined as BuildSourceFiles | undefined,
    buildResults: {} as Record<string, BuildResult>,
    created: {} as Record<string, string>,
  };
  const io: BuildIo = {
    read: async () => ({}),
    files: async () => ({
      state: structuredClone(disk.state),
      problems: [],
      calls: structuredClone(disk.calls),
      results: structuredClone(disk.results),
      replied: Object.keys(disk.replies),
      overlay: emptyOverlay(),
      canUndo: false,
      dir: DIR,
    }),
    state: async () => structuredClone(disk.state),
    replies: async (_f, ids) => Object.fromEntries(ids.map((id) => [id, disk.replies[id] ?? null])),
    savePlan: async (_f, calls, state) => {
      for (const c of calls) {
        disk.prompts[c.meta.id] = c.prompt;
        disk.calls = [...disk.calls.filter((x) => x.id !== c.meta.id), c.meta];
      }
      disk.state = structuredClone(state);
    },
    saveCheck: async () => undefined,
    apply: async () => ({ backup: 'b' }),
    validator: async () => () => [],
    list: async () => Object.keys(disk.created),
    saveSource: async (_f, s) => {
      disk.source = structuredClone(s);
    },
    loadSource: async () => structuredClone(disk.source!),
    saveBuildResult: async (_f, call, r) => {
      disk.buildResults[call] = structuredClone(r);
    },
    buildResults: async () => structuredClone(disk.buildResults),
    create: async (file, text) => {
      disk.created[file] = text;
    },
    readText: async (file) => disk.created[file],
    guide: async (name) => `GUIDE ${name}`,
    refs: async () => ({ creatures: [], spells: [], items: [], conditions: [] }),
  };
  return { disk, io };
}
type Disk = ReturnType<typeof fakeIo>['disk'];

const fence = (v: unknown): string => `\`\`\`json\n${JSON.stringify(v)}\n\`\`\`\n`;

/** Answer every unanswered build request from what it says. */
function answerBuild(disk: Disk, typeOf: (heading: string) => string): void {
  for (const call of disk.calls) {
    if (call.id in disk.replies) continue;
    const prompt = disk.prompts[call.id];
    if (call.kind === 'build-sort') {
      const rows = [...prompt.matchAll(/^(s\d{3}) \| level \d+(?:, page \d+)? \| (.+?)(?: \[a (?:statblock|spell) was found in it\])?$/gm)];
      disk.replies[call.id] = fence({ sections: Object.fromEntries(rows.map((m) => [m[1], typeOf(m[2])])) });
    } else if (call.kind === 'build-convert') {
      disk.replies[call.id] = fence({ item: [{ name: 'Ember Rod', rarity: 'rare' }] });
    }
  }
}

const args = (extra: Obj = {}): Obj => ({ markdown: ITEMS, source: SOURCE, ...extra });

beforeEach(() => {
  intakeRun.planIntakeRun.mockClear();
  intakeRun.checkIntakeReplies.mockClear();
  held.checkIntake = async () => ({ checked: 0, change: 0, keep: 0, invalid: 0, schema: false });
});

describe('the agent route, on a build', () => {
  it('status shows the stage and build requests waiting', async () => {
    const { disk, io } = fakeIo();
    const started = (await runIntakeAgentOp('build', args(), io)) as { file: string; stage: string } & AgentStatus;
    expect(started).toMatchObject({ file: SOURCE.file, stage: 'sort' });

    const status = (await runIntakeAgentOp('status', { file: SOURCE.file }, io)) as AgentStatus;
    const [sort] = disk.calls;
    expect(status.stage).toBe('sort');
    expect(status.waiting).toEqual([
      {
        call: sort.id,
        label: 'Sort sections',
        records: ['Ember Rods', 'Ember Rod', 'Cinder Staff'],
        prompt: `${DIR}\\calls\\${sort.id}.md`,
        reply: `${DIR}\\replies\\${sort.id}.json`,
      },
    ]);

    // A reply that is written but not checked moves from waiting to unchecked.
    answerBuild(disk, (h) => (h === 'Ember Rods' ? 'book' : 'item'));
    const after = (await runIntakeAgentOp('status', { file: SOURCE.file }, io)) as AgentStatus;
    expect(after.waiting).toEqual([]);
    expect(after.unchecked).toEqual([sort.id]);
  });

  it('status lists the sections the build dropped, and nothing when none', async () => {
    const { disk, io } = fakeIo();
    await runIntakeAgentOp('build', args(), io);
    const clean = (await runIntakeAgentOp('status', { file: SOURCE.file }, io)) as AgentStatus;
    expect(clean).not.toHaveProperty('buildFailed');

    const dropped = { section: 's002', name: 'Cinder Staff', reason: 'no rarity' };
    disk.state.build = { ...disk.state.build!, failed: [dropped, { section: 's001', reason: 'not an item' }] };
    const out = (await runIntakeAgentOp('status', { file: SOURCE.file }, io)) as AgentStatus;
    expect(out.buildFailed).toEqual([dropped, { section: 's001', reason: 'not an item' }]);
  });

  it('check moves a finished sort on to convert', async () => {
    const { disk, io } = fakeIo();
    await runIntakeAgentOp('build', args(), io);
    answerBuild(disk, (h) => (h === 'Ember Rods' ? 'book' : 'item'));

    const out = (await runIntakeAgentOp('check', { file: SOURCE.file }, io)) as AgentStatus & { outcome: { checked: number } };
    expect(out.stage).toBe('convert');
    expect(out.outcome).toMatchObject({ checked: 1, stage: 'convert' });
    // The convert requests are waiting now, named by their sections' headings
    // (the chapter's own text is the converter's: no request for it).
    const byHeadings = out.waiting.map((w) => w.records.join('+')).sort();
    expect(byHeadings).toEqual(['Ember Rod+Cinder Staff']);
    expect(out.unchecked).toEqual([]);
  });

  it('check during foundry also checks intake replies', async () => {
    const { disk, io } = fakeIo();
    // The Foundry pass asks one thing of the model, as a real plan would.
    intakeRun.planIntakeRun.mockImplementationOnce(async () => {
      const meta: IntakeCallMeta = {
        id: 'item-1',
        kind: 'item',
        label: 'item batch: Ember Rod',
        families: ['item|ember rod|testbook'],
        records: [{ id: 'item|ember rod|testbook', key: { prop: 'item', name: 'Ember Rod', source: 'TestBook' }, hash: 'h', reasons: [], gaps: [] }],
        tokens: 10,
        dnd5e: '',
        template: 't',
        createdAt: 't0',
      };
      disk.calls.push(meta);
      disk.state.calls['item-1'] = { id: 'item-1', records: [meta.records[0].id], sentAt: 't0' };
      disk.state.records[meta.records[0].id] = { key: meta.records[0].key, hash: 'h', status: 'sent', call: 'item-1', at: 't0' };
      return { calls: 1 };
    });
    // The intake's check: reads what replied, keeps nothing to change.
    held.checkIntake = async (file) => {
      expect(file).toBe(SOURCE.file);
      for (const id of Object.keys(disk.replies).filter((r) => r.startsWith('item-'))) {
        disk.state.calls[id] = { ...disk.state.calls[id], repliedAt: 't1' };
        disk.results[id] = { call: id, checkedAt: 't1', errors: [], records: [] };
      }
      return { checked: 1, change: 0, keep: 1, invalid: 0, schema: false };
    };

    await runIntakeAgentOp('build', args({ markdown: ONE }), io);
    answerBuild(disk, () => 'book');
    const atFoundry = (await runIntakeAgentOp('check', { file: SOURCE.file }, io)) as AgentStatus;
    expect(atFoundry.stage).toBe('foundry');
    expect(atFoundry.waiting.map((w) => w.call)).toEqual(['item-1']);

    disk.replies['item-1'] = fence({ records: [] });
    const done = (await runIntakeAgentOp('check', { file: SOURCE.file }, io)) as AgentStatus & { outcome: { intake?: { checked: number } } };
    // Without the intake's check the run would sit at foundry, with a reply nobody read.
    expect(done.stage).toBe('save');
    expect(done.outcome.intake).toMatchObject({ checked: 1 });
    expect(done.unchecked).toEqual([]);
  });

  it('check on a file with no build is the intake check, as before', async () => {
    const { disk, io } = fakeIo();
    disk.state = emptyIntakeState();
    const outcome = { checked: 2, change: 1, keep: 1, invalid: 0, schema: true };
    held.checkIntake = async () => outcome;

    const out = (await runIntakeAgentOp('check', { file: 'Plain.json', call: 'item-9', again: true }, io)) as Record<string, unknown>;
    expect(intakeRun.checkIntakeReplies).toHaveBeenCalledTimes(1);
    expect(intakeRun.checkIntakeReplies).toHaveBeenCalledWith('Plain.json', { io, call: 'item-9', again: true });
    expect(out.outcome).toEqual({ ...outcome, asked: 0 });
    expect(out).not.toHaveProperty('stage');
    expect(Object.keys(out).sort()).toEqual(['counts', 'failed', 'file', 'dir', 'outcome', 'problems', 'report', 'review', 'toFile', 'unchecked', 'waiting'].sort());
  });

  it('plan asks about every record, and only about the gaps when told to', async () => {
    const { io } = fakeIo();
    const planned = async (args: object) => {
      intakeRun.planIntakeRun.mockClear();
      await runIntakeAgentOp('plan', { file: 'Test.json', ...args }, io);
      return (intakeRun.planIntakeRun.mock.calls[0][1] as { gapsOnly?: boolean }).gapsOnly;
    };
    expect(await planned({})).toBe(false);
    expect(await planned({ gapsOnly: true })).toBe(true);
  });

  it('build takes its file from the source, and refuses a different one', async () => {
    const { disk, io } = fakeIo();
    await expect(runIntakeAgentOp('build', args({ file: 'Other.json' }), io)).rejects.toThrow(/source\.file/);
    expect(disk.source).toBeUndefined();
    // The same name is accepted, and a missing source is said plainly.
    await expect(runIntakeAgentOp('build', args({ file: SOURCE.file }), io)).resolves.toMatchObject({ file: SOURCE.file });
    await expect(runIntakeAgentOp('build', { markdown: ITEMS }, io)).rejects.toThrow(/source/);
  });

  it('the unknown-op message lists build', async () => {
    const { io } = fakeIo();
    await expect(runIntakeAgentOp('nope', { file: 'x.json' }, io)).rejects.toThrow(/build/);
  });

  /** A run taken to done, with one Foundry request (item-1) answered and checked on the way. */
  async function finished(): Promise<{ disk: Disk; io: BuildIo; saveSnapshot: ReturnType<typeof vi.fn> }> {
    const { disk, io } = fakeIo();
    const saveSnapshot = vi.fn(async () => undefined);
    io.saveSnapshot = saveSnapshot;
    intakeRun.planIntakeRun.mockImplementationOnce(async () => {
      ask(disk, 'item-1');
      return { calls: 1 };
    });
    held.checkIntake = async (_file, opts) => checkByContent(disk, opts as { call?: string; again?: boolean });
    await runIntakeAgentOp('build', args({ markdown: ONE }), io);
    answerBuild(disk, () => 'book');
    await runIntakeAgentOp('check', { file: SOURCE.file }, io);
    disk.replies['item-1'] = fence({ records: [] });
    const done = (await runIntakeAgentOp('check', { file: SOURCE.file }, io)) as AgentStatus;
    expect(done.stage).toBe('done');
    return { disk, io, saveSnapshot };
  }

  it('a Foundry reply that fails is asked again once; a second failure is listed and does not hold the run', async () => {
    const { disk, io, saveSnapshot } = await finished();
    const rec = 'item|ember rod|testbook';
    ask(disk, 'item-2');
    disk.replies['item-2'] = 'BAD: no activation type';
    // The planner sends the failed record again, its problems kept until the reply.
    intakeRun.planIntakeRun.mockImplementationOnce(async () => {
      const was = disk.state.records[rec];
      ask(disk, 'item-3');
      disk.state.records[rec] = { ...disk.state.records[rec], problems: was.problems, retried: was.retried };
      return { calls: 1 };
    });
    const first = (await runIntakeAgentOp('check', { file: SOURCE.file }, io)) as AgentStatus;
    expect(disk.state.records[rec].problems).toBe('no activation type');
    expect(first.stage).toBe('foundry');
    expect(first.waiting.map((w) => w.call)).toEqual(['item-3']);

    disk.replies['item-3'] = 'BAD: still no activation type';
    const out = (await runIntakeAgentOp('check', { file: SOURCE.file }, io)) as AgentStatus;
    expect(out.failed).toEqual([{ id: rec, name: 'Ember Rod', call: 'item-3', reason: 'still no activation type' }]);
    expect(out.stage).toBe('done');
    expect(out.waiting).toEqual([]);
    expect(saveSnapshot).toHaveBeenCalledTimes(2);
  });

  it('check --call after the run is done checks that call again and saves again', async () => {
    const { io, saveSnapshot } = await finished();
    intakeRun.checkIntakeReplies.mockClear();
    const out = (await runIntakeAgentOp('check', { file: SOURCE.file, call: 'item-1' }, io)) as AgentStatus & { outcome: { intake?: { checked: number } } };
    expect(intakeRun.checkIntakeReplies).toHaveBeenCalledWith(SOURCE.file, expect.objectContaining({ call: 'item-1' }));
    expect(out.outcome.intake).toMatchObject({ checked: 1 });
    expect(out.stage).toBe('done');
    expect(saveSnapshot).toHaveBeenCalledTimes(2);
  });
});

/** A Foundry request about Ember Rod, waiting on a reply. */
function ask(disk: Disk, id: string): void {
  const rec = 'item|ember rod|testbook';
  const key = { prop: 'item', name: 'Ember Rod', source: 'TestBook' };
  disk.calls.push({
    id,
    kind: 'item',
    label: 'item batch: Ember Rod',
    families: [rec],
    records: [{ id: rec, key, hash: 'h', reasons: [], gaps: [] }],
    tokens: 10,
    dnd5e: '',
    template: 't',
    createdAt: 't0',
  });
  disk.state.calls[id] = { id, records: [rec], sentAt: 't0' };
  disk.state.records[rec] = { key, hash: 'h', status: 'sent', call: id, at: 't0' };
}

/** The intake's check, by what each reply says: "BAD: <reason>" fails its records. */
function checkByContent(disk: Disk, opts: { call?: string; again?: boolean }) {
  let checked = 0;
  let invalid = 0;
  for (const c of disk.calls) {
    if (c.kind.startsWith('build-') || !(c.id in disk.replies)) continue;
    if (opts.call ? c.id !== opts.call : !opts.again && disk.state.calls[c.id]?.repliedAt) continue;
    const bad = /BAD: (.*)/.exec(disk.replies[c.id])?.[1];
    disk.state.calls[c.id] = { ...disk.state.calls[c.id], repliedAt: 't1' };
    disk.results[c.id] = { call: c.id, checkedAt: 't1', errors: [], records: [] };
    for (const r of c.records) {
      const { problems: _p, ...was } = disk.state.records[r.id];
      // As markReplied: a first failure carries what failed, to be asked again once.
      const retry = bad && !was.retried ? { problems: bad, retried: true as const } : {};
      disk.state.records[r.id] = { ...was, status: bad ? 'invalid' : 'kept', ...(bad ? { reason: bad } : {}), ...retry };
    }
    checked++;
    if (bad) invalid++;
  }
  return { checked, change: 0, keep: checked - invalid, invalid, schema: false };
}
