/**
 * How much of a book reached its brew (engine/convert/coverage.ts, roadmap
 * SAFE-2): a chapter the output lacks is reported with its page, and what
 * is meant to go (the contents, the legendary actions boilerplate) is not.
 */
import { describe, it, expect } from 'vitest';
import { bookCoverage } from '../convert/index.ts';

const page = (n: number) => `<span id="page-${n - 1}-0"></span>`;
const MARSH =
  'The marsh is wet and cold, and the reeds grow taller than a mounted knight. Travellers keep to the old causeway.';
const DRAGON =
  "The bog dragon can take 3 legendary actions, choosing from the options below. Only one legendary action option can be used at a time and only at the end of another creature's turn. The bog dragon regains spent legendary actions at the start of its turn.";
const HILLS =
  'The hills are dry. Shepherds drive their flocks between the barrows, and no one sleeps near the standing stones after dark.';

describe('bookCoverage', () => {
  it('reports a dropped chapter with its page, and not what is meant to go', () => {
    const markdown = [
      `${page(1)}# Contents`,
      'Chapter 1: Marsh ..... 2',
      'Chapter 2: Hills ..... 3',
      `${page(2)}# Chapter 1: Marsh`,
      MARSH,
      DRAGON,
      `${page(3)}# Chapter 2: Hills`,
      HILLS,
    ].join('\n');
    // the renderer writes its own legendary actions text; chapter 2 is missing
    const output = `Chapter 1: Marsh\n\n${MARSH}\n\nThe bog dragon can take 3 legendary actions.`;
    const c = bookCoverage({ markdown }, output).markdown;
    expect(c.passages).toEqual([
      {
        words: 24,
        page: 3,
        lastPage: 3,
        first: 'Chapter 2 Hills The hills are dry Shepherds',
      },
    ]);
  });

  it('reads past a tag left unclosed in the output, in time, and counts the words after it', () => {
    const long = Array.from({ length: 4000 }, (_, i) => `The reeds of mile ${i} bend in the wind.`).join(' ');
    const markdown = `${page(1)}# Chapter 1: Marsh\n${MARSH}\n${long}`;
    // A roll table's cell can end in a bare "{@i": the rest of the text has no closing brace.
    const output = `A sodden map {@i\n\n${MARSH}\n\n${long}`;
    const c = bookCoverage({ markdown }, output).markdown;
    expect(c.percent).toBeGreaterThan(99);
  });
});
