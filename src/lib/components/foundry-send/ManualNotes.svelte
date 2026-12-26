<!--
  ManualNotes - Send to Foundry, after a send: what a person still does by
  hand, by entry, and the journal it's in when one was written.
-->
<script lang="ts">
  import type { ManualSteps } from '#lib/foundry-export.ts';

  interface Props {
    steps: ManualSteps[];
    /** The Manual Steps journal went along. */
    journal?: boolean;
  }

  let { steps, journal = false }: Props = $props();
</script>

<section class="manual-notes">
  <h3>Manual steps</h3>
  <p class="manual-notes-lead">
    Foundry can't automate these.{journal
      ? " They're also in the Manual Steps journal in the book's folder, which you can delete."
      : ''}
  </p>
  <dl class="manual-notes-list">
    {#each steps as s, i (i)}
      <div class="manual-notes-row">
        <dt>{s.name}</dt>
        {#each s.notes as n, j (j)}<dd>{n}</dd>{/each}
      </div>
    {/each}
  </dl>
</section>

<style>
  /* ── Manual Notes - Layout ────────────────────────────────────────────── */
  .manual-notes {
    display: grid;
    gap: var(--space-2);

    & h3 {
      margin: 0;
      font-size: var(--text-base);
    }
  }

  .manual-notes-lead {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  /* ── Manual Notes - List ──────────────────────────────────────────────── */
  .manual-notes-list {
    max-block-size: 28rem;
    margin: 0;
    border-block-end: 1px solid var(--border);
    overflow-y: auto;
  }

  .manual-notes-row {
    padding-block: var(--space-2);
    border-block-start: 1px solid var(--border);

    & dt {
      font-weight: var(--font-weight-semibold);
    }

    & dd {
      margin: 0;
      color: var(--text-figure);
      font-size: var(--text-sm);
      text-wrap: pretty;
    }
  }
</style>
