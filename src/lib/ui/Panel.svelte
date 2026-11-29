<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';
  import type { Snippet } from 'svelte';

  let {
    flush = false,
    children,
    class: className,
    ...rest
  }: HTMLAttributes<HTMLDivElement> & {
    /** No padding: the rows inside (RowCards) run edge to edge, split by rules. */
    flush?: boolean;
    children?: Snippet;
  } = $props();
</script>

<div {...rest} class={['panel', flush && 'panel-flush', className]}>
  {@render children?.()}
</div>

<style>
  .panel {
    background: var(--panel-bg);
    border-radius: var(--radius);
    box-shadow: var(--panel-shadow);
    padding: var(--space-5) var(--space-5);
    margin-bottom: var(--space-6);
  }

  .panel-flush {
    padding: 0;
  }

  .panel > :global(h2) {
    margin: 0 0 var(--space-1);
  }
</style>
