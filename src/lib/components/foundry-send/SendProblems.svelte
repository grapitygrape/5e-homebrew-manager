<!--
  SendProblems - what a send went on without, and what Foundry didn't take.
-->
<script lang="ts">
  import type { ExportOutcome } from '#lib/foundry-export.ts';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { formatNumber, plural } from '#lib/util.ts';

  let {
    outcome,
    one,
    many,
  }: {
    outcome: ExportOutcome;
    /** What didn't go is called, one and several. */
    one: string;
    many: string;
  } = $props();

  const refused = $derived([
    ...outcome.failed,
    ...outcome.packs.flatMap((p) => p.failed),
  ]);
</script>

{#each outcome.warnings as w (w)}<StatusText as="p" variant="warning">
    {w}
  </StatusText>{/each}
{#if refused.length}
  <StatusText as="p" variant="error">
    {formatNumber(refused.length)}
    {plural(refused.length, `${one} didn't`, `${many} didn't`)} go:
  </StatusText>
  <ul class="send-refused">
    {#each refused as f, i (i)}<li><b>{f.name}</b>: {f.error}</li>{/each}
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
