/**
 * Reading a homebrew entry's facts, setting them beside a Foundry copy's, and
 * grouping copies that agree. All pure.
 */
import { describe, it, expect } from 'vitest';
import {
  compareFacts,
  factsFromHomebrew,
  groupCopies,
} from '../foundry/facts.ts';
import type { CopyMatch, Facts } from '../foundry/types.ts';

const facts = (over: Partial<Facts> = {}): Facts => ({
  damage: [],
  textDamage: [],
  damageTypes: [],
  saves: [],
  properties: [],
  unmapped: [],
  ...over,
});

const row = (rows: ReturnType<typeof compareFacts>, fact: string) =>
  rows.find((r) => r.fact === fact);

describe('factsFromHomebrew', () => {
  it('reads a spell', () => {
    const spell = {
      name: 'Bite',
      source: 'HB',
      level: 3,
      school: 'N',
      time: [{ number: 1, unit: 'action' }],
      range: { type: 'point', distance: { type: 'feet', amount: 60 } },
      duration: [
        {
          type: 'timed',
          duration: { type: 'minute', amount: 1 },
          concentration: true,
        },
      ],
      savingThrow: ['charisma'],
      damageInflict: ['necrotic', 'piercing'],
      entries: ['{@damage 4d6} piercing and {@damage 4d12} necrotic'],
      entriesHigherLevel: [{}],
    };
    const f = factsFromHomebrew(spell, 'spell', { spell: [spell] });
    expect(f.level).toBe(3);
    expect(f.school).toBe('nec');
    expect(f.activation).toBe('action:1');
    expect(f.range).toBe('60 ft');
    expect(f.duration).toBe('1 minute');
    expect(f.concentration).toBe(true);
    expect(f.saves).toEqual(['cha']);
    expect(f.damage).toEqual(['4d12', '4d6']);
    expect(f.damageTypes).toEqual(['necrotic', 'piercing']);
    expect(f.textDamage).toEqual([]);
    expect(f.scales).toBe(true);
    expect(f.activities).toBeUndefined();
  });

  it('states upcast scaling only when there is damage or healing to scale', () => {
    const spell = (higher: string) => ({
      name: 'S',
      source: 'HB',
      level: 1,
      entriesHigherLevel: [{ type: 'entries', name: 'Using a Higher-Level Spell Slot', entries: [higher] }],
    });
    const scales = (higher: string) => factsFromHomebrew(spell(higher), 'spell', {}).scales;
    expect(scales('You can target one additional creature for each slot level above 1st.')).toBeUndefined();
    expect(scales('The healing increases by {@scaledice 2d8|1-9|2d8} for each slot level above 1st.')).toBe(true);
  });

  it('reads an item', () => {
    const item = {
      name: 'Fang',
      source: 'HB',
      property: ['F', 'L|XPHB', { uid: 'Psi' }],
      dmg1: '1d6',
      dmgType: 'P',
      rarity: 'very rare',
      reqAttune: true,
      bonusWeapon: '+1',
    };
    const f = factsFromHomebrew(item, 'item', { item: [item] });
    expect(f.properties).toEqual(['fin', 'lgt']);
    expect(f.unmapped).toEqual(['Psi']);
    expect(f.baseDamage).toBe('1d6 piercing');
    expect(f.rarity).toBe('veryRare');
    expect(f.attunement).toBe(true);
    expect(f.magicalBonus).toBe(1);
  });

  it("reads a feat's activation from its first side activity, dnd5e's blank filling the gaps", () => {
    const feat = { name: 'Art', source: 'HB', foundryActivities: [{ type: 'cast', range: { units: 'self' } }] };
    expect(factsFromHomebrew(feat, 'feat', {}).activation).toBe('action:1');
    expect(factsFromHomebrew({ name: 'Art', source: 'HB' }, 'feat', {}).activation).toBeUndefined();
  });

  it('resolves _copy from the same file', () => {
    const base = { name: 'Base', source: 'HB', level: 2 };
    const child = {
      name: 'Child',
      source: 'HB',
      _copy: { name: 'Base', source: 'HB' },
    };
    expect(
      factsFromHomebrew(child, 'spell', { spell: [base, child] }).level,
    ).toBe(2);
    // The parent isn't in this file: nothing inherited, and no throw.
    expect(factsFromHomebrew(child, 'spell', { spell: [child] }).level)
      .toBeUndefined();
  });

  it('takes activity types from foundryActivities, keeping repeats', () => {
    const spell = {
      name: 'Twin',
      source: 'HB',
      level: 1,
      foundryActivities: [{ type: 'save' }, { type: 'attack' }, { type: 'save' }],
    };
    expect(factsFromHomebrew(spell, 'spell', {}).activities).toEqual([
      'attack',
      'save',
      'save',
    ]);
  });

  it('lets foundrySystem override properties and uses', () => {
    const item = {
      name: 'Ring',
      source: 'HB',
      property: ['F'],
      foundrySystem: {
        properties: ['mgc'],
        uses: { max: '3', recovery: [{ period: 'lr' }] },
      },
    };
    const f = factsFromHomebrew(item, 'item', {});
    expect(f.properties).toEqual(['mgc']);
    expect(f.uses).toBe('3/lr');
  });
});

