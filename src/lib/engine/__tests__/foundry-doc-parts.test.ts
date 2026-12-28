/**
 * engine/foundry/doc-parts.ts: which parts of two versions of a document are
 * the same one. A wrong pair here would have Update write over someone's work.
 */
import { describe, expect, it } from 'vitest';
import type { Obj } from '../../util.ts';
import { alignTo, partsIn } from '../foundry/doc-parts.ts';

const HURT = 'hurtactivity0001';
const WARD = 'wardactivity0002';
const MEND = 'mendactivity0003';
const NEW = 'newactivity00004';
const GLOW = 'gloweffect000001';
const FANG = 'fangitem00000001';
const HORN = 'hornitem00000002';

const act = (_id: string, type: string, name: string, more: Obj = {}) => ({
  _id,
  type,
  name,
  ...more,
});
const byId = (...acts: { _id: string }[]) =>
  Object.fromEntries(acts.map((a) => [a._id, a]));
const item = (acts: unknown, more: Obj = {}): Obj => ({
  _id: 'lanternitem00001',
  name: 'Tide Lantern',
  type: 'equipment',
  system: { activities: acts },
  effects: [],
  ...more,
});
const acts = (doc: Obj) => (doc.system as Obj).activities as Obj;
const ids = (doc: Obj) =>
  Object.fromEntries(partsIn(doc).map((p) => [p.name, p.id]));
const link = (path: string) => `@UUID[${path}]{it}`;

describe('partsIn', () => {
  it("finds each kind of part, but not an item's own", () => {
    const found = partsIn({
      items: [item(byId(act(HURT, 'attack', 'Bite')), { _id: FANG })],
      effects: [{ _id: GLOW, name: 'Glow' }],
      system: { advancement: [{ _id: MEND, type: 'Trait', title: 'Skills' }] },
      pages: [{ _id: NEW, type: 'text', name: 'Intro' }],
      results: [{ _id: WARD, type: 'text', name: '', description: 'A crab' }],
    });
    expect(found.map((p) => [p.kind, p.id, p.type, p.name])).toEqual([
      ['effects', GLOW, 'base', 'Glow'],
      ['items', FANG, 'equipment', 'Tide Lantern'],
      ['advancement', MEND, 'Trait', 'Skills'],
      ['pages', NEW, 'text', 'Intro'],
      ['results', WARD, 'text', 'A crab'],
    ]);
  });
});

