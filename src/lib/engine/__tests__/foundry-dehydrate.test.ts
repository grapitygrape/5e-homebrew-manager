/**
 * The bridge's dehydrate rules ship inside the Foundry module; this imports the
 * module's own file, as foundry-doc-facts.test.ts does, so one copy is covered.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { loadSchemaDir, localSource, ROOT } from '../../../../scripts/lib/config.ts';
import { createSchemaValidator } from '../audit/schema-validate.ts';
import { sparse, activityRefs, dehydrateCopy, withItemBlocks } from '../../../../foundry-homebrew-bridge/scripts/lib/dehydrate.js';

const BLANKS: Record<string, any> = {
  save: { type: 'save', save: { ability: [] } },
  enchant: { type: 'enchant', effects: [] },
  summon: { type: 'summon', profiles: [] },
  transform: { type: 'transform', profiles: [] },
  cast: { type: 'cast', spell: { uuid: null } },
  forward: { type: 'forward', activity: { id: '' } },
  utility: { type: 'utility' },
};

/** dnd5e 6.1.0's Longstrider effect (packs/_source/spells/1st-level/longstrider.yml), as toObject gives it. */
const LONGSTRIDER_EFFECT = {
  name: 'Longstrider',
  img: 'icons/skills/movement/feet-winged-boots-brown.webp',
  origin: 'Compendium.dnd5e.spells.Item.B0pnIcc52O6G8hi8',
  transfer: false,
  _id: 'hfN31FqOkSYoQVz3',
  type: 'base',
  system: {
    changes: [{ key: 'system.attributes.movement.bonus', value: 10, priority: null, type: 'add' }],
  },
  disabled: false,
  duration: { value: null, units: 'seconds', expiry: null, expired: false },
  description: '<p>Your speed increases by 10 feet until the spell ends.</p>',
  tint: '#ffffff',
  statuses: [],
  sort: 0,
  flags: { dnd5e: { riders: { statuses: [] } } },
  _stats: { coreVersion: '14.367', systemId: 'dnd5e', systemVersion: '5.3.0' },
  start: null,
  showIcon: 1,
  folder: null,
};

const longstrider = () =>
  run([{ _id: 'dnd5eactivity000', type: 'utility', name: 'Cast', effects: [{ _id: 'hfN31FqOkSYoQVz3' }] }], [
    LONGSTRIDER_EFFECT,
  ]);

function run(activities: any, effects: any[] = [], tags: Record<string, string | null> = {}, itemSystem?: any) {
  return dehydrateCopy({ activities, effects, blanks: BLANKS, tags, itemSystem });
}

describe('sparse', () => {
  it('keeps only what differs', () => {
    const value = { a: 1, b: { c: 2, d: 3 }, e: [1] };
    const blank = { a: 1, b: { c: 2, d: 0 }, e: [1] };
    expect(sparse(value, blank)).toEqual({ b: { d: 3 } });
  });

  it('is undefined when nothing differs, and keeps a changed array whole', () => {
    expect(sparse({ a: { b: 1 } }, { a: { b: 1 } })).toBeUndefined();
    expect(sparse({ e: [1, 2] }, { e: [1] })).toEqual({ e: [1, 2] });
  });
});

