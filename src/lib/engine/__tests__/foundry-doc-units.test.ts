/**
 * engine/foundry/doc-units.ts: what each field the exporter writes is called,
 * and a unit's value in words, over the made-up book of fixtures/tallow-road.ts
 * with more in it. A field with no words is listed by its path, so a new one
 * from the exporter has to show up here.
 */
import { describe, expect, it } from 'vitest';
import { isObj, type Obj } from '../../util.ts';
import { partsIn, type PartKind } from '../foundry/doc-parts.ts';
import { compareDoc } from '../foundry/doc-merge.ts';
import { shownPart, unitOf } from '../foundry/doc-units.ts';
import { BREW, build, S } from './fixtures/tallow-road.ts';

/** The shared book, with the fields it has none of. */
const FULL: Obj = {
  ...BREW,
  class: [
    {
      ...(BREW.class as Obj[])[0],
      casterProgression: 'full',
      spellcastingAbility: 'int',
      preparedSpellsProgression: Array.from({ length: 20 }, (_, i) => i + 2),
      classTableGroups: [
        {
          colLabels: ['Wick Dice'],
          rows: Array.from({ length: 20 }, () => [
            { type: 'dice', toRoll: [{ number: 1, faces: 6 }] },
          ]),
        },
      ],
      startingEquipment: {
        additionalFromBackground: true,
        defaultData: [{ A: ['pouch|phb'], B: [{ value: 1000 }] }],
      },
    },
  ],
  background: [
    {
      name: 'Dipper',
      source: S,
      skillProficiencies: [{ arcana: true, history: true }],
      toolProficiencies: [{ "tinker's tools": true }],
      languageProficiencies: [{ anyStandard: 1 }],
      startingEquipment: [{ _: ['pouch|phb'] }],
      feats: [{ [`Night Eyes|${S}`]: true }],
      entries: [
        {
          type: 'entries',
          name: 'Feature: Wax Trade',
          entries: ['Chandlers give you a bed.'],
        },
      ],
    },
  ],
  feat: [
    {
      name: 'Night Eyes',
      source: S,
      category: 'O',
      prerequisite: [{ level: 4 }],
      ability: [{ dex: 1 }],
      entries: ['You have darkvision.'],
    },
  ],
  monster: [
    ...(BREW.monster as Obj[]),
    {
      name: 'Wick Tyrant',
      source: S,
      size: ['L'],
      type: 'construct',
      alignment: ['L', 'E'],
      ac: [{ ac: 17, from: ['natural armor'] }],
      hp: { average: 90, formula: '12d10 + 24' },
      speed: {
        walk: 30,
        fly: { number: 60, condition: '(hover)' },
        climb: 20,
        canHover: true,
      },
      str: 18,
      dex: 12,
      con: 15,
      int: 10,
      wis: 14,
      cha: 16,
      save: { str: '+7', wis: '+5' },
      skill: { perception: '+8', stealth: '+4' },
      senses: ['darkvision 60 ft.', 'blindsight 10 ft.'],
      passive: 18,
      resist: ['cold'],
      immune: ['fire'],
      vulnerable: ['bludgeoning'],
      conditionImmune: ['charmed', 'frightened'],
      languages: ['Common', 'telepathy 60 ft.'],
      cr: '8',
      trait: [
        {
          name: 'Legendary Resistance (3/Day)',
          entries: ['It succeeds instead.'],
        },
      ],
      action: [
        {
          name: 'Claw',
          entries: [
            '{@atk mw} {@hit 7} to hit, reach 10 ft., one target. {@h}13 ({@damage 2d8 + 4}) slashing damage.',
          ],
        },
      ],
      legendary: [{ name: 'Flare', entries: ['It flares.'] }],
      spellcasting: [
        {
          name: 'Spellcasting',
          type: 'spellcasting',
          ability: 'cha',
          headerEntries: ['Its spell save {@dc 14}.'],
          will: [`{@spell Grave Bloom|${S}}`],
          spells: { '1': { slots: 3, spells: [`{@spell Tallow Spark|${S}}`] } },
        },
      ],
    },
  ],
};

/**
 * What a player or GM wouldn't know by a name: which kind of thing a document
 * or part is (another kind is another part), dnd5e's internal names and links,
 * our and the journal's own flags, a text's format, an advancement's sort order
 * a class table column's formula name and number kind, and a character's
 * picks, which a compendium's copy has none of.
 */
