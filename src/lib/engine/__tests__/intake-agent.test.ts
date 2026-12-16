/** Tests for engine/intake/agent.ts — the intake agent route's status and
 * the decisions its accept, reject and redo stage; on made-up records. */
import { describe, it, expect } from 'vitest';
import {
  agentStatus,
  buildReview,
  emptyIntakeState,
  emptyOverlay,
  fixStep,
  type IntakeFiles,
} from '../intake/index.ts';

const brew = {
  table: [
    { name: 'Odd Smells', source: 'TestBrew', colLabels: ['Roll (d4)', 'Smell'], rows: [['1-4', 'x']] },
    { name: 'Odd Sounds', source: 'TestBrew', colLabels: ['d6 Roll', 'Sound'], rows: [['1-6', 'y']] },
  ],
};

function filesOf(): IntakeFiles {
  const steps = fixStep(brew, emptyIntakeState(), { now: 't0' });
  const last = steps.at(-1)!;
  const results = Object.fromEntries(steps.map((s) => [s.meta.id, s.result]));
  // One proposal held, as one that removes the creator's Foundry data would be.
  const [first] = Object.values(results);
  first.records[1] = { ...first.records[1], flags: ['removes-side-data'] };
  const waiting = { ...steps[0].meta, id: 'item-abc', kind: 'item', label: 'item batch: Lantern', families: ['item|lantern|testbrew'] };
  const state = {
    ...last.state,
    calls: { ...last.state.calls, 'item-abc': { id: 'item-abc', records: ['item|lantern|testbrew'], sentAt: 't0' } },
    records: {
      ...last.state.records,
      'item|lantern|testbrew': { key: { prop: 'item', name: 'Lantern', source: 'TestBrew' }, hash: 'h', status: 'sent' as const, call: 'item-abc', at: 't0' },
      'item|rope|testbrew': { key: { prop: 'item', name: 'Rope', source: 'TestBrew' }, hash: 'h', status: 'invalid' as const, call: 'item-x', at: 't0', reason: 'quote not in the text' },
    },
  };
  return {
    state,
    problems: [],
    calls: [...steps.map((s) => s.meta), { ...waiting, records: [{ id: 'item|lantern|testbrew', key: { prop: 'item', name: 'Lantern', source: 'TestBrew' }, hash: 'h', reasons: [], gaps: [] }] }],
    results,
    replied: steps.map((s) => s.meta.id),
    overlay: emptyOverlay(),
    canUndo: false,
    dir: 'C:\\Data\\content\\intake\\Test Brew',
  };
}

describe('agentStatus', () => {
  it('lists the calls to answer with their paths, failures, and proposals by family', () => {
    const s = agentStatus('Test Brew.json', filesOf());
    expect(s.waiting).toEqual([
      {
        call: 'item-abc',
        label: 'item batch: Lantern',
        records: ['Lantern'],
        prompt: 'C:\\Data\\content\\intake\\Test Brew\\calls\\item-abc.md',
        reply: 'C:\\Data\\content\\intake\\Test Brew\\replies\\item-abc.json',
      },
    ]);
    expect(s.failed).toEqual([{ id: 'item|rope|testbrew', name: 'Rope', call: 'item-x', reason: 'quote not in the text' }]);
    expect(s.review.map((f) => [f.label, f.ids.length, f.held.length])).toEqual([['Table roll headers', 2, 1]]);
    expect(s.report).toBe('C:\\Data\\content\\intake\\Test Brew\\report.md');
  });
});

describe('stagedFor', () => {
  it('accepts a family except held proposals; names accept a held one; reject and redo take notes', async () => {
    const { stagedFor } = await import('../intake/agent.ts');
    const files = filesOf();
    const review = buildReview(files);
    const [fam] = agentStatus('x', files).review;
    const free = fam.ids.filter((id) => !fam.held.includes(id));
    expect(Object.keys(stagedFor(review, 'accept', { family: 'roll headers' }))).toEqual(free);
    expect(Object.keys(stagedFor(review, 'accept', { all: true }))).toEqual(free);
    expect(stagedFor(review, 'accept', { records: fam.held })).toEqual({ [fam.held[0]]: { decision: 'accept' } });
    expect(stagedFor(review, 'reject', { records: free, note: 'no' })).toEqual({ [free[0]]: { decision: 'reject', note: 'no' } });
    expect(stagedFor(review, 'redo', { records: free })).toEqual({ [free[0]]: { decision: 'redo', note: 'Try again.' } });
    // Nothing named: nothing staged.
    expect(stagedFor(review, 'accept', {})).toEqual({});
  });
});
