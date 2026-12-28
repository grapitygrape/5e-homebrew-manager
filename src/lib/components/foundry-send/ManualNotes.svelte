<!--
  ManualNotes - Send to Foundry, before and after a send: what a person still
  does by hand, by entry, and the journal it's in when one was written. A note
  can be wrong, so each entry opens in Look over, where the AI is asked again.
-->
<script lang="ts">
  import type { ManualSteps } from '#lib/foundry-export.ts';
  import Button from '#lib/ui/Button.svelte';

  interface Props {
    /** `id`: the entry it opens. */
    steps: (ManualSteps & { id?: string })[];
    /** The Manual Steps journal went along. */
    journal?: boolean;
    /** Go to an entry; no buttons without it. */
    onopen?: (id: string) => void;
    canOpen?: (id: string) => boolean;
  }

  let { steps, journal = false, onopen, canOpen = () => true }: Props = $props();
</script>

<section class="manual-notes">
  <h3>Manual steps</h3>
  <p class="manual-notes-lead">
    The AI found no way for Foundry to do these by itself, or the text leaves them to you.{onopen
      ? ' If one looks wrong, open the entry and ask again.'
      : ''}{journal ? " They're also in the Manual Steps journal in the book's folder, which you can delete." : ''}
  </p>
  <dl class="manual-notes-list">
    {#each steps as s, i (i)}
      <div class="manual-notes-row">
        <dt>
          {s.name}
          {#if onopen && s.id && canOpen(s.id)}
            <Button variant="text" size="small" data-action="open-entry" aria-label="Open {s.name}" onclick={() => s.id && onopen(s.id)}>Open</Button>
          {/if}
        </dt>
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
