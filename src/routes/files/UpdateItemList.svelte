<!--
  UpdateItemList - one group of changes in the Update from repo review. Each
  opens to its lines, which are only worked out then: an update can bring
  hundreds.
-->
<script lang="ts">
  import DiffLines from '#lib/components/parser/DiffLines.svelte';
  import EntityLabel from '#lib/components/parser/EntityLabel.svelte';
  import type { UpdateItem } from '#lib/engine/brew-update.ts';
  import { changeLines } from './update-lines.ts';

  let {
    heading,
    items,
    side,
  }: {
    heading: string;
    items: UpdateItem[];
    /** Whose change it is, set against the version the file started from. */
    side: 'mine' | 'theirs';
  } = $props();

  let opened = $state<Record<string, boolean>>({});
</script>

{#if items.length}
  <section class="update-items">
    <h3 class="update-items-heading">{heading} ({items.length})</h3>
    {#each items as item (item.id)}
      <details
        ontoggle={(e) => (opened[item.id] = e.currentTarget.open)}
        data-slot="update-item"
      >
        <summary class="update-items-summary">
          <EntityLabel type={item.prop} name={item.name} />
        </summary>
        {#if opened[item.id]}
          <DiffLines lines={changeLines(item.base, item[side])} />
        {/if}
      </details>
    {/each}
  </section>
{/if}

<style>
  .update-items {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .update-items-heading {
    margin: 0;
    font-size: var(--text-sm);
  }

  .update-items-summary {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    cursor: pointer;

    &::before {
      content: '▸';
      color: var(--text-faint);
    }

    :where([open]) > &::before {
      content: '▾';
    }
  }
</style>
