/**
 * Drafting a book config (engine/convert/draft-config.ts): the guesses made
 * from a book's markdown, PDF text and bookmarks, and a note on each for the
 * creator to confirm. The books here are made up (the creatures they build on
 * are SRD ones); scripts/convert-draft.ts drafts a real book's.
 */
import { describe, it, expect } from 'vitest';
import {
  camel,
  convertBook,
  draftBookConfig,
  draftTitle,
  findSection,
  guessEdition,
  guessLevel,
  guessOffset,
  guessType,
  headingTexts,
  initials,
  pyEscape,
  suggestBoxes,
  suggestVariantSets,
  type OutlineEntry,
} from '../convert/index.ts';

/** Pages of filler text with a printed page number at the bottom: PDF page i + 1 prints i + 1 + offset. */
function pages(
  n: number,
  offset: number,
  extra: (i: number) => string = () => '',
): string {
  return Array.from(
    { length: n },
    (_, i) =>
      `Some text on this page.\n${extra(i)}\nMore text.\n${i + 1 + offset}\n`,
  ).join('\f');
}

describe('names from the title', () => {
  it('camel-cases a source id, dropping apostrophes', () => {
    expect(camel("The Warden's Tome of Tides")).toBe('TheWardensTomeOfTides');
  });
  it('abbreviates with small words in lower case, at most 8 letters', () => {
    expect(initials('Tome of Tides')).toBe('ToT');
    expect(initials('One Two Three Four Five Six Seven Eight Nine')).toBe(
      'OTTFFSSE',
    );
  });
  it('drops file-name tags and falls back to the file name', () => {
    expect(draftTitle({ title: '  Tome   of Tides (small) ' })).toBe(
      'Tome of Tides',
    );
    expect(draftTitle({ title: '' }, 'Tome_of_Tides (v1.2)')).toBe(
      'Tome of Tides',
    );
  });
});

describe('guessOffset', () => {
  it('reads printed page numbers at the foot of the pages', () => {
    expect(guessOffset(pages(12, -2))).toEqual([-2, 10]);
  });
  it('trusts no fewer than five numbers', () => {
    expect(guessOffset(pages(3, 4))).toEqual([0, 3]);
    expect(guessOffset('no numbers\fat all')).toEqual([0, 0]);
  });
  it('reads "- 7 -" and a number after a running title (a short page counts its lines twice, as the toolkit does)', () => {
    const t = Array.from(
      { length: 6 },
      (_, i) => `Body\nTome of Tides ${i + 3}`,
    ).join('\f');
    expect(guessOffset(t)).toEqual([2, 12]);
    const dashes = Array.from(
      { length: 6 },
      (_, i) => `Body\n– ${i + 1} –`,
    ).join('\f');
    expect(guessOffset(dashes)).toEqual([0, 12]);
  });
});

describe('book type, level and edition', () => {
  it('finds an adventure by who it is for, and its levels', () => {
    const t = pages(20, 0, (i) =>
      i === 1 ? 'An adventure for 3rd- to 5th-level characters.' : '',
    );
    expect(guessType(t, [])).toBe('adventure');
    expect(guessLevel(t)).toEqual({ start: 3, end: 5 });
  });
  it('calls a book with a stat block on most pages a book', () => {
    const t = pages(
      10,
      0,
      () => 'Armor Class 12 (leather armor)\nfor 1st-level characters',
    );
    expect(guessType(t, [])).toBe('book');
  });
  it('finds an adventure by its headings', () => {
    expect(guessType('nothing', ['## Adventure Background'])).toBe('adventure');
    expect(guessType('nothing', ['## Spells'])).toBe('book');
  });
  it('gives no level when the book does not say', () => {
    expect(guessLevel('A book of tides.')).toBeNull();
    expect(guessLevel('levels 30 to 40')).toBeNull();
  });
  it('tells 2024 stat blocks from 2014 ones', () => {
    expect(
      guessEdition([
        '**AC** 15 **Initiative** +2 (12)',
        '*Melee Attack Roll:* +4, reach 5 ft.',
      ]),
    ).toBe('one');
    expect(
      guessEdition([
        '**Armor Class** 12',
        '**Challenge** 1/8 (25 XP)',
        '*Melee Weapon Attack:* +3',
      ]),
    ).toBe('classic');
  });
});

