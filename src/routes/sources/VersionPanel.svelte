<!--
  VersionPanel — the top of `/sources`: which release the site is on, against
  the version this app supports, and the one action that moves it forward.
  The wording lives in `version-panel.ts`.
-->
<script lang="ts">
  import Button from '#lib/ui/Button.svelte';
  import Link from '#lib/ui/Link.svelte';
  import Panel from '#lib/ui/Panel.svelte';
  import { effectiveSiteMode } from '#lib/api/index.ts';
  import { deployRun } from '#lib/state/deploy-run.svelte.ts';
  import type { SourcesPage } from '#lib/state/sources-page.svelte.ts';
  import { plural } from '#lib/util.ts';
  import { formatAgo } from './source-words.ts';
  import { versionPanel } from './version-panel.ts';

  let { page }: { page: SourcesPage } = $props();

  const site = $derived(page.site);
  const panel = $derived(
    site
      ? versionPanel({
          mode: effectiveSiteMode(site.lock),
          liveVersion: page.published?.siteVersion ?? null,
          checkoutVersion: site.packageVersion,
          targetVersion: site.nextPrepare.targetVersion,
          supported: page.supportedSite,
          compatibility: page.siteCompatibility,
          upstream: page.upstream,
          appUpdate: page.appUpdate,
          checkError: page.checkError,
        })
      : null,
  );
  const supTag = $derived(
    page.supportedSite ? `v${page.supportedSite.version}` : '',
  );
  const issues = $derived(page.upstream?.issues ?? []);
  const needFixing = $derived(issues.filter((i) => i.enabled));
  const inactive = $derived(issues.length - needFixing.length);
</script>

{#if site && panel}
  <Panel class="version-panel">
    <p class="version-panel-headline">
      {#if panel.tone === 'ok'}
        <i
          class="version-panel-ok-icon fa-solid fa-free-solid fa-circle-check"
          aria-hidden="true"
        ></i>
      {/if}
      {panel.headline}
    </p>
    {#each panel.lines as line (line)}
      <p class="version-panel-line">{line}</p>
    {/each}

    {#if panel.showFit && page.upstream}
      <ul class="version-panel-fit">
        <li class="version-panel-fits">
          ✓ {page.upstream.patchesChecked + page.upstream.diffsChecked}
          customizations still fit
        </li>
        {#if needFixing.length}
          <li class="version-panel-broken">
            ⚠ {needFixing.length} need fixing:
            <ul>
              {#each needFixing as issue (`${issue.module}:${issue.message}`)}
                <li>{issue.moduleTitle}: {issue.message}</li>
              {/each}
            </ul>
          </li>
        {/if}
        {#if inactive}
          <li class="version-panel-faint">
            {inactive} additional {plural(inactive, 'notice', 'notices')} on disabled
            or replaced modules.
          </li>
        {/if}
      </ul>
    {/if}

    {#if panel.actions.length}
      <div class="version-panel-actions">
        {#each panel.actions as action (action)}
          {#if action === 'restart-update'}
            <Button
              data-action="restart-update"
              disabled={!!deployRun.busy || !!page.busy}
              onclick={page.restartAppUpdate}
            >
              Restart to update
            </Button>
          {:else if action === 'release-page'}
            <Link
              data-action="release-page"
              href={page.appUpdate?.releaseUrl ?? undefined}
              target="_blank"
              rel="noreferrer"
            >
              Download it from the release page
            </Link>
          {:else if action === 'pull-image'}
            <span class="version-panel-line">Pull the new image to update.</span
            >
          {:else if action === 'track-supported'}
            <Button
              data-action="track-supported"
              disabled={!!page.busy}
              onclick={() => page.setMode(site, 'supported')}
            >
              Track the supported version
            </Button>
          {:else if action === 'switch-supported'}
            <Button
              data-action="switch-supported"
              disabled={!!page.busy}
              onclick={page.switchToSupported}
            >
              Switch back to {supTag} now
            </Button>
          {:else if action === 'deploy'}
            <Link data-action="deploy" href="/deploy">Go to Deploy</Link>
          {/if}
        {/each}
      </div>
    {/if}

    {#each page.upstream?.warnings ?? [] as warning (warning)}
      <p class="version-panel-faint">{warning}</p>
    {/each}

    <p class="version-panel-foot">
      {#if page.upstream}
        Checked {formatAgo(page.upstream.checkedAt, Date.now() / 1000)} ·
        <button
          type="button"
          class="version-panel-recheck"
          data-action="check-again"
          disabled={!!page.busy}
          onclick={page.checkNow}
        >
          Check again
        </button>
      {:else}
        Checking for a new site release…
      {/if}
    </p>
  </Panel>
{/if}

<style>
  /* ── Version Panel - Base ───────────────────────────────────────────────── */
  :global(.version-panel) {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
  }

  .version-panel-headline {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin: 0;
    font-size: var(--text-lg);
    font-weight: var(--font-weight-semibold);
  }

  .version-panel-line {
    margin: 0;
    color: var(--text-muted);
  }

  .version-panel-faint,
  .version-panel-foot {
    margin: 0;
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  /* ── Version Panel - Good Spot ─────────────────────────────────────────── */
  /* The dashboard's glowing status icon, shown only when nothing needs doing. */
  .version-panel-ok-icon {
    --version-panel-ok-color: var(--ok);

    flex-shrink: 0;
    color: var(--version-panel-ok-color);
    font-size: var(--text-sm);
    text-shadow: 0 0 0.375rem
      color-mix(in oklab, var(--version-panel-ok-color) 70%, transparent);
  }

  /* ── Version Panel - Fit ────────────────────────────────────────────────── */
  .version-panel-fit {
    margin: 0;
    padding: 0;
    font-size: var(--text-sm);
    list-style: none;

    ul {
      margin: 0;
      padding-inline-start: var(--space-5);
    }
  }

  .version-panel-fits {
    color: var(--ok);
  }

  .version-panel-broken {
    color: var(--warn);
  }

  /* ── Version Panel - Actions ────────────────────────────────────────────── */
  .version-panel-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .version-panel-recheck {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-decoration: underline;
    cursor: pointer;

    &:disabled {
      cursor: default;
      opacity: 0.6;
    }
  }
</style>
