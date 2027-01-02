<!--
  LastChange - what the last "Make changes" did: the records it changed and
  added, those it took out (the old one of a renamed record), the merge's
  warnings, and where the old file is kept. Shown in the Make changes
  card, and in the run section while the run is back at the Foundry stage.
-->
<script lang="ts">
  import StatusText from '#lib/ui/StatusText.svelte';
  import { plural } from '#lib/util.ts';
  import { recordLabel } from '#lib/engine/build/index.ts';
  import type { ChangeOutcome } from '#lib/build-run.ts';

  let { change, title = 'Last change' }: { change: ChangeOutcome; title?: string } = $props();

  /** A record as a person knows it: the outcome has it as "prop:name". */
  const named = (key: string): string => {
    const at = key.indexOf(':');
    return recordLabel(key.slice(0, at), key.slice(at + 1));
  };
</script>

{#snippet records(did: string, keys: string[])}
  {#if keys.length}
    <details>
      <summary>{did} {keys.length} {plural(keys.length, 'record')}</summary>
      <ul class="last-change-list">
        {#each keys as key, i (i)}<li>{named(key)}</li>{/each}
      </ul>
    </details>
  {/if}
{/snippet}

<div class="last-change" data-slot="last-change">
  <h4>{title}</h4>
  {@render records('Changed', change.replaced)}
  {@render records('Added', change.added)}
  {#if change.removed?.length}
    <details>
      <summary>Removed {change.removed.length} {plural(change.removed.length, 'record')}</summary>
      <ul class="last-change-list">
        {#each change.removed as r, i (i)}<li><span>Removed “{r.name}”</span> {#if r.to}<span>Kept “{r.to}”</span>{/if}</li>{/each}
      </ul>
    </details>
  {/if}
  {#each change.warnings as w (w)}
    <StatusText as="p" variant="warning">{w}</StatusText>
  {/each}
  {#if change.said}<p data-slot="agent-said">Your agent said: {change.said}</p>{/if}
  <p class="last-change-muted">A backup of the file from before this is at <code>{change.backup}</code>.</p>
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

  .last-change-list {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;

    & li {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-3);
      padding-block: var(--space-1);
      border-block-start: 1px solid var(--border);
    }
  }

  .last-change-muted {
    color: var(--text-muted);
  }
</style>
