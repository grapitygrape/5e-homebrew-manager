<!--
  PreviewPane — the Parser's Preview tab for a bare entry (not a whole brew
  file): the entry rendered as the site would show it.
-->
<script lang="ts">
  import type { ParserController } from '#lib/state/parser-controller.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';

  let { ctl }: { ctl: ParserController } = $props();
</script>

<div class="entry-preview">
  {#if ctl.entryHtml}{@html ctl.entryHtml}{:else}<EmptyState
      >Nothing to show.</EmptyState
    >{/if}
</div>

<style>
  .entry-preview {
    padding-block: 0.75rem;
    padding-inline: 1rem;
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }
</style>
