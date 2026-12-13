/**
 * The Foundry exporter for spells: what readSpell reads from site data and
 * printed text, and the dnd5e item spellToFoundry makes of it. The spells here
 * are made up; their wording follows the patterns real books print.
 */
import { describe, it, expect } from 'vitest';
import { readSpell } from '../export/read/spell.ts';
import { damageRolls, healingRoll, parseDice } from '../export/read/dice.ts';
import { sentences, untag } from '../export/read/text.ts';
import { blocks } from '../export/foundry/html.ts';
import { stableId } from '../export/foundry/ids.ts';
import {
  exportForFoundry,
  exportableTypes,
  writeBatches,
  defaultPackLabel,
} from '../export/foundry/index.ts';
import { spellToFoundry } from '../export/foundry/spell.ts';
import { compareSpell, compareSpells } from '../export/foundry/compare.ts';
import type { FoundryExportContext } from '../export/foundry/types.ts';

const ctx: FoundryExportContext = {
  source: { json: 'TestBook', abbreviation: 'TB', full: 'Test Book' },
  rules: '2014',
  world: {
    spellProperties: [
      'vocal',
      'somatic',
      'material',
      'concentration',
      'ritual',
      'blighted',
    ],
    statuses: ['blinded', 'paralyzed', 'prone'],
  },
};

const emberBurst = {
  name: 'Ember Burst',
  source: 'TestBook',
  page: 12,
  level: 3,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 120 } },
  components: {
    v: true,
    s: true,
    m: {
      text: 'a pinch of ash worth 50 gp, which the spell consumes',
      cost: 5000,
      consume: true,
    },
  },
  duration: [{ type: 'instant' }],
  savingThrow: ['dexterity'],
  damageInflict: ['fire'],
  entries: [
    'Sparks gather at a point you choose within range and burst. Each creature in a 15-foot-radius sphere centered on that point must make a Dexterity saving throw. A creature takes {@damage 6d6} fire damage on a failed save, or half as much damage on a successful one.',
  ],
  entriesHigherLevel: [
    {
      type: 'entries',
      name: 'At Higher Levels',
      entries: [
        'When you cast this spell using a spell slot of 4th level or higher, the damage increases by {@scaledamage 6d6|3-9|1d6} for each slot level above 3rd.',
      ],
    },
  ],
};

const stillHand = {
  name: 'Still Hand',
  source: 'TestBook',
  level: 2,
  school: 'E',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 60 } },
  components: { v: true, s: true, m: 'a small iron nail' },
  duration: [
    {
      type: 'timed',
      duration: { type: 'minute', amount: 1 },
      concentration: true,
    },
  ],
  savingThrow: ['wisdom'],
  entries: [
    'Choose a creature you can see within range. The target must succeed on a Wisdom saving throw or have the {@condition paralyzed} condition for the duration. At the end of each of its turns, the target can repeat the save, ending the effect on itself on a success.',
  ],
};

const mendingLight = {
  name: 'Mending Light',
  source: 'TestBook',
  level: 1,
  school: 'A',
  subschools: ['blighted', 'unknownsub'],
  time: [{ number: 1, unit: 'bonus' }],
  range: { type: 'point', distance: { type: 'touch' } },
  components: { v: true },
  duration: [{ type: 'instant' }],
  entries: [
    'A willing creature you touch regains hit points equal to {@dice 2d4} + your spellcasting ability modifier.',
  ],
  entriesHigherLevel: [
    {
      type: 'entries',
      name: 'At Higher Levels',
      entries: [
        'The healing increases by {@scaledice 2d4|1-9|2d4} for each slot level above 1st.',
      ],
    },
  ],
};

const coldSpark = {
  name: 'Cold Spark',
  source: 'TestBook',
  level: 0,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'point', distance: { type: 'feet', amount: 60 } },
  components: { v: true, s: true },
  duration: [{ type: 'instant' }],
  spellAttack: ['R'],
  scalingLevelDice: {
    label: 'cold damage',
    scaling: { 1: '1d8', 5: '2d8', 11: '3d8', 17: '4d8' },
  },
  entries: [
    'You fling a shard of frost at a creature or an object within range. Make a ranged spell attack against the target. On a hit, it takes {@damage 1d8} cold damage.',
  ],
};

const frostFan = {
  name: 'Frost Fan',
  source: 'TestBook',
  level: 1,
  school: 'V',
  time: [{ number: 1, unit: 'action' }],
  range: { type: 'cone', distance: { type: 'feet', amount: 15 } },
  components: { s: true },
  duration: [{ type: 'instant' }],
  savingThrow: ['constitution'],
  entries: [
    'Each creature in a 15-foot cone takes {@damage 2d6} cold or necrotic damage on a failed Constitution saving throw.',
  ],
};

