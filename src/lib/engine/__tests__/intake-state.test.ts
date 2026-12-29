/** Tests for engine/intake/state.ts — the intake pass's run state for a brew. */
import { describe, it, expect } from 'vitest';
import {
  callId,
  decide,
  dropCall,
  emptyIntakeState,
  freshOf,
  intakeStateText,
  markQueued,
  markReplied,
  markSent,
  orphanRecords,
  parseIntakeState,
  planRun,
  recordHash,
  recordKeyId,
  requestFresh,
  requestRedo,
  type GatedRecord,
  type IntakeState,
} from '../intake/state.ts';

const ember = {
  name: 'Ember Lash',
  source: 'TestBrew',
  level: 1,
  school: 'V',
  entries: [
    'A whip of fire. Make a melee spell attack; on a hit, 2d6 Fire damage.',
  ],
  page: 12,
};
const emberKey = { prop: 'spell', name: 'Ember Lash', source: 'TestBrew' };
const ward = {
  name: 'Warding Hum',
  source: 'TestBrew',
  className: 'Tinker',
  classSource: 'TestBrew',
  level: 3,
  entries: [
    'As a Reaction, you gain Resistance to Thunder damage until the start of your next turn.',
  ],
};
const wardKey = {
  prop: 'classFeature',
  name: 'Warding Hum',
  source: 'TestBrew',
  className: 'Tinker',
  classSource: 'TestBrew',
  level: 3,
};
const T0 = '2026-12-14T10:00:00Z';
const T1 = '2026-12-14T10:01:00Z';
const T2 = '2026-12-14T10:02:00Z';

const gated = (
  key: typeof emberKey,
  rec: Record<string, unknown>,
): GatedRecord => ({
  key,
  hash: recordHash(rec),
});

/** Ember sent and answered with a change, Ward sent and kept. */
function answered(): IntakeState {
  const recs = [gated(emberKey, ember), gated(wardKey, ward)];
  let s = markQueued(emptyIntakeState(), recs, T0);
  s = markSent(s, { id: 'c1', sentAt: T0, transport: 'api', model: 'm' }, recs);
  return markReplied(
    s,
    'c1',
    [
      { id: recordKeyId(emberKey), outcome: 'change' },
      { id: recordKeyId(wardKey), outcome: 'keep' },
    ],
    T1,
  );
}

describe('intake state: identity and fingerprints', () => {
  it('hashes the same content in any key order, without page numbers or inline foundry fields', () => {
    const reordered = {
      entries: ember.entries,
      school: 'V',
      level: 1,
      source: 'TestBrew',
      name: 'Ember Lash',
    };
    expect(recordHash(reordered)).toBe(recordHash(ember));
    expect(
      recordHash({ ...ember, page: 99, foundrySystem: { uses: { max: '1' } } }),
    ).toBe(recordHash(ember));
    expect(
      recordHash({ ...ember, entries: ['A whip of fire. 3d6 Fire damage.'] }),
    ).not.toBe(recordHash(ember));
  });

  it('names features of different classes and levels apart, ignoring case', () => {
    expect(recordKeyId(wardKey)).toBe(
      'classfeature|warding hum|testbrew|tinker|testbrew|3',
    );
    expect(recordKeyId({ ...wardKey, level: 7 })).not.toBe(
      recordKeyId(wardKey),
    );
    expect(recordKeyId({ ...emberKey, name: 'EMBER LASH' })).toBe(
      recordKeyId(emberKey),
    );
  });

  it('gives a call the same id for the same records in any order, and fits a batch custom_id', () => {
    const a = { id: recordKeyId(emberKey), hash: 'aaaa' };
    const b = { id: recordKeyId(wardKey), hash: 'bbbb' };
    const id = callId('Class features', [a, b], 'v1');
    expect(callId('Class features', [b, a], 'v1')).toBe(id);
    expect(
      callId('Class features', [a, { ...b, hash: 'cccc' }], 'v1'),
    ).not.toBe(id);
    expect(callId('Class features', [a, b], 'v2')).not.toBe(id);
    expect(id).toMatch(/^class-features-[0-9a-f]{16}$/);
    expect(/^[a-zA-Z0-9_-]{1,64}$/.test(id)).toBe(true);
  });
});

