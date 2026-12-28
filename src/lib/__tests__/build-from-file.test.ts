/**
 * lib/build-run/from-file.ts — a run that starts with a homebrew file there
 * already, through fake files: it begins at the Foundry stage, keeps the
 * answers the file has, never writes the file by itself, and can be taken off
 * the list without losing those answers. The intake pass is faked; what it
 * does with a record is tested with it (intake-run.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { emptyIntakeState, emptyOverlay, type IntakeState } from '#lib/engine/intake/index.ts';
import type { BuildSourceFiles } from '../build-run.ts';

const intakeRun = vi.hoisted(() => ({
  checkIntakeReplies: vi.fn(async () => ({ checked: 0, change: 0, keep: 0, invalid: 0, schema: false })),
  planIntakeRun: vi.fn(async (_file: string, _opts?: unknown) => ({ calls: 0, written: 0, reused: 0, gated: 0, fixes: 0, retired: 0, callTokens: 32000 })),
  askFailedAgain: vi.fn(async () => 0),
  acceptReady: vi.fn(async () => 0),
  secondReadRun: vi.fn(async (_file: string, _steps: unknown, _opts: { accepted?: ReadonlySet<string> }) => ({ read: 0, again: 0, wrong: 0, errors: [] as string[] })),
  previewApplyToFile: vi.fn(async () => ({ plan: { changed: true, marked: 1 }, expected: '', schema: false })),
  applyToFile: vi.fn(async () => ({ written: 1, marked: 0, backup: null, path: null })),
}));
vi.mock('../intake-run.ts', () => ({ ...intakeRun, apiIntakeIo: {} }));
vi.mock('#lib/api/index.ts', () => ({}));

const { startFromFile, discardRun, checkBuild, applyChange } = await import('../build-run.ts');
type BuildIo = import('../build-run.ts').BuildIo;

const FILE = 'Tester; Lantern Deep.json';
const BREW = {
  _meta: {
    edition: 'one',
    sources: [{ json: 'LanternDeep', abbreviation: 'LD', full: 'Lantern Deep', authors: ['Tester', 'A. Friend'] }],
  },
  item: [{ name: 'Lantern Rod', source: 'LanternDeep', rarity: 'rare', entries: ['It glows.'] }],
};
const ROD = 'item|lantern rod|lanterndeep';

function fake(over: Partial<BuildIo> = {}) {
  const key = { prop: 'item', name: 'Lantern Rod', source: 'LanternDeep' };
  const disk = {
    state: { ...emptyIntakeState(), records: { [ROD]: { key, hash: 'h', status: 'accepted', at: 't0' } } } as IntakeState,
    text: JSON.stringify(BREW),
    backups: [] as string[],
    setAside: 0,
  };
  const io = {
    list: async () => [FILE],
    read: async () => JSON.parse(disk.text) as Record<string, unknown>,
    readText: async () => disk.text,
    saveText: async (_f: string, text: string) => {
      disk.text = text;
    },
    backupText: async (_f: string, text: string) => {
      disk.backups.push(text);
      return 'backup.json';
    },
    state: async () => structuredClone(disk.state),
    files: async () => ({ state: structuredClone(disk.state), problems: [], calls: [], results: {}, replied: [], overlay: emptyOverlay(), canUndo: false }),
    savePlan: async (_f: string, _calls: unknown, state: IntakeState) => {
      disk.state = structuredClone(state);
    },
    buildResults: async () => ({}),
    // A run from a file keeps no text of its own.
    loadSource: async (): Promise<BuildSourceFiles> => {
      throw new Error('input.md is missing');
    },
    setAside: async () => {
      disk.setAside++;
      return 'aside';
    },
    saveSnapshot: async () => undefined,
    ...over,
  } as unknown as BuildIo;
  return { disk, io };
}

beforeEach(() => vi.clearAllMocks());

describe('a run from a homebrew file', () => {
  it('begins at the Foundry stage, about the book the file names, with the answers it has', async () => {
    const { disk, io } = fake();
    await startFromFile(FILE, {}, io);
    expect(intakeRun.planIntakeRun).toHaveBeenCalledWith(FILE, { io });
    expect(disk.state.build).toMatchObject({
      fromFile: true,
      source: { file: FILE, json: 'LanternDeep', abbreviation: 'LD', full: 'Lantern Deep', author: 'Tester, A. Friend', rules: '2024' },
      calls: {},
    });
    expect(disk.state.records[ROD]).toMatchObject({ status: 'accepted' });
    expect(disk.setAside).toBe(0);
  });

  it('finishes without writing the file: its fixes wait for the creator', async () => {
    const { disk, io } = fake();
    const { stage } = await startFromFile(FILE, {}, io);
    expect(stage).toBe('done');
    expect(disk.state.build?.savedAt).toBeTruthy();
    expect(intakeRun.applyToFile).not.toHaveBeenCalled();
    expect(disk.text).toBe(JSON.stringify(BREW));
  });

  it('has the agent read what was accepted before against its text too', async () => {
    const askAgent = vi.fn(async () => ({ text: 'read', stopReason: 'end_turn' }));
    const { io } = fake({ askAgent });
    await startFromFile(FILE, { agent: true }, io);
    expect([...(intakeRun.secondReadRun.mock.calls[0][2].accepted ?? [])]).toEqual([ROD]);
    expect(intakeRun.acceptReady).toHaveBeenCalledWith(FILE, { io, onlyRead: true });
  });

  it('is refused while the file has a run, and leaves none behind when the requests could not be written', async () => {
    const { disk, io } = fake();
    intakeRun.planIntakeRun.mockRejectedValueOnce(new Error('the site files would not load'));
    await expect(startFromFile(FILE, {}, io)).rejects.toThrow('the site files would not load');
    expect(disk.state.build).toBeUndefined();
    expect(disk.state.records[ROD]).toBeDefined();

    await startFromFile(FILE, {}, io);
    await expect(startFromFile(FILE, {}, io)).rejects.toThrow(/already exists/);
  });

  it('takes a change to the file, with no text to measure it by', async () => {
    const { disk, io } = fake();
    await startFromFile(FILE, {}, io);
    const reply = `\`\`\`json\n${JSON.stringify({ item: [{ ...BREW.item[0], rarity: 'very rare' }] })}\n\`\`\``;
    expect((await applyChange(FILE, reply, io)).replaced).toEqual(['item:Lantern Rod']);
    expect((JSON.parse(disk.text) as typeof BREW).item[0].rarity).toBe('very rare');
    expect(disk.backups).toEqual([JSON.stringify(BREW)]);
    await checkBuild(FILE, {}, io);
    expect(disk.state.build).toMatchObject({ stage: 'done', changed: ['item:Lantern Rod'] });
    expect(disk.state.build?.coverage).toBeUndefined();
  });

  it('comes off the list without its answers; a run from a text is set aside whole', async () => {
    const { disk, io } = fake();
    await startFromFile(FILE, {}, io);
    expect(await discardRun(FILE, io)).toBeNull();
    expect(disk.state.build).toBeUndefined();
    expect(disk.state.records[ROD]).toMatchObject({ status: 'accepted' });
    expect(disk.setAside).toBe(0);

    await startFromFile(FILE, {}, io);
    delete disk.state.build!.fromFile;
    expect(await discardRun(FILE, io)).toBe('aside');
  });
});
