<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';
  import type { Snippet } from 'svelte';

  type Width = 'narrow' | 'default' | 'wide';

  let {
    width = 'default',
    children,
    class: className,
    ...rest
  }: HTMLAttributes<HTMLElement> & {
    width?: Width;
    children?: Snippet;
  } = $props();
</script>

<section
  {...rest}
  class={[
    'view',
    width === 'narrow' && 'view-narrow',
    width === 'wide' && 'view-wide',
    className,
  ]}
>
  {@render children?.()}
</section>

<style>
  .view {
    padding-block: 1.75rem 5rem;
    padding-inline: 2rem;
    width: auto;
  }

  /* Capped children sit in the middle of wide windows, not against the
     sidebar. */
  .view > :global(*) {
    max-width: 68.75rem;
    margin-inline: auto;
  }

  .view-wide > :global(*) {
    max-width: 80rem;
  }

  /* For single-column flows like Setup. */
  .view-narrow > :global(*) {
    max-inline-size: 60rem;
  }
</style>
