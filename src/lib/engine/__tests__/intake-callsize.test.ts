/** Tests for the intake's call size (2026-12-15: "8k is crazy small"):
 * plan.ts `callSizeOptions` and the planner at a custom size, the size kept
 * in a book's state, and the re-plan cleanup of unanswered calls from an
 * earlier split (steps.ts `staleCalls`); on made-up records. */
import { describe, it, expect } from 'vitest';
import {
  callSizeOptions,
  emptyIntakeState,
  intakeStateText,
  markSent,
  parseIntakeState,
  planCalls,
  planRun,
  recordKeyId,
  staleCalls,
  withoutCalls,
  type IntakeFamily,
  type IntakeRecordKey,
} from '../intake/index.ts';

const key = (name: string): IntakeRecordKey => ({ prop: 'classFeature', name, source: 'TestBrew', className: 'Tinkerer', classSource: 'TestBrew', level: 1 });
const rec = (name: string) => ({ id: recordKeyId(key(name)), key: key(name), hash: `h-${name}`, sideKey: 'foundryClassFeature', text: {} });

// A class of 12 features, 3000 tokens each: 36k tokens of records.
const names = Array.from({ length: 12 }, (_, i) => `Gadget ${i + 1}`);
const family = { id: 'class|tinkerer|testbrew', kind: 'class', label: 'Tinkerer (class)', records: names.map(rec), batchable: false, meta: {} } as unknown as IntakeFamily;
const gated = new Map([[family.id, family.records.map((r) => ({ record: r, reasons: ['no-activity' as never], gaps: [] }))]]);
const send = new Set(family.records.map((r) => r.id));
const plan = (callTokens?: number) => planCalls([family], gated, send, () => 3000, callSizeOptions(callTokens));

describe('call size', () => {
  it('defaults to 32k, and 8k keeps the old limits', () => {
    expect(callSizeOptions()).toEqual({ familyTokens: 32000, batchTokens: 16000, batchRecords: 32 });
    expect(callSizeOptions(8000)).toEqual({ familyTokens: 8000, batchTokens: 4000, batchRecords: 8 });
    expect(plan().map((c) => c.records.length)).toEqual([10, 2]); // 32k
    expect(plan(8000).length).toBe(6); // 8k: two features a call
  });

  it('splits a family by the size set', () => {
    expect(plan(32000).map((c) => c.records.length)).toEqual([10, 2]);
    expect(plan(100000).map((c) => [c.label, c.records.length])).toEqual([['Tinkerer (class)', 12]]);
  });

  it("keeps a book's size in its state file", () => {
    const state = { ...emptyIntakeState(), callTokens: 100000 };
    expect(parseIntakeState(intakeStateText(state)).state.callTokens).toBe(100000);
    expect(intakeStateText(emptyIntakeState())).not.toContain('callTokens');
  });
});

describe('re-planning at a new size', () => {
  it('sets aside unanswered calls of the old split, and keeps answered ones', () => {
    const small = plan();
    let state = emptyIntakeState();
    for (const c of small) state = markSent(state, { id: c.id, sentAt: 't0' }, c.records);
    // The first call was answered; the rest weren't.
    const replied = [small[0].id];
    const big = plan(100000).map((c) => ({ ...c, records: c.records.filter((r) => r.id !== small[0].records[0].id && r.id !== small[0].records[1].id) }));
    let next = state;
    for (const c of big) next = markSent(next, { id: c.id, sentAt: 't1' }, c.records);
    const metas = [...small, ...big];
    const stale = staleCalls(metas, next, replied);
    expect(stale).toEqual(small.slice(1).map((c) => c.id));
    const cleaned = withoutCalls(next, stale);
    expect(Object.keys(cleaned.calls).sort()).toEqual([small[0].id, ...big.map((c) => c.id)].sort());
    // Planned again at the same size: nothing more to set aside.
    expect(staleCalls(big, cleaned, replied)).toEqual([]);
  });

  it("doesn't send again records whose call has a reply not checked yet", () => {
    const small = plan(8000);
    let state = emptyIntakeState();
    for (const c of small) state = markSent(state, { id: c.id, sentAt: 't0' }, c.records);
    const gatedRecs = family.records.map((r) => ({ key: r.key, hash: r.hash }));
    expect(planRun(state, gatedRecs).send).toHaveLength(12);
    const waiting = planRun(state, gatedRecs, new Set([small[0].id]));
    expect([waiting.send.length, waiting.done.length]).toEqual([10, 2]);
  });
});
