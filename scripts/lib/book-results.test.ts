import { describe, expect, it } from 'vitest';
import { compareResults, type BookResults } from './book-results.ts';

const accepted: BookResults = {
  kept: { markdown: 98.6, pdf: 97.8 },
  records: { monster: 20, spell: 4 },
  schema: 0,
  needs: 2,
  foundry: { documents: 24, failed: 0 },
  gaps: 10,
};

describe('compareResults', () => {
  it('fails a lost record type and more needs, and only notes a gain', () => {
    const now: BookResults = {
      ...accepted,
      kept: { markdown: 99.0, pdf: 97.8 },
      records: { monster: 20 },
      needs: 3,
    };
    const worse = compareResults(accepted, now).filter((c) => c.worse);
    expect(worse.map((c) => c.what)).toEqual(['spell records', 'needs']);
    expect(compareResults(accepted, now).find((c) => !c.worse)).toMatchObject({
      what: 'kept (markdown)',
      was: 98.6,
      now: 99,
    });
  });

  it("doesn't compare a measure one run lacks", () => {
    const now: BookResults = {
      ...accepted,
      kept: { markdown: 98.6, pdf: null },
      schema: null,
    };
    expect(compareResults(accepted, now)).toEqual([]);
  });
});