const UNNAMED = [
  'activities type',
  'advancement configuration.identifier',
  'advancement configuration.sorting',
  'advancement configuration.type',
  'advancement type',
  'advancement value.chosen',
  'document flags.dnd5e.position',
  'document flags.dnd5e.showPages',
  'document flags.dnd5e.type',
  'document flags.foundry-homebrew-bridge.book',
  'document flags.foundry-homebrew-bridge.chapter',
  'document flags.foundry-homebrew-bridge.exporter',
  'document flags.foundry-homebrew-bridge.kind',
  'document flags.foundry-homebrew-bridge.name',
  'document flags.foundry-homebrew-bridge.source',
  'document system.identifier',
  'document type',
  'effects type',
  'items flags.foundry-homebrew-bridge.exporter',
  'items flags.foundry-homebrew-bridge.name',
  'items flags.foundry-homebrew-bridge.source',
  'items system.identifier',
  'items system.sourceItem',
  'items type',
  'pages flags.foundry-homebrew-bridge.name',
  'pages flags.foundry-homebrew-bridge.source',
  'pages system.type',
  'pages text.format',
  'pages type',
  'results type',
];

/** Every field of a document and of its parts, as the merge finds them. */
function fields(
  data: Obj,
  kind: PartKind | null,
  docType: string,
): [string, PartKind | null, string][] {
  const holds = kind === null || kind === 'items';
  const walk = (
    value: unknown,
    path: string,
  ): [string, PartKind | null, string][] => {
    if (
      holds &&
      [
        'system.activities',
        'system.advancement',
        'effects',
        'items',
        'pages',
        'results',
      ].includes(path)
    )
      return [];
    if (isObj(value))
      return Object.entries(value).flatMap(([k, v]) =>
        walk(v, path ? `${path}.${k}` : k),
      );
    return [[docType, kind, path]];
  };
  const own = walk(data, '').filter(
    ([, , p]) => !/^(_id|sort|ownership|folder|_stats)\b/.test(p),
  );
  const parts = holds
    ? partsIn(data).flatMap((p) =>
        fields(p.data, p.kind, p.kind === 'items' ? p.type : docType),
      )
    : [];
  return [...own, ...parts];
}

describe('unitOf', () => {
  it('every field the exporter writes has words', () => {
    const all = build(FULL).flatMap((p) =>
      p.documents.flatMap((d) =>
        fields(d.data as Obj, null, String((d.data as Obj).type ?? '')),
      ),
    );
    const raw = new Set(
      all
        .filter(
          ([docType, kind, path]) => unitOf(docType, kind, path).label === path,
        )
        .map(([, kind, path]) => `${kind ?? 'document'} ${path}`),
    );
    expect([...raw].sort()).toEqual(UNNAMED);
  });

  it('gives two different things two keys, as one pick writes a whole key', () => {
    const labels = new Map<string, Set<string>>();
    for (const [docType, kind, path] of build(FULL).flatMap((p) =>
      p.documents.flatMap((d) =>
        fields(d.data as Obj, null, String((d.data as Obj).type ?? '')),
      ),
    )) {
      const { key, label } = unitOf(docType, kind, path);
      const at = `${docType} ${kind} ${key}`;
      labels.set(at, (labels.get(at) ?? new Set()).add(label));
    }
    expect([...labels].filter(([, said]) => said.size > 1)).toEqual([]);
    const key = (path: string) => unitOf('npc', null, path).key;
    expect(key('system.abilities.str.value')).not.toBe(
      key('system.abilities.str.proficient'),
    );
    expect(key('system.attributes.movement.walk')).toBe(
      key('system.attributes.movement.fly'),
    );
  });
});

/** What the file changed, as the list reads: name, Foundry's and this file's. */
function changed(was: Obj, now: Obj) {
  const { differences } = compareDoc('doc|1', 'Doc', {
    sent: was,
    stored: was,
    file: now,
    foundry: was,
  });
  return differences.map((d) => [d.what, d.foundry, d.file]);
}

