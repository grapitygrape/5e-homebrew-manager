<!--
  Browse Foundry — everything a connected world has, as one tree: the
  Compendium sidebar's folders, every compendium in them, and its items,
  actors, journals and roll tables in its own folders, with the world's own
  items and actors. Filter by compendium, kind, type and so on; each document
  opens in Foundry. What's ticked, at any level, can be compared with the local
  copy of it or with pasted text, and corrected in Foundry (SiteCheckModal,
  desktop only).

  State lives in state/foundry-browser.svelte.ts and state/site-check.svelte.ts;
  filtering in engine/foundry/catalog.ts, the tree in
  engine/foundry/catalog-tree.ts; the rows themselves are built in Foundry by
  the bridge (scripts/lib/catalog.js).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import BrowserFilters from '#lib/components/foundry-browser/BrowserFilters.svelte';
  import CatalogTree from '#lib/components/foundry-browser/CatalogTree.svelte';
  import SiteCheckModal from '#lib/components/foundry-browser/SiteCheckModal.svelte';
  import Banner from '#lib/ui/Banner.svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import View from '#lib/ui/View.svelte';
  import ViewHeader from '#lib/ui/ViewHeader.svelte';
  import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
  import { browser } from '#lib/state/foundry-browser.svelte.ts';
  import { runtime } from '#lib/state/runtime.svelte.ts';
  import { siteCheck, textCheck } from '#lib/state/site-check.svelte.ts';
  import type { CatalogRow } from '#lib/engine/foundry/types.ts';
  import { formatNumber, plural } from '#lib/util.ts';

  const ready = $derived(foundryEnabled.on && browser.clients.length > 0);

  // The world is read when it's first seen here, or another is picked.
  $effect(() => {
    void browser.client;
    void browser.loading;
    if (ready) untrack(browser.loadOnce);
  });

  const checks = [siteCheck, textCheck];
  // Foundry was reloaded: what's shown is of the same world, by a new connection.
  $effect(() => {
    const id = browser.client?.clientId;
    if (id) for (const check of checks) check.reconnect(id);
  });

  const isPackaged = (row: CatalogRow): boolean =>
    browser.bySource[row.source]?.packageType !== 'world';
  const placeOf = (row: CatalogRow): string => {
    const s = browser.bySource[row.source];
    return s ? `${s.packageTitle} · ${s.label}` : row.source;
  };
</script>

<View width="wide" class="foundry-browser">
  <ViewHeader class="foundry-browser-header">
    <div class="foundry-browser-header-text">
      <h1>Browse Foundry</h1>
      <p>
        {#if browser.loading}
          Reading {browser.client?.world ?? 'the world'}… {browser.progress
            .done} of {browser.progress.total}
        {:else if browser.loaded}
          {formatNumber(browser.rows.length)}
          {plural(browser.rows.length, 'document')} in
          {formatNumber(browser.sources.length)}
          {plural(browser.sources.length, 'compendium')} from {browser.loaded
            .world}, read {browser.loaded.at.toLocaleTimeString()}.
        {:else}
          Every compendium of a connected world, and its own items and actors.
        {/if}
      </p>
    </div>
    {#if ready}
      <div class="foundry-browser-header-actions">
        {#if browser.clients.length > 1}
          <SelectInput
            value={browser.client?.clientId ?? ''}
            aria-label="World"
            disabled={browser.loading}
            onchange={(e) => (browser.clientId = e.currentTarget.value)}
          >
            {#each browser.clients as c (c.clientId)}
              <option value={c.clientId}>{c.world}</option>
            {/each}
          </SelectInput>
        {/if}
        <Button
          data-action="reload"
          disabled={browser.loading}
          onclick={browser.load}
        >
          Reload
        </Button>
      </div>
    {/if}
  </ViewHeader>

  {#if !foundryEnabled.on}
    <EmptyState>
      Foundry is turned off in Settings → Foundry installs.
    </EmptyState>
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

    {#if browser.sources.length}
      <BrowserFilters {browser} />

      <div class="foundry-browser-selection">
        <span>
          {#if browser.narrowed}
            {formatNumber(browser.visible.length)}
            {plural(browser.visible.length, 'document')} shown.
          {/if}
          {formatNumber(browser.picked.size)} selected.
        </span>
        {#if browser.picked.size}
          <Button
            size="small"
            variant="text"
            data-action="clear-selection"
            onclick={browser.clearPicked}
          >
            Clear selection
          </Button>
        {/if}
        {#each [textCheck, siteCheck] as check (check.basis)}
          {@const text = check.basis === 'text'}
          <Button
            variant={text ? 'secondary' : 'primary'}
            data-action={text ? 'check-text' : 'check-site'}
            disabled={!check.running &&
              (!runtime.tauri || !browser.picked.size)}
            title={runtime.tauri
              ? undefined
              : 'Your agent can only be asked in the desktop app'}
            onclick={() => browser.compare(check)}
          >
            {#if check.running}
              {check.job === 'fix' ? 'Updating…' : 'Comparing…'}
              {formatNumber(check.progress.done)} of {formatNumber(
                check.progress.total,
              )}
            {:else if text}
              Paste text to verify
            {:else}
              Compare {browser.picked.size
                ? formatNumber(browser.picked.size)
                : ''} Foundry {plural(browser.picked.size, 'item')} to local content
            {/if}
          </Button>
        {/each}
      </div>

      {#if browser.lines.length}
        <CatalogTree {browser} {checks} />
      {:else}
        <EmptyState>Nothing matches those filters.</EmptyState>
      {/if}
    {:else if browser.loaded}
      <EmptyState>
        {browser.loaded.world} has no compendiums to list.
      </EmptyState>
    {/if}
  {/if}
</View>

{#each checks as check (check.basis)}
  {#if check.shown}
    <SiteCheckModal {check} {placeOf} {isPackaged} onopen={browser.open} />
  {/if}
{/each}

<style>
  /* ── Foundry Browser - Header ──────────────────────────────────────────── */
  :global(.foundry-browser-header) {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-3);
  }

  .foundry-browser-header-text {
    min-inline-size: 0;
  }

  .foundry-browser-header-actions {
    display: flex;
    flex-shrink: 0;
    gap: var(--space-2);
  }

  /* ── Foundry Browser - Selection ───────────────────────────────────────── */
  .foundry-browser-selection {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-2);
    min-block-size: var(--control-block-size);
    margin-block-end: var(--space-2);
    color: var(--text-muted);
    font-size: var(--text-sm);

    & > span {
      margin-inline-end: auto;
    }
  }
</style>