const MD = [
  '# Tome of Tides', //0
  '## Table of Contents', //1
  '# Chapter 1: The Coast', //2
  'Sorrel Vane uses the game statistics of a veteran.', //3
  "Another creature can't use the game statistics of a lich.", //4
  '### Mara Holt', //5
  'Mara Holt uses the game statistics of a **bandit captain**, with the following changes:', //6
  '- She speaks Aquan.', //7
  'Text.', //8
  '#### Variant: Tide Zombies', //9
  '##### Barnacled', //10
  'Text.', //11
  '##### Drowned', //12
  'Text.', //13
  '# Appendix A: Magic Items and Spells', //14
  '*Wondrous item, rare*', //15
  '## Spells', //16
  'Casting Time: 1 action', //17
  'Casting Time: 1 minute', //18
  '# Open Game License', //19
  'Legal text.', //20
];
const OUTLINE: OutlineEntry[] = [
  { title: 'Chapter 1: The Coast', page: 3, depth: 0 },
  { title: 'Appendix A: Magic Items and Spells', page: 10, depth: 0 },
  { title: 'Spells', page: 11, depth: 1 },
  { title: 'Open Game License', page: 12, depth: 0 },
];

describe('headings and sections', () => {
  it('reads headings without their markup', () => {
    expect(headingTexts(['## **Spells**', 'text', ' # Indented'])).toEqual([
      [0, 2, 'Spells'],
      [2, 0, 'Indented'],
    ]);
  });
  it('picks the shortest bookmark section that proves it holds spells', () => {
    const heads = headingTexts(MD);
    expect(
      findSection(OUTLINE, heads, MD, /\bspells\b/, /Casting Time/),
    ).toEqual({
      start: 'Spells',
      end: 'Open Game License',
    });
  });
  it('picks the section holding the most proof over a shorter one with less', () => {
    // A spell list before the descriptions (two Casting Time lines, from a side note) and the descriptions themselves.
    const md = [
      '# SPELLS',
      'Casting Time: a note',
      'Casting Time: another',
      '# SPELL DESCRIPTIONS',
      ...Array.from(
        { length: 5 },
        (_, i) =>
          `##### Spell ${i}\n*1st-level evocation*\n**Casting Time:** 1 action`,
      ),
      '# INGREDIENTS',
    ]
      .join('\n')
      .split('\n');
    const marks = headingTexts(md).map(([, level, t]) => ({
      title: t,
      page: 0,
      depth: level - 1,
    }));
    expect(
      findSection(
        marks,
        headingTexts(md),
        md,
        /\bspells\b|\bspell descriptions\b/,
        /Casting Time/,
      ),
    ).toEqual({
      start: 'SPELL DESCRIPTIONS',
      end: 'INGREDIENTS',
    });
  });
  it('finds no section without the proof', () => {
    const heads = headingTexts(MD);
    expect(
      findSection(OUTLINE, heads, MD, /backgrounds?\b/, /Skill Proficienc/, 1),
    ).toBeNull();
  });
});