describe('dehydrateCopy', () => {
  it('drops blocks the spell supplies, and housekeeping', () => {
    const out = run(
      {
        act1: {
          _id: 'act1',
          type: 'save',
          sort: 0,
          flags: {},
          activation: { type: 'action', override: false },
          save: { ability: ['dex'] },
        },
      },
      [],
      {},
      { activation: { type: 'action', value: 1 } },
    );
    expect(out.activities).toEqual([{ type: 'save', save: { ability: ['dex'] } }]);
    expect(out.blocked).toEqual([]);
  });

  it("keeps a feat activity's range, since a feat has none to inherit", () => {
    const out = run([{ _id: 'a', type: 'cast', range: { units: 'self', override: false } }], [], {}, {});
    expect(out.activities[0].range).toEqual({ units: 'self', override: false });
  });

  it('keeps only the chat flavor of a description, as a dotted key', () => {
    const description = { chatFlavor: 'Frost bites.', value: '<p>@UUID[Actor.x]{Bob} shivers.</p>' };
    const out = run([{ _id: 'a', type: 'save', description }, { _id: 'b', type: 'save', description: { value: '<p>x</p>' } }]);
    expect(out.activities[0]).toEqual({ type: 'save', 'description.chatFlavor': 'Frost bites.' });
    expect(out.activities[1]).toEqual({ type: 'save' });
  });

  it('drops activity and effect art only one world has, and counts it', () => {
    const out = run(
      [
        { _id: 'a', type: 'save', img: 'modules/kcll/art/a.webp', effects: [{ _id: 'eff1' }] },
        { _id: 'b', type: 'save', img: 'icons/magic/b.webp' },
      ],
      [{ _id: 'eff1', name: 'Chill', img: 'worlds/w/chill.png' }],
    );
    expect(out.activities[0]).not.toHaveProperty('img');
    expect(out.activities[1].img).toBe('icons/magic/b.webp');
    expect(out.effects[0]).toEqual({ foundryId: 'eff1', name: 'Chill' });
    expect(out.droppedImages).toBe(2);
  });

  it("gives a cast activity its spell's art, which Plutonium would replace with the cast icon", () => {
    const spell = { uuid: 'Compendium.dnd5e.spells.Item.mi' };
    const world = { uuid: 'Compendium.kcll.spells.Item.x' };
    const out = dehydrateCopy({
      activities: [
        { _id: 'a', type: 'cast', spell },
        { _id: 'b', type: 'cast', spell: world },
      ],
      effects: [],
      blanks: BLANKS,
      tags: { [spell.uuid]: '@spell[Minor Illusion|PHB]', [world.uuid]: '@spell[Zap|KCLL]' },
      refImgs: { [spell.uuid]: 'icons/magic/control/illusion.webp', [world.uuid]: 'modules/kcll/zap.webp' },
    });
    expect(out.activities[0].img).toBe('icons/magic/control/illusion.webp');
    expect(out.activities[1]).not.toHaveProperty('img');
  });

  it("drops an activity's spent uses and blocks a consumed item named by id", () => {
    const out = run([
      {
        _id: 'a',
        type: 'save',
        name: 'Flurry',
        uses: { spent: 1, max: '2' },
        consumption: {
          targets: [
            { type: 'itemUses', target: 'kQ3xWv7bN0pLm2Rt', value: '1' },
            { type: 'itemUses', target: '', value: '1' },
            { type: 'attribute', target: 'resources.primary.value', value: '1' },
          ],
        },
      },
    ]);
    expect(out.activities[0].uses).toEqual({ max: '2' });
    expect(out.blocked).toEqual([
      { activity: 'Flurry', reason: 'consumption.targets.0.target points at another item on its sheet' },
    ]);
  });

  it('keeps an activation block the activity overrides', () => {
    const out = run([{ _id: 'a', type: 'save', activation: { type: 'bonus', override: true } }]);
    expect(out.activities[0].activation).toEqual({ type: 'bonus', override: true });
  });

  it('links effects and riders by foundryId', () => {
    const out = run(
      [
        { _id: 'act1', type: 'enchant', effects: [{ _id: 'eff1', riders: { activity: ['act2'], effect: [], item: [] } }] },
        { _id: 'act2', type: 'save', save: { ability: ['wis'] } },
      ],
      [{ _id: 'eff1', _stats: { x: 1 }, origin: 'Item.x', sort: 0, type: 'base', name: 'Gift', changes: [], flags: {} }],
    );
    expect(out.activities[0]).toEqual({
      type: 'enchant',
      effects: [{ foundryId: 'eff1', riders: { activity: [{ foundryId: 'act2' }] } }],
    });
    expect(out.activities[1]).toEqual({ type: 'save', foundryId: 'act2', save: { ability: ['wis'] } });
    expect(out.effects).toEqual([{ foundryId: 'eff1', name: 'Gift', changes: [] }]);
    expect(out.effects[0]).not.toHaveProperty('_id');
  });

  it('writes a forward activity as a foundryId link', () => {
    const out = run([
      { _id: 'f1', type: 'forward', activity: { id: 'act2' } },
      { _id: 'act2', type: 'save' },
    ]);
    expect(out.activities[0].activity).toEqual({ foundryId: 'act2' });
    expect(out.activities[1].foundryId).toBe('act2');
    expect(out.activities[0]).not.toHaveProperty('foundryId');
  });

  it('keeps activity order for an id-keyed object', () => {
    const out = run({ b: { type: 'save', name: 'second-key-first' }, a: { type: 'save', name: 'x' } });
    expect(out.activities.map((a: any) => a.name)).toEqual(['second-key-first', 'x']);
  });

  it('leaves out effects no activity applies', () => {
    const out = run(
      [{ _id: 'act1', type: 'enchant', effects: [{ _id: 'eff1' }] }],
      [
        { _id: 'eff1', name: 'Applied' },
        { _id: 'eff9', name: 'Passive', transfer: true },
      ],
    );
    expect(out.effects.map((e: any) => e.foundryId)).toEqual(['eff1']);
  });

  it('converts a summon profile', () => {
    const uuid = 'Compendium.brew.monsters.Actor.x';
    const out = run(
      [{ _id: 's', type: 'summon', name: 'Call Bird', profiles: [{ uuid, count: '1' }] }],
      [],
      { [uuid]: '@creature[Clockwork Bird|MyHomebrew]' },
    );
    expect(out.activities[0].profiles[0].uuid).toBe('@creature[Clockwork Bird|MyHomebrew]');
    expect(out.blocked).toEqual([]);
  });

  it('blocks a world-only reference', () => {
    const uuid = 'Actor.abc123';
    const out = run([{ _id: 's', type: 'summon', name: 'Call Bird', profiles: [{ uuid }] }], [], { [uuid]: null });
    expect(out.blocked).toEqual([{ activity: 'Call Bird', reason: 'points at an actor with no 5etools source' }]);
  });

  it('blocks an unconvertible uuid', () => {
    const uuid = 'Actor.abc123';
    const out = run([{ _id: 't', type: 'transform', name: 'Wild Shape', profiles: [{ uuid }] }], [], { [uuid]: '@creature[Wolf|MM]' });
    expect(out.blocked).toHaveLength(1);
    expect(out.blocked[0].activity).toBe('Wild Shape');
    expect(out.blocked[0].reason).toContain('profiles.0.uuid');
  });

  it('converts a cast spell and blocks one with no source', () => {
    const uuid = 'Compendium.brew.spells.Item.x';
    const ok = run([{ _id: 'c', type: 'cast', spell: { uuid } }], [], { [uuid]: '@spell[Fire Bolt|MyHomebrew]' });
    expect(ok.activities[0].spell.uuid).toBe('@spell[Fire Bolt|MyHomebrew]');
    const no = run([{ _id: 'c', type: 'cast', name: 'Cast It', spell: { uuid } }], [], { [uuid]: null });
    expect(no.blocked).toEqual([{ activity: 'Cast It', reason: 'spell.uuid points at a document with no 5etools source' }]);
  });

  it('blocks an activity type dnd5e has no blank for', () => {
    const out = run([{ _id: 'x', type: 'mystery', name: 'Odd' }]);
    expect(out.blocked).toEqual([{ activity: 'Odd', reason: 'dnd5e has no mystery activity here' }]);
    expect(out.activities).toEqual([{ type: 'mystery', name: 'Odd' }]);
  });

  it('blocks an item rider', () => {
    const out = run([{ _id: 'e', type: 'enchant', name: 'Ench', effects: [{ _id: 'eff1', riders: { item: ['Item.zzz'] } }] }]);
    expect(out.blocked).toHaveLength(1);
    expect(out.blocked[0].reason).toContain('effects.0.riders.item.0');
  });
});

