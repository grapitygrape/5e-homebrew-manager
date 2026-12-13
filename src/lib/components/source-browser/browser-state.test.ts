/**
 * BrowserState holds what SourceBrowser draws: the corpus, what's open, and
 * the search. These pin the behaviour it carried over from the component.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { IndexedEntity, SourceSummary } from '../source-browser.ts';

const api = vi.hoisted(() => ({
  getBlocklistSources: vi.fn(),
  getSourceItems: vi.fn(),
  getItemsByType: vi.fn(),
  searchBlocklistEntities: vi.fn(),
}));

vi.mock('#lib/api/index.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/api/index.ts')>()),
  ...api,
}));

const { BrowserState } = await import('./browser-state.svelte.ts');
const { forget } = await import('#lib/state/page-cache.svelte.ts');

const source = (code: string, full: string): SourceSummary => ({
  source: code,
  full,
  isHomebrew: false,
  isPartnered: false,
  isDependency: false,
  total: 2,
  types: [{ prop: 'spell', label: 'Spells', count: 2 }],
  dateAdded: null,
  dateKind: null,
});

const SOURCES = [source('TRB', 'Test Rules Book'), source('TSG', 'Tome of Strange Gadgets')];

const entity = (src: string, name: string): IndexedEntity => ({
  prop: 'spell',
  source: src,
  hash: name.toLowerCase(),
  name,
});

beforeEach(() => {
  forget('corpus');
  forget('corpus-items');
  for (const fn of Object.values(api)) fn.mockReset();
  api.getBlocklistSources.mockResolvedValue({
    sources: SOURCES,
    entityCount: 4,
    duplicateEntities: 0,
    fileCount: 2,
    skipped: [],
  });
});

describe('BrowserState', () => {
  it('loads the corpus and hands it to the caller', async () => {
    const onSources = vi.fn();
    const state = new BrowserState(() => ({ onSources }));
    await state.loadCorpus();
    expect(state.loadingCorpus).toBe(false);
    expect(state.sources.map((s) => s.source)).toEqual(['TRB', 'TSG']);
    expect(onSources).toHaveBeenCalledWith({
      sources: SOURCES,
      meta: { entityCount: 4, duplicateEntities: 0, fileCount: 2, skipped: [] },
    });
  });

  it("applies the caller's source filter", async () => {
    const state = new BrowserState(() => ({
      sourceFilter: (s) => s.source !== 'TSG',
    }));
    await state.loadCorpus();
    expect(state.visibleSources.map((s) => s.source)).toEqual(['TRB']);
  });

  it('fetches a type once, however often it is opened', async () => {
    api.getSourceItems.mockResolvedValue([entity('TRB', 'Fireball')]);
    const state = new BrowserState(() => ({}));
    await state.loadCorpus();

    await state.toggleType('TRB', 'spell');
    expect(state.openTypes.has('TRB|spell')).toBe(true);
    expect(state.visibleItems('TRB', 'spell').rows.map((i) => i.name)).toEqual([
      'Fireball',
    ]);
    await state.toggleType('TRB', 'spell');
    expect(state.openTypes.has('TRB|spell')).toBe(false);
    await state.toggleType('TRB', 'spell');
    expect(api.getSourceItems).toHaveBeenCalledTimes(1);
  });

  it('reports a failed fetch to the caller', async () => {
    api.getSourceItems.mockRejectedValue(new Error('disk gone'));
    const onError = vi.fn();
    const state = new BrowserState(() => ({ onError }));
    expect(await state.ensureItems('TRB', 'spell')).toBeNull();
    expect(onError).toHaveBeenCalledWith(
      'Could not load Spells for TRB: disk gone',
    );
  });

  it('opens what a search finds, and folds it back when the box empties', async () => {
    api.searchBlocklistEntities.mockResolvedValue({
      hits: [entity('TSG', 'Ember Lash')],
      total: 1,
      truncated: false,
    });
    const state = new BrowserState(() => ({}));
    await state.loadCorpus();

    await state.runSearch('toll', '');
    expect([...state.openSources]).toEqual(['TSG']);
    expect(state.visibleSources.map((s) => s.source)).toEqual(['TSG']);

    await state.runSearch('', '');
    expect(state.hitKeys).toBeNull();
    expect(state.openSources.size).toBe(0);
  });

  it('leaves a tree opened by hand alone when nothing was searched', async () => {
    const state = new BrowserState(() => ({}));
    await state.loadCorpus();
    state.toggleSource('TRB');
    await state.runSearch('', '');
    expect([...state.openSources]).toEqual(['TRB']);
  });
});