describe('reading printed text', () => {
  it('parses dice formulas, flat bonuses included', () => {
    expect(parseDice('2d8 + 5')).toEqual({ number: 2, die: 8, bonus: '5' });
    expect(parseDice('1d4−1')).toEqual({ number: 1, die: 4, bonus: '-1' });
    expect(parseDice('fire')).toBeNull();
  });

  it('finds damage rolls with their types, a choice of types included', () => {
    expect(
      damageRolls(
        'takes {@damage 4d6} fire damage plus {@damage 2d6} radiant damage',
      ),
    ).toMatchObject([
      { number: 4, die: 6, types: ['fire'] },
      { number: 2, die: 6, types: ['radiant'] },
    ]);
    expect(damageRolls('takes 2d6 cold or necrotic damage')[0].types).toEqual([
      'cold',
      'necrotic',
    ]);
  });

  it('reads healing with the spellcasting modifier as @mod', () => {
    expect(
      healingRoll(
        'regains hit points equal to {@dice 2d4} + your spellcasting ability modifier',
      ),
    ).toMatchObject({ number: 2, die: 4, bonus: '@mod', kind: 'healing' });
  });

  it('splits sentences outside tags and untags display text', () => {
    expect(sentences('One {@b a. b}. Two.')).toEqual([
      'One {@b a. b}.',
      'Two.',
    ]);
    expect(
      untag('a {@spell fireball|XPHB|Fireball} and {@condition prone}'),
    ).toBe('a Fireball and prone');
  });
});

describe('readSpell', () => {
  it('reads an area from the text, the save, half damage and slot scaling', () => {
    const r = readSpell(emberBurst);
    expect(r.area).toEqual({
      shape: 'sphere',
      size: 15,
      width: null,
      height: null,
    });
    expect(r.saves).toEqual(['dex']);
    expect(r.onSave).toBe('half');
    expect(r.damage).toMatchObject([
      {
        number: 6,
        die: 6,
        types: ['fire'],
        scaling: { mode: 'whole', number: 1 },
      },
    ]);
    expect(r.materials).toEqual({
      text: 'a pinch of ash worth 50 gp, which the spell consumes',
      consumed: true,
      costGp: 50,
    });
    expect(r.target.type).toBeNull();
  });

  it('reads a shaped range as an area at the caster', () => {
    const r = readSpell(frostFan);
    expect(r.range.units).toBe('self');
    expect(r.area).toMatchObject({ shape: 'cone', size: 15 });
  });

  it('reads a condition the spell imposes, not one it ends', () => {
    expect(readSpell(stillHand).conditions).toEqual(['paralyzed']);
    const ends = {
      ...stillHand,
      entries: [
        'The target must make a Wisdom saving throw. On a success, the spell ends the {@condition paralyzed} condition on it.',
      ],
    };
    expect(readSpell(ends).conditions).toEqual([]);
  });

  it('reads cantrip scaling from scalingLevelDice', () => {
    expect(readSpell(coldSpark).damage[0].scaling).toEqual({
      mode: 'whole',
      number: 1,
    });
    expect(readSpell(coldSpark).target).toEqual({
      type: 'creatureOrObject',
      count: '1',
    });
  });

  it('reads targets, concentration and durations', () => {
    expect(readSpell(mendingLight).target).toEqual({
      type: 'willing',
      count: '1',
    });
    expect(readSpell(stillHand).duration).toEqual({
      units: 'minute',
      value: 1,
      concentration: true,
    });
  });
});

