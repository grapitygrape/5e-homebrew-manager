/**
 * Tests for engine/build/source: guessing a new source's details from the
 * pasted input, naming its brew file, and refusing a bad or repeated one.
 */
import { describe, it, expect } from 'vitest';
import { brewFileName, detailsFromPdfName, freeSourceId, guessSource, sourceProblems, titleDoubt } from '../build/source.ts';
import type { BuildSource } from '../build/types.ts';

const source = (over: Partial<BuildSource> = {}): BuildSource => ({
  json: 'LostVale',
  abbreviation: 'LV',
  full: 'The Lost Vale',
  author: 'Mira Test',
  rules: '2014',
  file: 'Mira Test; The Lost Vale.json',
  ...over,
});

describe('guessSource', () => {
  it('takes the title from the first heading and the author from a byline', () => {
    const s = guessSource('Some preamble\n\n# The Lost Vale: Tales\n\nby Mira Test\n\n## Chapter 1\n');
    expect(s.full).toBe('The Lost Vale: Tales');
    expect(s.author).toBe('Mira Test');
    expect(s.json).toBe('TheLostValeTales');
    expect(s.abbreviation).toBe('TLVT');
    expect(s.file).toBe('Mira Test; The Lost Vale Tales.json');
    expect(s.rules).toBe('2014');
  });

  it('uses the first line when there is no heading, and an empty author', () => {
    const s = guessSource('\n  Cinder and Salt  \nA few words.\n');
    expect(s.full).toBe('Cinder and Salt');
    expect(s.author).toBe('Homebrew');
    expect(s.json).toBe('CinderAndSalt');
    expect(s.file).toBe('Homebrew; Cinder and Salt.json');
  });

  it('ignores a "by" line far from the top', () => {
    const lines = ['# Book', ...Array.from({ length: 30 }, (_, i) => `Line ${i}`), 'by Someone'];
    expect(guessSource(lines.join('\n')).author).toBe('Homebrew');
  });

  it('does not take a title that starts with "By" for a byline', () => {
    const s = guessSource('By the Light of the Moon\n\nA short tale.\n');
    expect(s.full).toBe('By the Light of the Moon');
    expect(s.author).toBe('Homebrew');
    expect(guessSource('# By the Light of the Moon\n').author).toBe('Homebrew');
  });

  it('does not take an opening sentence that starts with "By" for a byline', () => {
    expect(guessSource('# Book\n\nBy the time the party arrives, the door is shut.\n').author).toBe('Homebrew');
    expect(guessSource('# Book\n\nBy the lake\n').author).toBe('Homebrew');
  });

  it('strips markdown emphasis from the byline', () => {
    expect(guessSource('# Book\n*By Mira Test*\n').author).toBe('Mira Test');
  });

  it.each(['Weapon Mastery: Nick', 'Initiative +3', '**Failure:** Prone.'])(
    'marks 2024 rules from "%s"',
    (marker) => {
      expect(guessSource(`# Book\n\n${marker}\n`).rules).toBe('2024');
    },
  );

  it('gives an abbreviation of at least two letters', () => {
    expect(guessSource('# Embers').abbreviation).toHaveLength(2);
    expect(guessSource('# the old road').abbreviation).toBe('TOR');
  });

  it('gives empty details for empty input', () => {
    const s = guessSource('  \n');
    expect(s.full).toBe('');
    expect(s.json).toBe('');
  });
});

describe('brewFileName', () => {
  it('removes characters Windows file names cannot hold', () => {
    const name = brewFileName({ author: 'A/B', full: 'X: Y' });
    expect(name).not.toMatch(/[/:]/);
    expect(name).toBe('AB; X Y.json');
  });

  it('falls back to Homebrew for an empty author', () => {
    expect(brewFileName({ author: '', full: 'Tome' })).toBe('Homebrew; Tome.json');
    expect(brewFileName({ author: '?*', full: 'Tome' })).toBe('Homebrew; Tome.json');
  });

  it('drops control characters and trailing dots and spaces', () => {
    expect(brewFileName({ author: 'Me', full: 'Tome\t\u0001 ...' })).toBe('Me; Tome.json');
  });
});

