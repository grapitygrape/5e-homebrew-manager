<!--
  PreviewPane — the Parser's Preview tab for a bare entry (not a whole brew
  file): the entry in every output the rebuild prints (PreviewOutputs), or
  engine/render's HTML when the rebuild can't read it.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { ParserController } from '#lib/state/parser-controller.svelte.ts';
  import { entryPreview } from '#lib/engine/preview.ts';
  import { loadSiteLinks, siteLinks } from '#lib/state/site-links.svelte.ts';
  import { previewPrefs } from '#lib/state/preview-prefs.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import PreviewOutputs from '#lib/components/preview/PreviewOutputs.svelte';

  let { ctl }: { ctl: ParserController } = $props();

  const rich = $derived(
    ctl.entryHtml
      ? entryPreview(ctl.entry, {
          style: previewPrefs.style,
          siteBase: siteLinks.publicBase,
        })
      : null,
  );

  onMount(() => void loadSiteLinks());
</script>

<div class="entry-preview">
  {#if rich}
    <PreviewOutputs {rich} />
  {:else if ctl.entryHtml}
    {@html ctl.entryHtml}
  {:else}
    <EmptyState>Nothing to show.</EmptyState>
  {/if}
</div>

<style>
  .entry-preview {
    padding-block: 0.75rem;
    padding-inline: 1rem;
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }
</style>
