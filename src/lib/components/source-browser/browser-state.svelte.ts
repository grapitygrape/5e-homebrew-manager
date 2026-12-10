/**
 * lib/components/source-browser/browser-state.svelte.ts - SourceBrowser's
 * state: the corpus, the one search box, the category filter, sorting, what's
 * open, and the row budget. SourceBrowser.svelte only draws it.
 *
 * The caller's filters and callbacks come in through `props()`, read on each
 * use, so a page that changes a filter redraws the tree.
 *
 * REMEMBERED BETWEEN VISITS. The corpus and every type's entries opened so far
 * live in the page cache, shared by every page that draws this tree. A revisit
 * draws them at once and re-reads the corpus behind it; if that comes back
 * different, the remembered entries are dropped and open types re-read.
 */
import { untrack } from 'svelte';
import { propLabel, allocateRowBudget } from '#lib/engine/blocklist/index.ts';
import {
  getBlocklistSources,
  getItemsByType,
  getSourceItems,
  searchBlocklistEntities,
} from '#lib/api/index.ts';
import {
  forget,
  peek,
  remember,
  tracked,
} from '#lib/state/page-cache.svelte.ts';
import { toggleSet } from '#lib/util.ts';
import {
  itemKey,
  typeKey,
  categoryOptions,
  nextSort,
  searchNote as describeSearch,
  sortSources,
  sourceMatches,
  type CorpusMeta,
  type IndexedEntity,
  type SortKey,
  type SourceSort,
  type SourceSummary,
  type SourceTypeCount,
} from '../source-browser.ts';

/** What the tree takes from its caller. */
export interface BrowserProps {
  /** Drop a source from the list entirely. */
  sourceFilter?: (s: SourceSummary) => boolean;
  /** Which of a source's types to show. */
  typeFilter?: (s: SourceSummary, t: SourceTypeCount) => boolean;
  /** Drop individual entries. Applied before the row budget. */
  itemFilter?: (source: string, prop: string, item: IndexedEntity) => boolean;
  /** Entries supplied by the caller, drawn without touching the item cache. */
  pinnedItems?: IndexedEntity[];
  /** Called once the corpus is in, so the caller can keep its own copy. */
  onSources?: (info: { sources: SourceSummary[]; meta: CorpusMeta }) => void;
  onError?: (message: string) => void;
}

type Corpus = { sources: SourceSummary[]; meta: CorpusMeta };

const CORPUS_KEY = 'corpus';
const ITEMS_KEY = 'corpus-items';

/** Entries drawn per open type outside category mode. */
const ITEM_RENDER_CAP = 300;
/** Rows drawn before Load more. See engine/blocklist/budget.ts. */
export const CATEGORY_PAGE = 2000;
const MIN_QUERY_CHARS = 2;
export const SEARCH_DEBOUNCE_MS = 200;

export class BrowserState {
  readonly #props: () => BrowserProps;

  sources = $state<SourceSummary[]>([]);
  corpusMeta = $state<CorpusMeta | null>(null);
  loadingCorpus = $state(true);

  /**
   * The one search box. Matches a source's abbreviation or title locally, and
   * entry names across the whole corpus through the server - see the hits
   * section below for why the entry half cannot be done here.
   */
  query = $state('');
  activeSource = $state<string | null>(null);
  openSources = $state<Set<string>>(new Set());
  openTypes = $state<Set<string>>(new Set());
  // Raw: every write replaces the object, and it outlives the component in
  // the page cache.
  itemCache = $state.raw<Record<string, IndexedEntity[]>>({
    ...peek<Record<string, IndexedEntity[]>>(ITEMS_KEY),
  });
  itemLoading = $state<Set<string>>(new Set());

  /**
   * Pick one content type and the list becomes that type across every source
   * that has it, entries already open. Clearing it returns to the plain
   * type-level view - the same shape the header's expand-all button gives.
   */
  categoryProp = $state('');
  loadingCategory = $state(false);
  categoryBudget = $state(CATEGORY_PAGE);

  sort: SourceSort = $state({ key: 'source', dir: 'asc' });

  constructor(
    props: () => BrowserProps,
    defaultSort: SourceSort['key'] = 'source',
  ) {
    this.#props = props;
    this.sort = { key: defaultSort, dir: 'asc' };
  }