describe('sourceProblems', () => {
  it('passes a good, new source', () => {
    expect(sourceProblems(source(), ['Other; Book.json'])).toEqual([]);
  });

  it('reports an existing file', () => {
    const problems = sourceProblems(source(), ['Mira Test; The Lost Vale.json']);
    expect(problems.join(' ')).toContain('already exists; a source is built once');
  });

  it('matches an existing file regardless of case', () => {
    expect(sourceProblems(source(), ['mira test; the lost vale.JSON'])).toHaveLength(1);
  });

  it('finds no problem in a guess from text with no byline', () => {
    expect(sourceProblems(guessSource('# Cinder and Salt\n\nText.\n'), [])).toEqual([]);
  });

  it('reports empty fields and a bad json id', () => {
    expect(sourceProblems(source({ full: ' ', author: '' }), [])).toHaveLength(1);
    expect(sourceProblems(source({ json: 'Lost Vale!' }), [])).toHaveLength(1);
  });
});

describe('sourceProblems, for a name or an id that cannot be used', () => {
  it('says what to change in a file name the homebrew folder refuses', () => {
    const why = (file: string) => sourceProblems(source({ file }), []).join(' ');
    expect(why('The Lost Vale')).toMatch(/has to end in \.json/);
    expect(why('books/The Lost Vale.json')).toMatch(/slash/);
    expect(why('The Lost Vale.. Again.json')).toMatch(/two dots in a row/);
    expect(why('The Lost Vale: Again.json')).toMatch(/can’t have any of these/);
    expect(why('Index.json')).toMatch(/keeps for itself/);
    expect(why('.json')).toMatch(/something before/);
    expect(why(' Mira Test; The Lost Vale.json ')).toBe('');
    expect(sourceProblems(source({ file: ' mira test; the lost vale.json ' }), ['Mira Test; The Lost Vale.json'])).toHaveLength(1);
  });

  it('suggests a file name that can be used, from a title with dots in it', () => {
    for (const title of ['The Beginning... Again', 'Wait.. What', 'Vol. 2']) expect(sourceProblems(guessSource(`# ${title}\n\nText.\n`), []), title).toEqual([]);
    expect(brewFileName({ author: 'Me', full: 'The Beginning... Again' })).toBe('Me; The Beginning. Again.json');
  });

  it('refuses an id in use, names the file that has it, and offers a free one', () => {
    const used = new Map([['lostvale', 'Other; Vale.json'], ['lostvale2', 'Third; Vale.json'], ['phb', '']]);
    expect(sourceProblems(source(), [], used)).toEqual([
      'Other; Vale.json already uses the short id LostVale, and one book would hide the other. Try LostVale3.',
    ]);
    expect(sourceProblems(source({ json: 'PHB' }), [], used).join(' ')).toMatch(/PHB is the short id of an official book.*Try PHB2\./);
    expect(sourceProblems(source({ json: 'LostVale3' }), [], used)).toEqual([]);
    expect(freeSourceId('Free', used)).toBe('');
  });
});

describe('titleDoubt', () => {
  it('flags a first heading that is front matter, alone or joined', () => {
    for (const t of ['Cover & Credits', 'Credits', 'Table of Contents', 'Cover and Credits', 'Introduction'])
      expect(titleDoubt(t), t).toMatch(/looks like a page of the book/);
  });

  it('passes a title that only starts with a front-matter word, and says when there is none', () => {
    for (const t of ['Introduction to Necromancy', 'The Lost Vale', 'Credits Due: A Heist']) expect(titleDoubt(t), t).toBe('');
    expect(titleDoubt('  ')).toMatch(/no heading/);
  });
});

describe('detailsFromPdfName', () => {
  it('reads a bracketed publisher and drops the edition mark', () => {
    expect(detailsFromPdfName('[Ember Press] The Lost Vale v202503.pdf')).toEqual({ full: 'The Lost Vale', author: 'Ember Press' });
  });

  it('reads "Publisher - Title", underscores as spaces, and a bare title', () => {
    expect(detailsFromPdfName('Mira_Test - Cinder_and_Salt.PDF')).toEqual({ full: 'Cinder and Salt', author: 'Mira Test' });
    expect(detailsFromPdfName('The Lost Vale (2026).pdf')).toEqual({ full: 'The Lost Vale' });
    expect(detailsFromPdfName('[Ember Press] .pdf')).toBeNull();
  });
});
