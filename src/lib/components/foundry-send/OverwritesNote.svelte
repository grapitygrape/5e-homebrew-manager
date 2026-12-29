<!--
  OverwritesNote - before a send to a world whose module can't hand its
  documents over: what was changed there will be lost.
-->
<script lang="ts">
  import type { SendRow } from '#lib/engine/foundry/send-rows.ts';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { formatNumber, plural } from '#lib/util.ts';

  let { rows }: { rows: SendRow[] } = $props();
</script>

{#if rows.length}
  <StatusText as="p" variant="warning" data-action="overwrites">
    Changes you made in Foundry to {plural(
      rows.length,
      'this entry',
      `these ${formatNumber(rows.length)} entries`,
    )} will be overwritten.
  </StatusText>
{/if}
