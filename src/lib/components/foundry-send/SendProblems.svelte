<!--
  SendProblems - what a send went on without, what it left as it is in Foundry
  (KeptEntries), what Foundry didn't take, and what an update couldn't delete there.
-->
<script lang="ts">
  import type { ExportOutcome } from '#lib/foundry-export.ts';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { formatNumber, plural } from '#lib/util.ts';
  import KeptEntries from './KeptEntries.svelte';

  let {
    outcome,
    one,
    many,
    file,
  }: {
    outcome: ExportOutcome;
    /** What didn't go is called, one and several. */
    one: string;
    many: string;
    /** The book, to link to its entries in the Homebrew Builder; without it they're only named. */
    file?: string;
  } = $props();

  const refused = $derived([
    ...outcome.failed,
    ...outcome.packs.flatMap((p) => p.failed),
  ]);
  const notRemoved = $derived(outcome.packs.flatMap((p) => p.notRemoved ?? []));
</script>

{#each outcome.warnings as w, i (i)}<StatusText as="p" variant="warning">
    {w}
  </StatusText>{/each}
<KeptEntries {outcome} {file} />
{#if refused.length}
  <StatusText as="p" variant="error">
    {formatNumber(refused.length)}
    {plural(refused.length, `${one} didn't`, `${many} didn't`)} go:
  </StatusText>
  <ul class="send-refused">
    {#each refused as f, i (i)}<li><b>{f.name}</b>: {f.error}</li>{/each}
  </ul>
{/if}
{#if notRemoved.length}
  <StatusText as="p" variant="error">
    {formatNumber(notRemoved.length)}
    {plural(notRemoved.length, `${one} wasn't`, `${many} weren't`)} deleted:
  </StatusText>
  <ul class="send-refused">
    {#each notRemoved as f, i (i)}<li><b>{f.name}</b>: {f.error}</li>{/each}
  </ul>
{/if}

<style>
  /* ── Send Problems - Refused ──────────────────────────────────────────── */
  .send-refused {
    margin-block: 0 var(--space-4);
    padding-inline-start: var(--space-5);
    font-size: var(--text-sm);
  }
</style>
