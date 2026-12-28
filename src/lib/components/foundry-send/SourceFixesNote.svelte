<!--
  SourceFixesNote - Send to Foundry, step 3, before and after a send: what the
  translation found to fix in the homebrew file itself, with one button to add
  all of it, and once it's in, where the copy from before is and a way back.
-->
<script lang="ts">
  import type { SendPage } from '#lib/state/send-page.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { formatNumber, plural } from '#lib/util.ts';
  import BookFileModal from './BookFileModal.svelte';

  let { page, disabled = false }: { page: SendPage; disabled?: boolean } = $props();

  let open = $state(false);

  const { fixes } = $derived(page);
  const off = $derived(disabled || page.busy || fixes.busy);
</script>

{#if fixes.waiting || fixes.written || fixes.problem}
  <section class="source-fixes" aria-label="Fixes to the homebrew file">
    {#if fixes.waiting}
      <p>
        <strong>The homebrew file needs {formatNumber(fixes.waiting)} {plural(fixes.waiting, 'fix', 'fixes')}.</strong>
        The AI found fields in it that are missing or don't match the text. Foundry gets them fixed either way. A copy of the file is kept
        first.
      </p>
      <Button data-action="add-fixes" disabled={off} onclick={() => (open = true)}>Add all to the file</Button>
    {/if}
    {#if fixes.written}
      <p role="status">
        {formatNumber(fixes.written.entries)}
        {plural(fixes.written.entries, 'entry is', 'entries are')} fixed in the homebrew file. The file from before is in
        <code>{fixes.written.backup}</code>.
      </p>
      {#if fixes.canUndo}
        <Button variant="text" data-action="undo-fixes" disabled={off} onclick={fixes.undo}>Undo</Button>
      {/if}
    {/if}
    {#if fixes.problem}<StatusText as="p" variant="error">{fixes.problem}</StatusText>{/if}
  </section>
{/if}

{#if open}<BookFileModal {page} onclose={() => (open = false)} />{/if}

<style>
  /* ── Source Fixes ─────────────────────────────────────────────────────── */
  .source-fixes {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-3) var(--space-4);
    margin-block: var(--space-5);

    & p {
      margin: 0;
      font-size: var(--text-sm);
      text-wrap: pretty;
    }

    & code {
      overflow-wrap: anywhere;
    }

    & :global(.status-text) {
      grid-column: 1 / -1;
    }
  }
</style>
