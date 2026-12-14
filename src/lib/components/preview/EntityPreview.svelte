<!--
  EntityPreview — one entity, previewed through PreviewOutputs. Types the
  JSON renderer knows (engine/preview.ts: spells, items, creatures, classes,
  feats and more) get their own card; any other type gets its name and
  entries on the generic entries card.
-->
<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { entityPreview, type Edition } from '#lib/engine/preview.ts';
  import { loadSiteLinks, siteLinks } from '#lib/state/site-links.svelte.ts';
  import {
    loadPreviewData,
    previewData,
    siteFilesFor,
  } from '#lib/state/preview-data.svelte.ts';
  import { previewPrefs } from '#lib/state/preview-prefs.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import PreviewOutputs from './PreviewOutputs.svelte';

  let {
    type,
    entity,
    edition,
    doc,
    note,
  }: {
    /** The brew file's array key ("spell", "magicvariant", …). */
    type: string;
    entity: unknown;
    /** The file's `_meta.edition`. */
    edition?: Edition;
    /** The whole file, when there is one: classes take their features
     * from it, subraces their race. */
    doc?: Record<string, unknown>;
    /** Shown on the output's top edge (PreviewOutputs). */
    note?: Snippet;
  } = $props();

  const rich = $derived(
    entityPreview(type, entity, {
      style: previewPrefs.style,
      edition,
      siteBase: siteLinks.publicBase,
      doc,
      itemData: previewData.items,
      excluded: previewData.excluded,
      siteFiles: siteFilesFor(doc),
    }),
  );

  onMount(() => {
    void loadSiteLinks();
    void loadPreviewData();
  });
</script>

{#if rich}
  <PreviewOutputs {rich} {note} />
{:else}
  <EmptyState>Nothing to preview.</EmptyState>
{/if}