describe('intake state: planning a run', () => {
  it('sends records it has never seen', () => {
    const plan = planRun(emptyIntakeState(), [gated(emberKey, ember)]);
    expect(plan.send.map((g) => g.key.name)).toEqual(['Ember Lash']);
  });

  it('after a reply, waits on proposals and is done with kept records', () => {
    const plan = planRun(answered(), [
      gated(emberKey, ember),
      gated(wardKey, ward),
    ]);
    expect(plan.send).toEqual([]);
    expect(plan.review).toEqual([recordKeyId(emberKey)]);
    expect(plan.done).toEqual([recordKeyId(wardKey)]);
  });

  it('sends again what went out in a call that never got a reply', () => {
    const recs = [gated(emberKey, ember)];
    const s = markSent(
      markQueued(emptyIntakeState(), recs, T0),
      { id: 'c1', sentAt: T0 },
      recs,
    );
    expect(planRun(s, recs).send).toHaveLength(1);
  });

  it("doesn't ask again about a rejected record until its text changes", () => {
    const s = decide(answered(), recordKeyId(emberKey), 'rejected', T2, {
      reason: 'wrong range',
    });
    expect(s.records[recordKeyId(emberKey)]).toMatchObject({
      status: 'rejected',
      reason: 'wrong range',
    });
    expect(planRun(s, [gated(emberKey, ember)]).send).toEqual([]);
    const edited = { ...ember, entries: ['A whip of fire. 3d6 Fire damage.'] };
    expect(planRun(s, [gated(emberKey, edited)]).send).toHaveLength(1);
  });

  it('marks an accepted record stale when its text changes, and sends it again', () => {
    const s = decide(answered(), recordKeyId(emberKey), 'accepted', T2, {
      applied: 'f00d',
    });
    expect(s.records[recordKeyId(emberKey)].applied).toBe('f00d');
    const edited = { ...ember, entries: ['A whip of fire. 3d6 Fire damage.'] };
    const plan = planRun(s, [gated(emberKey, edited)]);
    expect(plan.stale).toEqual([recordKeyId(emberKey)]);
    expect(plan.send).toHaveLength(1);
    // Queuing it again keeps the hash of what was written, to tell hand edits.
    const q = markQueued(s, plan.send, T2);
    expect(q.records[recordKeyId(emberKey)]).toMatchObject({
      status: 'queued',
      applied: 'f00d',
    });
  });

  it('sends a record the creator asked about again, keeping the note through a lost call', () => {
    const s = requestRedo(
      answered(),
      recordKeyId(wardKey),
      'It only works while concentrating.',
      T2,
    );
    const plan = planRun(s, [gated(wardKey, ward)]);
    expect(plan.send).toHaveLength(1);
    const sent = markSent(s, { id: 'c2', sentAt: T2 }, plan.send);
    expect(sent.records[recordKeyId(wardKey)].redo).toBe(
      'It only works while concentrating.',
    );
    const replied = markReplied(
      sent,
      'c2',
      [{ id: recordKeyId(wardKey), outcome: 'change' }],
      T2,
    );
    expect(replied.records[recordKeyId(wardKey)]).toMatchObject({
      status: 'proposed',
    });
    expect(replied.records[recordKeyId(wardKey)].redo).toBeUndefined();
  });

  it('lists records the brew no longer has', () => {
    expect(orphanRecords(answered(), [recordKeyId(wardKey)])).toEqual([
      recordKeyId(emberKey),
    ]);
  });
});

describe('intake state: replies and decisions', () => {
  it('marks a record the reply left out as invalid', () => {
    const recs = [gated(emberKey, ember), gated(wardKey, ward)];
    let s = markSent(emptyIntakeState(), { id: 'c1', sentAt: T0 }, recs);
    s = markReplied(
      s,
      'c1',
      [
        {
          id: recordKeyId(emberKey),
          outcome: 'invalid',
          reason: 'quote not in the text',
        },
      ],
      T1,
    );
    expect(s.records[recordKeyId(emberKey)]).toMatchObject({
      status: 'invalid',
      reason: 'quote not in the text',
    });
    expect(s.records[recordKeyId(wardKey)]).toMatchObject({
      status: 'invalid',
      reason: 'the reply left it out',
    });
    expect(s.calls.c1.repliedAt).toBe(T1);
    expect(planRun(s, recs).send).toHaveLength(2);
  });

  it("leaves a record alone when a late reply comes for a call it's no longer in", () => {
    const recs = [gated(emberKey, ember)];
    let s = markSent(emptyIntakeState(), { id: 'c1', sentAt: T0 }, recs);
    s = markSent(s, { id: 'c2', sentAt: T1 }, recs);
    s = markReplied(
      s,
      'c1',
      [{ id: recordKeyId(emberKey), outcome: 'keep' }],
      T2,
    );
    expect(s.records[recordKeyId(emberKey)]).toMatchObject({
      status: 'sent',
      call: 'c2',
    });
  });

  it('accepts only proposals; an invalid reply can only be rejected', () => {
    const s = answered();
    expect(decide(s, recordKeyId(wardKey), 'accepted', T2)).toBe(s); // kept: nothing to accept
    let bad = markSent(emptyIntakeState(), { id: 'c1', sentAt: T0 }, [
      gated(emberKey, ember),
    ]);
    bad = markReplied(bad, 'c1', [], T1);
    expect(decide(bad, recordKeyId(emberKey), 'accepted', T2)).toBe(bad);
    expect(
      decide(bad, recordKeyId(emberKey), 'rejected', T2).records[
        recordKeyId(emberKey)
      ].status,
    ).toBe('rejected');
  });
});

