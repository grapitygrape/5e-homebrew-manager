<!--
  SourceBrowser - the corpus, as a tree you can filter and open.

  WHAT IT OWNS
    Loading `/api/blocklist/sources`, the filter row (one search box and one
    content type), the sort header, expand state, lazy-loading a type's
    entries, and the row budget that keeps a two-thousand-row category view
    from drawing forty thousand nodes.

  WHAT IT DOESN'T
    Any opinion about what a row MEANS. Hide Content hangs a tri-state
    checkbox off every row and greys out what a broader rule covers; Content
    Replacement makes rows clickable and highlights a selection. Both are the
    caller's business, supplied as snippets (`sourceLead`, `itemLead`, .) and
    predicates (`itemFilter`, `itemTone`). The tree does not know which page it
    is on.

  WHY A COMPONENT AND NOT A COPY
    Four hundred lines of fetch/filter/budget logic, and the two pages have to
    agree about what "the corpus" looks like - a source that is visible on one
    and missing on the other is a bug report waiting to happen.

  ONE SEARCH BOX, AND IT OWNS THE PANEL. It matches source abbreviations and
  titles locally and entry names through the server, expanding to what it found.
  There were once two boxes - one for cards, one for entries inside types you
  had already opened - and knowing which was which was the reader's problem.
  A page above the tree cannot do this instead: its box narrows what the tree
  was handed without saying so, and the two disagree about what "9 matches"
  means.

  THE FILTER ROW IS THE SAME EVERYWHERE. Search, type, and the page's own
  "hide blocked" - supplied as `filterControls`, because that phrase means
  different things on the Blocklist and on the Replacement pages.

  PIECES. source-browser/browser-state.svelte.ts holds the state: the corpus,
  the search, what's open, the row budget, and what's remembered between
  visits. source-browser/SourceBrowserToolbar.svelte draws the head (filter
  row, column header); source-browser/SourceRow.svelte one source's card; the
  pure sorting, matching and column logic is in source-browser.ts.
