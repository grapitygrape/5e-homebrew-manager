<!--
  BrowserFilters - Browse Foundry's filters, in one row: a compendium first,
  then the name, and what the documents differ in. A filter shows only when
  there's a choice to make. In a narrow window the row scrolls sideways.
-->
<script lang="ts">
  import {
    EMPTY_FILTER,
    type FacetField,
    type FacetOption,
  } from '#lib/engine/foundry/catalog.ts';
  import type { FoundryBrowser } from '#lib/state/foundry-browser.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import SearchInput from '#lib/ui/SearchInput.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import { formatNumber } from '#lib/util.ts';

  let { browser }: { browser: FoundryBrowser } = $props();

  const filter = $derived(browser.filter);
  const disabled = $derived(!browser.rows.length);

  /** The selects after Kind, in order; one with a single value isn't shown. */
  const SELECTS: { field: FacetField; label: string; any: string }[] = [
    { field: 'type', label: 'Type', any: 'All types' },
    { field: 'sub', label: 'Subtype', any: 'All subtypes' },
    { field: 'school', label: 'School', any: 'All schools' },
    { field: 'rarity', label: 'Rarity', any: 'Any rarity' },
    { field: 'rules', label: 'Rules version', any: 'Any rules' },
    { field: 'pkg', label: 'Package', any: 'All packages' },
  ];
  const offers = (field: FacetField) =>
    browser.options[field].length > 1 || !!filter[field];

  /** Compendiums by package: several have one called "Items". */
  const packs = $derived.by(() => {
    const groups = new Map<string, FacetOption[]>();
    for (const o of browser.options.pack) {
      const title = browser.bySource[o.value]?.packageTitle ?? '';
      groups.set(title, [...(groups.get(title) ?? []), o]);
    }
    return [...groups].sort(([a], [b]) => a.localeCompare(b));
  });

  /** Level for spells and characters, CR for NPCs. */
  const rankLabel = $derived(
    filter.doc !== 'Actor'
      ? 'level'
      : filter.type === 'npc'
        ? 'CR'
        : 'level/CR',
  );

  /** What's listed has a level or CR to go by. */
  const ranked = $derived(
    filter.doc === 'Actor' ||
      ['spell', 'npc', 'character'].includes(filter.type) ||
      filter.min != null ||
      filter.max != null,
  );

  const setRange = (which: 'min' | 'max', value: string) => {
    const n = Number(value);
    filter[which] = value === '' || !Number.isFinite(n) ? null : n;
  };

  /** A change of kind clears the filters that only that kind has. */
  const clearKind = () => {
    for (const k of ['type', 'sub', 'rarity', 'school'] as const)
      filter[k] = EMPTY_FILTER[k];
  };
</script>

{#snippet option(o: FacetOption)}
  <option value={o.value}>{o.label} ({formatNumber(o.count)})</option>
{/snippet}

<div class="browser-filters" role="group" aria-label="Filters">
  <SelectInput
    class="browser-filters-pack"
    bind:value={filter.pack}
    data-action="filter-pack"
    aria-label="Compendium"
    {disabled}
  >
    <option value="">All compendiums</option>
    {#each packs as [title, options] (title)}
      <optgroup label={title}>
        {#each options as o (o.value)}{@render option(o)}{/each}
      </optgroup>
    {/each}
  </SelectInput>
  <SearchInput
    bind:value={filter.query}
    placeholder="Search names"
    aria-label="Search names"
    {disabled}
  />
  <SelectInput
    bind:value={filter.doc}
    onchange={clearKind}
    data-action="filter-doc"
    aria-label="Kind"
    {disabled}
  >
    <option value="">All kinds</option>
    {#each browser.options.doc as o (o.value)}{@render option(o)}{/each}
  </SelectInput>
  {#each SELECTS as s (s.field)}
    {#if offers(s.field)}
      <SelectInput
        bind:value={filter[s.field]}
        data-action="filter-{s.field}"
        aria-label={s.label}
      >
        <option value="">{s.any}</option>
        {#each browser.options[s.field] as o (o.value)}{@render option(
            o,
          )}{/each}
      </SelectInput>
    {/if}
  {/each}
  {#if ranked}
    <TextInput
      class="browser-filters-range"
      type="number"
      min="0"
      step="any"
      placeholder="Min {rankLabel}"
      aria-label="Lowest {rankLabel}"
      {disabled}
      value={filter.min == null ? '' : String(filter.min)}
      oninput={(e) => setRange('min', e.currentTarget.value)}
    />
    <TextInput
      class="browser-filters-range"
      type="number"
      min="0"
      step="any"
      placeholder="Max {rankLabel}"
      aria-label="Highest {rankLabel}"
      {disabled}
      value={filter.max == null ? '' : String(filter.max)}
      oninput={(e) => setRange('max', e.currentTarget.value)}
    />
  {/if}
  {#if browser.narrowed}
    <Button variant="text" data-action="clear-filters" onclick={browser.reset}>
      Clear
    </Button>
  {/if}
</div>

<style>
  /* ── Browser Filters - Row ──────────────────────────────────────────────── */
  .browser-filters {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-block-end: var(--space-3);
    /* Room for the focus outline, which the scrolling would cut off. */
    padding: var(--space-1);
    overflow-x: auto;

    & > :global(*) {
      flex: none;
    }

    & > :global(.search-input) {
      flex: 1 0 9rem;
    }
  }

  /* ── Browser Filters - Field Widths ─────────────────────────────────────── */
  .browser-filters > :global(select) {
    flex: 0 1 8rem;
    min-inline-size: 6.5rem;
    text-overflow: ellipsis;
  }

  .browser-filters > :global(.browser-filters-pack) {
    flex-basis: 12rem;
    min-inline-size: 9rem;
  }

  .browser-filters > :global(.browser-filters-range) {
    inline-size: 7rem;
  }
</style>
