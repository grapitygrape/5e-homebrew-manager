/**
 * The book config check (engine/convert/config-check.ts, decision 52): the
 * port of the Python toolkit's bookconfig.py settings table and checks, run
 * before converting. The configs are made up.
 */
import { describe, it, expect } from 'vitest';
import {
  BOOK_CONFIG_DEFAULTS,
  BOOK_CONFIG_FIELDS,
  checkBookConfig,
  foundrySlug,
  nearestConfigKey,
} from '../convert/index.ts';

const GOOD = {
  book: {
    title: 'The Sunken Abbey',
    source: 'SunkenAbbeyXYZ',
    abbreviation: 'SAb',
    authors: ['Fen Press'],
    type: 'adventure',
    level: { start: 1, end: 5 },
  },
  inputs: { pdf: 'abbey/The Sunken Abbey.pdf', markdown: 'abbey.md' },
  pageOffset: -2,
  sections: { spells: { start: 'New Spells', end: null } },
  modifications: { boxes: [{ name: 'Abbot', start: '^#### Abbot' }] },
  _note: 'keys starting with _ are notes',
};

const fields = (ps: { field: string }[]) => ps.map((p) => p.field);

describe('checkBookConfig', () => {
  it('passes a good config and fills in the defaults and the derived settings', () => {
    const raw = structuredClone(GOOD);
    const { config, errors, warnings } = checkBookConfig(raw);
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(config).toMatchObject({
      book: {
        full: 'The Sunken Abbey',
        edition: 'classic',
        version: '1.0.0',
        convertedBy: ['homebrew toolkit'],
      },
      inputs: {
        outline: 'outline.json',
        pdfText: 'abbey/The Sunken Abbey.pdf.txt',
        data: '../5e/data',
      },
      output: { file: 'Fen Press; The Sunken Abbey.json', dir: '.' },
      pageOffset: -2,
      gear: true,
      bases: ['bestiary/bestiary-mm.json'],
      sections: { frontMatter: true },
      modifications: { namedNpcs: true },
      foundry: {
        label: 'The Sunken Abbey (XYZ)',
        slug: 'sunken-abbey-xyz',
        creaturePacks: ['dnd5e.monsters'],
      },
    });
    // the caller's object is left as it was
    expect(raw).toEqual(GOOD);
  });

  it('keeps what the config gives over the defaults', () => {
    const { config } = checkBookConfig({
      ...GOOD,
      book: { ...GOOD.book, full: 'Abbey', edition: 'one' },
      gear: false,
      foundry: { slug: 'abbey' },
    });
    expect(config).toMatchObject({
      book: { full: 'Abbey', edition: 'one' },
      gear: false,
      foundry: { slug: 'abbey' },
    });
  });

  it('lists every missing required setting', () => {
    const { errors } = checkBookConfig({ book: { title: 'X' }, inputs: {} });
    expect(errors).toEqual([
      { field: 'book.source', text: 'required setting is missing' },
      { field: 'book.abbreviation', text: 'required setting is missing' },
      { field: 'inputs.pdf', text: 'required setting is missing' },
      { field: 'inputs.markdown', text: 'required setting is missing' },
    ]);
  });

  it('allows no PDF (null), but not an empty title', () => {
    const { errors } = checkBookConfig({
      ...GOOD,
      book: { ...GOOD.book, title: ' ' },
      inputs: { pdf: null, markdown: 'abbey.md' },
    });
    expect(errors).toEqual([
      { field: 'book.title', text: 'must be some text' },
    ]);
  });

  it('names unknown settings with the setting they probably meant', () => {
    const { errors } = checkBookConfig({
      ...GOOD,
      book: { ...GOOD.book, sorce: 'X' },
      spells: { start: 'Spells', end: null },
      colour: 'red',
      banana: 1,
    });
    expect(errors).toEqual([
      {
        field: 'book.sorce',
        text: 'unknown setting; did you mean "book.source"?',
      },
      {
        field: 'spells',
        text: 'unknown setting; did you mean "sections.spells"?',
      },
      { field: 'colour', text: 'unknown setting; did you mean "book.color"?' },
      { field: 'banana', text: 'unknown setting' },
    ]);
  });

  it('checks the values', () => {
    const { errors, warnings } = checkBookConfig({
      ...GOOD,
      book: {
        ...GOOD.book,
        source: 'Sunken-Abbey',
        type: 'module',
        edition: '2024',
        published: '12/01/2026',
        color: '#825494',
      },
      pageOffset: 1.5,
      gear: 'yes',
      cleanup: {
        fixes: [
          ['a', 'b', 1, 'why'],
          ['a', 'b'],
        ],
      },
      modifications: { boxes: [{ name: 'Abbot', start: '(' }, { start: 'x' }] },
      variantSets: [{ heading: 'Variant: Ghouls' }],
    });
    expect(fields(errors)).toEqual([
      'pageOffset',
      'gear',
      'book.source',
      'book.type',
      'book.edition',
      'book.published',
      'cleanup.fixes.1',
      'modifications.boxes.0.start',
      'modifications.boxes.1',
      'variantSets.0',
    ]);
    expect(errors[2].text).toBe(
      'must be letters and digits only: "Sunken-Abbey"',
    );
    expect(errors[1].text).toBe('must be a boolean, not a string');
    expect(fields(warnings)).toEqual(['book.color', 'book.level']);
  });

  it('checks the chapter level and the contents depth of a book without bookmarks', () => {
    const check = (sections: object) =>
      checkBookConfig({ ...GOOD, sections }).errors;
    expect(check({ chapterLevel: 2, indexDepth: 3 })).toEqual([]);
    expect(check({ chapterLevel: null })).toEqual([]);
    expect(check({ chapterLevel: 0, indexDepth: 4 })).toEqual([
      {
        field: 'sections.chapterLevel',
        text: 'must be a heading level from 1 to 6 (or null to pick one), not 0',
      },
      { field: 'sections.indexDepth', text: 'must be 1, 2 or 3, not 4' },
    ]);
    expect(checkBookConfig(structuredClone(GOOD)).config).toMatchObject({
      sections: { indexDepth: 2 },
    });
  });

  it('checks an adventure level range', () => {
    const { errors } = checkBookConfig({
      ...GOOD,
      book: { ...GOOD.book, level: { start: 9, end: 3 } },
    });
    expect(errors).toEqual([
      { field: 'book.level', text: 'starts after it ends (9 to 3)' },
    ]);
  });

  it('refuses what is not an object', () => {
    expect(fields(checkBookConfig([]).errors)).toEqual(['']);
    expect(checkBookConfig({ ...GOOD, sections: 'Spells' }).errors).toEqual([
      {
        field: 'sections',
        text: 'must be a group of settings (an object), not a string',
      },
    ]);
  });
});

describe('the settings table', () => {
  it("is the draft's defaults' one source", () => {
    expect(BOOK_CONFIG_DEFAULTS).toEqual({
      'book.edition': 'classic',
      'inputs.outline': 'outline.json',
      pageOffset: 0,
      'cleanup.glyphBullets': [],
      'cleanup.fixes': [],
      'modifications.boxes': [],
      variantSets: [],
      'checks.validate': true,
      'foundry.enabled': false,
    });
    // the toolkit's 54, and sections.chapterLevel and sections.indexDepth (decision 54)
    expect(BOOK_CONFIG_FIELDS).toHaveLength(56);
  });

  it('suggests nothing for a key far from every setting', () => {
    expect(nearestConfigKey('book.titel')).toBe('book.title');
    expect(nearestConfigKey('zzzzzzzz')).toBeNull();
  });

  it('names the Foundry files from the source id', () => {
    expect(foundrySlug('SunkenAbbeyXYZ')).toBe('sunken-abbey-xyz');
    expect(foundrySlug('XYZAbbey2')).toBe('xyz-abbey2');
  });
});
