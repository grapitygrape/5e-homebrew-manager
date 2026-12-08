<!--
  ListItem — one pickable row in a side list (shops, guides, schema types).
  `meta` is an optional trailing detail: beside the label by default, under it
  with `stacked`. The current item sits on the panel surface like the app
  sidebar's current page, and its meta turns gold.
-->
<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import type { Snippet } from 'svelte';

  let {
    children,
    meta,
    current = false,
    stacked = false,
    type = 'button',
    class: className,
    ...rest
  }: HTMLButtonAttributes & {
    children?: Snippet;
    meta?: Snippet;
    current?: boolean;
    stacked?: boolean;
  } = $props();
</script>

<button
  {...rest}
  {type}
  class={['list-item', stacked && 'list-item-stacked', className]}
  aria-current={current ? 'true' : undefined}
>
  <span class="list-item-label">{@render children?.()}</span>
  {#if meta}<span class="list-item-meta">{@render meta()}</span>{/if}
</button>

<style>
  /* ── List Item - Base ─────────────────────────────────────────────────── */
  .list-item {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
    inline-size: 100%;
    padding-block: 0.375rem;
    padding-inline: 0.625rem;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    font-size: var(--text-sm);
    text-align: start;
    cursor: pointer;
  }

  .list-item-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* A step below the label, which is muted until picked. */
  .list-item-meta {
    color: var(--text-faint);
  }

  /* ── List Item - Variants ─────────────────────────────────────────────── */
  .list-item-stacked {
    flex-direction: column;
    align-items: flex-start;
    gap: 0;
  }

  /* ── List Item - States ───────────────────────────────────────────────── */
  .list-item:hover {
    background: var(--bg-hover);
    color: var(--text-main);
  }

  /* Same surface as the current page in the app sidebar; gold marks "here". */
  .list-item[aria-current='true'] {
    background: var(--panel-bg);
    color: var(--text-main);
    font-weight: var(--font-weight-medium);
    box-shadow: var(--panel-lip);

    & .list-item-meta {
      color: var(--gold);
    }
  }
</style>
