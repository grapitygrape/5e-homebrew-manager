<!--
  LeftOutNote - Send to Foundry: the file's entries of kinds that become nothing
  in Foundry, by name. Under the picker, where they'd be looked for, and after a
  send of the whole book.
-->
<script lang="ts">
  import type { SendPage } from '#lib/state/send-page.svelte.ts';
  import { formatNumber } from '#lib/util.ts';

  let { page }: { page: SendPage } = $props();
</script>

{#if page.leftOut.length}
  <details class="left-out">
    <summary
      >Can't go to Foundry yet: {page.leftOut.map((k) => `${k.label.toLowerCase()} (${formatNumber(k.names.length)})`).join(', ')}</summary
    >
    <dl>
      {#each page.leftOut as k (k.key)}
        <div>
          <dt>{k.label}</dt>
          <dd>{k.names.join(', ')}</dd>
        </div>
      {/each}
    </dl>
  </details>
{/if}

<style>
  /* ── Left Out ─────────────────────────────────────────────────────────── */
  .left-out {
    margin-block: var(--space-4);
    color: var(--text-muted);
    font-size: var(--text-sm);

    & summary {
      cursor: pointer;
    }

    & dl {
      display: grid;
      gap: var(--space-2);
      margin-block: var(--space-2) 0;
    }

    & dt {
      font-weight: var(--font-weight-semibold);
    }

    & dd {
      margin: 0;
      text-wrap: pretty;
    }
  }
</style>
