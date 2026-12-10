/**
 * Merging a chosen Foundry copy's data into an entry's foundry fields. Pure.
 */
import { describe, it, expect } from 'vitest';
import { isPortableImg, pullIntoEntity, pullIntoFile } from '../foundry/pull.ts';
import { mergeIntoBrew } from '../audit/brew-merge.ts';
import type { DehydratedCopy } from '../foundry/types.ts';

const copy = (over: Partial<DehydratedCopy> = {}): DehydratedCopy => ({
  img: 'icons/magic/fire/flame.webp',
  activities: [],
  effects: [],
  blocked: [],
  system: {},
  ...over,
});

const ids = (list: unknown) =>
  (list as { foundryId: string }[]).map((e) => e.foundryId);

describe('isPortableImg', () => {
  it('takes core and dnd5e paths', () => {
    expect(isPortableImg('icons/magic/fire/flame.webp')).toBe(true);
    expect(isPortableImg('systems/dnd5e/icons/svg/schools/evocation.svg')).toBe(
      true,
    );
  });

  it('takes art on the web', () => {
    expect(isPortableImg('https://raw.githubusercontent.com/x/potion.png')).toBe(true);
  });

  it('refuses module, ddb and world paths', () => {
    expect(isPortableImg('modules/kcll/art/x.webp')).toBe(false);
    expect(isPortableImg('ddb-images/x.png')).toBe(false);
    expect(isPortableImg('worlds/w/x.png')).toBe(false);
  });
});

