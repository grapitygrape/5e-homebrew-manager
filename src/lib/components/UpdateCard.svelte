<!--
  UpdateCard - a newer version of the app is out. Sits at the bottom of the
  sidebar above the run card. In the desktop app the new version is already
  downloaded, so the card offers a restart into it. A container can't update
  itself; the card says to pull the new image. The title opens the release.
-->
<script lang="ts">
  import Button from '#lib/ui/Button.svelte';
  import { openExternalTarget, restartToUpdate } from '#lib/api/index.ts';
  import { appUpdate } from '#lib/state/app-update.svelte.ts';
  import { deployRun } from '#lib/state/deploy-run.svelte.ts';
  import { errorText } from '#lib/util.ts';

  let restarting = $state(false);
  let restartError = $state<string | null>(null);

  const status = $derived(appUpdate.status);
  const show = $derived(!!status?.available && !!status.latest);
  const title = $derived(
    status?.ready ? `v${status.latest} ready` : `v${status?.latest} available`,
  );
  // A run would be cut off by the restart.
  const runBusy = $derived(!!deployRun.busy);
  const detail = $derived(
    restartError ??
      (status?.ready
        ? runBusy
          ? 'Restart once the run finishes.'
          : `You have v${status.current}.`
        : status?.canInstall
          ? (status.error ?? 'Download it from the release page.')
          : 'Pull the new image to update.'),
  );

  function openRelease() {
    if (status?.releaseUrl) void openExternalTarget(status.releaseUrl);
  }

  async function restart() {
    restarting = true;
    restartError = null;
    try {
      // On success the app exits before this returns.
      await restartToUpdate();
    } catch (err) {
      restartError = errorText(err);
      restarting = false;
    }
  }
</script>

{#if show}
  <div class="update-card" role="status" aria-live="polite">
    <button
      type="button"
      class="update-card-link"
      title="Open the v{status?.latest} release notes"
      onclick={openRelease}
    >
      <i
        class={[
          'update-card-glyph fa-sharp-duotone fa-regular',
          restarting ? 'fa-spinner-third fa-spin' : 'fa-circle-arrow-up',
        ]}
        aria-hidden="true"
      ></i>
      <span class="update-card-body update-card-title">{title}</span>
    </button>
    <p class="update-card-body update-card-detail" title={detail}>{detail}</p>
    {#if status?.ready}
      <span class="update-card-body">
        <Button
          variant="primary"
          size="small"
          class="update-card-restart"
          disabled={restarting || runBusy}
          onclick={restart}
        >
          {restarting ? 'Restarting…' : 'Restart to update'}
        </Button>
      </span>
    {/if}
  </div>
{/if}

<style>
  /* ── Update Card - Layout ───────────────────────────────────────────────── */
  .update-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    /* Less the border, so the glyph sits where the nav icons do. */
    padding-block: var(--space-3);
    padding-inline: calc(0.625rem - 1px);
    overflow: hidden;
    interpolate-size: allow-keywords;
    transition-duration: var(--sidebar-duration);
    transition-property: gap, padding-block, border-color, background-color;
    transition-timing-function: var(--sidebar-ease);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg-elevated);
    font-size: var(--text-sm);
  }

  .update-card-link {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-inline-size: 0;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text-main);
    font: inherit;
    text-align: start;
    cursor: pointer;
  }

  .update-card-body {
    min-inline-size: 0;
    transition: opacity var(--transition-fast) 0.1s;
  }

  .update-card > .update-card-body {
    transition:
      opacity var(--transition-fast) 0.1s,
      block-size var(--sidebar-duration) var(--sidebar-ease);
  }

  .update-card :global(.update-card-restart) {
    inline-size: 100%;
    margin-block-start: var(--space-1);
  }

  /* ── Update Card - Text ─────────────────────────────────────────────────── */
  .update-card-title {
    overflow: hidden;
    font-weight: var(--font-weight-semibold);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .update-card-link:hover .update-card-title {
    text-decoration: underline;
  }

  .update-card-detail {
    margin: 0;
    overflow: hidden;
    color: var(--text-muted);
    font-size: var(--text-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* ── Update Card - Glyph ────────────────────────────────────────────────── */
  .update-card-glyph {
    flex-shrink: 0;
    inline-size: 1.25rem;
    text-align: center;
    color: var(--gold);
  }

  /* ── Update Card - Collapsed Rail ───────────────────────────────────────── */
  /* The icon rail has room for the glyph only; it still opens the release.
     The glyph stays put, the rest fades and the lines below fold away. */
  @media (min-width: 721px) {
    :global(html.sidebar-collapsed) .update-card {
      gap: 0;
      padding-block: var(--space-2);
      border-color: transparent;
      background: transparent;
    }

    :global(html.sidebar-collapsed) .update-card-body {
      opacity: 0;
      pointer-events: none;
      transition-delay: 0s;
    }

    :global(html.sidebar-collapsed) .update-card > .update-card-body {
      block-size: 0;
      transition-delay: 0s;
    }
  }
</style>