describe('creatures built from others', () => {
  it('suggests a box under its own heading, and one from a sentence, but not a sentence about any creature', () => {
    expect(suggestBoxes(MD, headingTexts(MD))).toEqual([
      {
        name: 'Sorrel Vane',
        start: 'Sorrel Vane uses the game statistics',
        sentence: true,
      },
      { name: 'Mara Holt', start: '^### Mara Holt' },
    ]);
  });
  it("suggests no box for a magic item that uses a weapon's statistics", () => {
    const md = [
      '# Magic Items',
      '##### **6 CANSECO BAT**',
      '*Weapon (Warhammer), Uncommon (Requires Attunement)*',
      'This baseball bat uses the statistics of a +1 warhammer.',
    ];
    expect(suggestBoxes(md, headingTexts(md))).toEqual([]);
  });
  it('starts a box under a bold heading where the converter finds it', () => {
    const md = [
      '# Chapter 1: Beasts',
      '### **Gravehound**',
      'A gravehound uses the statistics of a mastiff, with the following changes:',
      '- It has 20 hit points.',
    ];
    const boxes = suggestBoxes(md, headingTexts(md));
    expect(boxes.map((b) => b.name)).toEqual(['Gravehound']);
    const r = convertBook({
      markdown: md.join('\n'),
      refs: { creatures: [], spells: [], items: [], conditions: [] },
      source: 'Test',
      sections: {},
      modifications: { boxes },
    });
    // before, "start pattern '^### Gravehound' not found"
    expect(r.report.needs).toEqual([]);
  });
  it('suggests a variant group with two headings under it', () => {
    expect(suggestVariantSets(headingTexts(MD))).toEqual([
      { heading: 'Variant: Tide Zombies', base: '?', stop: '^#{1,4} ' },
    ]);
  });
  it('suggests a box for a heading followed by a change list, starting at as much of the sentence as tells it apart (decision 69)', () => {
    const md = [
      '## Frost Rat',
      '',
      'A frost rat is rimed with ice.',
      '',
      "Replace the Giant Rat's Pack Tactics trait with the Cold Blood trait.",
      '',
      '**Cold Blood.** The rat has resistance to cold damage.',
      '',
      '## Ash Rat',
      '',
      "Replace the Giant Rat's Pack Tactics trait with the Soot Cloak trait.",
      '',
      '#### Traits',
      '',
      'Some rats use the game statistics of a giant rat.',
      '',
      // A recipe's step reads like a change ("add … to the …") but names no creature's statistics.
      '## Rat Stew',
      '',
      'Add these last ingredients to the stew and let them cook for five minutes.',
      // A design note: a statistic's word ("skill") only after the first clause.
      '## Design Notes',
      '',
      'Add more variety to the encounters, and now and then a quick skill challenge instead of a fight.',
    ];
    expect(suggestBoxes(md, headingTexts(md))).toEqual([
      {
        name: 'Frost Rat',
        start: "^Replace the Giant Rat's Pack Tactics trait with the Cold",
      },
      {
        name: 'Ash Rat',
        start: "^Replace the Giant Rat's Pack Tactics trait with the Soot",
      },
    ]);
    const r = draftBookConfig({
      markdown: md.join('\n'),
      pdfText: 'Nothing here.',
      outline: [],
      fileName: 'Rats',
    });
    expect(
      r.notes
        .filter((n) => n.field === 'modifications')
        .map((n) => n.text.split(' were found')[0]),
    ).toEqual([
      "0 creature(s) built from another creature's statistics",
      '2 creature(s) written as changes to another creature ("Replace the <creature>\'s … with …")',
    ]);
  });
  it('takes a rule about copying for no creature', () => {
    const r = draftBookConfig({
      markdown:
        "### Unique\nAnother creature can't use the game statistics of an Elder Rat using magic.\n### Mara\nMara uses the game statistics of a mage.",
      pdfText: 'Nothing here.',
      outline: [],
      fileName: 'Rats',
    });
    expect(r.config.modifications?.boxes?.map((b) => b.name)).toEqual(['Mara']);
  });
  it("escapes as Python's re.escape does", () => {
    expect(pyEscape("Mara's Crew-2 (big)")).toBe(
      "Mara's\\ Crew\\-2\\ \\(big\\)",
    );
  });
});