-->
<script lang="ts">
  import { onMount, untrack, type Snippet } from 'svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import Button from '#lib/ui/Button.svelte';
  import { formatNumber } from '#lib/util.ts';
  import {
    columnLayout,
    DEFAULT_COLUMNS,
    type ColumnKey,
    type CorpusMeta,
    type IndexedEntity,
    type ItemPick,
    type RowHooks,
    type RowTone,
    type SourceSummary,
    type SourceTypeCount,
  } from './source-browser.ts';
  import {
    BrowserState,
    CATEGORY_PAGE,
  } from './source-browser/browser-state.svelte.ts';
  import SourceBrowserToolbar from './source-browser/SourceBrowserToolbar.svelte';
  import SourceRow from './source-browser/SourceRow.svelte';

  interface Props {
    title?: string;
    /** Buttons at the end of the title row. */
    headerActions?: Snippet;
    /**
     * Extra controls in the filter row, beside the search box and the type
     * select - in practice, each page's "hide blocked" toggle.
     *
     * Caller-supplied because "blocked" is not one idea: on the Blocklist it
     * means covered by the rules you are authoring, on the Replacement pages it
     * means hidden by content-blocklist.json. The tree owns WHERE the control
     * sits, so every page reads the same; it does not own what it means.
     */
    filterControls?: Snippet;
    /** Where the data root lives, for the cold-scan hint. */
    dataPath?: string;
    /** False when the server's index still has to be built. */
    indexWarm?: boolean;
    /** Drop a source from the list entirely. */
    sourceFilter?: (s: SourceSummary) => boolean;
    /** Which of a source's types to show. */
    typeFilter?: (s: SourceSummary, t: SourceTypeCount) => boolean;
    /** Drop individual entries. Applied before the row budget. */
    itemFilter?: (source: string, prop: string, item: IndexedEntity) => boolean;
    /**
     * Pre-resolved entries supplied by the caller (e.g. an orphan audit view)
     * so matching types can display immediately without polluting `itemCache`.
     */
    pinnedItems?: IndexedEntity[];
    /** Row shading, per level. */
    sourceTone?: (s: SourceSummary) => RowTone;
    typeTone?: (s: SourceSummary, t: SourceTypeCount) => RowTone;
    itemTone?: (source: string, prop: string, item: IndexedEntity) => RowTone;
    /**
     * Which columns to draw, in order - the array is the header, left to right.
     * The Blocklist takes the default, which is what it has always drawn.
     */
    columns?: readonly ColumnKey[];
    /**
     * Trailing per-entry controls. Draws the `actions` column when supplied.
     *
     * Drawn on rows the tree owns - `itemLead` rows and plain rows. It is not
     * drawn on `onPickItem` rows, whose row IS a button: buttons cannot nest.
     */
    itemActions?: Snippet<[SourceSummary, SourceTypeCount, IndexedEntity]>;
    /** Buttons on a content-type row, drawn in the `actions` column. */
    typeActions?: Snippet<[SourceSummary, SourceTypeCount]>;
    /** Leading control on a row - a checkbox, or nothing. */
    sourceLead?: Snippet<[SourceSummary]>;
    typeLead?: Snippet<[SourceSummary, SourceTypeCount]>;
    itemLead?: Snippet<[SourceSummary, SourceTypeCount, IndexedEntity]>;
    /** Count column for a source row. Defaults to `s.total`. */
    sourceCount?: Snippet<[SourceSummary]>;
    /** Count column for a type row. Defaults to `t.count`. */
    typeCount?: Snippet<[SourceSummary, SourceTypeCount]>;
    /** Set to make entries clickable. Ignored when `itemLead` is supplied. */
    onPickItem?: (pick: ItemPick) => void;
    /** Entries to draw as picked. Keys from `itemKey()`. */
    selectedKeys?: Set<string>;
    /** Called once the corpus is in, so the caller can keep its own copy. */
    onSources?: (info: { sources: SourceSummary[]; meta: CorpusMeta }) => void;
    onError?: (message: string) => void;
    /** Why a source shows no types at all. */
    noTypesMessage?: (s: SourceSummary) => string;
    /** Why nothing matched. `query` is the trimmed source search. */
    noMatchMessage?: (ctx: { query: string; total: number }) => string;
    /**
     * Collapsed source list starts sorted by this column. `name` is the full
     * title; `source` is the abbreviation. The picker wants title; the
     * Blocklist keeps abbreviation, which is the default.
     */
    defaultSort?: 'source' | 'name' | 'dateAdded' | 'total';
  }

  let {
    title = 'Allowed sources',
    headerActions,
    filterControls,
    dataPath = '',
    indexWarm = true,
    sourceFilter,
    typeFilter,
    itemFilter,
    pinnedItems,
    sourceTone,
    typeTone,
    itemTone,
    columns = DEFAULT_COLUMNS,
    itemActions,
    typeActions,
    sourceLead,
    typeLead,
    itemLead,
    sourceCount,
    typeCount,
    onPickItem,
    selectedKeys,
    onSources,
    onError,
    noTypesMessage,
    noMatchMessage,
    defaultSort = 'source',
  }: Props = $props();

  /** Which columns to draw and where the chevrons go. See columnLayout(). */
  const layout = $derived(
    columnLayout(columns, Boolean(itemActions || typeActions)),
  );

  /** The caller's per-row hooks, handed to every SourceRow unchanged. */
  const hooks: RowHooks = $derived({
    sourceTone,
    typeTone,
    itemTone,
    itemActions,
    typeActions,
    sourceLead,
    typeLead,
    itemLead,
    sourceCount,
    typeCount,
    onPickItem,
    selectedKeys,
    noTypesMessage,
  });

  // Read through a closure so a page that changes a filter redraws the tree.
  const browser = new BrowserState(
    () => ({
      sourceFilter,
      typeFilter,
      itemFilter,
      pinnedItems,
      onSources,
      onError,
    }),
    untrack(() => defaultSort),
  );

  // One-shot: the corpus scan can be slow, and re-running it on any state
  // change would be a self-inflicted denial of service.
  onMount(() => {
    void browser.loadCorpus();
  });

  // Debounced, and driven by an effect rather than `oninput` because the box's
  // own clear button sets the value without firing one - and an emptied box
  // has to put the whole tree back.
  $effect(browser.searchSoon);

  /** Pick a content type, as the type select does with the box empty. */
  export const pickCategory = (prop: string): Promise<void> =>
    browser.pickCategory(prop);

  /**
   * The entries of one source + type, fetched once and cached. Returns null if
   * the fetch failed. Exported because un-blocking needs the full sibling list
   * to expand a wildcard rule.
   */
  export const ensureItems = (
    source: string,
    prop: string,
  ): Promise<IndexedEntity[] | null> => browser.ensureItems(source, prop);

  /** Expand every source and type touched by `items` without mutating itemCache. */
  export const openFor = (items: IndexedEntity[]): void =>
    browser.openFor(items);

  /** Collapse every open source and type. */
  export const collapseAll = (): void => browser.collapseAll();

  /** Every entry of one type that is currently cached, for callers that bulk-select. */
  export const cachedItems = (source: string, prop: string): IndexedEntity[] =>
    browser.filteredItems(source, prop);

  export const loadedSources = (): SourceSummary[] => browser.sources;

  const budget = $derived(browser.categoryBudgeting);
  const corpusMeta = $derived(browser.corpusMeta);
