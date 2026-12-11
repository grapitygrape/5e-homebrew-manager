<!--
  EntityPreview — one entity, previewed. Types 5etools-rebuild renders
  (engine/preview.ts: spells, items, creatures, classes, feats and more) get
  every output through PreviewOutputs; other types show engine/render's sheet
  alone.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { richPreview, type Edition } from '#lib/engine/preview.ts';
  import { renderEntityPreview } from '#lib/validate-json.ts';
  import { loadSiteLinks, siteLinks } from '#lib/state/site-links.svelte.ts';
  import {
    loadPreviewData,
    previewData,
  } from '#lib/state/preview-data.svelte.ts';
  import { previewPrefs } from '#lib/state/preview-prefs.svelte.ts';
  import { errorText, escapeHtml } from '#lib/util.ts';
  import PreviewOutputs from './PreviewOutputs.svelte';

  let {
    type,
    entity,
    entityType,
    edition,
    doc,
  }: {
    /** The brew file's array key ("spell", "magicvariant", …). */
    type: string;
    entity: unknown;
    /** engine/render's key when it differs from `type`. */
    entityType?: string;
    /** The file's `_meta.edition`. */
    edition?: Edition;
    /** The whole file, when there is one: classes take their features
     * from it, subraces their race. */
    doc?: Record<string, unknown>;
  } = $props();

  const rich = $derived(
    richPreview(type, entity, {
      style: previewPrefs.style,
      edition,
      siteBase: siteLinks.publicBase,
      doc,
      itemData: previewData.items,
    }),
  );

  onMount(() => {
    void loadSiteLinks();
    void loadPreviewData();
  });

  const sheetHtml = $derived.by(() => {
    if (rich) return '';
    try {
      return renderEntityPreview(type, entity, entityType);
    } catch (e) {
      return `<div class="status-text-error">Preview error: ${escapeHtml(errorText(e))}</div>`;
    }
  });
</script>

{#if rich}
  <PreviewOutputs {rich} />
{:else}
  <div>{@html sheetHtml}</div>
{/if}
