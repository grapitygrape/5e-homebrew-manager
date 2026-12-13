/**
 * Tests for blockSources / unblockSources — the Sources ⋮ menu's one-click
 * group actions, which behave like the site blocklist's own.
 */
import { describe, it, expect } from 'vitest';
import type { BlocklistEntry } from '#lib/engine/blocklist/index.ts';
import type { SourceSummary } from '#lib/components/source-browser.ts';
import {
  blockSources,
  sourcesInGroup,
  unblockSources,
} from '../blocklist-model.ts';

const rule = (
  hash: string,
  category: string,
  source: string,
  isAuto = false,
): BlocklistEntry => ({ displayName: hash, hash, category, source, isAuto });

const summary = (
  source: string,
  groups: SourceSummary['groups'] = [],
): SourceSummary => ({
  source,
  full: source,
  isHomebrew: false,
  isPartnered: false,
  isDependency: false,
  total: 1,
  types: [],
  dateAdded: null,
  dateKind: null,
  groups,
});

const names = (list: BlocklistEntry[]) =>
  list.map((e) => `${e.hash}|${e.category}|${e.source}`);

describe('sourcesInGroup', () => {
  const sources = [summary('CMA', ['comedy']), summary('PHB', ['classic'])];
  it('picks the sources tagged with the group', () => {
    expect(sourcesInGroup(sources, 'comedy').map((s) => s.source)).toEqual([
      'CMA',
    ]);
  });
  it('takes every source for all', () => {
    expect(sourcesInGroup(sources, 'all')).toHaveLength(2);
  });
});

describe('blockSources', () => {
  it('adds a whole-source rule for each source without one', () => {
    const res = blockSources(
      [rule('*', '*', 'cma')],
      [summary('CMA'), summary('CMB-TG')],
    );
    expect(names(res.entries)).toEqual(['*|*|cma', '*|*|CMB-TG']);
    expect(res.changed).toBe(1);
  });
  it('leaves narrower rules in the source alone', () => {
    const res = blockSources([rule('*', 'spell', 'CMA')], [summary('CMA')]);
    expect(names(res.entries)).toEqual(['*|spell|CMA', '*|*|CMA']);
  });
});

describe('unblockSources', () => {
  it('removes only the whole-source rules for the given sources', () => {
    const res = unblockSources(
      [rule('*', '*', 'CMA'), rule('*', 'spell', 'CMA'), rule('*', '*', 'PHB')],
      [summary('cma')],
    );
    expect(names(res.entries)).toEqual(['*|spell|CMA', '*|*|PHB']);
    expect(res.changed).toBe(1);
  });
  it('keeps auto-managed rules', () => {
    const res = unblockSources([rule('*', '*', 'CMA', true)], [summary('CMA')]);
    expect(res.changed).toBe(0);
  });
});