describe('shown values', () => {
  const creature = (system: Obj): Obj => ({ _id: 'x', type: 'npc', system });

  it("are a player's words for a creature's", () => {
    const was = creature({
      attributes: { movement: { walk: '30', units: 'ft' } },
      details: { cr: 0.25 },
      resources: { legact: { max: 0, spent: 0 } },
    });
    const now = creature({
      attributes: {
        movement: { walk: '0', fly: '60', hover: true, units: 'ft' },
      },
      details: { cr: 0.5 },
      resources: { legact: { max: 3, spent: 0 } },
    });
    expect(changed(was, now)).toEqual([
      ['Speed', '30 feet', '0 feet, fly 60 feet, can hover'],
      ['Challenge rating', '1/4', '1/2'],
      ['Legendary actions', '0 a round', '3 a round'],
    ]);
  });

  // As dnd5e stores them, which isn't quite as the exporter writes them.
  it('read a stored Armor Class, rarity and empty spell slots', () => {
    const calcs = ['unarmored', 'armored'];
    const was = creature({
      attributes: { ac: { calcs, flat: 14, override: 14 } },
      rarities: ['rare'],
      spells: { spell1: { value: 0, override: null } },
    });
    const now = creature({
      attributes: { ac: { calcs: ['natural'], flat: 16, override: null } },
      rarities: ['veryRare'],
      spells: {
        spell1: { value: 3, override: 3 },
        spell2: { value: 0, override: null },
      },
    });
    expect(changed(was, now)).toEqual([
      [
        'Armor Class',
        expect.stringMatching(/^14(;|$)/),
        expect.stringMatching(/^16 \(natural armor\)/),
      ],
      ['Rarity', 'Rare', 'Very rare'],
      ['Spell slots', 'None', expect.stringMatching(/^1st: 3(;|$)/)],
    ]);
  });

  it('say the advantage a creature has on a save, and temporary hit points', () => {
    const at = (mode: number, temp: number) =>
      creature({
        abilities: { str: { proficient: 0, save: { roll: { mode } } } },
        attributes: { hp: { value: 9, max: 9, temp } },
      });
    expect(changed(at(0, 0), at(1, 5))).toEqual([
      ['Strength save', 'Not proficient', 'Not proficient, advantage'],
      ['Hit points', '9', '9, 5 temporary'],
    ]);
  });

  it('leave out the step of scaling that a new damage has switched off', () => {
    const damage = (parts: Obj[]): Obj => ({
      _id: 'x',
      type: 'weapon',
      system: { activities: { a: { _id: 'a', damage: { parts } } } },
    });
    const fire = { number: 1, denomination: 6, types: ['fire'] };
    const added = { ...fire, scaling: { mode: '', number: 1 } };
    expect(changed(damage([]), damage([added]))).toEqual([
      ['Damage', null, '1d6 fire'],
    ]);
    // One that's on, or another number, is something to see.
    const on = { ...fire, scaling: { mode: 'whole', number: 1 } };
    expect(changed(damage([]), damage([on]))[0][2]).toContain('scaling.number');
    const two = { ...fire, scaling: { mode: '', number: 2 } };
    expect(changed(damage([]), damage([two]))[0][2]).toContain(
      'scaling.number: 2',
    );
    // So is one that a damage both sides have comes by.
    expect(changed(damage([fire]), damage([added]))[0][2]).toContain(
      'scaling.number: 1',
    );
  });

  it("don't add the number that makes a change advantage", () => {
    const effect = (changes: Obj[]): Obj => ({
      _id: 'x',
      type: 'weapon',
      effects: [{ _id: 'e', name: 'Sly', system: { changes } }],
    });
    const sly = { key: 'system.skills.ste.roll.mode', value: 1 };
    expect(changed(effect([]), effect([sly]))).toEqual([
      ['Changes', null, 'Advantage on Stealth checks'],
    ]);
  });

  it("say the effects a button applies, which aren't its parts", () => {
    const weapon = (effects: Obj[]): Obj => ({
      _id: 'x',
      type: 'weapon',
      system: { activities: { a: { _id: 'a', effects } } },
      effects: [{ _id: 'e', name: 'Glow' }],
    });
    expect(changed(weapon([]), weapon([{ _id: 'e' }]))).toEqual([
      ['Effects applied', 'None', '1 effect; effects.0._id: e'],
    ]);
  });

  it('name an advancement by its title and level', () => {
    const grant = { type: 'ItemGrant', level: 3, title: '' };
    expect(shownPart('advancement', grant)).toBe('Features, level 3');
    expect(
      shownPart('advancement', { ...grant, title: 'Wicks', level: 0 }),
    ).toBe('Wicks');
  });
});
