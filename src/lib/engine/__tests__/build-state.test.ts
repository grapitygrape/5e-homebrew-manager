/**
 * Tests for engine/build: the build section kept in the intake state, the
 * stage machine, and the intake leaving build requests alone.
 */
import { describe, it, expect, vi } from 'vitest';
import { nextStage } from '../build/stage.ts';
import type { BuildCallState, BuildState } from '../build/types.ts';
import {
  buildReview,
  emptyIntakeState,
  intakeStateText,
  parseIntakeState,
  runSummary,
  staleCalls,
  type IntakeCallMeta,
  type IntakeFiles,
} from '../intake/index.ts';

vi.mock('#lib/api/index.ts', () => ({
  applyIntakeDecisions: vi.fn(),
  getIntakeFiles: vi.fn(),
  getIntakeReplies: vi.fn(),
  getIntakeRun: vi.fn(),
  getPreviewData: vi.fn(),
  getPreviewSiteFiles: vi.fn(),
  getSchemaMap: vi.fn(),
  readHomebrewFile: vi.fn(),
  saveIntakeCheck: vi.fn(),
  saveIntakePlan: vi.fn(),
}));

const call = (
  id: string,
  kind: BuildCallState['kind'],
  status: BuildCallState['status'],
): BuildCallState => ({ id, kind, sections: ['s1'], status, attempts: 1 });

const build = (over: Partial<BuildState> = {}): BuildState => ({
  stage: 'sort',
  source: { json: 'TestBrew', abbreviation: 'TB', full: 'Test Brew', author: 'Tester', rules: '2014', file: 'Tester; Test Brew.json' },
  inputHash: 'abc123',
  pdf: { name: 'book.pdf', hash: 'def456' },
  types: { s1: 'spell' },
  calls: { 'build-sort-1': call('build-sort-1', 'build-sort', 'checked') },
  failed: [{ section: 's2', name: 'Odd Thing', reason: 'no type fits' }],
  ...over,
});

const callMeta = (id: string, kind: string, recordId: string): IntakeCallMeta => ({
  id,
  kind,
  label: kind,
  families: [],
  records: [
    {
      id: recordId,
      key: { prop: 'spell', name: 'Ember Lash', source: 'TestBrew' },
      hash: 'h',
      reasons: [],
      gaps: [],
    },
  ],
  tokens: 10,
  dnd5e: '',
  template: '',
  createdAt: '2026-12-16T00:00:00Z',
});

describe('the build section of the intake state', () => {
  it('survives a write and a read unchanged', () => {
    const b = build({ landedAt: '2026-12-16T01:00:00Z' });
    const { state, problems } = parseIntakeState(intakeStateText({ ...emptyIntakeState(), build: b }));
    expect(problems).toEqual([]);
    expect(state.build).toEqual(b);
  });

  it('reports a malformed build section and keeps the rest', () => {
    const text = JSON.stringify({ version: 1, build: { stage: 5 }, records: [], calls: [] });
    const { state, problems } = parseIntakeState(text);
    expect(state.build).toBeUndefined();
    expect(problems.join('\n')).toContain('build');
  });

  it('reads a hand-edited build section with no failed list, calls or types as empty ones', () => {
    const { source } = build();
    const text = JSON.stringify({ version: 1, build: { stage: 'done', source, inputHash: 'h' }, records: [], calls: [] });
    const { state, problems } = parseIntakeState(text);
    expect(problems).toEqual([]);
    expect(state.build).toMatchObject({ stage: 'done', calls: {}, types: {}, failed: [] });
    // And a failed entry that isn't a list.
    const odd = parseIntakeState(JSON.stringify({ version: 1, build: { ...build(), failed: 'oops' }, records: [], calls: [] }));
    expect(odd.state.build?.failed).toEqual([]);
  });

  it('drops a build section with a stage but no source', () => {
    const text = JSON.stringify({ version: 1, build: { stage: 'convert' }, records: [], calls: [] });
    const { state, problems } = parseIntakeState(text);
    expect(state.build).toBeUndefined();
    expect(problems.join('\n')).toContain('build');
  });
});