describe('intake state: translated again from scratch', () => {
  const ember1 = recordKeyId(emberKey);
  const recs = [gated(emberKey, ember)];
  const why = 'Two new translations failed the checks. This is the one from before.';
  const fail = (s: IntakeState, call: string) => markReplied(s, call, [{ id: ember1, outcome: 'invalid', reason: 'no dice' }], T2);

  it('forgets the last tries, and leaves alone what is under way or was never asked', () => {
    let s = requestRedo(answered(), ember1, 'Make it a save.', T1);
    s = fail(markSent(s, { id: 'c2', sentAt: T1 }, recs), 'c2');
    s = requestFresh(s, [ember1, 'spell|never asked|testbrew'], T2);
    expect(s.records[ember1]).toEqual({ key: emberKey, hash: recs[0].hash, status: 'invalid', call: 'c2', redo: '', fresh: T2, at: T2, first: { call: 'c1', status: 'proposed', second: { verdict: 'wrong', why, at: T2 } } });
    expect(Object.keys(s.records)).toHaveLength(2);
    const sent = markSent(s, { id: 'c3', sentAt: T2 }, recs);
    expect(requestFresh(sent, [ember1], 'later')).toEqual(sent);
  });

  it('brings the old answer back when two new ones fail', () => {
    let s = decide(answered(), ember1, 'accepted', T1, { applied: 'f00d' });
    s = requestFresh(s, [ember1], T2);
    s = fail(markSent(s, { id: 'c2', sentAt: T2 }, recs), 'c2');
    expect(s.records[ember1]).toMatchObject({ status: 'invalid', problems: 'no dice' });
    s = fail(markSent(s, { id: 'c3', sentAt: T2 }, recs), 'c3');
    expect(s.records[ember1]).toMatchObject({
      status: 'proposed',
      call: 'c1',
      second: { verdict: 'wrong', why },
    });
  });

  it('is still a new request after its file is read again', () => {
    const s = markQueued(requestFresh(answered(), [ember1], T2), recs, T2);
    expect(parseIntakeState(intakeStateText(s)).state.records[ember1].fresh).toBe(T2);
  });
});

describe('intake state: a request given up on', () => {
  const ember1 = recordKeyId(emberKey);
  const edited = [gated(emberKey, { ...ember, entries: ['A whip of ash.'] })];

  it('keeps asking about it, and knows of an earlier answer in use', () => {
    const never = dropCall(markSent(emptyIntakeState(), { id: 'c1', sentAt: T0 }, edited), 'c1', T1);
    expect(never.records[ember1]).toEqual({ key: emberKey, hash: '', status: 'queued', at: T1 });
    expect(planRun(never, [{ ...edited[0], family: 'f', along: true }]).send).toHaveLength(1);
    const used = markSent(decide(answered(), ember1, 'accepted', T1, { applied: 'f00d' }), { id: 'c2', sentAt: T1 }, edited);
    const s = dropCall(used, 'c2', T2);
    expect(s.records[ember1]).toEqual({ key: emberKey, hash: '', status: 'queued', at: T2, applied: 'f00d' });
    // Also when it is only there for the rest of its family.
    expect(planRun(s, [{ ...edited[0], family: 'f', along: true }]).send).toHaveLength(1);
  });
});

