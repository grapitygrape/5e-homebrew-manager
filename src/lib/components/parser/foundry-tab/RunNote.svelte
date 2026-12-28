<!--
  RunNote - what a Foundry card says of the page's work: its own entry's run,
  with Stop, that the page is busy with something else, and what stopped this
  entry's last run.
-->
<script lang="ts">
  import type { FoundryTab } from '#lib/state/foundry-tab.svelte.ts';
  import { runText } from '#lib/state/send-page.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';

  let { tab }: { tab: FoundryTab } = $props();

  const page = $derived(tab.page);
  const row = $derived(tab.row);
  const problem = $derived(
    page && row && page.problemOf === row.id && page.problem !== tab.problem
      ? page.halted
        ? `${page.agentLine || 'It'} stopped: ${page.problem}`
        : page.problem
      : '',
  );
</script>

{#if page && tab.runState === 'preparing'}
  <div class="run-note" role="status">
    <span>{runText(page)}</span>
    <Button
      variant="text"
      size="small"
      data-action="stop"
      disabled={page.stopping}
      onclick={page.stop}
    >
      Stop
    </Button>
  </div>
{:else if tab.runState === 'other'}
  <StatusText as="p">Send to Foundry is working on this book.</StatusText>
{/if}
{#if problem}<StatusText as="p" variant="error">{problem}</StatusText>{/if}

<style>
  /* ── Run Note - Own Run ───────────────────────────────────────────────── */
  .run-note {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
  }
</style>
