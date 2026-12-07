<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';
  import type { Snippet } from 'svelte';

  let {
    error = false,
    children,
    class: className,
    ...rest
  }: HTMLAttributes<HTMLDivElement> & {
    error?: boolean;
    children?: Snippet;
  } = $props();
</script>

<div {...rest} class={['row-card', error && 'row-card-error', className]}>
  {@render children?.()}
</div>

<style>
  .row-card {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-2) var(--space-5);
    align-items: center;
    background: var(--panel-bg);
    border-radius: var(--radius);
    box-shadow: var(--panel-shadow);
    /* A list can set this for tighter rows. */
    padding: var(--row-card-padding-block, var(--space-4)) var(--space-5);
  }

  .row-card-error {
    box-shadow:
      var(--panel-shadow),
      inset 0.1875rem 0 0 var(--danger-mark);
  }

  /* Inside a flush Panel, rows share its surface and are split by a rule. */
  :global(.panel-flush) > .row-card {
    background: none;
    border-radius: 0;
    box-shadow: none;
  }

  :global(.panel-flush) > .row-card:not(:first-child) {
    border-block-start: 1px solid var(--border);
  }

  :global(.panel-flush) > .row-card-error {
    box-shadow: inset 0.1875rem 0 0 var(--danger-mark);
  }

  @media (max-width: 720px) {
    .row-card {
      grid-template-columns: 1fr;
    }
  }
</style>