describe('array elements', () => {
  const uuid = 'Compendium.brew.monsters.Actor.x';
  const summon = () =>
    run(
      [
        {
          _id: 's',
          type: 'summon',
          name: 'Call Bird',
          profiles: [
            { _id: 'p1', name: '', count: '1', cr: '', types: [], sizes: [], level: { min: null, max: null }, uuid },
          ],
        },
      ],
      [],
      { [uuid]: '@creature[Clockwork Bird|MyHomebrew]' },
    );

  it('drops ids and empty values from a summon profile', () => {
    expect(summon().activities[0].profiles).toEqual([{ count: '1', uuid: '@creature[Clockwork Bird|MyHomebrew]' }]);
  });

  it('drops empty values from a damage part, keeping the primitives arrays', () => {
    const part = {
      number: 2,
      denomination: 6,
      bonus: '',
      types: ['fire'],
      custom: { enabled: false, formula: '' },
      scaling: { mode: 'whole', number: 1, formula: '' },
    };
    const out = run([{ _id: 'a', type: 'save', save: { ability: ['dex'] }, damage: { parts: [part] } }]);
    expect(out.activities[0].damage.parts).toEqual([
      { number: 2, denomination: 6, types: ['fire'], custom: { enabled: false }, scaling: { mode: 'whole', number: 1 } },
    ]);
    expect(out.activities[0].save.ability).toEqual(['dex']);
  });

  it('keeps an element that comes out empty', () => {
    const out = run([{ _id: 's', type: 'summon', profiles: [{ _id: 'p1', name: '', types: [] }] }]);
    expect(out.activities[0].profiles).toEqual([{}]);
  });

  it('keeps false and 0 values', () => {
    const out = run([{ _id: 's', type: 'summon', profiles: [{ _id: 'p1', count: 0, flag: false }] }]);
    expect(out.activities[0].profiles).toEqual([{ count: 0, flag: false }]);
  });

  it('keeps an effect change row value, drops its id and null keys', () => {
    const out = run(
      [{ _id: 'act1', type: 'enchant', effects: [{ _id: 'eff1' }] }],
      [{ _id: 'eff1', name: 'Ward', changes: [{ _id: 'c1', key: 'system.attributes.ac.bonus', mode: 2, value: '', priority: null }] }],
    );
    expect(out.effects[0].changes).toEqual([{ key: 'system.attributes.ac.bonus', mode: 2, value: '' }]);
  });

  it('reads a Foundry 14 effect: changes under system, type as mode, false flags left out', () => {
    expect(longstrider().effects).toEqual([
      {
        foundryId: 'hfN31FqOkSYoQVz3',
        name: 'Longstrider',
        img: 'icons/skills/movement/feet-winged-boots-brown.webp',
        duration: { value: null, units: 'seconds', expiry: null, expired: false },
        statuses: [],
        description: '<p>Your speed increases by 10 feet until the spell ends.</p>',
        flags: { dnd5e: { riders: { statuses: [] } } },
        changes: [{ key: 'system.attributes.movement.bonus', mode: 'add', value: 10 }],
      },
    ]);
  });

  it('keeps an enchantment and its phase, and skips a row that is not an object', () => {
    const out = run(
      [{ _id: 'e', type: 'enchant', effects: [{ _id: 'eff1' }] }],
      [
        {
          _id: 'eff1',
          type: 'enchantment',
          disabled: true,
          system: { changes: [null, { key: 'system.description.value', type: 'override', value: '{}', phase: 'initial', priority: null }] },
        },
      ],
    );
    expect(out.effects[0]).toEqual({
      foundryId: 'eff1',
      disabled: true,
      type: 'enchantment',
      changes: [{ key: 'system.description.value', mode: 'override', value: '{}', phase: 'initial' }],
    });
  });

  it('leaves effect links and rider links as they were', () => {
    const out = run([
      { _id: 'act1', type: 'enchant', effects: [{ _id: 'eff1', riders: { activity: ['act2'] } }] },
      { _id: 'act2', type: 'save' },
    ]);
    expect(out.activities[0].effects).toEqual([{ foundryId: 'eff1', riders: { activity: [{ foundryId: 'act2' }] } }]);
  });

  // Skipped, like `npm run audit -- --if-configured`, with no local schemas.
  const schemaDir = localSource('schema');
  // Compiling the schemas takes seconds, so do it once at load, outside the
  // per-test timeout (as the guide test does).
  const validator =
    'dir' in schemaDir ? createSchemaValidator(loadSchemaDir(schemaDir.dir).schemas) : undefined;
  /** A guide spell carrying `extra`, validated against the brew schemas. */
  function validateSpell(extra: Record<string, unknown>) {
    if (!validator) return [];
    const guide = fs.readFileSync(path.join(ROOT, 'guides', 'foundry-fields-reference.md'), 'utf8');
    const spell = [...guide.matchAll(/```json\r?\n([\s\S]*?)```/g)]
      .map((m) => JSON.parse(m[1]))
      .find((e) => 'school' in e);
    const entry = { ...spell, ...extra };
    if (!('foundryEffects' in extra)) delete entry.foundryEffects;
    const doc = {
      _meta: {
        sources: [{ json: 'MyHomebrew', abbreviation: 'MHB', full: 'My Homebrew', version: '1.0.0' }],
        dateAdded: 1768435200,
        dateLastModified: 1768435200,
        edition: 'classic',
      },
      spell: [entry],
    };
    return validator.validate(doc, 'brew').map((i) => `${i.pointer}: ${i.message}`);
  }

  it.skipIf(!('dir' in schemaDir))('a summon spell validates against the brew schema', () => {
    expect(validateSpell({ foundryActivities: summon().activities })).toEqual([]);
  });

  it.skipIf(!('dir' in schemaDir))('a Longstrider merge validates against the brew schema', () => {
    const out = longstrider();
    expect(validateSpell({ foundryActivities: out.activities, foundryEffects: out.effects })).toEqual([]);
  });
});

describe('activityRefs', () => {
  it('lists every uuid with its path and activity', () => {
    const refs = activityRefs([
      { type: 'summon', name: 'Call', profiles: [{ uuid: 'Actor.a' }, { uuid: null }] },
      { type: 'cast', spell: { uuid: 'Item.b' } },
      { type: 'enchant', effects: [{ _id: 'e', riders: { item: ['Item.c'] } }] },
    ]);
    expect(refs).toEqual([
      { uuid: 'Actor.a', path: 'profiles.0.uuid', activity: 'Call' },
      { uuid: 'Item.b', path: 'spell.uuid', activity: 'cast' },
      { uuid: 'Item.c', path: 'effects.0.riders.item.0', activity: 'enchant' },
    ]);
  });
});

describe('withItemBlocks', () => {
  it("shows the spell's range unless the activity overrides it", () => {
    const [plain, own] = withItemBlocks(
      [
        { type: 'save', range: { units: 'self', override: false } },
        { type: 'save', range: { value: '30', units: 'ft', override: true } },
      ],
      { range: { value: '120', units: 'ft' } },
    );
    expect(plain.range).toMatchObject({ value: '120', units: 'ft' });
    expect(own.range).toMatchObject({ value: '30', units: 'ft' });
  });
});