describe('draftBookConfig', () => {
  const text = pages(12, -2, (i) =>
    i === 0 ? 'An adventure for 2nd- to 4th-level characters' : '',
  );
  const { config, notes } = draftBookConfig({
    markdown: MD.join('\n'),
    pdfText: text,
    outline: OUTLINE,
    info: {
      title: 'Tome of Tides',
      author: 'Made-up Press',
      creationDate: 'D:20240102120000Z',
    },
    paths: {
      pdf: 'tides.pdf',
      markdown: 'tides.raw.md',
      pdfText: 'tides.pdf.txt',
      data: '../5e/data',
    },
    site: null,
  });
  it('fills the config as the toolkit writes it', () => {
    expect(config.book).toEqual({
      title: 'Tome of Tides',
      source: 'TomeOfTides',
      abbreviation: 'ToT',
      authors: ['Made-up Press'],
      published: '2024-01-02',
      type: 'adventure',
      level: { start: 2, end: 4 },
      edition: 'classic',
    });
    expect(Object.keys(config.book).at(-1)).toBe('edition');
    expect(config.pageOffset).toBe(-2);
    expect(config.sections).toEqual({
      spells: { start: 'Spells', end: 'Open Game License' },
      bookEnd: 'Open Game License',
      tableOfContents: 'Table of Contents',
      // the contents' depth, a setting for every book (decision 64)
      indexDepth: 2,
    });
    expect(config.modifications.boxes).toHaveLength(2);
    expect(config.variantSets).toEqual([]);
    expect(config.inputs).toEqual({
      pdf: 'tides.pdf',
      markdown: 'tides.raw.md',
      outline: 'outline.json',
      pdfText: 'tides.pdf.txt',
      data: '../5e/data',
    });
    expect(config.checks).toEqual({ validate: true, site: null });
    expect(config.foundry).toEqual({
      enabled: true,
      label: 'Tome of Tides',
      moduleDir: null,
    });
  });
  it('notes every guess', () => {
    const fields = notes.map((n) => n.field);
    for (const f of [
      'book.source',
      'book.abbreviation',
      'book.authors',
      'book.published',
      'book.type',
      'book.level',
      'book.edition',
      'pageOffset',
      'cleanup.fixes',
      'sections',
      'sections.indexDepth',
      'modifications',
      'variantSets',
      'checks.site',
      'foundry.label',
      'foundry.moduleDir',
    ])
      expect(fields).toContain(f);
    expect(notes.find((n) => n.field === 'pageOffset')?.text).toContain(
      'guessed from 10 printed page numbers',
    );
    expect(notes.find((n) => n.field === 'variantSets')?.suggestions).toEqual([
      {
        heading: 'Variant: Tide Zombies',
        base: '<creature>',
        stop: '^#{1,4} ',
      },
    ]);
  });
  it('asks for the levels of an adventure that does not say them, and leaves out what it has not got', () => {
    const r = draftBookConfig({
      markdown: '## Running the Adventure\nText.',
      pdfText: 'Nothing here.',
      outline: [],
      fileName: 'Tome_of_Tides',
    });
    expect(r.config.book.level).toBeNull();
    expect(r.config.book.published).toBeUndefined();
    expect(r.config.book.authors).toEqual([]);
    expect(r.notes.find((n) => n.field === 'book.level')?.text).toContain(
      'required for an adventure',
    );
    expect(r.notes.find((n) => n.field === 'pageOffset')?.text).toContain(
      'could not tell',
    );
    // no bookmarks: the chapter level is asked for (no heading level repeats)
    expect(r.config.sections).toEqual({ chapterLevel: null, indexDepth: 1 });
    expect(
      r.notes.find((n) => n.field === 'sections.chapterLevel')?.text,
    ).toContain('no heading level repeats');
  });
  it('with no bookmarks, lists only the chapters when depth 2 would list more than 200 sections (decision 72)', () => {
    const md = (n: number) =>
      [
        '# Chapter 1: The Mill',
        ...Array.from({ length: n }, (_, i) => `# Room ${i + 1}\nText.`),
        '# Chapter 2: The Fen',
        'Text.',
      ].join('\n');
    const draft = (n: number) =>
      draftBookConfig({
        markdown: md(n),
        pdfText: 'Nothing here.',
        outline: [],
        fileName: 'Mill',
      });
    expect(draft(200).config.sections.indexDepth).toBe(2);
    const r = draft(201);
    expect(r.config.sections.indexDepth).toBe(1);
    expect(
      r.notes.find((n) => n.field === 'sections.indexDepth')?.text,
    ).toContain('2 would list 201 sections');
  });
  it('with no bookmarks, starts chapters at the headings that read as chapters and says so (decision 63)', () => {
    const r = draftBookConfig({
      markdown: [
        '# Chapter 1: The Mill',
        'Text.',
        '# Upper Floor',
        'Text.',
        '# Chapter 2: The Fen',
        'Text.',
      ].join('\n'),
      pdfText: 'Nothing here.',
      outline: [],
      fileName: 'Tome_of_Tides',
    });
    expect(r.config.sections).toEqual({ chapterLevel: null, indexDepth: 2 });
    expect(
      r.notes.find((n) => n.field === 'sections.chapterLevel')?.text,
    ).toContain('2 headings that read as chapters');
    expect(
      r.notes.find((n) => n.field === 'sections.indexDepth')?.text,
    ).toContain('contents preview');
  });
});