describe('pullIntoEntity', () => {
  const picks = { img: false, activities: false, system: [] };

  it('takes art', () => {
    const r = pullIntoEntity({ name: 'A' }, copy(), { ...picks, img: true });
    expect(r.entity.foundryImg).toBe('icons/magic/fire/flame.webp');
    expect(r.changed).toEqual(['foundryImg']);
  });

  it('refuses art that is not portable, saying where it lives', () => {
    expect(() =>
      pullIntoEntity({ name: 'A' }, copy({ img: 'modules/kcll/art/x.webp' }), {
        ...picks,
        img: true,
      }),
    ).toThrow(/modules\//);
  });

  it('does not touch the input entity', () => {
    const entity = { name: 'A' };
    pullIntoEntity(entity, copy(), { ...picks, img: true });
    expect(entity).toEqual({ name: 'A' });
  });

  it('keeps existing keys in place and puts new foundry keys last', () => {
    const r = pullIntoEntity(
      { name: 'A', foundryImg: 'icons/old.webp', source: 'S' },
      copy({ activities: [{ type: 'utility' }] }),
      { ...picks, img: true, activities: true },
    );
    expect(Object.keys(r.entity)).toEqual([
      'name',
      'foundryImg',
      'source',
      'foundryActivities',
    ]);
    expect(r.changed).toEqual(['foundryImg', 'foundryActivities']);
  });

  it('replaces activities and keeps a passive effect', () => {
    const entity = {
      foundryActivities: [{ type: 'utility', effects: [{ foundryId: 'old1' }] }],
      foundryEffects: [{ foundryId: 'old1' }, { foundryId: 'passive' }],
    };
    const r = pullIntoEntity(
      entity,
      copy({
        activities: [{ type: 'save', effects: [{ foundryId: 'eff1' }] }],
        effects: [{ foundryId: 'eff1' }],
      }),
      { ...picks, activities: true },
    );
    expect(r.entity.foundryActivities).toEqual([
      { type: 'save', effects: [{ foundryId: 'eff1' }] },
    ]);
    expect(ids(r.entity.foundryEffects)).toEqual(['passive', 'eff1']);
    expect(r.changed).toEqual(['foundryActivities', 'foundryEffects']);
  });

  it('counts an effect an old activity applies through a rider as referenced', () => {
    const entity = {
      foundryActivities: [
        {
          type: 'save',
          effects: [{ foundryId: 'main', riders: { effect: [{ foundryId: 'rider' }] } }],
        },
      ],
      foundryEffects: [
        { foundryId: 'main' },
        { foundryId: 'rider' },
        { foundryId: 'passive' },
      ],
    };
    const r = pullIntoEntity(entity, copy({ activities: [{ type: 'utility' }] }), {
      ...picks,
      activities: true,
    });
    expect(ids(r.entity.foundryEffects)).toEqual(['passive']);
  });

  it('deletes foundryEffects when nothing is left', () => {
    const entity = {
      name: 'A',
      foundryActivities: [{ type: 'save', effects: [{ foundryId: 'old1' }] }],
      foundryEffects: [{ foundryId: 'old1' }],
    };
    const r = pullIntoEntity(entity, copy({ activities: [{ type: 'utility' }] }), {
      ...picks,
      activities: true,
    });
    expect('foundryEffects' in r.entity).toBe(false);
    expect(r.entity.foundryActivities).toEqual([{ type: 'utility' }]);
    expect(r.changed).toEqual(['foundryActivities', 'foundryEffects']);
  });

  it('refuses blocked activities, giving the reason', () => {
    expect(() =>
      pullIntoEntity(
        { name: 'A' },
        copy({ blocked: [{ activity: 'Cast', reason: 'spell is in a world pack' }] }),
        { ...picks, activities: true },
      ),
    ).toThrow(/spell is in a world pack/);
  });

  it('sets a nested system path and keeps the other keys', () => {
    const entity = { foundrySystem: { uses: { max: '1' } } };
    const r = pullIntoEntity(
      entity,
      copy({ system: { 'damage.base': { number: 1, denomination: 8 } } }),
      { ...picks, system: ['damage.base'] },
    );
    expect(r.entity.foundrySystem).toEqual({
      uses: { max: '1' },
      damage: { base: { number: 1, denomination: 8 } },
    });
    expect(r.changed).toEqual(['foundrySystem']);
  });

  it('adds a sibling under a nested key already there', () => {
    const entity = { foundrySystem: { damage: { base: { number: 1 } } } };
    const r = pullIntoEntity(
      entity,
      copy({ system: { 'damage.versatile': { number: 2 } } }),
      { ...picks, system: ['damage.versatile'] },
    );
    expect(r.entity.foundrySystem).toEqual({
      damage: { base: { number: 1 }, versatile: { number: 2 } },
    });
  });

  it("leaves out the copy's spent uses", () => {
    const uses = { max: '3', spent: 2, recovery: [{ period: 'lr', type: 'recoverAll' }] };
    const r = pullIntoEntity({}, copy({ system: { uses } }), { ...picks, system: ['uses'] });
    expect(r.entity.foundrySystem).toEqual({ uses: { max: '3', recovery: [{ period: 'lr', type: 'recoverAll' }] } });
  });

  it('writes a top-level system path as is', () => {
    const r = pullIntoEntity(
      {},
      copy({ system: { properties: ['mgc'] } }),
      { ...picks, system: ['properties'] },
    );
    expect(r.entity.foundrySystem).toEqual({ properties: ['mgc'] });
  });
});

describe('pullIntoFile: a subclass feature', () => {
  // Two features share a name at different levels, as Quartzhound's do.
  const feature = (level: number) => ({
    name: 'Archetype Exploits',
    source: 'LLABE',
    className: 'Alternate Barbarian',
    classSource: 'LLAB',
    subclassShortName: 'Inferno',
    subclassSource: 'LLABE',
    level,
    entries: ['...'],
  });
  const record = (level: number, activities: unknown[]) => ({
    ...feature(level),
    entries: undefined,
    activities,
  });
  const picks = { img: true, activities: true, system: [] };

  it('keeps art on the feature and writes the rest to its side record', () => {
    const r = pullIntoFile(feature(5), 'subclassFeature', {}, copy({ activities: [{ type: 'save' }] }), picks);
    expect(r.entity).not.toHaveProperty('foundryActivities');
    expect(r.entity.foundryImg).toBe('icons/magic/fire/flame.webp');
    expect(r.side?.prop).toBe('foundrySubclassFeature');
    expect(r.side?.record).toEqual({
      name: 'Archetype Exploits',
      source: 'LLABE',
      className: 'Alternate Barbarian',
      classSource: 'LLAB',
      level: 5,
      subclassShortName: 'Inferno',
      subclassSource: 'LLABE',
      activities: [{ type: 'save' }],
    });
  });

  it('replaces only the record for its own level', () => {
    const old5 = JSON.parse(JSON.stringify(record(5, [{ type: 'utility' }])));
    const doc = {
      subclassFeature: [feature(5), feature(9)],
      foundrySubclassFeature: [old5, record(9, [{ type: 'utility' }])],
    };
    const raw = JSON.stringify(doc, null, '	');
    const r = pullIntoFile(feature(9), 'subclassFeature', doc, copy({ activities: [{ type: 'save' }] }), picks);
    const { text } = mergeIntoBrew(raw, { props: { [r.side!.prop]: [r.side!.record] }, meta: null, ignored: [] });
    const out = JSON.parse(text).foundrySubclassFeature;
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual(old5);
    expect(out[1].activities).toEqual([{ type: 'save' }]);
  });
});