describe('alignTo', () => {
  it("two activities that swapped places get each other's ids back", () => {
    const effects = [{ _id: GLOW, name: 'Glow' }];
    const applies = { effects: [{ _id: GLOW }] };
    const theirs = item(
      byId(act(HURT, 'save', 'Scald', applies), act(WARD, 'utility', 'Shade')),
      { effects },
    );
    const mine = item(
      byId(act(HURT, 'utility', 'Shade'), act(WARD, 'save', 'Scald', applies)),
      { effects },
    );
    const before = structuredClone(mine);
    const out = alignTo(mine, theirs, 'name');
    expect(ids(out)).toEqual({ Scald: HURT, Shade: WARD, Glow: GLOW });
    expect(acts(out)[HURT]).toEqual(act(HURT, 'save', 'Scald', applies));
    expect(acts(out)[WARD]).toEqual(act(WARD, 'utility', 'Shade'));
    expect(mine).toEqual(before);
  });

  it("one renamed in Foundry is still the same with 'id'", () => {
    const mine = item(
      byId(act(HURT, 'save', 'Scald'), act(WARD, 'save', 'Chill')),
    );
    const theirs = item(
      byId(act(HURT, 'save', 'Chill'), act(WARD, 'save', 'Chill (GM)')),
    );
    expect(ids(alignTo(mine, theirs, 'id'))).toEqual({
      Scald: HURT,
      Chill: WARD,
    });
    // Built afresh, the same names say otherwise.
    expect(ids(alignTo(mine, theirs, 'name')).Chill).toBe(HURT);
  });

  it('a new activity with a taken id gets another, and what uses it follows', () => {
    const theirs = item(byId(act(HURT, 'attack', 'Strike')));
    const mine = item(
      byId(
        act(HURT, 'utility', 'Flare'),
        act(WARD, 'attack', 'Strike', { riders: { activity: [HURT] } }),
      ),
      { flags: { bridge: { [HURT]: link(`.Activity.${HURT}`) } } },
    );
    const out = alignTo(mine, theirs, 'name');
    const { Flare, Strike } = ids(out);
    expect(Strike).toBe(HURT);
    expect(Flare).toMatch(/^[A-Za-z0-9]{16}$/);
    expect([HURT, WARD]).not.toContain(Flare);
    expect((acts(out)[HURT] as Obj).riders).toEqual({ activity: [Flare] });
    expect((out.flags as Obj).bridge).toEqual({
      [Flare]: link(`.Activity.${Flare}`),
    });
  });

  it("leaves a pair it can't tell apart unpaired, off the other's ids", () => {
    const theirs = item(
      byId(act(HURT, 'damage', 'Burn'), act(WARD, 'damage', 'Burn')),
    );
    const mine = item(
      byId(act(MEND, 'damage', 'Burn'), act(NEW, 'damage', 'Burn')),
    );
    expect(alignTo(mine, theirs, 'name')).toEqual(mine);
    // Nor does one keep the id of a different thing over there.
    const other = item(byId(act(HURT, 'heal', 'Salve')));
    const out = alignTo(item(byId(act(HURT, 'save', 'Gust'))), other, 'name');
    expect(ids(out).Gust).not.toBe(HURT);
  });

  it('pairs the only two of a type, whatever they are called', () => {
    const theirs = item(byId(act(HURT, 'heal', 'Salve')));
    const mine = item(byId(act(WARD, 'heal', 'Balm')));
    expect(ids(alignTo(mine, theirs, 'name'))).toEqual({ Balm: HURT });
  });

  const creature = (...items: Obj[]): Obj => ({
    _id: 'reefcreature0001',
    type: 'npc',
    items,
  });
  const weapon = (_id: string, name: string, list: unknown, more: Obj = {}) =>
    item(list, { _id, name, type: 'weapon', ...more });

  it("works for a creature's item's activities, each item with its own", () => {
    // Both items use the same activity id, as dnd5e's defaults do.
    const theirs = creature(
      weapon(FANG, 'Fang', byId(act(HURT, 'attack', 'Bite'))),
      weapon(HORN, 'Horn', byId(act(WARD, 'attack', 'Gore'))),
    );
    const mine = creature(
      weapon(HORN, 'Fang', byId(act(MEND, 'attack', 'Bite')), {
        flags: {
          text: link(`.Activity.${MEND}`),
          origin: `${FANG}.${MEND}`,
        },
      }),
      weapon(FANG, 'Horn', byId(act(MEND, 'attack', 'Gore')), {
        flags: {
          text: link(`Actor.reefcreature0001.Item.${HORN}.Activity.${MEND}`),
        },
      }),
    );
    const out = alignTo(mine, theirs, 'name');
    const [fang, horn] = out.items as Obj[];
    expect([fang._id, ids(fang)]).toEqual([FANG, { Bite: HURT }]);
    expect([horn._id, ids(horn)]).toEqual([HORN, { Gore: WARD }]);
    // `origin` names the other item's activity; the link, the first item's.
    expect(fang.flags).toEqual({
      text: link(`.Activity.${HURT}`),
      origin: `${HORN}.${WARD}`,
    });
    expect(horn.flags).toEqual({
      text: link(`Actor.reefcreature0001.Item.${FANG}.Activity.${HURT}`),
    });
  });

  it('for a list and for an object', () => {
    const theirs = item(byId(act(HURT, 'save', 'Scald')));
    const listed = alignTo(item([act(WARD, 'save', 'Scald')]), theirs, 'name');
    expect(acts(listed)).toEqual([act(HURT, 'save', 'Scald')]);
    const mapped = alignTo(
      item(byId(act(WARD, 'save', 'Scald'))),
      item([act(HURT, 'save', 'Scald')]),
      'name',
    );
    expect(acts(mapped)).toEqual(byId(act(HURT, 'save', 'Scald')));
  });

  it("a 16-letter word in the text that isn't an id stays", () => {
    const text = (id: string) =>
      `Incomprehensible ${id}, x${WARD}x, ${WARD}9 and ` +
      // A link into some other document's parts isn't ours to change.
      link(`Compendium.dnd5e.items.Item.othersword000001.Activity.${WARD}`) +
      link(`Compendium.world.lamps.Item.lanternitem00001.Activity.${id}`);
    const out = alignTo(
      item(byId(act(WARD, 'save', 'Scald')), { flags: { text: text(WARD) } }),
      item(byId(act(HURT, 'save', 'Scald'))),
      'name',
    );
    expect(out.flags).toEqual({ text: text(HURT) });
  });
});
