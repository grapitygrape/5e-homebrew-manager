/**
 * engine/foundry/entry-merge.ts: what an update keeps of a field that isn't
 * listed because dnd5e doesn't use it. Once it does, it has to be listed, as
 * changed by who changed it.
 */
import { describe, expect, it } from 'vitest';
import type { Obj } from '../../util.ts';
import type { Versions } from '../foundry/doc-merge.ts';
import { compareDocs, mergeDoc } from '../foundry/entry-merge.ts';

const KEY = 'spell|sparkspell000001';
const BUTTON = 'sparkactivity001';
/** A spell whose button has this casting time of its own. */
const spark = (type: string, override = false): Obj => ({
  _id: 'sparkspell000001',
  name: 'Spark',
  type: 'spell',
  effects: [],
  system: {
    activation: { type: 'action' },
    activities: {
      [BUTTON]: {
        _id: BUTTON,
        type: 'utility',
        name: 'Cast',
        activation: { type, override },
      },
    },
  },
});
const look = (versions: Versions) =>
  compareDocs({ [KEY]: { name: 'Spark', versions } });

describe("what isn't listed as dnd5e doesn't use it", () => {
  const action = spark('action');
  const bonus = spark('bonus');
  /** An update with nothing to pick, and then `file` and Foundry with overrides of their own. */
  function after(
    v: Versions & { file: Obj; foundry: Obj },
    file: Obj,
    foundry: Obj,
  ) {
    const got = look(v);
    expect(got.differences).toEqual([]);
    const merged = mergeDoc(v, got.files[KEY]!, {
      take: [],
      keep: [],
      later: [],
      unused: got.unused,
    });
    expect(merged.write).toEqual(v.foundry);
    const next = { sent: merged.sent, stored: merged.stored(v.foundry) };
    // Still nothing while neither has one.
    expect(
      look({ ...next, file: v.file, foundry: v.foundry }).differences,
    ).toEqual([]);
    return look({ ...next, file, foundry }).differences.map((d) => [
      d.under,
      d.pick,
      d.paths.length,
    ]);
  }

  it.each<[string, Versions & { file: Obj; foundry: Obj }]>([
    [
      'changed in the file',
      { sent: action, stored: action, file: bonus, foundry: action },
    ],
    [
      'changed in Foundry',
      { sent: bonus, stored: bonus, file: bonus, foundry: action },
    ],
    [
      'nothing was kept before',
      { sent: null, stored: null, file: bonus, foundry: action },
    ],
  ])('is listed once it counts: %s', (_what, v) => {
    const own = spark('action', true);
    const [[, pick, paths]] = after(v, bonus, own);
    expect([pick, paths]).toEqual(['foundry', 2]);
  });

  it("is still the file's change, when the file is what makes it count", () => {
    const v = { sent: action, stored: action, file: bonus, foundry: action };
    expect(after(v, spark('bonus', true), action)).toEqual([
      ['file', 'file', 2],
    ]);
  });

  it("is nothing when it's only how Foundry stores it", () => {
    const v = { sent: bonus, stored: action, file: bonus, foundry: action };
    expect(after(v, spark('bonus', true), spark('action', true))).toEqual([]);
  });
});
