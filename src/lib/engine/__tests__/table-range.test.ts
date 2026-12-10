/**
 * Table lists: what a row's weight or range field means, which rolls land on
 * each row, and what's wrong with a table's ranges against its formula.
 */
import { describe, it, expect } from 'vitest';
import { assignRanges, defaultFormula, formulaBounds, parseShare, tableProblems } from '../table-range.ts';

describe('parseShare', () => {
  it('reads a weight, a range, or blank', () => {
    expect(parseShare('3')).toEqual({ weight: 3 });
    expect(parseShare('5–6')).toEqual({ range: [5, 6] });
    expect(parseShare(' 7 - 9 ')).toEqual({ range: [7, 9] });
    expect(parseShare('')).toEqual({});
  });

  it('is null for what it can’t read', () => {
    expect(parseShare('0')).toBeNull();
    expect(parseShare('6-5')).toBeNull();
    expect(parseShare('two')).toBeNull();
  });
});

describe('assignRanges', () => {
  it('runs weights on from the last range', () => {
    expect(assignRanges([{ weight: 2 }, {}, { range: [10, 12] }, { weight: 3 }])).toEqual([
      [1, 2],
      [3, 3],
      [10, 12],
      [13, 15],
    ]);
  });
});

describe('formulas', () => {
  it('bounds dice with a modifier', () => {
    expect(formulaBounds('1d100')).toEqual({ min: 1, max: 100 });
    expect(formulaBounds('2d6+1')).toEqual({ min: 3, max: 13 });
    expect(formulaBounds('roll it')).toBeNull();
  });

  it('defaults to one die that covers every row', () => {
    expect(defaultFormula([[1, 2], [3, 8]])).toBe('1d8');
  });
});

describe('tableProblems', () => {
  it('finds overlaps, gaps and rolls outside the formula', () => {
    const problems = tableProblems(
      [
        [1, 3],
        [3, 4],
        [7, 12],
      ],
      { min: 1, max: 10 },
    );
    expect(problems).toEqual([
      'Rows 1 and 2 both take 3.',
      'Nothing rolls 5–6.',
      'Row 3 goes past 10, the highest roll.',
    ]);
  });

  it('is empty for a table that covers its formula exactly', () => {
    expect(tableProblems([[1, 2], [3, 6]], { min: 1, max: 6 })).toEqual([]);
  });
});
