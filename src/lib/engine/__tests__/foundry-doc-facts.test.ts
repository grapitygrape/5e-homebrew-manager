/**
 * The bridge's fact reader ships inside the Foundry module; this imports the
 * module's own file, as foundry-match.test.ts does, so one copy is covered.
 */
import { describe, it, expect } from 'vitest';
import { factsFromFoundry, formatUses } from '../../../../foundry-homebrew-bridge/scripts/lib/facts.js';

/** A level 3 save spell with two damage parts; tests override pieces of it. */
function saveSpell(overrides: Record<string, any> = {}) {
  const parts = overrides.parts ?? [
    { number: 4, denomination: 6, types: ['piercing'], custom: { enabled: false }, scaling: { mode: '', number: 1 } },
    { number: 4, denomination: 12, types: ['necrotic'], scaling: { mode: '' } },
  ];
  return {
    type: 'spell',
    name: 'Test Spell',
    img: overrides.img ?? 'icons/magic/fire/flame.webp',
    system: {
      level: 3,
      school: 'nec',
      activation: { type: 'action', value: null },
      range: { value: '60', units: 'ft' },
      duration: { value: '1', units: 'minute' },
      properties: ['vocal', 'concentration'],
      description: { value: overrides.description ?? '' },
      activities: overrides.activities ?? {
        a1: { type: 'save', save: { ability: ['cha'] }, damage: { parts } },
      },
    },
  };
}

describe('factsFromFoundry: a spell', () => {
  it('reads a save spell with two damage parts', () => {
    const facts = factsFromFoundry(saveSpell());
    expect(facts).toMatchObject({
      level: 3,
      school: 'nec',
      activation: 'action:1',
      range: '60 ft',
      duration: '1 minute',
      concentration: true,
      saves: ['cha'],
      damage: ['4d12', '4d6'],
      damageTypes: ['necrotic', 'piercing'],
      scales: false,
      activities: ['save'],
      unmapped: [],
    });
  });

  it.each([
    ['whole', 1, true],
    ['half', 1, true],
    ['', 3, false],
  ])('scaling mode %j with number %i gives scales %s', (mode, number, scales) => {
    const parts = [{ number: 1, denomination: 6, types: ['fire'], scaling: { mode, number } }];
    expect(factsFromFoundry(saveSpell({ parts })).scales).toBe(scales);
  });

  it('counts a heal activity that scales', () => {
    const activities = {
      a1: { type: 'heal', healing: { number: 2, denomination: 8, types: ['healing'], scaling: { mode: 'whole', number: 2 } } },
    };
    expect(factsFromFoundry(saveSpell({ activities })).scales).toBe(true);
  });

  it('uses a custom formula when it is enabled', () => {
    const parts = [{ custom: { enabled: true, formula: '2d6 + 3' }, types: ['fire'], scaling: { mode: '' } }];
    expect(factsFromFoundry(saveSpell({ parts })).damage).toEqual(['2d6+3']);
  });

  it('adds the bonus to a part that has one', () => {
    const parts = [{ number: 1, denomination: 8, bonus: '5', types: [], scaling: { mode: '' } }];
    expect(factsFromFoundry(saveSpell({ parts })).damage).toEqual(['1d8+5']);
  });

  it('lists inline damage rolls that no activity carries', () => {
    const description =
      '<p>takes [[/damage 1d8 lightning]] and [[/damage formula=2d4 type=fire]]</p>';
    const parts = [{ number: 1, denomination: 8, types: ['lightning'], scaling: { mode: '' } }];
    expect(factsFromFoundry(saveSpell({ description, parts })).textDamage).toEqual(['2d4']);
  });

  it('reads a quoted formula that has spaces in it', () => {
    const description = '<p>[[/damage formula="2d6 + 3" type=fire]]</p>';
    expect(factsFromFoundry(saveSpell({ description, activities: {} })).textDamage).toEqual(['2d6+3']);
  });

  it('reads activities given as an array', () => {
    const facts = factsFromFoundry(saveSpell({ activities: [{ type: 'attack' }] }));
    expect(facts.activities).toEqual(['attack']);
  });

  it('says nothing about scaling for a cantrip', () => {
    const doc = saveSpell();
    doc.system.level = 0;
    expect(factsFromFoundry(doc).scales).toBeUndefined();
  });
});

describe('factsFromFoundry: a feat', () => {
  it('reads cast time, range and duration from the first activity', () => {
    const facts = factsFromFoundry({
      type: 'feat',
      system: {
        activities: {
          a1: {
            type: 'utility',
            activation: { type: 'bonus', value: 1 },
            range: { value: '30', units: 'ft' },
            duration: { value: '1', units: 'minute' },
          },
          a2: { type: 'utility', activation: { type: 'action', value: 1 } },
        },
      },
    });
    expect(facts).toMatchObject({ activation: 'bonus:1', range: '30 ft', duration: '1 minute' });
  });

  it('ignores item-level blocks, which a feat does not have', () => {
    const facts = factsFromFoundry({
      type: 'feat',
      system: { activation: { type: 'action', value: 1 }, activities: {} },
    });
    expect(facts.activation).toBeUndefined();
  });
});

describe('factsFromFoundry: a weapon', () => {
  const weapon = {
    type: 'weapon',
    name: 'Blade',
    img: 'icons/weapons/swords/sword-guard.webp',
    system: {
      damage: {
        base: { number: 1, denomination: 8, types: ['slashing'] },
        versatile: { number: 1, denomination: 10 },
      },
      magicalBonus: 1,
      rarity: 'veryRare',
      attunement: 'required',
      properties: ['fin', 'mgc'],
      uses: { max: '3', recovery: [{ period: 'lr' }] },
    },
  };

  it('reads damage, rarity, attunement, properties and uses', () => {
    const facts = factsFromFoundry(weapon);
    expect(facts).toMatchObject({
      baseDamage: '1d8 slashing',
      versatile: '1d10',
      magicalBonus: 1,
      rarity: 'veryRare',
      attunement: true,
      properties: ['fin', 'mgc'],
      uses: '3/lr',
    });
  });

  it('reads dnd5e 6.1 rarity, kept as a set', () => {
    const { rarity: _, ...system } = weapon.system;
    expect(factsFromFoundry({ ...weapon, system: { ...system, rarities: ['rare'] } }).rarity).toBe(
      'rare',
    );
  });

  it('leaves out what does not apply, and always states activities', () => {
    const facts = factsFromFoundry(weapon);
    expect(facts.level).toBeUndefined();
    expect(facts.scales).toBeUndefined();
    expect(facts.activities).toEqual([]);
  });
});

describe('factsFromFoundry: art', () => {
  it('treats a placeholder as no image', () => {
    expect(factsFromFoundry(saveSpell({ img: 'icons/svg/item-bag.svg' })).img).toBe('');
  });

  it('keeps real art', () => {
    expect(factsFromFoundry(saveSpell()).img).toBe('icons/magic/fire/flame.webp');
  });
});

describe('formatUses', () => {
  it('joins the maximum and the first recovery period', () => {
    expect(formatUses({ max: '3', recovery: [{ period: 'lr' }, { period: 'sr' }] })).toBe('3/lr');
  });

  it('is undefined with no maximum', () => {
    expect(formatUses({ max: '', recovery: [{ period: 'lr' }] })).toBeUndefined();
    expect(formatUses(undefined)).toBeUndefined();
  });
});