describe('spellToFoundry', () => {
  it('makes a save activity with half damage, scaling parts and an area template', () => {
    const { data } = spellToFoundry(emberBurst, ctx);
    const sys = data.system as Record<string, any>;
    const acts = Object.values(sys.activities) as any[];
    expect(acts).toHaveLength(1);
    expect(acts[0]).toMatchObject({
      type: 'save',
      save: { ability: ['dex'] },
      damage: { onSave: 'half' },
    });
    expect(acts[0].damage.parts[0]).toMatchObject({
      number: 6,
      denomination: 6,
      types: ['fire'],
      scaling: { mode: 'whole', number: 1 },
    });
    expect(acts[0].consumption).toMatchObject({
      spellSlot: true,
      scaling: { allowed: true },
    });
    expect(sys.target.template).toMatchObject({
      type: 'sphere',
      size: '15',
      units: 'ft',
    });
    expect(sys).toMatchObject({
      level: 3,
      school: 'evo',
      range: { value: '120', units: 'ft' },
      materials: { consumed: true, cost: 50 },
    });
    expect(sys.properties).toEqual(['vocal', 'somatic', 'material']);
    expect(sys.source).toMatchObject({ book: 'TB', page: '12', rules: '2014' });
  });

  it('links a condition effect to the save, and only conditions the world has', () => {
    const { data, notes } = spellToFoundry(stillHand, ctx);
    const effects = data.effects as any[];
    expect(effects).toMatchObject([
      { statuses: ['paralyzed'], transfer: false },
    ]);
    const save = Object.values((data.system as any).activities)[0] as any;
    expect(save.effects).toEqual([{ _id: effects[0]._id, onSave: false }]);
    expect((data.system as any).properties).toContain('concentration');
    expect(notes).toEqual([]);
    const noWorld = spellToFoundry(stillHand, {
      ...ctx,
      world: { statuses: ['blinded'] },
    });
    expect(noWorld.data.effects).toEqual([]);
    expect(noWorld.notes[0]).toContain('paralyzed');
  });

  it('makes a heal activity, and keeps only subschool properties the world knows', () => {
    const { data } = spellToFoundry(mendingLight, ctx);
    const sys = data.system as any;
    const heal = Object.values(sys.activities)[0] as any;
    expect(heal).toMatchObject({
      type: 'heal',
      healing: {
        number: 2,
        denomination: 4,
        bonus: '@mod',
        types: ['healing'],
        scaling: { mode: 'whole', number: 2 },
      },
    });
    expect(sys.activation).toMatchObject({ type: 'bonus' });
    expect(sys.properties).toEqual(['vocal', 'blighted']);
  });

  it('makes a spell attack for a cantrip', () => {
    const atk = Object.values(
      (spellToFoundry(coldSpark, ctx).data.system as any).activities,
    )[0] as any;
    expect(atk).toMatchObject({
      type: 'attack',
      attack: { type: { value: 'ranged', classification: 'spell' } },
    });
    expect(atk.consumption).toMatchObject({
      spellSlot: true,
      scaling: { allowed: false },
    });
  });

  it('gives the same ids every time, and different ones per spell', () => {
    const a = spellToFoundry(emberBurst, ctx).data;
    expect(spellToFoundry(emberBurst, ctx).data._id).toBe(a._id);
    expect(a._id).toMatch(/^[A-Za-z0-9]{16}$/);
    expect(spellToFoundry(stillHand, ctx).data._id).not.toBe(a._id);
    expect(stableId('x')).toHaveLength(16);
  });

  it('writes conditions as references and named entries as bold lead-ins', () => {
    expect(blocks(['A {@condition prone} target.'])).toBe(
      '<p>A &amp;Reference[prone apply=false] target.</p>'.replace(
        '&amp;',
        '&',
      ),
    );
    expect(
      blocks([
        { type: 'entries', name: 'At Higher Levels', entries: ['More.'] },
      ]),
    ).toBe('<p><strong>At Higher Levels.</strong> More.</p>');
    expect(blocks(['1 < 2 & 3'])).toBe('<p>1 &lt; 2 &amp; 3</p>');
  });
});

describe('exportForFoundry', () => {
  const brew = {
    _meta: {
      sources: [{ json: 'TestBook', abbreviation: 'TB', full: 'Test Book' }],
    },
    spell: [
      emberBurst,
      stillHand,
      {
        _copy: { name: 'Ember Burst', source: 'TestBook' },
        name: 'Ember Burst II',
        source: 'TestBook',
        level: 4,
      },
      {
        _copy: { name: 'Elsewhere', source: 'X' },
        name: 'Lost',
        source: 'TestBook',
      },
    ],
    monster: [{ name: 'A' }],
  };

  it('writes every supported type, resolves copies in the file and reports the rest', () => {
    const out = exportForFoundry(brew, ctx);
    expect(out.packs).toHaveLength(1);
    expect(out.packs[0]).toMatchObject({ key: 'spell', documentName: 'Item' });
    expect(out.packs[0].documents.map((d) => d.name)).toEqual([
      'Ember Burst',
      'Still Hand',
      'Ember Burst II',
    ]);
    expect((out.packs[0].documents[2].data.system as any).level).toBe(4);
    expect(out.failed).toMatchObject([{ key: 'spell', name: 'Lost' }]);
    expect(out.unsupported).toEqual([{ key: 'monster', count: 1 }]);
  });

  it('lists what a file can export and labels its compendia', () => {
    expect(exportableTypes(brew)).toEqual([
      { key: 'spell', label: 'Spells', count: 4, supported: true },
      { key: 'monster', label: 'monster', count: 1, supported: false },
    ]);
    expect(defaultPackLabel(ctx.source, 'Spells')).toBe('Test Book spells');
  });

  it('splits documents into batches by count and size', () => {
    const docs = Array.from({ length: 60 }, (_, i) => ({
      name: String(i),
      notes: [],
      data: { _id: stableId(String(i)), pad: 'x'.repeat(100) },
    }));
    expect(writeBatches(docs, 25).map((b) => b.length)).toEqual([25, 25, 10]);
    expect(writeBatches(docs, 100, 1000).every((b) => b.length <= 8)).toBe(
      true,
    );
  });
});

describe('compare', () => {
  it('counts the fields that disagree with a reference', () => {
    const ours = spellToFoundry(emberBurst, ctx).data;
    const ref = structuredClone(ours) as any;
    expect(compareSpell(ours, ref).diffs).toEqual({});
    ref.system.range.value = 150;
    ref.system.activities[Object.keys(ref.system.activities)[0]].damage.onSave =
      'none';
    expect(Object.keys(compareSpell(ours, ref).diffs).sort()).toEqual([
      'range.value',
      'save.onSave',
    ]);
    const report = compareSpells([ours], [ref, { name: 'Other', system: {} }]);
    expect(report).toMatchObject({
      compared: 1,
      identical: 0,
      onlyReference: ['other'],
    });
    expect(report.agreement).toBeGreaterThan(0.8);
  });
});
