import { describe, expect, it } from 'vitest';
import { applyUpdate, editProblem, planUpdate, type ClashChoice } from '../brew-update.ts';
import type { Obj } from '../../util.ts';

const feat = (name: string, text = name): Obj => ({ name, source: 'X', entries: [text] });
const doc = (feats: Obj[], over: Obj = {}): Obj => ({
  _meta: { sources: [{ json: 'X' }], dateLastModified: 1 },
  ...over,
  feat: feats,
});
const text = (d: Obj) => `${JSON.stringify(d, null, '\t')}\n`;
const update = (base: Obj, mine: Obj, theirs: Obj, choices: Record<string, ClashChoice> = {}) =>
  applyUpdate(text(theirs), planUpdate(base, mine, theirs), choices);
const names = (items: { name: string }[]) => items.map((i) => i.name);

const base = doc([feat('A'), feat('B'), feat('C')]);

describe('planUpdate', () => {
  it("sorts changes into mine, the repo's and clashes", () => {
    const mine = doc([feat('A', 'mine'), feat('B', 'mine'), feat('C'), feat('Mine')]);
    const theirs = doc([feat('A'), feat('B', 'theirs'), feat('Theirs')]);
    const plan = planUpdate(base, mine, theirs);
    expect(names(plan.mine)).toEqual(['A', 'Mine']);
    expect(plan.theirs.map((i) => [i.name, i.kind])).toEqual([
      ['Theirs', 'added'],
      ['C', 'removed'],
    ]);
    expect(names(plan.clashes)).toEqual(['B']);
  });

  it('has nothing to say about the same change on both sides, or key order', () => {
    const mine = doc([{ source: 'X', name: 'A', entries: ['A'] }, feat('B', 'same'), feat('C')]);
    const theirs = doc([feat('A'), feat('B', 'same'), feat('C')]);
    expect(planUpdate(base, mine, theirs)).toEqual({ mine: [], theirs: [], clashes: [], ambiguous: [] });
  });

  it('clashes when one side removed what the other changed', () => {
    const plan = planUpdate(base, doc([feat('A'), feat('C')]), doc([feat('A'), feat('B', 'theirs'), feat('C')]));
    expect(names(plan.clashes)).toEqual(['B']);
  });

  it("won't place an edit to an entry that shares its name and source", () => {
    const twice = doc([feat('A'), feat('A', 'other')]);
    const mine = doc([feat('A'), feat('A', 'edited')]);
    const plan = planUpdate(twice, mine, doc([feat('A'), feat('A', 'other'), feat('New')]));
    expect(plan.ambiguous).toEqual([{ prop: 'feat', name: 'A' }]);
    expect(() => applyUpdate(text(twice), plan, {})).toThrow(/can't be placed/);
    // Left alone here, the repo's change to such a pair still comes in.
    expect(planUpdate(twice, twice, doc([feat('A'), feat('A', 'theirs')])).ambiguous).toEqual([]);
  });
});

describe('applyUpdate', () => {
  it("is the repo's file, byte for byte, but for my changes", () => {
    const mine = doc([feat('A', 'mine'), feat('B'), feat('C')]);
    const theirs = doc([feat('New'), feat('A'), feat('B', 'theirs')]);
    expect(update(base, mine, theirs)).toBe(
      text(doc([feat('New'), feat('A', 'mine'), feat('B', 'theirs')])),
    );
  });

  it.each([
    ['first', ['B', 'C']],
    ['middle', ['A', 'C']],
    ['last', ['A', 'B']],
    ['first two', ['C']],
  ])('keeps an entry I removed out: %s', (_, left) => {
    const theirs = doc([feat('A'), feat('B'), feat('C'), feat('New')]);
    const mine = doc(left.map((n) => feat(n)));
    expect(update(base, mine, theirs)).toBe(text(doc([...left, 'New'].map((n) => feat(n)))));
  });

  it('drops a list I emptied, and adds one the repo lacks', () => {
    const withSpell = { ...base, spell: [feat('S')] };
    const mine = { ...base, table: [feat('T')] };
    const theirs = { ...base, spell: [feat('S')], feat: [...(base.feat as Obj[]), feat('New')] };
    const out = JSON.parse(update(withSpell, mine, theirs)) as Obj;
    expect(Object.keys(out)).toEqual(['_meta', 'feat', 'table']);
    expect(out.feat).toHaveLength(4);
  });

  it("merges _meta by key and takes the repo's dates", () => {
    const meta = (m: Obj) => doc([feat('A')], { _meta: { sources: [{ json: 'X' }], ...m } });
    const out = JSON.parse(
      update(
        meta({ dateLastModified: 1, status: 'wip' }),
        meta({ dateLastModified: 5, status: 'ready' }),
        meta({ dateLastModified: 9, status: 'wip', edition: 'one' }),
      ),
    ) as Obj;
    expect(out._meta).toEqual({
      sources: [{ json: 'X' }], dateLastModified: 9, status: 'ready', edition: 'one',
    });
  });

  it('settles a clash as chosen, and asks for each one', () => {
    const mine = doc([feat('A', 'mine'), feat('B'), feat('C')]);
    const theirs = doc([feat('A', 'theirs'), feat('B'), feat('C')]);
    const [{ id }] = planUpdate(base, mine, theirs).clashes;
    const first = (c: ClashChoice) =>
      (JSON.parse(update(base, mine, theirs, { [id]: c })) as { feat: Obj[] }).feat[0];
    expect(() => update(base, mine, theirs)).toThrow(/Choose what to do with A/);
    expect(first({ use: 'mine' })).toEqual(feat('A', 'mine'));
    expect(first({ use: 'theirs' })).toEqual(feat('A', 'theirs'));
    expect(first({ use: 'edited', value: feat('A', 'both') })).toEqual(feat('A', 'both'));
  });

  it("doesn't bring a settled clash back at the next update", () => {
    const mine = doc([feat('A', 'mine'), feat('B'), feat('C')]);
    const theirs = doc([feat('A', 'theirs'), feat('B'), feat('C')]);
    const [{ id }] = planUpdate(base, mine, theirs).clashes;
    const after = JSON.parse(update(base, mine, theirs, { [id]: { use: 'mine' } })) as Obj;
    const next = doc([feat('A', 'theirs'), feat('B', 'later'), feat('C')]);
    const plan = planUpdate(theirs, after, next);
    expect([names(plan.mine), names(plan.theirs), plan.clashes]).toEqual([['A'], ['B'], []]);
  });
});

describe('editProblem', () => {
  it('holds a hand edit to the same entry', () => {
    const [clash] = planUpdate(
      base,
      doc([feat('A', 'mine'), feat('B'), feat('C')]),
      doc([feat('A', 'theirs'), feat('B'), feat('C')]),
    ).clashes;
    expect(editProblem(clash, feat('A', 'both'))).toBe('');
    expect(editProblem(clash, feat('Renamed'))).toMatch(/Keep the name/);
    expect(editProblem(clash, [])).toMatch(/one JSON object/);
  });
});
