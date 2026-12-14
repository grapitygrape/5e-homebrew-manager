/**
 * The Foundry exporter for classes: what readProficiencies and readClass read
 * from site records, and the dnd5e class, subclass and feature items with
 * advancement that classesToFoundry makes of them. The class here is made up;
 * its records follow the shapes the site's class files use.
 */
import { describe, it, expect } from 'vitest';
import { readProficiencies } from '../export/read/proficiency.ts';
import { readClass, readSubclass } from '../export/read/class.ts';
import { traitConfig } from '../export/foundry/traits.ts';
import { classesToFoundry } from '../export/foundry/class.ts';
import { compareClasses } from '../export/foundry/compare.ts';
import { exportForFoundry, exportableTypes } from '../export/foundry/index.ts';
import type { FoundryExportContext } from '../export/foundry/types.ts';
import type { Entry } from '../types.ts';

const ctx: FoundryExportContext = {
  source: { json: 'TestBook', abbreviation: 'TB', full: 'Test Book' },
  rules: '2024',
  packs: { class: 'world.test-book-classes' },
};

const levels = (f: (lvl: number) => unknown) =>
  Array.from({ length: 20 }, (_, i) => f(i + 1));
const die = (faces: number) => ({
  type: 'dice',
  toRoll: [{ number: 1, faces }],
});

const tidewarden = {
  name: 'Tidewarden',
  source: 'TestBook',
  page: 12,
  edition: 'one',
  hd: { number: 1, faces: 8 },
  proficiency: ['dex', 'wis'],
  primaryAbility: [{ wis: true }],
  spellcastingAbility: 'wis',
  casterProgression: 'artificer',
  preparedSpellsProgression: levels((l) => 2 + Math.floor(l / 2)),
  cantripProgression: levels((l) => (l < 4 ? 2 : 3)),
  startingProficiencies: {
    skills: [
      {
        choose: {
          from: ['athletics', 'insight', 'nature', 'survival'],
          count: 2,
        },
      },
    ],
    weapons: [
      'simple',
      'Martial weapons that have the {@filter Finesse|items|type=martial weapon|property=finesse} property',
    ],
    weaponProficiencies: [
      {
        simple: true,
        all: { fromFilter: 'type=martial weapon|property=finesse' },
      },
    ],
    armor: ['light', 'shield'],
    armorProficiencies: [{ light: true, shield: true }],
    tools: ["{@item Navigator's Tools|TestBook}"],
    toolProficiencies: [{ "navigator's tools": true }],
  },
  multiclassing: {
    proficienciesGained: {
      skills: [
        {
          choose: {
            from: ['athletics', 'insight', 'nature', 'survival'],
            count: 1,
          },
        },
      ],
      armor: ['light', 'shield'],
      armorProficiencies: [{ light: true, shield: true }],
    },
  },
  classTableGroups: [
    {
      colLabels: [
        'Tide Die',
        'Currents',
        '{@filter Cantrips|spells|level=0|class=Tidewarden}',
        'Prepared Spells',
      ],
      rows: levels((l) => [
        die(l < 5 ? 6 : l < 11 ? 8 : 10),
        l < 2 ? '—' : l < 6 ? '2' : '3',
        String(l < 4 ? 2 : 3),
        String(2 + Math.floor(l / 2)),
      ]),
    },
    {
      title: 'Spell Slots per Spell Level',
      colLabels: ['1st', '2nd'],
      rowsSpellProgression: levels(() => [2, 0]),
    },
  ],
  classFeatures: [
    'Undertow|Tidewarden|TestBook|1',
    'Spellcasting|Tidewarden|TestBook|1',
    'Still Water|Tidewarden|TestBook|2',
    {
      classFeature: 'Tidewarden Subclass|Tidewarden|TestBook|3',
      gainSubclassFeature: true,
    },
    'Ability Score Improvement|Tidewarden|TestBook|4',
    'Undertow|Tidewarden|TestBook|5',
    'Riptide|Tidewarden|TestBook|5',
    {
      classFeature: 'Subclass Feature|Tidewarden|TestBook|6',
      gainSubclassFeature: true,
    },
    'Epic Boon|Tidewarden|TestBook|19',
  ],
  optionalfeatureProgression: [
    { name: 'Currents', featureType: ['TC'], progression: { 2: 2 } },
  ],
  featProgression: [
    { name: 'Epic Boon', category: ['EB'], progression: { 19: 1 } },
  ],
  subclassTitle: 'Tidewarden Subclass',
};

