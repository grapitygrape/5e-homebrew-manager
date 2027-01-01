<!--
  LastChange - what the last "Make changes" did: the records it replaced and
  added (a renamed or moved record counts as added, the old one stays), the
  merge's warnings, and where the old file is kept. Shown in the Make changes
  card, and in the run section while the run is back at the Foundry stage.
-->
<script lang="ts">
  import StatusText from '#lib/ui/StatusText.svelte';
  import { plural } from '#lib/util.ts';
  import type { ChangeOutcome } from '#lib/build-run.ts';

  let { change, title = 'Last change' }: { change: ChangeOutcome; title?: string } = $props();
</script>

<div class="last-change" data-slot="last-change">
  <h4>{title}</h4>
  {#if change.replaced.length}
    <p>Replaced {change.replaced.length} {plural(change.replaced.length, 'record')}: {change.replaced.join(', ')}.</p>
  {/if}
  {#if change.added.length}
    <p>Added {change.added.length} {plural(change.added.length, 'record')}: {change.added.join(', ')}.</p>
  {/if}
  {#each change.warnings as w (w)}
    <StatusText as="p" variant="warning">{w}</StatusText>
  {/each}
  {#if change.said}<p data-slot="agent-said">Your agent said: {change.said}</p>{/if}
  <p class="last-change-muted">The file as it was is kept at <code>{change.backup}</code>.</p>
</div>

<style>
  /* ── Last Change - Base ────────────────────────────────────────────────── */
  .last-change {
    display: grid;
    gap: var(--space-1);
    padding-block-start: var(--space-2);
    border-block-start: 1px solid var(--border);
    font-size: var(--text-sm);

    & :is(h4, p) {
      margin: 0;
    }

    & h4 {
      font-size: var(--text-sm);
    }
  }

  .last-change-muted {
    color: var(--text-muted);
  }
</style>
