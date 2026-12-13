<!--
  RunLog - the live log of the current (or last) pipeline run, fed by the
  "pipeline-event" stream through deploy-run. Each Deploy card that starts
  runs places one at its foot; only the one matching the run's `logPlace`
  shows, so the output sits in the card whose button started it. Keeps the
  newest line in view while a run streams in.
-->
<script lang="ts">
  import type { LogPlace } from '#lib/state/deploy-run.svelte.ts';
  import type { DeployPage } from '#lib/state/deploy-page.svelte.ts';

  let { page, place }: { page: DeployPage; place: LogPlace } = $props();

  const shown = $derived(
    page.logPlace === place && (!!page.busy || page.logs.length > 0),
  );

  // Keep the newest log line in view while a run streams in.
  $effect(() => {
    if (page.logs.length && page.logEl)
      page.logEl.scrollTop = page.logEl.scrollHeight;
  });
</script>

{#if shown}
  <div
    class="log-console"
    bind:this={page.logEl}
    role="log"
    aria-live="polite"
    aria-label="Run output"
  >
    {#if !page.logs.length}
      <span class="log-empty">Run output shows up here.</span>
    {/if}
    {#each page.logs as line, i (i)}
      <div class="log-line log-{line.level}">
        {#if line.level === 'step'}▸{/if}
        {line.message}
      </div>
    {/each}
  </div>
{/if}

<style>
  /* ── Output - Log Console ───────────────────────────────────────────────── */
  .log-console {
    /* Spans a RowCard's text and button columns. */
    grid-column: 1 / -1;
    block-size: 18rem;
    margin-block-start: var(--space-3);
    padding: var(--space-3);
    overflow-y: auto;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg-app);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    line-height: var(--line-height-normal);
  }

  .log-empty {
    color: var(--text-faint);
  }

  .log-line {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: var(--text-muted);
  }

  .log-step {
    margin-block-start: var(--space-2);
    color: var(--gold-bright);
    font-weight: var(--font-weight-semibold);
  }

  .log-warn {
    color: var(--warn);
  }

  .log-error {
    color: var(--danger);
  }

  .log-done {
    color: var(--ok);
  }
</style>