describe('the intake leaves build requests alone', () => {
  it('staleCalls keeps a build call that holds no records', () => {
    const calls = [{ id: 'build-convert-1', kind: 'build-convert', records: [] }];
    expect(staleCalls(calls, emptyIntakeState(), [])).toEqual([]);
  });

  it('buildReview does not count a build call as waiting or unchecked', () => {
    const rec = 'spell|ember lash|testbrew';
    const state = emptyIntakeState();
    state.records[rec] = {
      key: { prop: 'spell', name: 'Ember Lash', source: 'TestBrew' },
      hash: 'h',
      status: 'sent',
      call: 'build-convert-1',
      at: '2026-12-16T00:00:00Z',
    };
    const files = (replied: string[]): Pick<IntakeFiles, 'state' | 'calls' | 'results' | 'replied'> => ({
      state,
      calls: [callMeta('build-convert-1', 'build-convert', rec)],
      results: {},
      replied,
    });
    expect(buildReview(files([])).waiting).toEqual([]);
    expect(buildReview(files(['build-convert-1'])).unchecked).toEqual([]);
  });

  it('runSummary counts only the intake calls', () => {
    const state = emptyIntakeState();
    state.calls['spell-1'] = { id: 'spell-1', records: [], sentAt: 't', repliedAt: 't' };
    const calls = [
      callMeta('spell-1', 'spell', 'a'),
      callMeta('build-sort-1', 'build-sort', 'b'),
      callMeta('build-convert-1', 'build-convert', 'c'),
    ];
    const counts = runSummary({ state, calls, replied: ['spell-1', 'build-sort-1', 'build-convert-1'] });
    expect(counts).toMatchObject({ calls: 1, replied: 1, checked: 1 });
  });

  it('checkIntakeReplies does not check a replied build call', async () => {
    const { checkIntakeReplies } = await import('#lib/intake-run.ts');
    const saveCheck = vi.fn();
    const io = {
      read: async () => ({}),
      files: async (): Promise<IntakeFiles> => ({
        state: emptyIntakeState(),
        problems: [],
        calls: [callMeta('build-sort-1', 'build-sort', 'x')],
        results: {},
        replied: ['build-sort-1'],
        overlay: { version: 1, records: {} } as unknown as IntakeFiles['overlay'],
        canUndo: false,
      }),
      state: async () => emptyIntakeState(),
      replies: async (_f: string, ids: string[]) => Object.fromEntries(ids.map((id) => [id, '{}'])),
      savePlan: async () => {},
      saveCheck,
      apply: async () => ({ backup: 'b' }),
    };
    const out = await checkIntakeReplies('Test.json', { io });
    expect(out.checked).toBe(0);
    expect(saveCheck).not.toHaveBeenCalled();
  });
});

describe('nextStage', () => {
  const idle = { intakeWaiting: 0, intakeUnchecked: 0 };
  const cases: [string, BuildState, { intakeWaiting: number; intakeUnchecked: number }, string][] = [
    ['sort moves on when no sort call is sent', build(), idle, 'convert'],
    [
      'sort stays while a sort call is sent',
      build({ calls: { a: call('a', 'build-sort', 'sent') } }),
      idle,
      'sort',
    ],
    ['convert moves on when no convert call is sent', build({ stage: 'convert' }), idle, 'land'],
    [
      'convert stays while a convert call is sent',
      build({ stage: 'convert', calls: { a: call('a', 'build-convert', 'sent') } }),
      idle,
      'convert',
    ],
    [
      'convert ignores a sent sort call',
      build({ stage: 'convert', calls: { a: call('a', 'build-sort', 'sent') } }),
      idle,
      'land',
    ],
    ['land stays until it has landed', build({ stage: 'land' }), idle, 'land'],
    ['land moves on once landed', build({ stage: 'land', landedAt: 't' }), idle, 'foundry'],
    ['foundry stays while the intake is waiting', build({ stage: 'foundry' }), { intakeWaiting: 1, intakeUnchecked: 0 }, 'foundry'],
    ['foundry stays while replies are unchecked', build({ stage: 'foundry' }), { intakeWaiting: 0, intakeUnchecked: 2 }, 'foundry'],
    ['foundry moves on when the intake is quiet', build({ stage: 'foundry' }), idle, 'save'],
    ['save stays until saved', build({ stage: 'save' }), idle, 'save'],
    ['save moves on once saved', build({ stage: 'save', savedAt: 't' }), idle, 'done'],
    ['done stays done', build({ stage: 'done', savedAt: 't' }), idle, 'done'],
    ['done goes back to foundry when the intake asks again', build({ stage: 'done', savedAt: 't' }), { intakeWaiting: 1, intakeUnchecked: 0 }, 'foundry'],
    ['done goes back to foundry for a reply not checked', build({ stage: 'done', savedAt: 't' }), { intakeWaiting: 0, intakeUnchecked: 1 }, 'foundry'],
    ['save goes back to foundry when the intake asks again', build({ stage: 'save', appliedAt: 't' }), { intakeWaiting: 1, intakeUnchecked: 0 }, 'foundry'],
  ];
  it.each(cases)('%s', (_name, b, facts, expected) => {
    expect(nextStage(b, facts)).toBe(expected);
  });
});
