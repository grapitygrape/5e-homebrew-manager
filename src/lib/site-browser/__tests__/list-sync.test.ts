/**
 * The site/manager list sync rules (docs/LISTS-PLAN.md, phase 6): who wins by
 * the browser's base, what's new on each side, and that deletes don't spread.
 */
import { describe, expect, it } from 'vitest';
import { fingerprint, mergeFromSite, planSync, saveToShow, siteItems } from '../list-sync.js';

const list = (name: string, items: object[], saveId?: string) => ({
  file: `${name.toLowerCase()}.json`,
  name,
  kind: 'items',
  items,
  ...(saveId ? { site: { saveId } } : {}),
});

const save = (name: string, items: { h: string; c?: number }[], saveId: string, base?: string) => ({
  name,
  saveId,
  manager_isSaved: true,
  items,
  ...(base ? { manager_hbmSync: { saveId, fp: base } } : {}),
});

const steps = (input: Parameters<typeof planSync>[0]) =>
  planSync(input).map((s) => `${s.type} ${s.save?.name ?? s.list?.name}${s.save ? '' : ' (new save)'}${s.list || s.type !== 'pull' ? '' : ' (new list)'}`);

describe('planSync', () => {
  const rope = { h: 'rope_phb', c: 1 };
  const torch = { h: 'torch_phb', c: 1 };
  const base = fingerprint('Goods', [rope]);

  it('lets the side that still matches the base lose', () => {
    expect(steps({ kind: 'items', saves: [save('Goods', [rope, torch], 'a', base)], lists: [list('Goods', [rope], 'a')] })).toEqual(['pull Goods']);
    expect(steps({ kind: 'items', saves: [save('Goods', [rope], 'a', base)], lists: [list('Goods', [rope, torch], 'a')] })).toEqual(['push Goods']);
    expect(steps({ kind: 'items', saves: [save('Goods', [torch], 'a', base)], lists: [list('Goods', [rope, torch], 'a')] })).toEqual(['conflict Goods']);
  });

  it('only moves the base when both already match', () => {
    expect(steps({ kind: 'items', saves: [save('Goods', [rope], 'a')], lists: [list('Goods', [rope], 'a')] })).toEqual(['mark Goods']);
    expect(steps({ kind: 'items', saves: [save('Goods', [rope], 'a', base)], lists: [list('Goods', [rope], 'a')] })).toEqual([]);
  });

  it('creates what is new on either side, but brings back neither kind of delete', () => {
    expect(
      steps({
        kind: 'items',
        saves: [save('Site only', [rope], 's'), save('Gone from manager', [rope], 'g', fingerprint('Gone from manager', [rope]))],
        lists: [list('Never synced', [rope]), list('Deleted here', [rope], 'd'), list('Other browser', [rope], 'o')],
        seen: new Set(['d']),
      }),
    ).toEqual(['pull Site only (new list)', 'detach Gone from manager', 'push Never synced (new save)', 'push Other browser (new save)']);
  });
  it('takes edits to a locked list but never its wipe or delete', () => {
    const locked = { ...list('Goods', [rope], 'a'), locked: true };
    expect(steps({ kind: 'items', saves: [save('Goods', [rope, torch], 'a', base)], lists: [locked] })).toEqual(['pull Goods']);
    expect(steps({ kind: 'items', saves: [save('Goods', [], 'a', base)], lists: [locked] })).toEqual(['push Goods']);
    expect(steps({ kind: 'items', saves: [], lists: [locked], seen: new Set(['a']) })).toEqual(['push Goods (new save)']);
  });
});

describe('mergeFromSite', () => {
  it('keeps what only the manager knows and snapshots what is new', () => {
    const goods = list('Goods', [
      { h: 'rope_phb', c: 2, name: 'Rope', cost: 1 },
      { h: 'torch_phb', c: 1 },
      { h: 'light_phb', c: 1, page: 'spells.html', as: 'scroll' },
    ]);
    const merged = mergeFromSite(goods, [{ h: 'rope_phb', c: 5 }, { h: 'oil_phb', c: 1 }], (e) =>
      e.h === 'oil_phb' ? { name: 'Oil', source: 'PHB' } : null,
    );
    expect(merged).toEqual([
      { h: 'rope_phb', c: 5, name: 'Rope', cost: 1 },
      { h: 'light_phb', c: 1, page: 'spells.html', as: 'scroll' },
      { name: 'Oil', source: 'PHB', h: 'oil_phb', c: 1 },
    ]);
    // The spell can't go on the items page, so it never counts as a change there.
    expect(siteItems({ ...goods, items: merged })).toEqual([{ h: 'rope_phb', c: 5 }, { h: 'oil_phb', c: 1 }]);
  });
});

describe('saveToShow', () => {
  const rope = { h: 'rope_phb', c: 1 };
  const goods = list('Goods', [], 'abc');
  const wrap = (entity: object) => ({ id: 'row', entity });

  it('finds the save a manager list is synced to', () => {
    const saves = [wrap(save('Other', [rope], 'xyz')), wrap(save('Goods', [rope], 'abc'))];
    expect(saveToShow('goods.json', [goods], saves)?.entity.name).toBe('Goods');
  });

  it("doesn't show a save that has been cut loose from the list", () => {
    const saves = [wrap({ ...save('Goods', [rope], 'abc'), manager_hbmDetached: true })];
    expect(saveToShow('goods.json', [goods], saves)).toBeNull();
    expect(saveToShow('missing.json', [goods], saves)).toBeNull();
  });
});
