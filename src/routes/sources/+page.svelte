<!--
  Source Data — which 5etools the site is on, what the next Prepare builds
  each repo from, and (under Advanced) the git checkouts themselves. State and
  backend actions live in `state/sources-page.svelte.ts`.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import View from '#lib/ui/View.svelte';
  import ViewHeader from '#lib/ui/ViewHeader.svelte';
  import Banner from '#lib/ui/Banner.svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import { effectiveSiteMode } from '#lib/api/index.ts';
  import { SourcesPage } from '#lib/state/sources-page.svelte.ts';
  import VersionPanel from './VersionPanel.svelte';
  import PrepareTable from './PrepareTable.svelte';
  import UpstreamCheckCard from './UpstreamCheckCard.svelte';
  import RepoCard from './RepoCard.svelte';

  const page = new SourcesPage();

  // Latest mode shows the upstream report's fit in the version panel instead.
  const showUpstreamCard = $derived(
    !!page.upstream &&
      !!page.site &&
      effectiveSiteMode(page.site.lock) !== 'latest',
  );

  onMount(() => page.mount());
</script>

<View width="wide">
  <ViewHeader>
    <h1>Source Data</h1>
    <p>
      This is what data you're looking at. <strong>Prepare</strong> updates your site to preview here only. Then <strong>Deploy</strong> to publish your changes to the live site, if you even use one.
    </p>
  </ViewHeader>

  {#if !page.desktop}
    <EmptyState>
      This view drives git through the desktop app. Open it with
      <code>npm run tauri:dev</code>.
    </EmptyState>
  {:else if page.loadError}
    <EmptyState variant="error">
      Couldn't read the repositories: {page.loadError}
    </EmptyState>
  {:else if !page.overview}
    <EmptyState>Reading repositories…</EmptyState>
  {:else}
    {#if page.banner}
      <Banner
        tone={page.banner.tone}
        text={page.banner.text}
        ondismiss={() => (page.banner = null)}
      />
    {/if}

    <VersionPanel {page} />
    <PrepareTable {page} />

    <details class="sources-advanced">
      <summary>Advanced: pick an exact version, git details</summary>

      <div class="action-row repo-actions">
        <Button
          variant="outlined"
          disabled={!!page.busy}
          onclick={page.fetchAll}
        >
          Fetch all
        </Button>
        <Button disabled={!!page.busy} onclick={page.lockAll}>
          Pin all at current
        </Button>
        {#if page.anyLocked}
          <Button
            variant="text"
            disabled={!!page.busy}
            onclick={page.unlockAll}
          >
            Unpin all
          </Button>
        {/if}
        {#if page.busy}
          <span class="busy-note">{page.busy}…</span>
        {:else if page.refreshing}
          <span class="busy-note">Re-reading repositories…</span>
        {/if}
      </div>

      {#if showUpstreamCard && page.upstream}
        <UpstreamCheckCard
          report={page.upstream}
          appUpdate={page.appUpdate}
          busy={!!page.busy}
          onRecheck={page.checkNow}
          onSwitchSupported={page.switchToSupported}
          onRestartUpdate={page.restartAppUpdate}
        />
      {/if}

      <div class="repo-list">
        {#each page.overview.repos as repo (repo.id)}
          <RepoCard {repo} {page} />
        {/each}
      </div>
    </details>
  {/if}
</View>

<style>
  .action-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .repo-actions {
    margin-block-end: var(--space-6);
  }

  .busy-note {
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  .repo-list {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  .repo-list :global(.repo-card) {
    gap: var(--space-4);
  }

  /* ── Sources - Advanced ─────────────────────────────────────────────────── */
  .sources-advanced > summary {
    margin-block-end: var(--space-4);
    color: var(--text-muted);
    cursor: pointer;
  }
</style>
