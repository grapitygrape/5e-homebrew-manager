<!--
  KeptEntries - after a send: the entries changed both in the file and in
  Foundry, where Foundry's version was kept, and what it left alone and why.
  With `file` each name opens the entry's Update card in the Homebrew Builder,
  where the other version can be picked. Without it, it's about one entry, on its
  own Send card, which has a button to that.
-->
<script lang="ts">
  import type { ExportOutcome } from '#lib/foundry-export.ts';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { formatNumber, plural } from '#lib/util.ts';

  let { outcome, file }: { outcome: ExportOutcome; file?: string } = $props();

  type Entry = { row?: string; name: string };

  const both = $derived(outcome.both ?? []);
  const opens = $derived(both.filter((b) => b.row).length);
  /** Those left for the same reason together. */
  const left = $derived.by(() => {
    const byWhy = new Map<string, Entry[]>();
    for (const l of outcome.left ?? [])
      byWhy.set(l.why, [...(byWhy.get(l.why) ?? []), l]);
    return [...byWhy];
  });
  const hrefOf = (row: string) =>
    `/parser?file=${encodeURIComponent(file!)}&at=${encodeURIComponent(row)}`;
</script>

{#snippet names(entries: Entry[], action: string)}
  <ul class="kept-entries-list">
    {#each entries as e, i (i)}
      <li>
        {#if file && e.row}<a href={hrefOf(e.row)} data-action={action}>
            {e.name}
          </a>{:else}{e.name}{/if}
      </li>
    {/each}
  </ul>
{/snippet}

{#if both.length}
  <section class="kept-entries">
    <StatusText as="p" variant="warning">
      {file
        ? `${formatNumber(both.length)} ${plural(both.length, 'entry', 'entries')} changed`
        : 'Changed'} in the file and in Foundry. Foundry's version was kept.{file &&
      opens
        ? ` Open ${plural(both.length, 'it', 'one')} to pick yours instead.`
        : ''}
    </StatusText>
    {@render names(both, 'open-changed')}
  </section>
{/if}
{#each left as [why, entries] (why)}
  <section class="kept-entries">
    <StatusText as="p" variant="warning">
      {formatNumber(entries.length)}
      {plural(entries.length, "wasn't", "weren't")} sent. {why}
    </StatusText>
    {@render names(entries, 'open-left')}
  </section>
{/each}

<style>
  /* ── Kept Entries ─────────────────────────────────────────────────────── */
  .kept-entries {
    margin-block-end: var(--space-4);
  }

  .kept-entries-list {
    max-block-size: 16rem;
    margin-block: 0;
    padding-inline-start: var(--space-5);
    font-size: var(--text-sm);
    overflow-y: auto;
  }
</style>
