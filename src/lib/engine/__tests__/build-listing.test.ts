/**
 * Tests for engine/build/listing: where a listed run stands, as the page's run
 * list and the Dashboard say it.
 */
import { describe, it, expect } from 'vitest';
import { listingState } from '../build/listing.ts';
import type { BuildListing } from '../build/types.ts';

const when = (iso: string | undefined) => (iso ? `on ${iso.slice(0, 10)}` : '');
const run = (over: Partial<BuildListing> = {}): BuildListing => ({ file: 'A; Book.json', stage: 'convert', full: 'Book', ...over });

describe('listingState', () => {
  it('a run still converting says which stage it is at', () => {
    expect(listingState(run(), when)).toMatchObject({ line: 'Step 3 of 4 · Converting', pill: 'In progress', action: 'Continue' });
  });

  it('a written file still getting its Foundry details is not called built yet', () => {
    const s = listingState(run({ stage: 'foundry', landedAt: '2026-12-18T00:48:00Z' }), when);
    expect(s.line).toBe('File written on 2026-12-18 · filling in Foundry details');
    expect(s.action).toBe('Continue');
  });

  it('a saved run that never went to Foundry says so', () => {
    const s = listingState(run({ stage: 'done', landedAt: '2026-12-18T00:48:00Z', savedAt: '2026-12-18T00:55:00Z' }), when);
    expect(s).toMatchObject({ line: 'Built on 2026-12-18', pill: 'Not in Foundry yet', action: 'Review and send' });
  });

  it('a run from a homebrew file never says the run wrote it', () => {
    const from = { fromFile: true as const, landedAt: '2026-12-18T00:48:00Z' };
    expect(listingState(run({ ...from, stage: 'foundry' }), when).line).toBe('From your homebrew file · filling in Foundry details');
    expect(listingState(run({ ...from, stage: 'done', savedAt: '2026-12-19T00:55:00Z' }), when).line).toBe('Checked on 2026-12-19');
  });

  it('a sent run names the world', () => {
    const s = listingState(
      run({ stage: 'done', landedAt: 't', savedAt: 't', sentToFoundry: { at: '2026-12-19T01:00:00Z', world: 'Greyhollow' } }),
      when,
    );
    expect(s).toMatchObject({ line: 'Sent to Greyhollow on 2026-12-19', pill: 'In Foundry', tone: 'positive' });
  });

  it('a run waiting on the creator to accept a loss needs them, whatever else is true', () => {
    const s = listingState(run({ stage: 'save', landedAt: 't', savedAt: 't', lossWaiting: true }), when);
    expect(s).toMatchObject({ pill: 'Needs you', tone: 'warning', action: 'Review and send' });
  });
});
