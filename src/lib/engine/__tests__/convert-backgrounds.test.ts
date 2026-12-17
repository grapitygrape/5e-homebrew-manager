/**
 * Backgrounds (engine/convert/backgrounds.ts). The backgrounds are made up;
 * their layout is what marker exports for real books (a heading, a
 * description, the proficiency lines, sections and "(dN)" tables). The
 * real-book comparison with the Python toolkit is scripts/convert-parity.ts.
 */
import { describe, it, expect } from 'vitest';
import {
  Tagger,
  backgroundLanguages,
  backgroundSkills,
  backgroundTools,
  convertBook,
  hoistPrecedingText,
  mdDnRows,
  type RefNames,
} from '../convert/index.ts';

const REFS: RefNames = {
  creatures: [],
  spells: [],
  items: [],
  conditions: [],
};

const BOOK = [
  '# Appendix: Backgrounds',
  '',
  '## Lamplighter',
  '',
  'You kept the city lit through the long nights.',
  '',
  '*Requirement: Any class except wizard*',
  '',
  '**Skill Proficiencies:** Two of the following: Perception, Athletics, or',
  'Stealth',
  '**Tool Proficiencies:** Either tinker’s tools or glassblowers’ supplies',
  '**Languages:** One of your choice',
  '**Equipment:** A lamp pole and a pouch containing 10 gp',
  '',
  '### Feature: Night Watch',
  '',
  'You know which streets stay lit.',
  '',
  '### Ideal (d4)',
  '',
  '| d4 | Ideal |',
  '|---|---|',
  '| 1 | **Duty.** The light must not fail. |',
  '| 2 | **Safety.** Nobody walks in the dark. |',
  '| 3 | **Pride.** My lamps burn longest. |',
  '| 4 | **Freedom.** The night is mine. |',
  '',
  '### Variant Lamplighter: Ember Keeper',
  '',
  'Some lamplighters tend the great braziers instead.',
  '',
  '## Open Game License',
].join('\n');

describe('convertBook: backgrounds', () => {
  const r = convertBook({
    markdown: BOOK,
    refs: REFS,
    source: 'TestBook',
    sections: {
      backgrounds: { start: 'Appendix: Backgrounds', end: 'Open Game License' },
    },
  });

  it('reads the proficiencies as data and keeps them as a list', () => {
    const [bg] = r.background;
    expect(bg).toMatchObject({
      name: 'Lamplighter',
      hasFluff: true,
      skillProficiencies: [
        { choose: { from: ['perception', 'athletics', 'stealth'], count: 2 } },
      ],
      toolProficiencies: [
        {
          choose: { from: ["tinker's tools", "glassblower's supplies"] },
        },
      ],
      languageProficiencies: [{ anyStandard: 1 }],
    });
    expect(bg.entries).toMatchObject([
      {
        type: 'entries',
        name: 'Requirement',
        entries: ['Any class except wizard'],
      },
      {
        type: 'list',
        style: 'list-hang-notitle',
        items: [
          { name: 'Skill Proficiencies:' },
          { name: 'Tool Proficiencies:' },
          { name: 'Languages:' },
          {
            name: 'Equipment:',
            entry: 'A lamp pole and a pouch containing 10 gp',
          },
        ],
      },
      {
        type: 'entries',
        name: 'Feature: Night Watch',
        entries: ['You know which streets stay lit.'],
        data: { isFeature: true },
      },
      {
        type: 'table',
        colLabels: ['d4', 'Ideal'],
        colStyles: ['col-1 text-center', 'col-11'],
      },
    ]);
  });

  it('reads proficiency lines exported as bulleted list items', () => {
    const bulleted = convertBook({
      markdown: [
        '# Backgrounds',
        '',
        '## Apothecary',
        '',
        'You were a mixer of potions.',
        '',
        '- **• Skill Proficiencies:** Medicine, Nature',
        "- **• Tool Proficiencies:** Alchemist's supplies, herbalism kit",
        '- **• Equipment:** A set of common clothes',
        '',
        '## Feature: Herblore',
        '',
        'You know what potions are made of.',
      ].join('\n'),
      refs: REFS,
      source: 'TestBook',
      sections: { backgrounds: { start: 'Backgrounds', end: null } },
    });
    expect(bulleted.background).toEqual([
      expect.objectContaining({
        name: 'Apothecary',
        skillProficiencies: [{ medicine: true, nature: true }],
      }),
    ]);
  });

  it('makes a variant a copy with its own description', () => {
    expect(r.background[1]).toEqual({
      name: 'Variant Lamplighter (Ember Keeper)',
      source: 'TestBook',
      page: 1,
      _copy: { name: 'Lamplighter', source: 'TestBook' },
      hasFluff: true,
    });
    expect(r.backgroundFluff.map((f) => f.entries)).toEqual([
      ['You kept the city lit through the long nights.'],
      ['Some lamplighters tend the great braziers instead.'],
    ]);
  });
});

describe('background fields', () => {
  it('reads fixed skills plus a choice', () => {
    expect(
      backgroundSkills(
        'Insight and one choice from the following: Stealth, History, or Nature',
      ),
    ).toEqual([
      {
        insight: true,
        choose: { from: ['history', 'nature', 'stealth'], count: 1 },
      },
    ]);
    expect(backgroundSkills('Arcana, Religion')).toEqual([
      { arcana: true, religion: true },
    ]);
  });
  it('reads named languages, and "or" as one of them', () => {
    expect(backgroundLanguages('Elven and Giant')).toEqual([
      { elvish: true, giant: true },
    ]);
    expect(backgroundLanguages('Dwarvish or Gnomish')).toEqual([
      { dwarvish: true },
      { gnomish: true },
    ]);
  });
  it('reads a tool list with another set of artisan’s tools', () => {
    expect(
      backgroundTools("Thieves' tools, one other set of artisan's tools"),
    ).toEqual([{ "thieves' tools": true, anyArtisansTool: 1 }]);
  });
  it('recovers dN rows from a flattened paragraph or bare sentences', () => {
    const tagger = new Tagger({ refs: REFS });
    expect(
      mdDnRows(['1 I hum while I work. 2 I never sit down.'], tagger),
    ).toEqual([
      ['1', 'I hum while I work.'],
      ['2', 'I never sit down.'],
    ]);
    expect(mdDnRows(['I hum. I pace. I nap.'], tagger)).toEqual([
      ['1', 'I hum.'],
      ['2', 'I pace.'],
      ['3', 'I nap.'],
    ]);
  });
});

describe('hoistPrecedingText', () => {
  it('takes out a paragraph the PDF prints before the entity heading', () => {
    const intro =
      'Every guild in the old quarter keeps a ledger of its members, and the oldest of them go back three centuries or more.';
    const pdf = `Chapter Six\nThe Guilds\n${intro}\nLamplighter\nYou kept the city lit through the long nights.\n`;
    const ents = [
      {
        name: 'Lamplighter',
        entries: [
          'You kept the city lit through the long nights.',
          { type: 'entries', name: 'Feature', entries: [intro] },
        ],
      },
    ];
    const log: string[] = [];
    expect(hoistPrecedingText(ents, pdf, log)).toEqual([intro]);
    expect((ents[0].entries[1] as { entries: unknown[] }).entries).toEqual([]);
    expect(log).toHaveLength(1);
  });
});