const feature = (
  name: string,
  level: number,
  entries: Entry[],
  extra = {},
) => ({
  name,
  source: 'TestBook',
  className: 'Tidewarden',
  classSource: 'TestBook',
  level,
  entries,
  ...extra,
});

const classFeature = [
  feature('Undertow', 1, [
    'You pull a creature within 15 feet of you toward you.',
  ]),
  feature('Undertow', 5, [
    'You pull a creature within 15 feet of you toward you.',
  ]),
  feature('Spellcasting', 1, ['You cast spells drawn from the tide.']),
  feature('Still Water', 2, ['This feature replaces Undertow.'], {
    isClassFeatureVariant: true,
  }),
  feature('Tidewarden Subclass', 3, ['You choose a Tidewarden subclass.']),
  feature('Ability Score Improvement', 4, [
    'You gain the Ability Score Improvement feat.',
  ]),
  feature('Riptide', 5, [
    'When you hit a creature, you can add one of these effects.',
    {
      type: 'refClassFeature',
      classFeature: 'Crashing Wave|Tidewarden|TestBook|5',
    },
    {
      type: 'options',
      count: 1,
      entries: [
        {
          type: 'refOptionalfeature',
          optionalfeature: 'Cold Current|TestBook',
        },
        {
          type: 'refOptionalfeature',
          optionalfeature: 'Warm Current|TestBook',
        },
      ],
    },
  ]),
  feature('Crashing Wave', 5, [
    'The creature is pushed 10 feet away from you.',
  ]),
  feature('Subclass Feature', 6, ['You gain a feature from your subclass.']),
  feature('Epic Boon', 19, ['You gain an Epic Boon feat.']),
];

const deep = {
  name: 'Keeper of the Deep',
  shortName: 'Deep',
  source: 'TestBook',
  className: 'Tidewarden',
  classSource: 'TestBook',
  edition: 'one',
  subclassFeatures: [
    'Keeper of the Deep|Tidewarden|TestBook|Deep|TestBook|3',
    'Pressure|Tidewarden|TestBook|Deep|TestBook|6',
  ],
};

const subFeature = (name: string, level: number, entries: Entry[]) => ({
  ...feature(name, level, entries),
  subclassShortName: 'Deep',
  subclassSource: 'TestBook',
});

const subclassFeature = [
  subFeature('Keeper of the Deep', 3, [
    'Keepers guard what sinks.',
    {
      type: 'refSubclassFeature',
      subclassFeature: 'Sounding|Tidewarden|TestBook|Deep|TestBook|3',
    },
    {
      type: 'refSubclassFeature',
      subclassFeature: 'Dark Water|Tidewarden|TestBook|Deep|TestBook|3',
    },
  ]),
  subFeature('Sounding', 3, ['You know the depth of any water you see.']),
  subFeature('Dark Water', 3, ['You can see in murky water.']),
  subFeature('Pressure', 6, [
    'Creatures you pull take 1d6 bludgeoning damage.',
  ]),
];

const brew = {
  _meta: {
    sources: [{ json: 'TestBook', abbreviation: 'TB', full: 'Test Book' }],
  },
  class: [tidewarden],
  classFeature,
  subclass: [deep],
  subclassFeature,
};

type Doc = Record<string, any>;
const advOf = (d: Doc) => Object.values(d.system.advancement) as Doc[];

