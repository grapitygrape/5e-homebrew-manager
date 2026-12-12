<!--
  CompactOutline — every object's name in file order, small and dense, at the
  Parser's left edge. Click a name to jump to it in the editor. The page shows
  it only when the Parser is wide enough (a container query there); the full
  Outline tab keeps the search, issues and actions.
-->
<script lang="ts">
  import type { ParsedNode } from '#lib/engine/audit/index.ts';
  import {
    entityLabel,
    keyOf,
    type ParserController,
  } from '#lib/state/parser-controller.svelte.ts';

  let { ctl }: { ctl: ParserController } = $props();
</script>

{#if ctl.parsed && !ctl.parseError && !ctl.isEntry}
  <nav class="compact-outline" aria-label="File outline">
    {#each ctl.groups as [type, roots] (type)}
      <div class="compact-outline-type">{type}</div>
      {#each roots as node (keyOf(node))}
        {@render tree(node)}
      {/each}
    {/each}
  </nav>
{/if}

{#snippet tree(node: ParsedNode)}
  {@const name = entityLabel(node)}
  <button
    class="compact-outline-item"
    class:active={ctl.activeKey === keyOf(node)}
    style:--depth={node.depth}
    data-action="outline-jump"
    title={name}
    onclick={() => ctl.navigateTo(node)}>{name}</button
  >
  {#each node.children as child (keyOf(child))}
    {@render tree(child)}
  {/each}
{/snippet}

<style>
  /* ── Compact Outline - List ─────────────────────────────────────────────── */
  .compact-outline {
    display: flex;
    flex-direction: column;
    min-block-size: 0;
    overflow-y: auto;
    padding-block: 0.25rem;
    font-size: 0.6875rem;
    line-height: 1.35;
  }
  .compact-outline-type {
    padding-block: 0.5rem 0.125rem;
    padding-inline: 0.5rem;
    text-transform: uppercase;
    letter-spacing: var(--tracking-wide);
    color: var(--text-faint);
  }
  .compact-outline-item {
    /* overflow: hidden drops the flex minimum, so without this a long file
       squashes every row to a sliver instead of scrolling. */
    flex-shrink: 0;
    padding-block: 0.0625rem;
    padding-inline: calc(0.375rem + var(--depth, 0) * 0.625rem) 0.5rem;
    font: inherit;
    text-align: start;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--text-muted);
    background: none;
    border: none;
    border-inline-start: 0.125rem solid transparent;
    cursor: pointer;
  }

  /* ── Compact Outline - States ───────────────────────────────────────────── */
  .compact-outline-item:hover {
    color: var(--text-main);
    background: var(--bg-hover);
  }
  .compact-outline-item.active {
    color: var(--text-main);
    border-inline-start-color: var(--gold);
  }
</style>