  #fail(message: string): void {
    this.#props().onError?.(message);
  }

  // --- the corpus ------------------------------------------------------------

  #applyCorpus(next: Corpus): void {
    this.sources = next.sources;
    this.corpusMeta = next.meta;
    this.#props().onSources?.(next);
  }

  loadCorpus = async (): Promise<void> => {
    const remembered = peek<Corpus>(CORPUS_KEY);
    if (remembered) this.#applyCorpus(remembered);
    this.loadingCorpus = !remembered;
    try {
      const read = getBlocklistSources();
      const body = await (remembered ? tracked(read) : read);
      const next: Corpus = {
        sources: body.sources,
        meta: {
          entityCount: body.entityCount,
          duplicateEntities: body.duplicateEntities,
          fileCount: body.fileCount,
          skipped: body.skipped,
        },
      };
      const same =
        remembered && JSON.stringify(remembered) === JSON.stringify(next);
      if (same) return;
      remember(CORPUS_KEY, next);
      this.#applyCorpus(next);
      if (remembered) {
        // Content changed on disk, so the remembered entries may be wrong.
        forget(ITEMS_KEY);
        this.itemCache = {};
        for (const key of this.openTypes) {
          const [source, prop] = key.split('|');
          void this.ensureItems(source, prop);
        }
      }
    } catch (e) {
      this.#fail(`Could not index your content: ${(e as Error).message}`);
    } finally {
      this.loadingCorpus = false;
    }
  };

  /**
   * Keeps full entry lists for the next visit. Only full ones: search hits
   * also land in `itemCache`, but as a partial list for their type.
   */
  #rememberItems(lists: Record<string, IndexedEntity[]>): void {
    remember(ITEMS_KEY, {
      ...peek<Record<string, IndexedEntity[]>>(ITEMS_KEY),
      ...lists,
    });
  }

  /**
   * The entries of one source + type, fetched once and cached. Returns null if
   * the fetch failed (the caller's banner already says why).
   */
  ensureItems = async (
    source: string,
    prop: string,
  ): Promise<IndexedEntity[] | null> => {
    const key = typeKey(source, prop);
    const have = this.itemCache[key];
    if (have) return have;

    this.itemLoading = new Set(this.itemLoading).add(key);
    try {
      const items = await getSourceItems(source, prop);
      this.itemCache = { ...this.itemCache, [key]: items };
      this.#rememberItems({ [key]: items });
      return items;
    } catch (e) {
      this.#fail(
        `Could not load ${propLabel(prop)} for ${source}: ${(e as Error).message}`,
      );
      return null;
    } finally {
      const done = new Set(this.itemLoading);
      done.delete(key);
      this.itemLoading = done;
    }
  };

  // --- the category filter ---------------------------------------------------

  /** Every type in the corpus, for the type select. See categoryOptions(). */
  readonly categories = $derived(categoryOptions(this.sources));

  pickCategory = async (prop: string): Promise<void> => {
    this.categoryProp = prop;
    this.categoryBudget = CATEGORY_PAGE;

    if (!prop) {
      // Back to exactly what expand-all produces.
      this.openTypes = new Set();
      this.openSources = new Set(this.visibleSources.map((s) => s.source));
      return;
    }

    this.loadingCategory = true;
    try {
      const bySource = await getItemsByType(prop);

      // Merge rather than replace: single-type expansions already cached stay valid.
      const lists: Record<string, IndexedEntity[]> = {};
      for (const [source, items] of Object.entries(bySource)) {
        lists[typeKey(source, prop)] = items;
      }
      this.itemCache = { ...this.itemCache, ...lists };
      this.#rememberItems(lists);

      const holders = this.sources.filter((s) =>
        s.types.some((t) => t.prop === prop),
      );
      this.openSources = new Set(holders.map((s) => s.source));
      this.openTypes = new Set(holders.map((s) => typeKey(s.source, prop)));
    } catch (e) {
      this.#fail(`Could not load ${propLabel(prop)}: ${(e as Error).message}`);
      this.categoryProp = '';
    } finally {
      this.loadingCategory = false;
    }
  };

  // --- searching -------------------------------------------------------------

  /**
   * ONE BOX, TWO HALVES. Source abbreviations and titles are already in memory,
   * so those match locally. Entry names are not: the corpus holds hundreds of
   * thousands of them and one type alone is about a megabyte, so entries are
   * matched by the server and the tree is handed the hits.
   *
   * `null` means no search is narrowing anything, and makes every hit filter
   * below a no-op - the state the tree sits in until someone types.
   */
  hitKeys = $state<Set<string> | null>(null);

  searching = $state(false);
  searchNote = $state('');

  /**
   * Which request owns the tree. Debounced keystrokes overlap, and a slow early
   * one landing last would show the wrong hits with no way to tell.
   * Deliberately not `$state` - nothing renders it.
   */
  #searchSeq = 0;

  /**
   * Whether the tree is currently showing hits. Clearing collapses it, so doing
   * that when nothing is filtered would fold up a tree the reader opened by
   * hand - including on the empty query the search runs on at mount.
   */
  #hitsShown = false;

  runSearch = async (q: string, prop: string): Promise<void> => {
    const seq = ++this.#searchSeq;
    if (q.length < MIN_QUERY_CHARS) {
      this.searching = false;
      this.searchNote = '';
      if (this.#hitsShown) {
        this.#hitsShown = false;
        this.#clearHits();
      }
      return;
    }
    this.searching = true;
    try {
      const body = await searchBlocklistEntities(q, {
        type: prop || undefined,
      });
      if (seq !== this.#searchSeq) return;
      this.#showHits(body.hits);
      this.#hitsShown = true;
      this.searchNote = describeSearch(q, {
        shown: body.hits.length,
        total: body.total,
        truncated: body.truncated,
      });
    } catch (e) {
      if (seq === this.#searchSeq) {
        this.searchNote = '';
        this.#fail(`Search failed: ${(e as Error).message}`);
      }
    } finally {
      if (seq === this.#searchSeq) this.searching = false;
    }
  };

  /**
   * Search for what's in the box after a pause in typing. Returns the cancel
   * for the next keystroke. The box drives this; the type select runs its own
   * search through pickType(), so the category is read untracked - otherwise
   * changing the select would fire both, two requests answering one question.
   */
  searchSoon = (): (() => void) => {
    const q = this.query.trim();
    const prop = untrack(() => this.categoryProp);
    const timer = setTimeout(
      () => void this.runSearch(q, prop),
      SEARCH_DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
  };

  readonly searchHint = $derived.by(() => {
    const q = this.query.trim();
    if (this.searching) return 'Searching.';
    if (q.length && q.length < MIN_QUERY_CHARS)
      return `Type at least ${MIN_QUERY_CHARS} characters.`;
    return this.searchNote;
  });

  /**
   * The type select does double duty, because it reads as one control and
   * should behave as one. With a search running it scopes that search; with the
   * box empty it is the category filter - that type across every source, open.
   */
  pickType = async (prop: string): Promise<void> => {
    if (this.query.trim().length >= MIN_QUERY_CHARS) {
      this.categoryProp = prop;
      await this.runSearch(this.query.trim(), prop);
      return;
    }
    await this.pickCategory(prop);
  };

  #showHits(hits: IndexedEntity[]): void {
    const merged = { ...this.itemCache };
    const bySourceType = new Map<string, IndexedEntity[]>();
    for (const hit of hits) {
      const key = typeKey(hit.source, hit.prop);
      const list = bySourceType.get(key) ?? [];
      list.push(hit);
      bySourceType.set(key, list);
    }
    for (const [key, list] of bySourceType) {
      if (!merged[key]) merged[key] = list;
    }
    this.itemCache = merged;
    this.hitKeys = new Set(hits.map((h) => itemKey(h.source, h.prop, h.hash)));
    this.openSources = new Set(hits.map((h) => h.source));
    this.openTypes = new Set(bySourceType.keys());
  }

  #clearHits(): void {
    this.hitKeys = null;
    this.openSources = new Set();
    this.openTypes = new Set();
  }

  // --- what's in view --------------------------------------------------------

  sortBy = (key: SortKey): void => {
    this.sort = nextSort(this.sort, key);
  };

  /**
   * Sources whose abbreviation or title contains the search. Matched here, not
   * by the server: titles never reach it, and a source's entries counted as
   * hits would spend the hit cap on one book.
   */
  readonly nameMatched = $derived.by(() => {
    const q = this.query.trim().toLowerCase();
    if (!q) return new Set<string>();
    return new Set(
      this.sources.filter((s) => sourceMatches(s, q)).map((s) => s.source),
    );
  });

  /** Sources after the caller's filter and the search, in sort order. */
  readonly visibleSources = $derived.by(() => {
    const { sourceFilter } = this.#props();
    const q = this.query.trim().toLowerCase();
    const list = this.sources.filter((s) => {
      if (sourceFilter && !sourceFilter(s)) return false;
      // A source without the chosen category would only draw an empty card.
      if (
        this.categoryProp &&
        !s.types.some((t) => t.prop === this.categoryProp)
      )
        return false;
      // Once a search is running, a source shows when its own abbreviation or
      // title matches (drawn whole) or when the server found entries in it.
      if (this.hitKeys)
        return (
          this.nameMatched.has(s.source) || this.visibleTypes(s).length > 0
        );
      // Below the search threshold there are no hits to go on, so a short
      // string still narrows the cards it plainly matches.
      if (!q) return true;
      return sourceMatches(s, q);
    });
    return sortSources(list, this.sort);
  });

  visibleTypes = (s: SourceSummary): SourceTypeCount[] => {
    const { typeFilter } = this.#props();
    // A chosen category IS the view - show that type alone, filtered or not.
    let list: SourceTypeCount[];
    if (this.categoryProp)
      list = s.types.filter((t) => t.prop === this.categoryProp);
    else if (!typeFilter) list = s.types;
    else list = s.types.filter((t) => typeFilter(s, t));
    // In hits mode an empty type would only draw a heading over nothing - but a
    // source matched by its own name is drawn whole, entries not loaded yet included.
    if (this.hitKeys && !this.nameMatched.has(s.source))
      list = list.filter(
        (t) => this.filteredItems(s.source, t.prop).length > 0,
      );
    return list;
  };

  readonly #sourceLabelByLower = $derived(
    new Map(this.sources.map((s) => [s.source.toLowerCase(), s.source])),
  );

  readonly #pinnedByKey = $derived.by(() => {
    const map = new Map<string, IndexedEntity[]>();
    const { pinnedItems } = this.#props();
    if (!pinnedItems?.length) return map;
    for (const item of pinnedItems) {
      const src =
        this.#sourceLabelByLower.get(item.source.toLowerCase()) ?? item.source;
      const key = typeKey(src, item.prop);
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return map;
  });

  /** Entries of one source+type after the text filter and the caller's filter. */
  filteredItems = (source: string, prop: string): IndexedEntity[] => {
    const { itemFilter } = this.#props();
    const key = typeKey(source, prop);
    let all = this.itemCache[key] ?? this.#pinnedByKey.get(key) ?? [];
    if (itemFilter) all = all.filter((i) => itemFilter(source, prop, i));
    const hits = this.hitKeys;
    if (hits && !this.nameMatched.has(source))
      all = all.filter((i) => hits.has(itemKey(source, prop, i.hash)));
    return all;
  };

  /**
   * In category mode the row budget is spread across sources in display order,
   * so "the first 2,000 rows" means the first 2,000 you would actually scroll
   * past. Outside category mode each type keeps its own flat cap.
   */
  readonly categoryBudgeting = $derived.by(() =>
    allocateRowBudget(
      this.categoryProp
        ? this.visibleSources.map((s) => ({
            key: s.source,
            size: this.filteredItems(s.source, this.categoryProp).length,
          }))
        : [],
      this.categoryBudget,
    ),
  );

  visibleItems = (
    source: string,
    prop: string,
  ): { rows: IndexedEntity[]; total: number } => {
    const all = this.filteredItems(source, prop);
    const cap =
      this.categoryProp === prop
        ? (this.categoryBudgeting.taken.get(source) ?? 0)
        : ITEM_RENDER_CAP;
    return { rows: all.slice(0, cap), total: all.length };
  };

  loadMore = (): void => {
    this.categoryBudget += CATEGORY_PAGE;
  };

  // --- opening and closing ---------------------------------------------------

  /** True while any source currently in view is open - drives the header chevron. */
  readonly anyOpen = $derived(
    this.visibleSources.some((s) => this.openSources.has(s.source)),
  );

  /**
   * Expand or collapse every source in view, stopping at the type level.
   *
   * Expanding clears `openTypes` rather than leaving it alone: the point of the
   * control is "show me every source's content types", and a type left open
   * from earlier would sit in that uniform list with its entries spilled out.
   * Stopping here also keeps the action free - types load their entries lazily,
   * so nothing is fetched.
   */
  toggleAll = (): void => {
    if (this.anyOpen) {
      this.collapseAll();
      return;
    }
    this.openSources = new Set(this.visibleSources.map((s) => s.source));
    // Under a category filter, re-expanding restores that view rather than
    // dropping to type level - the category is what you asked to look at.
    this.openTypes = this.categoryProp
      ? new Set(
          this.visibleSources.map((s) => typeKey(s.source, this.categoryProp)),
        )
      : new Set();
  };

  toggleSource = (source: string): void => {
    this.openSources = toggleSet(this.openSources, source);
    this.activeSource = source;
  };

  toggleType = async (source: string, prop: string): Promise<void> => {
    const key = typeKey(source, prop);
    this.openTypes = toggleSet(this.openTypes, key);
    if (this.openTypes.has(key)) await this.ensureItems(source, prop);
  };

  /** Expand every source and type touched by `items` without mutating itemCache. */
  openFor = (items: IndexedEntity[]): void => {
    const srcs = new Set<string>();
    const types = new Set<string>();
    for (const item of items) {
      const src =
        this.#sourceLabelByLower.get(item.source.toLowerCase()) ?? item.source;
      srcs.add(src);
      types.add(typeKey(src, item.prop));
    }
    this.openSources = srcs;
    this.openTypes = types;
  };

  /** Collapse every open source and type. */
  collapseAll = (): void => {
    this.openSources = new Set();
    this.openTypes = new Set();
  };
}