describe('compareFacts', () => {
  it("upcast that doesn't scale is missing", () => {
    const rows = compareFacts(
      facts({ level: 2, scales: true }),
      facts({ level: 2, scales: false }),
      'spell',
    );
    expect(row(rows, 'scales')).toMatchObject({
      fact: 'scales',
      status: 'missing',
      take: 'activities',
    });
  });

  it('damage only as an inline roll is textOnly', () => {
    const rows = compareFacts(
      facts({ damage: ['1d8'] }),
      facts({ damage: [], textDamage: ['1d8'] }),
      'spell',
    );
    expect(row(rows, 'damage')?.status).toBe('textOnly');
  });

  it('a save with no damage is missing', () => {
    const rows = compareFacts(
      facts({ damage: ['4d12', '4d6'] }),
      facts({ damage: [] }),
      'spell',
    );
    expect(row(rows, 'damage')?.status).toBe('missing');
  });

  it('extra Foundry damage differs; equal damage is same', () => {
    const extra = compareFacts(
      facts({ damage: ['1d8'] }),
      facts({ damage: ['1d8', '2d6'] }),
      'spell',
    );
    expect(row(extra, 'damage')?.status).toBe('differs');
    const equal = compareFacts(
      facts({ damage: ['1d8'] }),
      facts({ damage: ['1d8'] }),
      'spell',
    );
    expect(row(equal, 'damage')?.status).toBe('same');
  });

  it('no foundryImg against real art is foundryOnly', () => {
    const rows = compareFacts(
      facts({ img: undefined }),
      facts({ img: 'icons/magic/fire.webp' }),
      'spell',
    );
    expect(row(rows, 'img')).toMatchObject({
      fact: 'img',
      status: 'foundryOnly',
      take: 'img',
    });
  });

  it('a fact the file lacks is foundryOnly, never missing', () => {
    const rows = compareFacts(
      facts({ level: 1 }),
      facts({ level: 1, range: '60 ft', saves: ['dex'] }),
      'spell',
    );
    expect(row(rows, 'range')?.status).toBe('foundryOnly');
    expect(row(rows, 'saves')?.status).toBe('foundryOnly');
  });

  it('unmapped property has no equivalent and nothing to take', () => {
    const rows = compareFacts(
      facts({ unmapped: ['Psi'] }),
      facts(),
      'item',
    );
    const r = row(rows, 'unmapped');
    expect(r).toMatchObject({ fact: 'unmapped', file: 'Psi', status: 'noEquivalent' });
    expect(r).not.toHaveProperty('take');
  });

  it('silent facts make no row', () => {
    const rows = compareFacts(facts(), facts(), 'feat');
    expect(row(rows, 'damage')).toBeUndefined();
    expect(rows).toEqual([]);
  });

  it('identical facts are all same', () => {
    const f = facts({
      img: 'icons/magic/fire.webp',
      level: 3,
      school: 'evo',
      activation: 'action:1',
      range: '150 ft',
      duration: 'inst',
      concentration: false,
      damage: ['8d6'],
      damageTypes: ['fire'],
      saves: ['dex'],
      scales: true,
      activities: ['save'],
    });
    const rows = compareFacts(f, { ...f }, 'spell');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.status === 'same')).toBe(true);
    // Activities alike in type can still differ in effects, so they stay takeable.
    expect(rows.filter((r) => 'take' in r).map((r) => r.fact)).toEqual(['activities']);
  });

  it("offers no take for art or uses Foundry doesn't have", () => {
    const rows = compareFacts(
      facts({ img: 'icons/magic/fire.webp', uses: '3/lr' }),
      facts({ img: '' }),
      'item',
    );
    expect(row(rows, 'img')).toMatchObject({ status: 'missing' });
    expect(row(rows, 'img')).not.toHaveProperty('take');
    expect(row(rows, 'uses')).toMatchObject({ status: 'missing' });
    expect(row(rows, 'uses')).not.toHaveProperty('take');
  });

  it('orders rows by kind', () => {
    const f = facts({ img: 'icons/a.webp', rarity: 'rare', level: 1, activation: 'bonus:1' });
    const names = (type: string) =>
      compareFacts(f, { ...f }, type).map((r) => r.fact);
    expect(names('item')).toEqual(['rarity', 'img']);
    expect(names('spell')).toEqual(['level', 'activation', 'img']);
    expect(names('classFeature')).toEqual(['activation', 'img']);
  });

  it('shows arrays joined and booleans as yes/no', () => {
    const rows = compareFacts(
      facts({ concentration: true, saves: ['dex', 'wis'] }),
      facts({ concentration: false }),
      'spell',
    );
    expect(row(rows, 'concentration')).toMatchObject({ file: 'yes', foundry: 'no' });
    expect(row(rows, 'saves')).toMatchObject({ file: 'dex, wis', foundry: '' });
  });

  it('ignores Foundry properties the file cannot state', () => {
    const file = factsFromHomebrew(
      { name: 'Fang', source: 'HB', property: ['F'] },
      'item',
      {},
    );
    const rows = compareFacts(file, facts({ properties: ['fin', 'mgc'] }), 'item');
    expect(row(rows, 'properties')).toMatchObject({
      status: 'same',
      foundry: 'fin',
    });
  });

  it('compares every property when the file states dnd5e keys', () => {
    const file = factsFromHomebrew(
      { name: 'Fang', source: 'HB', foundrySystem: { properties: ['fin'] } },
      'item',
      {},
    );
    const rows = compareFacts(file, facts({ properties: ['fin', 'mgc'] }), 'item');
    expect(row(rows, 'properties')).toMatchObject({
      status: 'differs',
      foundry: 'fin, mgc',
    });
  });

  it('a spell with no duration is foundryOnly for concentration, not "no"', () => {
    const file = factsFromHomebrew({ name: 'Bare', source: 'HB', level: 1 }, 'spell', {});
    const rows = compareFacts(file, facts({ level: 1, concentration: true }), 'spell');
    expect(row(rows, 'concentration')).toMatchObject({
      fact: 'concentration',
      status: 'foundryOnly',
    });
  });

  it('an item with no reqAttune is foundryOnly for attunement', () => {
    const file = factsFromHomebrew({ name: 'Bare', source: 'HB' }, 'item', {});
    const rows = compareFacts(file, facts({ attunement: true }), 'item');
    expect(row(rows, 'attunement')).toMatchObject({
      fact: 'attunement',
      status: 'foundryOnly',
    });
  });

  it('reqAttune false states no attunement', () => {
    const file = factsFromHomebrew({ name: 'Plain', source: 'HB', reqAttune: false }, 'item', {});
    expect(file.attunement).toBe(false);
  });

  it('item takes: properties, base damage, versatile, uses', () => {
    const rows = compareFacts(
      facts({ properties: ['fin'], baseDamage: '1d6 piercing', versatile: '1d8', uses: '3/lr' }),
      facts({ properties: ['lgt'], baseDamage: '1d8 piercing', versatile: '1d10', uses: '1/sr' }),
      'item',
    );
    expect(row(rows, 'properties')?.take).toBe('system:properties');
    expect(row(rows, 'baseDamage')?.take).toBe('system:damage.base');
    expect(row(rows, 'versatile')?.take).toBe('system:damage.versatile');
    expect(row(rows, 'uses')?.take).toBe('system:uses');
  });
});

describe('groupCopies', () => {
  const copy = (uuid: string, over: Partial<Facts> = {}): CopyMatch => ({
    uuid,
    name: 'Fireball',
    docType: 'spell',
    pack: 'world',
    packLabel: 'world',
    matchKind: 'exact',
    score: 1,
    typeMatch: true,
    img: '',
    hasImage: false,
    hasDescription: true,
    descriptionChars: 10,
    activityCount: 0,
    activityTypes: [],
    source: 'HB',
    where: { kind: 'world', label: 'World' },
    facts: facts({ level: 3, ...over }),
  });

  it('groups identical copies', () => {
    const groups = groupCopies([
      copy('a'),
      copy('b', { range: '60 ft' }),
      copy('c'),
      copy('d'),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0].copies.map((c) => c.uuid)).toEqual(['a', 'c', 'd']);
    expect(groups[1].copies.map((c) => c.uuid)).toEqual(['b']);
  });
});
