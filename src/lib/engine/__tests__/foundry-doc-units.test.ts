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
import { plainParts } from '../intake/plain.ts';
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

  // One pick writes every field under a key. Two rules with one key show by
  // their labels; a rule that matches two things has one label, so that shows
  // by where its fields sit.
  it('gives two different things two keys, as one pick writes a whole key', () => {
    const held = new Map<string, Set<string>>();
    const labels = new Map<string, Set<string>>();
    for (const [docType, kind, path] of build(FULL).flatMap((p) =>
      p.documents.flatMap((d) =>
        fields(d.data as Obj, null, String((d.data as Obj).type ?? '')),
      ),
    )) {
      const { key, label } = unitOf(docType, kind, path);
      const at = `${kind ?? 'document'} ${key}`;
      // A label may go by the document's type, as "Uses" does.
      const its = `${docType} ${at}`;
      labels.set(its, (labels.get(its) ?? new Set()).add(label));
      // `system.range.value` sits in `range`, a creature's speed in `movement`.
      const [first, second] = path
        .replace(/^system\.(attributes\.)?/, '')
        .split('.');
      const place = first === 'configuration' ? `${first}.${second}` : first;
      held.set(at, (held.get(at) ?? new Set()).add(place));
    }
    const together = [...held]
      .filter(([, places]) => places.size > 1)
      .map(([at, places]) => `${at}: ${[...places].sort().join(' ')}`);
    expect([...labels].filter(([, said]) => said.size > 1)).toEqual([]);
    // These are one thing each, over several places.
    expect(together.sort()).toEqual([
      'advancement abilityIncrease: configuration.cap configuration.fixed configuration.locked configuration.points configuration.recommendation',
      'advancement choices: configuration.choices configuration.type',
      'advancement granted: configuration.items configuration.optional',
      'advancement proficiencies: configuration.grants configuration.mode',
      'advancement scale: configuration.distance configuration.scale',
      'document creatureType: details type',
      'document prerequisites: prerequisites requirements',
      'effects on: disabled transfer',
      'results span: range weight',
    ]);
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

// --- As dnd5e 6.1.2 stores them -------------------------------------------------

const ROLL = { min: null, max: null, mode: 0 };
const roll = (bonus = '', mode = 0) => ({ roll: { ...ROLL, bonus, mode } });

/** A stored creature with nothing filled in, and the same with all of it. */
function storedCreature(filled: boolean): Obj {
  const f = <T>(full: T, empty: T): T => (filled ? full : empty);
  return {
    _id: 'x',
    type: 'npc',
    system: {
      abilities: {
        str: {
          value: f(18, 10),
          proficient: f(1, 0),
          max: f(20, null),
          attack: roll('', f(1, 0)),
          check: roll(f('1', ''), f(-1, 0)),
          save: roll(f('2', ''), f(1, 0)),
        },
      },
      // A skill the file adds comes with every default.
      skills: filled
        ? {
            ste: {
              value: 1,
              ability: 'dex',
              bonuses: { passive: '' },
              ...roll(),
            },
            prc: {
              value: 2,
              ability: 'wis',
              bonuses: { passive: '5' },
              ...roll('1', 1),
            },
          }
        : {},
      attributes: {
        ac: {
          calcs: f(['natural'], ['unarmored', 'armored']),
          flat: f(16, null),
          formulas: f(
            [
              {
                formula: '13 + @abilities.dex.mod',
                label: '',
                armored: false,
                shielded: null,
              },
            ],
            [],
          ),
          override: null,
        },
        hp: {
          value: f(30, 9),
          max: f(30, 9),
          temp: f(5, 0),
          tempmax: f(2, 0),
          formula: f('4d8', '2d8'),
        },
        init: {
          ability: f('wis', ''),
          ...roll(f('@prof * 2', '@prof'), f(1, 0)),
        },
        movement: {
          speeds: {
            walk: f('30', ''),
            fly: f('60', ''),
            climb: '',
            swim: '',
            burrow: '',
          },
          units: null,
          hover: f(true, false),
          bonus: f('10', ''),
          special: f('leaps', ''),
        },
        senses: {
          ranges: { darkvision: f(60, null), blindsight: null },
          units: null,
          special: f('sees ash', ''),
        },
        spellcasting: f('cha', ''),
        spell: { level: f(5, 0) },
      },
      details: {
        cr: f(8, 0.25),
        type: {
          value: f('construct', 'undead'),
          subtype: f('Wax', ''),
          swarm: f('tiny', ''),
          custom: '',
        },
        alignment: f('Neutral', ''),
      },
      traits: {
        size: f('lg', 'med'),
        di: { value: f(['fire'], []), bypasses: [], custom: '' },
        dr: {
          value: f(['bludgeoning'], []),
          bypasses: f(['mgc'], []),
          custom: '',
        },
        dv: { value: [], bypasses: [], custom: f('ash', '') },
        ci: { value: f(['charmed'], []), custom: '' },
        languages: {
          value: f(['cant', 'deep'], []),
          custom: '',
          communication: f({ telepathy: { value: 60, units: 'ft' } }, {}),
        },
      },
      resources: {
        legact: { max: f(3, 0), spent: f(1, 0) },
        legres: { max: f(3, 0), spent: 0 },
        lair: { value: f(true, false), initiative: f(20, null), inside: false },
      },
      spells: {
        spell1: { value: f(2, 0), override: f(4, null) },
        pact: { value: f(1, 0), override: null },
      },
    },
  };
}

/** A stored class, its advancement empty and filled. */
function storedClass(filled: boolean): Obj {
  const f = <T>(full: T, empty: T): T => (filled ? full : empty);
  const advancement = (type: string, _id: string, configuration: Obj) => ({
    _id,
    type,
    configuration,
  });
  const list = [
    advancement('Trait', 'trait', {
      mode: f('forcedExpertise', 'default'),
      grants: f(
        [
          'saves:str',
          'armor:*',
          'languages:*',
          'tool:art:*',
          'tool:thief',
          'dr:*',
        ],
        [],
      ),
      choices: f(
        [
          {
            count: 1,
            pool: [
              'tool:music:*',
              'tool:game:*',
              'tool:*',
              'tool:disg',
              'tool:navg',
              'weapon:*',
              'skills:*',
              'languages:exotic:*',
            ],
          },
        ],
        [],
      ),
    }),
    advancement('ScaleValue', 'scale', {
      type: f('dice', 'number'),
      identifier: 'wicks',
      distance: { units: '' },
      scale: { '1': f({ number: 2, faces: 6, modifiers: [] }, { value: 2 }) },
    }),
    advancement('ModifyItem', 'modify', {
      changes: f([{ _id: 'e', identifiers: ['feat:breath-weapon'] }], []),
    }),
  ];
  return {
    _id: 'y',
    type: 'class',
    system: {
      hd: { denomination: f('d10', 'd8'), additional: '', spent: 0 },
      primaryAbility: { value: f(['str'], []), all: true },
      spellcasting: {
        progression: f('full', 'none'),
        ability: f('cha', ''),
        preparation: { formula: '' },
      },
      advancement: Object.fromEntries(list.map((a) => [a._id, a])),
    },
  };
}

/** The names and values that read as a path or a wildcard, not as words. */
function unworded(was: Obj, now: Obj): string[] {
  const out = new Set<string>();
  for (const [what, ...values] of changed(was, now)) {
    // A field with no rule is named by its path.
    if (/\w\.\w/.test(String(what))) out.add(String(what));
    for (const value of values) {
      for (const [, path] of String(value).matchAll(
        /(?:^|; )((?:[\w-]+\.)+[\w-]+): /g,
      ))
        out.add(path);
      if (String(value).includes('*')) out.add(String(value));
    }
  }
  return [...out].sort();
}

describe('stored shapes', () => {
  it('leave no value of a creature or a class to read as a path or a wildcard', () => {
    // A list here is what's left without words; a new one shows up.
    expect(unworded(storedCreature(false), storedCreature(true))).toEqual([]);
    expect(unworded(storedCreature(true), storedCreature(false))).toEqual([]);
    expect(unworded(storedClass(false), storedClass(true))).toEqual([]);
  });

  const creature = (system: Obj): Obj => ({ _id: 'x', type: 'npc', system });
  const armor = (
    calcs: string[],
    formulas: Obj[] = [],
    override: number | null = null,
  ) =>
    creature({ attributes: { ac: { calcs, flat: 16, formulas, override } } });

  it('say an Armor Class by the methods dnd5e works it out by', () => {
    expect(
      changed(armor(['natural']), armor(['unarmored', 'armored'])),
    ).toEqual([
      ['Armor Class', '16 (natural armor)', 'From its armor and Dexterity'],
    ]);
    const formula = { formula: '13 + @abilities.dex.mod', armored: false };
    expect(changed(armor([]), armor(['natural', 'mage'], [formula]))).toEqual([
      [
        'Armor Class',
        '16',
        'Highest of: natural armor 16, Mage Armor, 13 + Dexterity modifier without armor',
      ],
    ]);
    expect(changed(armor(['natural']), armor(['natural'], [], 18))[0][2]).toBe(
      '18',
    );
  });

  it("read a bonus from where dnd5e moved it, initiative's proficiency too", () => {
    const at = (bonus: string, mode: number) =>
      creature({
        abilities: { str: { proficient: 0, save: roll(bonus, mode) } },
        attributes: { init: { ability: '', ...roll(bonus && '@prof', mode) } },
        skills: { ste: { value: 0, ...roll(bonus) } },
      });
    expect(changed(at('', 0), at('2', 1))).toEqual([
      [
        'Strength save',
        'Not proficient',
        'Not proficient, +2 bonus, advantage',
      ],
      ['Initiative', null, 'Proficient, advantage'],
      ['Stealth', 'Not proficient', 'Not proficient, +2 bonus'],
    ]);
  });

  it("make a table column's kind and values one pick", () => {
    expect(
      changed(storedClass(false), storedClass(true)).filter(
        ([what]) => what === 'Table values',
      ),
    ).toEqual([['Table values', 'Level 1: 2 (number)', 'Level 1: 2d6 (dice)']]);
    expect(
      unitOf('class', 'advancement', 'configuration.type', 'ItemChoice').label,
    ).toBe('Choices');
  });

  it('name wildcards and tool codes', () => {
    const [, , said] = changed(storedClass(false), storedClass(true)).find(
      ([what]) => what === 'Choices',
    )!;
    expect(said).toBe(
      "Choose 1 of any musical instrument, any gaming set, any tool, Disguise kit, Navigator's tools, any weapon, any skill, any exotic language",
    );
    const [, , granted] = changed(storedClass(false), storedClass(true)).find(
      ([what]) => what === 'Proficiencies',
    )!;
    expect(granted).toBe(
      "Expertise, proficient or not: Strength saves, All armor, any language, any artisan's tools, Thieves' tools, any damage resistance",
    );
  });

  it('read natural armor as armor on equipment, and as a weapon on a weapon', () => {
    const item = (type: string, value: string): Obj => ({
      _id: 'x',
      type,
      system: { type: { value } },
    });
    expect(
      changed(item('equipment', 'light'), item('equipment', 'natural')),
    ).toEqual([['Type', 'Light', 'Natural armor']]);
    expect(
      changed(item('weapon', 'improv'), item('weapon', 'natural')),
    ).toEqual([['Type', 'Improvised weapon', 'Natural weapon']]);
  });

  it('say which damage a bypass lets through', () => {
    const resists = (bypasses: string[]) =>
      creature({
        traits: {
          dr: { value: ['bludgeoning', 'fire'], bypasses, custom: '' },
        },
      });
    expect(changed(resists([]), resists(['mgc']))).toEqual([
      [
        'Damage resistances',
        'Bludgeoning, Fire',
        'Bludgeoning, Fire (physical damage from magical attacks gets through)',
      ],
    ]);
  });

  it('put an override of the targeting with what it overrides', () => {
    const button = (override: boolean, size: string): Obj => ({
      _id: 'x',
      type: 'weapon',
      system: {
        activities: {
          a: {
            _id: 'a',
            target: { override, template: { type: 'cone', size, units: 'm' } },
          },
        },
      },
    });
    expect(changed(button(false, '9'), button(true, '12'))).toEqual([
      [
        'Area and targets',
        "9 m cone, doesn't replace the item's",
        "12 m cone, in place of the item's",
      ],
    ]);
  });

  it('say only what a change of advantage does', () => {
    const effect = (type: string, value: number): Obj => ({
      _id: 'x',
      type: 'weapon',
      effects: [
        {
          _id: 'e',
          name: 'Sly',
          system: {
            changes: [{ key: 'system.skills.ste.roll.mode', type, value }],
          },
        },
      ],
    });
    expect(changed(effect('downgrade', 0), effect('upgrade', 0))).toEqual([
      [
        'Changes',
        'No advantage on Stealth checks',
        'No disadvantage on Stealth checks',
      ],
    ]);
    expect(changed(effect('subtract', 1), effect('add', 1))[0][1]).toBe(
      'Takes away advantage on Stealth checks',
    );
    // The list of a whole document reads as it did.
    expect(plainParts(effect('downgrade', 0))[0].value).toContain(
      'Advantage on Stealth checks',
    );
  });

  it('say how a change of advantage is applied when that changes the rolls', () => {
    const said = (type: string, value: number) => {
      const changes = [{ key: 'system.skills.ste.roll.mode', type, value }];
      return changed(
        { _id: 'x', type: 'weapon', effects: [] },
        {
          _id: 'x',
          type: 'weapon',
          effects: [{ _id: 'e', name: 'Sly', system: { changes } }],
        },
      )[0][2];
    };
    expect(
      [
        said('add', 1),
        said('upgrade', 1),
        said('downgrade', -1),
        said('override', 1),
        said('override', -1),
      ].map((words) => String(words).replace(' on Stealth checks', '')),
    ).toEqual([
      'Advantage',
      'Advantage and no disadvantage',
      'Disadvantage and no advantage',
      'Always advantage',
      'Always disadvantage',
    ]);
  });

  it("don't give a table column another kind's leftovers", () => {
    const column = (type: string, at: Obj): Obj => ({
      _id: 'x',
      type: 'class',
      system: {
        advancement: {
          a: {
            _id: 'a',
            type: 'ScaleValue',
            configuration: {
              type,
              distance: { units: 'ft' },
              scale: { '1': at },
            },
          },
        },
      },
    });
    const old = { number: 2, faces: 6, per: 'sr' };
    const said = (type: string, value: number) =>
      changed(
        column(type, { ...old, value }),
        column(type, { ...old, value: value + 1 }),
      )[0][2];
    expect(said('number', 2)).toBe('Level 1: 3 (number)');
    expect(said('distance', 30)).toBe('Level 1: 31 feet (distance)');
    expect(said('usage', 1)).toBe('Level 1: 2 per Short Rest (uses)');
    // A dice column has no value to show for itself.
    expect(
      changed(
        column('dice', { value: 9, faces: 6 }),
        column('dice', { value: 9, faces: 8 }),
      )[0][2],
    ).toBe('Level 1: d8 (dice)');
  });

  it('name natural armor with no number beside the other methods', () => {
    const ac = (calcs: string[]) =>
      creature({ attributes: { ac: { calcs, flat: null } } });
    expect(changed(ac([]), ac(['natural', 'mage']))[0][2]).toBe(
      'Highest of: natural armor, Mage Armor',
    );
  });

  it('offer any armor as a choice, and grant all of it', () => {
    const trait = (configuration: Obj): Obj => ({
      _id: 'x',
      type: 'class',
      system: {
        advancement: { a: { _id: 'a', type: 'Trait', configuration } },
      },
    });
    const choice = (pool: string[]) => ({ choices: [{ count: 1, pool }] });
    expect(
      changed(trait(choice([])), trait(choice(['armor:*'])))[0][2],
    ).toBe('Choose 1 of any armor');
    expect(
      changed(trait({ grants: [] }), trait({ grants: ['armor:*'] }))[0][2],
    ).toBe('All armor');
  });

  it("don't call an attack melee, or slots left the slots there are", () => {
    const button = (bonus: string): Obj => ({
      _id: 'x',
      type: 'weapon',
      system: {
        activities: {
          a: {
            _id: 'a',
            attack: { type: { value: '', classification: bonus } },
          },
        },
      },
    });
    expect(changed(button(''), button('spell'))).toEqual([
      ['Attack', 'Attack', 'Spell attack'],
    ]);
    const slots = (value: number) =>
      creature({ spells: { spell1: { value, override: null } } });
    expect(changed(slots(2), slots(3))).toEqual([
      ['Spell slots', '1st: 2 left', '1st: 3 left'],
    ]);
  });

  it('name who is targeted', () => {
    const who = (type: string, count: string): Obj => ({
      _id: 'x',
      type: 'spell',
      system: { target: { affects: { type, count } } },
    });
    expect(changed(who('willing', '2'), who('creatureOrObject', '2'))).toEqual([
      ['Targets', '2 willing creatures', '2 creatures or objects'],
    ]);
  });
});
