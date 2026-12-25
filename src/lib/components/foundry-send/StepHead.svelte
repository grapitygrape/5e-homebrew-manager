<!--
  StepHead - a Send to Foundry step's title with its buttons across from it, and
  a line below, as Setup's card has them.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    title,
    text = '',
    actions,
  }: {
    title: string;
    text?: string;
    /** The step's buttons, the main one last. */
    actions: Snippet;
  } = $props();
</script>

<div class="step-head">
  <h2 class="step-head-title">{title}</h2>
  <div class="step-head-actions">{@render actions()}</div>
  {#if text}<p class="step-head-text">{text}</p>{/if}
</div>

<style>
  /* ── Step Head ────────────────────────────────────────────────────────── */
  .step-head {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-1) var(--space-4);
    margin-block-end: var(--space-4);
  }

  .step-head-title,
  .step-head-text {
    margin: 0;
  }

  .step-head-actions {
    display: flex;
    gap: var(--space-2);
  }

  .step-head-text {
    grid-column: 1 / -1;
    color: var(--text-muted);
    text-wrap: pretty;
  }
</style>