describe('readProficiencies', () => {
  it('reads structured fields before printed ones', () => {
    const r = readProficiencies(tidewarden.startingProficiencies);
    expect(r.skills.choose).toEqual([
      { count: 2, from: ['athletics', 'insight', 'nature', 'survival'] },
    ]);
    expect(r.weapons.fixed).toEqual(['simple', '*martial:finesse']);
    expect(r.armor.fixed).toEqual(['light', 'shield']);
    expect(r.tools.fixed).toEqual(["navigator's tools"]);
    expect(r.notes).toEqual([]);
  });

  it('reads printed names, and notes a sentence it cannot read', () => {
    const r = readProficiencies({
      weapons: ['{@item dagger|TestBook|daggers}', 'simple'],
      tools: ["one type of {@item artisan's tools|TestBook} of your choice"],
      armor: [
        'light',
        { proficiency: 'shield', full: 'shields (wooden only)' },
      ],
    });
    expect(r.weapons.fixed).toEqual(['dagger', 'simple']);
    expect(r.armor.fixed).toEqual(['light', 'shield']);
    expect(r.tools.fixed).toEqual([]);
    expect(r.notes[0]).toMatch(/isn't read/);
  });

  it('makes one choice of alternatives that are each a single category', () => {
    const r = readProficiencies({
      toolProficiencies: [{ anyArtisansTool: 1 }, { anyMusicalInstrument: 1 }],
      skills: [{ any: 3 }],
    });
    expect(r.tools.choose).toEqual([
      { count: 1, from: ['*artisan', '*instrument'] },
    ]);
    expect(r.skills.choose).toEqual([{ count: 3, from: ['*any'] }]);
  });
});

describe('traitConfig', () => {
  it('maps names, pools and weapon filters to dnd5e keys', () => {
    const notes: string[] = [];
    expect(
      traitConfig(
        'weapons',
        { fixed: ['simple', '*martial:finesse'], choose: [] },
        notes,
      ),
    ).toEqual({
      grants: [
        'weapon:sim',
        'weapon:mar:rapier',
        'weapon:mar:scimitar',
        'weapon:mar:shortsword',
        'weapon:mar:whip',
      ],
      choices: [],
    });
    expect(
      traitConfig(
        'tools',
        {
          fixed: ["thieves' tools", "smith's tools"],
          choose: [{ count: 1, from: ['*instrument'] }],
        },
        notes,
      ),
    ).toEqual({
      grants: ['tool:thief', 'tool:art:smith'],
      choices: [{ count: 1, pool: ['tool:music:*'] }],
    });
    expect(notes).toEqual([]);
  });

  it('notes a name dnd5e has no key for, and keeps the rest', () => {
    const notes: string[] = [];
    const out = traitConfig(
      'languages',
      { fixed: ['common', 'gullspeak'], choose: [] },
      notes,
    );
    expect(out.grants).toEqual(['languages:standard:common']);
    expect(notes).toEqual(['languages: "gullspeak" has no dnd5e key']);
  });

  it('turns a choice from every skill into any skill', () => {
    const all = [
      'acrobatics',
      'animal handling',
      'arcana',
      'athletics',
      'deception',
      'history',
      'insight',
      'intimidation',
      'investigation',
      'medicine',
      'nature',
      'perception',
      'performance',
      'persuasion',
      'religion',
      'sleight of hand',
      'stealth',
      'survival',
    ];
    expect(
      traitConfig(
        'skills',
        { fixed: [], choose: [{ count: 1, from: all }] },
        [],
      ).choices,
    ).toEqual([{ count: 1, pool: ['skills:*'] }]);
  });
});

describe('readClass', () => {
  const r = readClass(tidewarden, classFeature);

  it('reads the class basics and spellcasting', () => {
    expect(r.identifier).toBe('tidewarden');
    expect(r.hitDie).toBe(8);
    expect(r.saves).toEqual(['dex', 'wis']);
    expect(r.primaryAbility).toEqual({ value: ['wis'], all: true });
    expect(r.spellcasting).toEqual({
      progression: 'half',
      ability: 'wis',
      roundUp: true,
      prepared: { scale: 'max-prepared' },
    });
  });

  it('reads table columns as scales, keeping only the levels that change', () => {
    expect(r.scales.map((s) => s.identifier)).toEqual([
      'tide-die',
      'currents',
      'cantrips-known',
      'max-prepared',
    ]);
    const [tide, currents, cantrips] = r.scales;
    expect(tide).toMatchObject({
      kind: 'dice',
      values: {
        1: { number: null, faces: 6 },
        5: { number: null, faces: 8 },
        11: { number: null, faces: 10 },
      },
    });
    expect(currents).toMatchObject({ kind: 'number', values: { 2: 2, 6: 3 } });
    expect(cantrips).toMatchObject({
      label: 'Cantrips',
      values: { 1: 2, 4: 3 },
    });
  });

  it('reads levels: features, ability score improvements and the subclass pick', () => {
    const summary = r.steps.map((s) =>
      s.type === 'features'
        ? `${s.level}: ${s.features.map((f) => `${f.record.name}${f.optional ? '?' : ''}`).join(', ')}`
        : `${s.level}: ${s.type}${s.type === 'asi' && s.name ? ` (${s.name})` : ''}`,
    );
    expect(summary).toEqual([
      '1: Undertow, Spellcasting',
      '2: Still Water?',
      '3: subclass',
      '4: asi',
      '5: Riptide',
      '19: asi (Epic Boon)',
    ]);
    expect(r.notes).toEqual([
      `"Currents" choices (optional features) aren't carried over yet`,
    ]);
  });

  it('writes a feature’s referenced features into its text', () => {
    const step = r.steps.find((s) => s.level === 5)!;
    const riptide = step.type === 'features' ? step.features[0].record : null;
    expect(JSON.stringify(riptide?.entries)).toContain(
      '"name":"Crashing Wave"',
    );
  });
});

describe('readSubclass', () => {
  it('grants the opening feature’s refs, and keeps its own text as the introduction', () => {
    const r = readSubclass(deep, subclassFeature);
    expect(r.identifier).toBe('deep');
    expect(r.classIdentifier).toBe('tidewarden');
    expect(r.intro).toEqual(['Keepers guard what sinks.']);
    expect(
      r.levels.map(
        (l) => `${l.level}: ${l.features.map((f) => f.record.name).join(', ')}`,
      ),
    ).toEqual(['3: Sounding, Dark Water', '6: Pressure']);
  });
});

describe('classesToFoundry', () => {
  const out = classesToFoundry(brew, ctx);
  const docs = out.documents.map((d) => d.data as Doc);
  const byId = new Map(docs.map((d) => [d._id, d]));
  const cls = docs.find((d) => d.type === 'class')!;
  const sub = docs.find((d) => d.type === 'subclass')!;

  it('writes the class, the subclass, and each granted feature once', () => {
    expect(out.failed).toEqual([]);
    expect(docs.map((d) => `${d.type} ${d.name}`)).toEqual([
      'class Tidewarden',
      'subclass Keeper of the Deep',
      'feat Undertow',
      'feat Spellcasting',
      'feat Still Water',
      'feat Riptide',
      'feat Sounding',
      'feat Dark Water',
      'feat Pressure',
    ]);
  });

  it('gives the class its data and advancement', () => {
    expect(cls.system).toMatchObject({
      identifier: 'tidewarden',
      hd: { denomination: 'd8' },
      primaryAbility: { value: ['wis'], all: true },
      spellcasting: {
        progression: 'half',
        ability: 'wis',
        preparation: { formula: '@scale.tidewarden.max-prepared' },
      },
      source: { book: 'TB', page: '12', rules: '2024' },
    });
    const adv = advOf(cls);
    expect(
      adv.map(
        (a) =>
          `${a.level ?? '-'} ${a.type}${a.classRestriction ? ` ${a.classRestriction}` : ''}`,
      ),
    ).toEqual([
      '- HitPoints',
      '- ScaleValue',
      '- ScaleValue',
      '- ScaleValue',
      '- ScaleValue',
      '1 Trait primary',
      '1 Trait primary',
      '1 Trait secondary',
      '1 Trait primary',
      '1 Trait',
      '1 Trait primary',
      '1 ItemGrant',
      '2 ItemGrant',
      '3 Subclass',
      '4 AbilityScoreImprovement',
      '5 ItemGrant',
      '19 AbilityScoreImprovement',
    ]);
    // Armor is the same for a new character and a multiclass: one advancement for both.
    const armor = adv.find((a) => a.type === 'Trait' && !a.classRestriction)!;
    expect(armor.configuration.grants).toEqual(['armor:lgt', 'armor:shl']);
    expect(adv.find((a) => a.name === 'Epic Boon')?.level).toBe(19);
    const tide = adv.find((a) => a.configuration.identifier === 'tide-die')!;
    expect(tide.configuration).toMatchObject({
      type: 'dice',
      scale: { 1: { number: null, faces: 6, modifiers: [] } },
    });
  });

  it('links every grant to a feature in the same compendium', () => {
    const grants = [cls, sub].flatMap((d) =>
      advOf(d)
        .filter((a) => a.type === 'ItemGrant')
        .flatMap((a) => a.configuration.items as Doc[]),
    );
    expect(grants).toHaveLength(7);
    for (const g of grants) {
      expect(g.uuid).toMatch(
        /^Compendium\.world\.test-book-classes\.Item\.[A-Za-z0-9]{16}$/,
      );
      expect(byId.has(g.uuid.split('.').pop())).toBe(true);
    }
    const level2 = advOf(cls).find(
      (a) => a.type === 'ItemGrant' && a.level === 2,
    )!;
    expect(level2.configuration.items[0].optional).toBe(true);
  });

  it('writes the subclass for its class, with its introduction and features', () => {
    expect(sub.system).toMatchObject({
      identifier: 'deep',
      classIdentifier: 'tidewarden',
      description: { value: '<p>Keepers guard what sinks.</p>' },
    });
    expect(advOf(sub).map((a) => `${a.level} ${a.type}`)).toEqual([
      '3 ItemGrant',
      '6 ItemGrant',
    ]);
  });

  it('writes a feature as a class feat with its options in its text', () => {
    const riptide = docs.find((d) => d.name === 'Riptide')!;
    expect(riptide.system).toMatchObject({
      type: { value: 'class', subtype: '' },
      requirements: 'Tidewarden',
      prerequisites: { level: 5 },
      identifier: 'riptide',
    });
    const html = riptide.system.description.value as string;
    expect(html).toContain('<strong>Crashing Wave.</strong>');
    expect(html).toContain('<li><p>Cold Current</p></li>');
  });

  it('keeps every id the same on a second export', () => {
    const again = classesToFoundry(brew, ctx).documents.map(
      (d) => d.data as Doc,
    );
    expect(again.map((d) => d._id)).toEqual(docs.map((d) => d._id));
    expect(Object.keys(again[0].system.advancement)).toEqual(
      Object.keys(cls.system.advancement),
    );
  });

  it('rounds half casters down as artificer under the 2014 rules', () => {
    const old = classesToFoundry(
      { ...brew, class: [{ ...tidewarden, edition: 'classic' }] },
      ctx,
    ).documents[0].data as Doc;
    expect(old.system.spellcasting.progression).toBe('artificer');
    expect(
      advOf(old).find((a) => a.type === 'Trait' && /Armor/.test(a.name))?.name,
    ).toBe('Armor Proficiencies');
  });

  it('says so when it has no compendium to link into', () => {
    const unlinked = classesToFoundry(brew, { ...ctx, packs: undefined });
    expect(unlinked.documents[0].notes).toContain(
      'feature links point at no compendium (export through the app to link them)',
    );
  });

  it('exports a subclass for a class the file does not have', () => {
    const brine = {
      name: 'Circle of Brine',
      shortName: 'Brine',
      source: 'TestBook',
      className: 'Druid',
      classSource: 'XPHB',
      subclassFeatures: ['Circle of Brine|Druid|XPHB|Brine|TestBook|3'],
    };
    const header = {
      name: 'Circle of Brine',
      source: 'TestBook',
      className: 'Druid',
      classSource: 'XPHB',
      subclassShortName: 'Brine',
      subclassSource: 'TestBook',
      level: 3,
      entries: ['Druids of the salt marsh.'],
    };
    const out = classesToFoundry(
      { subclass: [brine], subclassFeature: [header] },
      ctx,
    );
    const [doc, feat] = out.documents.map((d) => d.data as Doc);
    expect(doc.system.classIdentifier).toBe('druid');
    expect(feat.name).toBe('Circle of Brine');
  });

  it('fails a class that copies one outside the file', () => {
    const out = classesToFoundry(
      {
        class: [
          {
            name: 'Stormwarden',
            source: 'TestBook',
            _copy: { name: 'Cleric', source: 'XPHB' },
          },
        ],
      },
      ctx,
    );
    expect(out.failed).toEqual([
      {
        key: 'class',
        name: 'Stormwarden',
        error: "copies Cleric, which isn't in this file",
      },
    ]);
  });
});

describe('the class family in the export registry', () => {
  it('is one compendium for classes, subclasses and features', () => {
    // Counted as classes and subclasses; their features go along.
    expect(exportableTypes(brew)).toEqual([
      { key: 'class', label: 'Classes', count: 2, supported: true },
    ]);
    expect(
      exportableTypes({ subclass: [deep], subclassFeature }).map(
        (t) => t.count,
      ),
    ).toEqual([1]);
    const out = exportForFoundry(brew, ctx);
    expect(out.unsupported).toEqual([]);
    expect(out.packs.map((p) => [p.key, p.documents.length])).toEqual([
      ['class', 9],
    ]);
  });
});

describe('compareClasses', () => {
  const ours = classesToFoundry(brew, ctx).documents.map((d) => d.data as Doc);

  it('agrees with itself', () => {
    const report = compareClasses(ours, structuredClone(ours));
    expect(report).toMatchObject({ compared: 9, identical: 9, agreement: 1 });
  });

  it('finds a missing ability score improvement and a different grant', () => {
    const ref = structuredClone(ours);
    const cls = ref[0];
    for (const [id, a] of Object.entries(cls.system.advancement) as [
      string,
      Doc,
    ][])
      if (a.type === 'AbilityScoreImprovement' && a.level === 4)
        delete cls.system.advancement[id];
    // The reference grants Spellcasting at level 1 but not Undertow.
    const l1 = (Object.values(cls.system.advancement) as Doc[]).find(
      (a) => a.type === 'ItemGrant' && a.level === 1,
    )!;
    l1.configuration.items = l1.configuration.items.slice(1);
    const report = compareClasses(ours, ref);
    expect(report.diffs[0].fields).toEqual({
      'adv ItemGrant@1': ['spellcasting, undertow', 'spellcasting'],
      'adv AbilityScoreImprovement@4': ['2/2', '(none)'],
    });
  });
});
