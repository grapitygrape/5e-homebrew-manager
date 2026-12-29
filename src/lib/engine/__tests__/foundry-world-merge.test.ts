/** Tests for engine/foundry/world-merge.ts: two sets of records of one world made one. */
import { describe, expect, it } from 'vitest';
import { inEffect, mayBeLost, type EntryUndo } from '../foundry/entry-undo.ts';
import { wentAt } from '../foundry/sent-copies.ts';
import { emptySendLog, type WorldLog } from '../foundry/send-log.ts';
import { mergeNewest, mergeUndo, withMoved } from '../foundry/world-merge.ts';

const JAN = '2026-01-10T10:00:00Z';
const FEB = '2026-02-10T10:00:00Z';
const MAR = '2026-03-10T10:00:00Z';
const KEY = 'spell|one';

const undo = (at: string, more: Partial<EntryUndo> = {}): EntryUndo => ({
  row: 'spell:x',
  at,
  packs: { spell: 'world.spells' },
  before: {},
  wrote: { 'spell|x': 'h' },
  after: { 'spell|x': 'h' },
  copies: {},
  line: null,
  sentAt: '',
  lost: {},
  ...more,
});
/** An update that deleted the document, and never saw it again. */
const loses = (at: string, name = at) =>
  undo(at, {
    before: { [KEY]: { _id: 'one', name } },
    wrote: { [KEY]: 'h' },
    after: {},
  });
const lostName = (u: EntryUndo | null) => u && mayBeLost(u)[KEY]?.doc.name;

describe('mergeNewest', () => {
  it('keeps the newer of each, and its own of two that are the same age or without a time', () => {
    const mine = {
      a: { at: FEB, n: 1 },
      b: { at: JAN, n: 1 },
      c: { at: FEB, n: 1 },
      d: { at: '', n: 1 },
      e: { at: JAN, n: 1 },
    };
    const other = {
      a: { at: JAN, n: 2 },
      b: { at: FEB, n: 2 },
      c: { at: FEB, n: 2 },
      d: { at: FEB, n: 2 },
      e: { at: '', n: 2 },
      f: { at: '', n: 2 },
    };
    const taken = Object.entries(mergeNewest(mine, other)).filter(
      ([, one]) => one.n === 2,
    );
    expect(taken.map(([id]) => id)).toEqual(['b', 'f']);
  });

  it('keeps when it last really went, whichever knows', () => {
    // At the one address an update wrote nothing in March; the other sent it in February.
    const idle = { at: MAR, written: JAN };
    for (const [mine, other] of [
      [idle, { at: FEB }],
      [{ at: FEB }, idle],
    ]) {
      const { a } = mergeNewest({ a: mine }, { a: other });
      expect([a.at, wentAt(a)]).toEqual([MAR, FEB]);
    }
    const sent = { at: MAR };
    expect(mergeNewest({ a: sent }, { a: { at: FEB } }).a).toBe(sent);
  });
});

describe('withMoved', () => {
  const world = (at: string, packs: Record<string, string>): WorldLog => ({
    name: at,
    at,
    packs,
    rows: { [at]: { at, hash: at, docs: [] } },
  });
  it("has the newer one's name and compendia, and the older's where it has none", () => {
    const log = {
      ...emptySendLog(),
      worlds: {
        here: world(FEB, { spell: 'world.b' }),
        own: world(JAN, { spell: 'world.a', item: 'world.c' }),
        else: world(MAR, {}),
      },
    };
    const moved = withMoved(log, { key: 'own', was: 'here' });
    expect(Object.keys(moved.worlds).sort()).toEqual(['else', 'own']);
    expect(moved.worlds.own).toMatchObject({
      name: FEB,
      at: FEB,
      packs: { spell: 'world.b', item: 'world.c' },
    });
    expect(Object.keys(moved.worlds.own.rows).sort()).toEqual([JAN, FEB]);
    expect(withMoved(moved, { key: 'own', was: 'here' })).toBe(moved);
  });
});

describe('mergeUndo', () => {
  it.each([
    ['its own', undo(FEB), loses(JAN)],
    ["the address's", loses(JAN), undo(FEB)],
  ])(
    'the newer is %s: it stays, with what the older lost',
    (_which, mine, other) => {
      const merged = mergeUndo(mine, other);
      expect(merged).toMatchObject({
        at: FEB,
        lost: { [KEY]: { at: JAN, pack: 'world.spells' } },
      });
      expect(mergeUndo(merged, other)).toEqual(merged);
    },
  );

  it('two that lost the same document: the newer copy of it stays', () => {
    expect(lostName(mergeUndo(loses(FEB), loses(JAN)))).toBe(FEB);
    expect(lostName(mergeUndo(loses(JAN), loses(FEB)))).toBe(FEB);
    // The newest update carries one from before the other's.
    const carries = undo(MAR, { lost: mayBeLost(loses(JAN)) });
    expect(lostName(mergeUndo(carries, loses(FEB)))).toBe(FEB);
    expect(lostName(mergeUndo(loses(FEB), carries))).toBe(FEB);
  });

  it("one a newer update found in Foundry isn't lost", () => {
    const saw = undo(FEB, {
      before: { [KEY]: { _id: 'one' } },
      wrote: { [KEY]: 'h' },
      after: { [KEY]: 'h' },
    });
    expect(mergeUndo(saw, loses(JAN))).toBe(saw);
  });

  it('an emptied one takes only an undo that lost something', () => {
    expect(mergeUndo(null, undo(JAN))).toBeNull();
    expect(lostName(mergeUndo(null, loses(JAN)))).toBe(JAN);
    const own = undo(JAN);
    expect(mergeUndo(own, null)).toBe(own);
  });

  it('an update that wrote nothing counts as the one before it', () => {
    const idle = undo(MAR, { wrote: {}, after: {}, was: undo(JAN) });
    expect(inEffect(mergeUndo(idle, undo(FEB)))?.at).toBe(FEB);
    expect(inEffect(mergeUndo(undo(FEB), idle))?.at).toBe(FEB);
    const first = undo(MAR, { wrote: {}, after: {} });
    expect(inEffect(mergeUndo(first, undo(FEB)))?.at).toBe(FEB);
    // It may still be running, so it stays, with what the other lost.
    const merged = mergeUndo(idle, loses(FEB));
    expect([merged?.at, merged?.lost[KEY]?.at]).toEqual([MAR, FEB]);
    expect(mergeUndo(merged, loses(FEB))).toEqual(merged);
  });
});
