<!--
  Browse Foundry — everything a connected world has, as one list: every
  compendium's items, actors, journals and roll tables, and the world's own
  items and actors. Filter by kind, type, package, rules version, rarity,
  school and level or CR; each row opens its document in Foundry.

  Rows that are the same thing in several places (a 2014 and a 2024 version, a
  module's copy) are one row with a button per place, the preferred one first.
  State lives in state/foundry-browser.svelte.ts; filtering in
  engine/foundry/catalog.ts; the rows themselves are built in Foundry by the
  bridge (scripts/lib/catalog.js).
-->
<script lang="ts">
  import Banner from '#lib/ui/Banner.svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import SearchInput from '#lib/ui/SearchInput.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import View from '#lib/ui/View.svelte';
  import ViewHeader from '#lib/ui/ViewHeader.svelte';
  import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
  import { browser, PAGE_SIZE } from '#lib/state/foundry-browser.svelte.ts';
  import {
    DOC_LABELS,
    describe,
    type FacetField,
  } from '#lib/engine/foundry/catalog.ts';
  import type { CatalogRow } from '#lib/engine/foundry/types.ts';
  import { formatNumber, plural } from '#lib/util.ts';

  const ICONS: Record<string, string> = {
    Item: 'fa-sack',
    Actor: 'fa-dragon',
    JournalEntry: 'fa-book-open',
    RollTable: 'fa-dice-d20',
  };

  /** Level for spells and characters, CR for NPCs. */
  const rankLabel = $derived(
    browser.filter.doc === 'Actor' && browser.filter.type === 'npc'
      ? 'CR'
      : browser.filter.doc === 'Actor'
        ? 'Level or CR'
        : 'Level',
  );

  /** Show a filter only when the rows have more than one value for it. */
  const offers = (field: FacetField) =>
    browser.options[field].length > 1 || !!browser.filter[field];

  const placeOf = (row: CatalogRow): string => {
    const s = browser.bySource[row.source];
    const where = s ? `${s.packageTitle} · ${s.label}` : row.source;
    return row.rules ? `${where} · ${row.rules}` : where;
  };

  const setRange = (which: 'min' | 'max', value: string) => {
    const n = Number(value);
    browser.filter[which] = value === '' || !Number.isFinite(n) ? null : n;
  };

  /** A change of kind clears the filters that only that kind has. */
  const setDoc = () => {
    Object.assign(browser.filter, {
      type: '',
      sub: '',
      rarity: '',
      school: '',
    });
    browser.shown = PAGE_SIZE;
  };
</script>

<View width="wide" class="foundry-browser">
  <ViewHeader>
    <h1>Browse Foundry</h1>
    <p>
      Everything a connected world has, in one list: its compendiums and its own
      items and actors. Open any of them in Foundry.
    </p>
  </ViewHeader>

  {#if !foundryEnabled.on}
    <EmptyState
      >Foundry is turned off in Settings → Foundry installs.</EmptyState
    >
  {:else if !browser.clients.length}
    <EmptyState>
      {#if browser.outdated.length}
        {browser.outdated[0].world} is connected, but its Homebrew Manager Bridge
        module is too old to list its compendiums. Update the module to 1.14.0 or
        later.
      {:else}
        No Foundry world is connected. Open a world with the Homebrew Manager
        Bridge module turned on, logged in as a GM.
      {/if}
    </EmptyState>
  {:else}
    <div class="foundry-browser-source">
      {#if browser.clients.length > 1}
        <SelectInput bind:value={browser.clientId} aria-label="World">
          {#each browser.clients as c (c.clientId)}
            <option value={c.clientId}>{c.world}</option>
          {/each}
        </SelectInput>
      {/if}
      <Button
        variant={browser.rows.length ? 'secondary' : 'primary'}
        disabled={browser.loading}
        onclick={browser.load}
      >
        {browser.rows.length
          ? 'Reload'
          : `Read ${browser.client?.world ?? 'the world'}`}
      </Button>
      {#if browser.loading}
        <StatusText>
          Reading compendiums… {browser.progress.done} of {browser.progress
            .total}
        </StatusText>
      {:else if browser.loaded}
        <StatusText>
          {formatNumber(browser.rows.length)}
          {plural(browser.rows.length, 'document')} in
          {formatNumber(browser.sources.length)}
          {plural(browser.sources.length, 'compendium')} from {browser.loaded
            .world}, read {browser.loaded.at.toLocaleTimeString()}.
        </StatusText>
      {/if}
    </div>

    {#if browser.error}
      <Banner
        tone="error"
        text={browser.error}
        ondismiss={() => (browser.error = '')}
      />
    {/if}
    {#if browser.note}
      <Banner
        tone={browser.note.ok ? 'ok' : 'error'}
        text={browser.note.text}
        ondismiss={() => (browser.note = null)}
      />
    {/if}

    {#if browser.rows.length}
      <div class="foundry-browser-filters">
        <SearchInput
          bind:value={browser.filter.query}
          placeholder="Search names"
          aria-label="Search names"
          oninput={() => (browser.shown = PAGE_SIZE)}
        />
        <SelectInput
          bind:value={browser.filter.doc}
          onchange={setDoc}
          aria-label="Kind"
        >
          <option value="">All kinds</option>
          {#each browser.options.doc as o (o.value)}
            <option value={o.value}>{o.label} ({formatNumber(o.count)})</option>
          {/each}
        </SelectInput>
        {#if offers('type')}
          <SelectInput bind:value={browser.filter.type} aria-label="Type">
            <option value="">All types</option>
            {#each browser.options.type as o (o.value)}
              <option value={o.value}
                >{o.label} ({formatNumber(o.count)})</option
              >
            {/each}
          </SelectInput>
        {/if}
        {#if offers('sub')}
          <SelectInput bind:value={browser.filter.sub} aria-label="Subtype">
            <option value="">All subtypes</option>
            {#each browser.options.sub as o (o.value)}
              <option value={o.value}
                >{o.label} ({formatNumber(o.count)})</option
              >
            {/each}
          </SelectInput>
        {/if}
        {#if offers('school')}
          <SelectInput bind:value={browser.filter.school} aria-label="School">
            <option value="">All schools</option>
            {#each browser.options.school as o (o.value)}
              <option value={o.value}
                >{o.label} ({formatNumber(o.count)})</option
              >
            {/each}
          </SelectInput>
        {/if}
        {#if offers('rarity')}
          <SelectInput bind:value={browser.filter.rarity} aria-label="Rarity">
            <option value="">Any rarity</option>
            {#each browser.options.rarity as o (o.value)}
              <option value={o.value}
                >{o.label} ({formatNumber(o.count)})</option
              >
            {/each}
          </SelectInput>
        {/if}
        {#if offers('rules')}
          <SelectInput
            bind:value={browser.filter.rules}
            aria-label="Rules version"
          >
            <option value="">Any rules</option>
            {#each browser.options.rules as o (o.value)}
              <option value={o.value}
                >{o.label} rules ({formatNumber(o.count)})</option
              >
            {/each}
          </SelectInput>
        {/if}
        <SelectInput bind:value={browser.filter.pkg} aria-label="Package">
          <option value="">All packages</option>
          {#each browser.options.pkg as o (o.value)}
            <option value={o.value}>{o.label} ({formatNumber(o.count)})</option>
          {/each}
        </SelectInput>
        <div class="foundry-browser-range">
          <TextInput
            type="number"
            min="0"
            step="any"
            placeholder="{rankLabel} from"
            aria-label="{rankLabel} from"
            value={browser.filter.min == null ? '' : String(browser.filter.min)}
            oninput={(e) => setRange('min', e.currentTarget.value)}
          />
          <TextInput
            type="number"
            min="0"
            step="any"
            placeholder="to"
            aria-label="{rankLabel} to"
            value={browser.filter.max == null ? '' : String(browser.filter.max)}
            oninput={(e) => setRange('max', e.currentTarget.value)}
          />
        </div>
        <Button variant="text" onclick={browser.reset}>Clear filters</Button>
      </div>

      <p class="foundry-browser-count">
        {formatNumber(browser.visible.length)}
        {plural(browser.visible.length, 'result')}
      </p>

      {#if !browser.visible.length}
        <EmptyState>Nothing matches those filters.</EmptyState>
      {:else}
        <ul class="foundry-browser-list">
          {#each browser.visible.slice(0, browser.shown) as group (group.key)}
            {@const row = group.rows[0]}
            <li class="foundry-browser-row">
              <i
                class="foundry-browser-icon fa-sharp-duotone fa-regular {ICONS[
                  row.doc
                ] ?? 'fa-file'}"
                aria-hidden="true"
                title={DOC_LABELS[row.doc] ?? row.doc}
              ></i>
              <div class="foundry-browser-text">
                <span class="foundry-browser-name">{row.name}</span>
                <span class="foundry-browser-kind">{describe(row)}</span>
              </div>
              <div class="foundry-browser-places">
                {#each group.rows as place, i (place.uuid)}
                  <Button
                    size="small"
                    variant={i === 0 ? 'outlined' : 'text'}
                    disabled={browser.opening === place.uuid}
                    title="Open in Foundry"
                    onclick={() => browser.open(place)}
                  >
                    {placeOf(place)}
                  </Button>
                {/each}
              </div>
            </li>
          {/each}
        </ul>
        {#if browser.visible.length > browser.shown}
          <Button onclick={() => (browser.shown += PAGE_SIZE)}>
            Show {Math.min(PAGE_SIZE, browser.visible.length - browser.shown)} more
          </Button>
        {/if}
      {/if}
    {:else if !browser.loading}
      <EmptyState>
        Read the world to list what it has. A large world takes a few seconds.
      </EmptyState>
    {/if}
  {/if}
</View>

<style>
  /* ── Foundry Browser - Toolbar ─────────────────────────────────────────── */
  .foundry-browser-source,
  .foundry-browser-filters {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin-block-end: var(--space-4);
  }

  .foundry-browser-filters :global(.search-input) {
    flex: 1 1 16rem;
  }

  .foundry-browser-range {
    display: flex;
    gap: var(--space-1);

    :global(.text-input) {
      inline-size: 7rem;
    }
  }

  .foundry-browser-count {
    margin-block: 0 var(--space-2);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  /* ── Foundry Browser - Rows ────────────────────────────────────────────── */
  .foundry-browser-list {
    margin: 0;
    margin-block-end: var(--space-4);
    padding: 0;
    list-style: none;
    border-block-start: 1px solid var(--border);
  }

  .foundry-browser-row {
    display: grid;
    grid-template-columns: 1.5rem minmax(12rem, 1fr) minmax(0, 2fr);
    align-items: center;
    gap: var(--space-3);
    padding-block: var(--space-2);
    border-block-end: 1px solid var(--border);
  }

  .foundry-browser-icon {
    color: var(--text-muted);
    text-align: center;
  }

  .foundry-browser-text {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
  }

  .foundry-browser-name {
    font-weight: var(--font-weight-medium);
  }

  .foundry-browser-kind {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .foundry-browser-places {
    display: flex;
    flex-wrap: wrap;
    justify-content: end;
    gap: var(--space-1);
  }

  /* ── Foundry Browser - Responsive ──────────────────────────────────────── */
  @media (max-width: 860px) {
    .foundry-browser-row {
      grid-template-columns: 1.5rem 1fr;
    }

    .foundry-browser-places {
      grid-column: 2;
      justify-content: start;
    }
  }
</style>