describe('intake state: an answer made from other parts too', () => {
  const ember1 = recordKeyId(emberKey);
  const own = (part: string) => ({ ...gated(emberKey, ember), parts: { p: part }, family: 'f', along: true });
  const accepted = () =>
    decide(markReplied(markSent(emptyIntakeState(), { id: 'c1', sentAt: T0 }, [own('1')]), 'c1', [{ id: ember1, outcome: 'change' }], T1), ember1, 'accepted', T1, { applied: 'f00d' });

  it('is asked about again when a part changed, as another request than the last, also after the file is read again', () => {
    const s = parseIntakeState(intakeStateText(accepted())).state;
    expect(planRun(s, [own('1')]).send).toHaveLength(0);
    expect(planRun(s, [own('2')]).send).toHaveLength(1);
    expect(freshOf(s.records[ember1], own('1'))).toBeUndefined();
    const id = freshOf(s.records[ember1], own('2'));
    expect(id).toBeTruthy();
    // The same id while it waits, or its answer would be for another request.
    const sent = markSent(s, { id: 'c2', sentAt: T2 }, [own('2')]);
    expect(freshOf(sent.records[ember1], own('2'))).toBe(id);
  });

  it('is the same request when planned again before its answer, whatever was edited', () => {
    const edited = { hash: recordHash({ ...ember, level: 2 }) };
    const again = markReplied(markSent(accepted(), { id: 'c2', sentAt: T2 }, [own('2')]), 'c2', [{ id: ember1, outcome: 'change' }], T2);
    const { parts: _, ...plain } = own('1');
    const spell = markReplied(markSent(emptyIntakeState(), { id: 'c1', sentAt: T0 }, [plain]), 'c1', [{ id: ember1, outcome: 'keep' }], T1);
    const cases: [IntakeState, GatedRecord][] = [
      [again, { ...own('2'), ...edited }],
      [requestFresh(accepted(), [ember1], T2), { ...own('1'), ...edited }],
      [requestFresh(spell, [ember1], T2), { ...plain, ...edited }],
    ];
    for (const [s, now] of cases) {
      const first = freshOf(s.records[ember1], now);
      expect(freshOf(markSent(s, { id: 'c3', sentAt: T2 }, [now]).records[ember1], now)).toBe(first);
    }
  });

  it('is a request of its own after an edit there and back', () => {
    const there = markSent(accepted(), { id: 'c2', sentAt: T2 }, [own('2')]);
    const ids = [freshOf(there.records[ember1], own('2')), freshOf(there.records[ember1], own('1'))];
    // Its own text there and back, with a part changed since: not the first request, which had the part's old text.
    const edited = markSent(accepted(), { id: 'c2', sentAt: T2 }, [{ ...own('1'), hash: 'other' }]);
    ids.push(freshOf(edited.records[ember1], own('3')));
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(3);
  });

  it.each(['keep', 'rejected'])('goes along with a part it was not made from after "%s", and is never asked by itself for it', (last) => {
    const sent = markSent(emptyIntakeState(), { id: 'c1', sentAt: T0 }, [own('1')]);
    const kept = markReplied(sent, 'c1', [{ id: ember1, outcome: last === 'keep' ? 'keep' : 'change' }], T1);
    const s = last === 'keep' ? kept : decide(kept, ember1, 'rejected', T1);
    const part: GatedRecord = { ...gated(wardKey, ward), family: 'f' };
    expect(planRun(s, [own('2'), part]).send).toEqual([own('2'), part]);
    expect(planRun(s, [own('1'), part]).send).toEqual([part]);
    expect(planRun(s, [own('2')]).send).toEqual([]);
  });

  it('drops the tries at the text before, and keeps its parts when it starts over', () => {
    const s = requestRedo(accepted(), ember1, 'Make it a save.', T1);
    expect(markSent(s, { id: 'c2', sentAt: T2 }, [own('1')]).records[ember1].first).toBeTruthy();
    expect(markSent(s, { id: 'c2', sentAt: T2 }, [own('2')]).records[ember1].first).toBeUndefined();
    expect(requestFresh(accepted(), [ember1], T2).records[ember1].parts).toEqual({ p: '1' });
  });
});

describe('intake state: the file', () => {
  it('round-trips, with records and calls sorted', () => {
    const s = decide(answered(), recordKeyId(emberKey), 'accepted', T2, {
      applied: 'f00d',
    });
    const text = intakeStateText(s);
    const back = parseIntakeState(text);
    expect(back.problems).toEqual([]);
    expect(back.state).toEqual(s);
    expect(intakeStateText(back.state)).toBe(text);
    const ids = JSON.parse(text).records.map(
      (r: { key: { name: string } }) => r.key.name,
    );
    expect(ids).toEqual(['Warding Hum', 'Ember Lash']); // classfeature|… sorts before spell|…
  });

  it('drops entries it cannot read, with a problem each, and keeps the rest', () => {
    const good = JSON.parse(intakeStateText(answered()));
    good.records.push({
      key: { name: 'No prop' },
      hash: 'x',
      status: 'kept',
      at: T0,
    });
    good.records.push({ key: emberKey, hash: 'x', status: 'maybe', at: T0 });
    const { state, problems } = parseIntakeState(JSON.stringify(good));
    expect(problems).toHaveLength(2);
    expect(Object.keys(state.records)).toHaveLength(2);
  });

  it('reads another version, or not-JSON, as empty with a problem', () => {
    expect(parseIntakeState('{"version":2,"records":[]}').problems[0]).toMatch(
      'version 2',
    );
    const bad = parseIntakeState('{');
    expect(bad.problems[0]).toMatch('not JSON');
    expect(bad.state).toEqual(emptyIntakeState());
  });
});