</script>

<div class="pane">
  <SourceBrowserToolbar
    {title}
    {headerActions}
    bind:query={browser.query}
    bind:categoryProp={browser.categoryProp}
    categoryOptions={browser.categories}
    loadingCategory={browser.loadingCategory}
    hasSources={browser.sources.length > 0}
    {filterControls}
    searchHint={browser.searchHint}
    leadBox={Boolean(sourceLead)}
    {layout}
    sort={browser.sort}
    onSort={browser.sortBy}
    anyOpen={browser.anyOpen}
    onToggleAll={browser.toggleAll}
    onPickType={browser.pickType}
  />

  {#if browser.loadingCorpus}
    <p class="muted">
      Indexing your content.
      {#if !indexWarm && dataPath}<br /><span class="hint"
          >First run scans <code>{dataPath}</code> and can take a few seconds.</span
        >{/if}
    </p>
  {:else if browser.sources.length === 0}
    <p class="muted">
      No content found. Check the data path in <a href="/settings">Settings</a>.
    </p>
  {:else}
    {#each browser.visibleSources as s (s.source)}
      <SourceRow
        {s}
        {layout}
        {hooks}
        isOpen={browser.openSources.has(s.source)}
        active={s.source === browser.activeSource}
        types={browser.visibleTypes(s)}
        openTypes={browser.openTypes}
        itemLoading={browser.itemLoading}
        itemsFor={(prop) => browser.visibleItems(s.source, prop)}
        query={browser.query.trim()}
        categoryProp={browser.categoryProp}
        onToggleSource={() => browser.toggleSource(s.source)}
        onToggleType={(prop) => browser.toggleType(s.source, prop)}
      />
    {:else}
      <p class="muted">
        {noMatchMessage?.({
          query: browser.query.trim(),
          total: browser.sources.length,
        }) ?? `Nothing matches "${browser.query.trim()}".`}
      </p>
    {/each}
  {/if}

  {#if browser.categoryProp && budget.truncated}
    <div class="load-more">
      <Button onclick={browser.loadMore}>
        Load {formatNumber(Math.min(CATEGORY_PAGE, budget.total - budget.shown))}
        more ({formatNumber(budget.total - budget.shown)} of {formatNumber(
          budget.total,
        )} not shown)
      </Button>
    </div>
  {/if}

  {#if corpusMeta}
    <p class="hint corpus-meta">
      {#if browser.query.trim()}{formatNumber(
          browser.visibleSources.length,
        )} of {formatNumber(browser.sources.length)} sources{:else}{formatNumber(
          browser.sources.length,
        )} sources{/if}
      &middot; {formatNumber(corpusMeta.entityCount)} entries &middot; {formatNumber(
        corpusMeta.fileCount,
      )} files
      {#if corpusMeta.duplicateEntities}
        &middot; <span
          title="Entities sharing a name and source with another in the same file - one rule covers both, so they show as one row."
          >{formatNumber(corpusMeta.duplicateEntities)} duplicate entries merged</span
        >
      {/if}
      {#if corpusMeta.skipped.length}&middot; <StatusText variant="warning"
          >{formatNumber(corpusMeta.skipped.length)} file(s) unreadable</StatusText
        >{/if}
    </p>
  {/if}
</div>

<style>
  .pane {
    /* The fixed column widths, declared once so a header cell and the row cell
       under it cannot drift apart. Read by SourceBrowserToolbar's header
       cells and SourceRow's row cells. */
    --col-abbr-width: 12ch;
    --col-tags-width: 13ch;
    --col-added-width: 11ch;
    --col-count-width: 11ch;
    --col-actions-width: 23ch;

    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg-panel);
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow-y: auto;
    padding: 0 0.875rem 0.875rem;
  }

  .load-more {
    display: flex;
    justify-content: center;
    padding: 0.625rem 0 0.25rem;
  }

  .muted {
    color: var(--text-faint);
    font-size: var(--text-sm);
  }
  .hint {
    margin: 0.375rem 0 0;
    font-size: var(--text-xs);
    color: var(--text-faint);
  }
  .corpus-meta {
    margin-top: 0.625rem;
    padding-top: 0.625rem;
    border-top: 1px solid var(--border);
  }
</style>
