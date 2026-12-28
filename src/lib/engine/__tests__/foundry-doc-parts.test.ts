/**
 * engine/foundry/doc-parts.ts: which parts of two versions of a document are
 * the same one. A wrong pair here would have Update write over someone's work.
 */
import { describe, expect, it } from 'vitest';
import type { Obj } from '../../util.ts';
import { alignTo, keepApart, partsIn } from '../foundry/doc-parts.ts';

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

describe('keepApart', () => {
  const bite = (_id: string, more: Obj = {}) => act(_id, 'save', 'Bite', more);

  it('one that was sent is itself, whatever Foundry calls it', () => {
    const sent = item(byId(act(HURT, 'save', 'Scald')));
    const theirs = item(
      byId(act(HURT, 'save', 'Scald (GM)'), act(WARD, 'save', 'Scald')),
    );
    expect(keepApart(sent, sent, [sent, theirs])).toEqual(sent);
  });

  it('one that has the id of something else gets another', () => {
    // The file dropped one that stayed in Foundry; the next build gives a new
    // one its id, and as it has no name of its own, the same name.
    const sent = item({});
    const kept = item(byId(bite(HURT, { range: 60 })));
    const relay = { forward: { activity: HURT } };
    const file = item(byId(bite(HURT), act(WARD, 'forward', 'Relay', relay)));
    const out = keepApart(file, sent, [kept]);
    const { Bite, Relay } = ids(out);
    expect(Bite).not.toBe(HURT);
    expect(Relay).toBe(WARD);
    expect((acts(out)[WARD] as Obj).forward).toEqual({ activity: Bite });
    // Also when it's gone from Foundry since.
    expect(ids(keepApart(file, sent, [kept, sent])).Bite).toBe(Bite);
    // An update that kept no copy left the very same there.
    expect(keepApart(file, sent, [sent, file])).toEqual(file);
    // On gear the id is the compendium's.
    const gear = { _stats: { compendiumSource: 'Compendium.a.b.Item.c' } };
    const copied = { ...file, ...gear };
    expect(keepApart(copied, sent, [kept])).toEqual(copied);
    const other = item(byId(act(HURT, 'save', 'Sting')), gear);
    expect(ids(keepApart(other, sent, [kept])).Sting).not.toBe(HURT);
    // One of another type is something else, though it was sent.
    const heal = item(byId(act(HURT, 'heal', 'Bite')));
    expect(ids(keepApart(copied, copied, [heal])).Bite).not.toBe(HURT);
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
    const out = alignTo(mine, theirs);
    expect(ids(out)).toEqual({ Scald: HURT, Shade: WARD, Glow: GLOW });
    expect(acts(out)[HURT]).toEqual(act(HURT, 'save', 'Scald', applies));
    expect(acts(out)[WARD]).toEqual(act(WARD, 'utility', 'Shade'));
    expect(mine).toEqual(before);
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
    const out = alignTo(mine, theirs);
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
    const burn = (id: string) => act(id, 'damage', 'Burn', { dice: 2 });
    const mine = item(byId(burn(MEND), burn(NEW)));
    expect(alignTo(mine, theirs)).toEqual(mine);
    // Nor when they hold the same, but there's one more of them.
    const three = item(byId(burn(HURT), burn(WARD), burn(GLOW)));
    expect(alignTo(mine, three)).toEqual(mine);
    // Nor does one keep the id of a different thing over there.
    const other = item(byId(act(HURT, 'heal', 'Salve')));
    const out = alignTo(item(byId(act(HURT, 'save', 'Gust'))), other);
    expect(ids(out).Gust).not.toBe(HURT);
  });

  it('pairs as many that hold the very same in order', () => {
    // Safe: nothing in either differs, so whichever is taken for the other,
    // the file says the same of it and an edit in Foundry stays with its id.
    const burn = (id: string) => act(id, 'damage', 'Burn');
    const theirs = item(byId(burn(HURT), burn(WARD)));
    const mine = item(byId(burn(MEND), burn(NEW)));
    expect(alignTo(mine, theirs)).toEqual(theirs);
    // With the same ids in another order, each is itself, and so is a link.
    const links = { description: link(`.Activity.${HURT}`) };
    const turned = item(byId(burn(WARD), burn(HURT)), links);
    expect(alignTo(turned, theirs)).toEqual(turned);
  });

  // Position-made ids shift when one is added or removed.
  const attack = (_id: string, dice: number, effect?: string) =>
    act(_id, 'attack', '', {
      damage: dice,
      sort: dice,
      ...(effect && { effects: [{ _id: effect }] }),
    });
  const glow = (_id: string) => ({ effects: [{ _id, name: 'Glow' }] });
  const list = (doc: Obj) =>
    partsIn(doc).filter((p) => p.kind === 'activities');

  it('knows an unchanged one by its contents when one is put ahead of it', () => {
    const theirs = item(byId(attack(HURT, 1, GLOW)), glow(GLOW));
    // The effect it applies has a new id too, and `sort` says nothing.
    const mine = item(
      byId(attack(HURT, 5), Object.assign(attack(WARD, 1, NEW), { sort: 9 })),
      glow(NEW),
    );
    const out = alignTo(mine, theirs);
    const [added, old] = list(out);
    expect([old.id, old.data.effects]).toEqual([HURT, [{ _id: GLOW }]]);
    expect(ids(out).Glow).toBe(GLOW);
    expect([HURT, WARD]).not.toContain(added.id);
  });

  it('leaves both unpaired when the old one changed as well', () => {
    const theirs = item(byId(attack(HURT, 1)));
    const out = alignTo(item(byId(attack(HURT, 5), attack(WARD, 2))), theirs);
    expect(list(out).map((p) => p.id)).not.toContain(HURT);
  });

  it("doesn't trust the id when one of two alike was removed", () => {
    const burn = (_id: string, dice: number) =>
      act(_id, 'damage', 'Burn', { damage: dice });
    const theirs = item(byId(burn(HURT, 1), burn(WARD, 2)));
    // The second moved up into the first's id.
    const moved = alignTo(item(byId(burn(HURT, 2))), theirs);
    expect(ids(moved).Burn).toBe(WARD);
    const edited = alignTo(item(byId(burn(HURT, 3))), theirs);
    expect([HURT, WARD]).not.toContain(ids(edited).Burn);
  });

  it('still pairs by id when as many are alike on both sides', () => {
    const mine = item(byId(attack(HURT, 3), attack(WARD, 4)));
    const theirs = item(byId(attack(HURT, 1), attack(WARD, 2)));
    expect(alignTo(mine, theirs)).toEqual(mine);
    expect(list(alignTo(mine, theirs)).map((p) => p.id)).toEqual([HURT, WARD]);
  });

  // A journal page's `title` says how to show it, not what it's called.
  const page = (_id: string, name: string, text: string) => ({
    _id,
    type: 'text',
    name,
    title: { show: true, level: 1 },
    text: { content: text },
  });

  it("names a page by its name, whatever its title's settings", () => {
    const theirs = {
      pages: [page(HURT, 'Towns', 'a'), page(WARD, 'Gods', 'b')],
    };
    const swapped = {
      pages: [page(HURT, 'Gods', 'c'), page(WARD, 'Towns', 'd')],
    };
    expect(ids(alignTo(swapped, theirs))).toEqual({
      Gods: WARD,
      Towns: HURT,
    });
    const ahead = {
      pages: [page(HURT, 'Gods', 'c'), page(WARD, 'Towns', 'd')],
    };
    const out = ids(alignTo(ahead, { pages: [page(HURT, 'Towns', 'a')] }));
    expect(out.Towns).toBe(HURT);
    expect(out.Gods).not.toBe(HURT);
  });

  it("doesn't name an activity by its description's settings", () => {
    const described = act(HURT, 'attack', '', {
      description: { chatFlavor: '' },
    });
    expect(partsIn(item(byId(described)))[0].name).toBe('');
  });

  it('follows an id an activity and an effect share to the right one', () => {
    const refs = {
      riders: { activity: [HURT], effect: [HURT] },
      consumption: { targets: [{ type: 'activityUses', target: HURT }] },
      forward: { activity: HURT },
      effects: [{ _id: HURT }],
    };
    const mine = item(byId(act(HURT, 'forward', 'Relay', refs)), {
      effects: [{ _id: HURT, name: 'Glow' }],
      flags: {
        text: link(`.Activity.${HURT}`) + link(`.ActiveEffect.${HURT}`),
        bare: HURT,
      },
    });
    const theirs = item(byId(act(WARD, 'forward', 'Relay')), {
      effects: [{ _id: GLOW, name: 'Glow' }],
    });
    const out = alignTo(mine, theirs);
    expect(acts(out)[WARD]).toMatchObject({
      riders: { activity: [WARD], effect: [GLOW] },
      consumption: { targets: [{ type: 'activityUses', target: WARD }] },
      forward: { activity: WARD },
      effects: [{ _id: GLOW }],
    });
    expect(out.flags).toEqual({
      text: link(`.Activity.${WARD}`) + link(`.ActiveEffect.${GLOW}`),
      // Nothing says which, and neither keeps the old id.
      bare: WARD,
    });
    // While one does, an id that could be either stays.
    const kept = alignTo(mine, { ...theirs, effects: mine.effects });
    expect((kept.flags as Obj).bare).toBe(HURT);
  });

  it("doesn't trust the id when those alike don't have the same ids", () => {
    // Foundry has the old one and one added ahead of it since.
    const theirs = item(byId(attack(HURT, 1), attack(NEW, 2)));
    const out = alignTo(item(byId(attack(HURT, 3), attack(WARD, 4))), theirs);
    for (const p of list(out)) expect([HURT, NEW]).not.toContain(p.id);
  });

  it('tells two apart by which effect each applies', () => {
    const effects = [
      { _id: GLOW, name: 'Glow' },
      { _id: NEW, name: 'Dim' },
    ];
    const applies = (_id: string, effect: string) =>
      act(_id, 'save', '', { effects: [{ _id: effect }] });
    const theirs = item(byId(applies(HURT, GLOW), applies(WARD, NEW)), {
      effects,
    });
    const mine = item(byId(applies(HURT, NEW), applies(WARD, GLOW)), {
      effects,
    });
    expect(alignTo(mine, theirs)).toEqual({
      ...theirs,
      system: { activities: byId(applies(WARD, NEW), applies(HURT, GLOW)) },
    });
  });

  it('knows two summons that swapped places', () => {
    // A profile's id is made from its activity's.
    const summon = (_id: string, profile: string, uuid: string) =>
      act(_id, 'summon', '', { profiles: [{ _id: profile, uuid }] });
    const one = 'profileofhurt001';
    const two = 'profileofward001';
    const theirs = item(
      byId(summon(HURT, one, 'Actor.crab'), summon(WARD, two, 'Actor.eel')),
    );
    const mine = item(
      byId(summon(HURT, one, 'Actor.eel'), summon(WARD, two, 'Actor.crab')),
    );
    const out = alignTo(mine, theirs);
    expect((acts(out)[HURT] as Obj).profiles).toEqual([
      { _id: two, uuid: 'Actor.crab' },
    ]);
    expect((acts(out)[WARD] as Obj).profiles).toEqual([
      { _id: one, uuid: 'Actor.eel' },
    ]);
  });

  it('pairs the only two of a type, whatever they are called', () => {
    const theirs = item(byId(act(HURT, 'heal', 'Salve')));
    const mine = item(byId(act(WARD, 'heal', 'Balm')));
    expect(ids(alignTo(mine, theirs))).toEqual({ Balm: HURT });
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
    const out = alignTo(mine, theirs);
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
    const listed = alignTo(item([act(WARD, 'save', 'Scald')]), theirs);
    expect(acts(listed)).toEqual([act(HURT, 'save', 'Scald')]);
    const mapped = alignTo(
      item(byId(act(WARD, 'save', 'Scald'))),
      item([act(HURT, 'save', 'Scald')]),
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
    );
    expect(out.flags).toEqual({ text: text(HURT) });
  });
});
