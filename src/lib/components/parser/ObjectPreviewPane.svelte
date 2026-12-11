<!--
  ObjectPreviewPane — the Parser's Preview tab for a brew file: the object
  under the editor cursor, rendered live as it's typed.

  An object built with `_copy` is resolved first (POST /api/resolve, the
  site's own copy rules), so the preview shows what the site will, not the
  bare stub. Its parent may live in another file or the official data.
-->
<script lang="ts">
  import type { Entity } from '#lib/engine/types.ts';
  import type { Edition } from '#lib/engine/preview.ts';
  import { resolveEntity } from '#lib/api/index.ts';
  import { errorText } from '#lib/util.ts';
  import {
    entityLabel,
    inheritNote,
    keyOf,
    type ParserController,
  } from '#lib/state/parser-controller.svelte.ts';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import EntityPreview from '#lib/components/preview/EntityPreview.svelte';

  let { ctl }: { ctl: ParserController } = $props();

  const node = $derived(ctl.activeNode);
  const edition = $derived.by((): Edition | undefined => {
    const meta = ctl.docRecord?._meta as { edition?: unknown } | undefined;
    return meta?.edition === 'one' || meta?.edition === 'classic'
      ? meta.edition
      : undefined;
  });
  const copies = $derived(!!node?.entity._copy);

  let resolved = $state<{ key: string; entity: Entity } | null>(null);
  let resolveError = $state('');
  let seq = 0;

  // Typing re-parses often; wait for a pause before asking the server.
  $effect(() => {
    const n = node;
    const doc = ctl.docRecord;
    if (!n || !n.entity._copy || !doc) {
      resolveError = '';
      return;
    }
    const key = keyOf(n);
    const request = {
      type: n.type,
      entityIdx: n.entityIdx,
      doc,
      file: ctl.fileParam || ctl.repoFile || undefined,
    };
    const mine = ++seq;
    const timer = setTimeout(async () => {
      try {
        const r = await resolveEntity(request);
        if (mine !== seq) return;
        resolved = { key, entity: r.resolved };
        resolveError = '';
      } catch (e) {
        if (mine !== seq) return;
        resolveError = errorText(e);
      }
    }, 250);
    return () => clearTimeout(timer);
  });

  // A copy shows its last resolved form until the new one arrives, so the
  // card doesn't flash while typing.
  const shown = $derived.by((): unknown => {
    if (!node) return null;
    if (!copies) return node.entity;
    return resolved?.key === keyOf(node) ? resolved.entity : null;
  });
</script>

<div class="object-preview">
  {#if !node}
    <EmptyState>
      Put the cursor inside an object in the editor to preview it here.
    </EmptyState>
  {:else}
    <p class="object-preview-context">
      <span class="object-preview-type">{node.type}</span>
      {#if copies}
        <span title={inheritNote(node)}>
          {inheritNote(node).split('\n')[0]}{#if resolveError}: couldn't resolve
            it ({resolveError}), so this shows the object as written{/if}
        </span>
      {:else}
        <span>{entityLabel(node)}</span>
      {/if}
    </p>
    {#if shown}
      <EntityPreview
        type={node.type}
        entity={shown}
        {edition}
        doc={ctl.docRecord ?? undefined}
      />
    {:else if resolveError}
      <EntityPreview
        type={node.type}
        entity={node.entity}
        {edition}
        doc={ctl.docRecord ?? undefined}
      />
    {:else}
      <EmptyState>Resolving {entityLabel(node)}…</EmptyState>
    {/if}
  {/if}
</div>

<style>
  /* ── Object Preview - Layout ────────────────────────────────────────────── */
  .object-preview {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding-block: 0.75rem;
    padding-inline: 1rem;
    font-size: var(--text-sm);
  }

  /* ── Object Preview - Context ───────────────────────────────────────────── */
  .object-preview-context {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-2);
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .object-preview-type {
    padding-inline: 0.375rem;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
</style>
