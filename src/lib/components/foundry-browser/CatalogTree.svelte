<!--
  CatalogTree - Browse Foundry's list: the sidebar's folders, the compendiums
  in them, their own folders and the documents, each with a box to tick. A box
  over several ticks what is shown under it. Only what's open is drawn
  (engine/foundry/catalog-tree.ts). Looks like Hide Content's source tree.
-->
<script lang="ts">
  import { DOC_LABELS, describe } from '#lib/engine/foundry/catalog.ts';
  import {
    PAGE_SIZE,
    type TreeNode,
  } from '#lib/engine/foundry/catalog-tree.ts';
  import type { CatalogRow } from '#lib/engine/foundry/types.ts';
  import type { FoundryBrowser } from '#lib/state/foundry-browser.svelte.ts';
  import { latestCheck, type SiteCheck } from '#lib/state/site-check.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { formatNumber } from '#lib/util.ts';
  import VerdictTag from './VerdictTag.svelte';

  let {
    browser,
    checks,
  }: {
    browser: FoundryBrowser;
    /** The comparisons whose verdicts show beside the documents. */
    checks: SiteCheck[];
  } = $props();

  const ICONS: Record<string, string> = {
    Item: 'fa-sack',
    Actor: 'fa-dragon',
    JournalEntry: 'fa-book-open',
    RollTable: 'fa-dice-d20',
  };

  const box = (node: TreeNode) => {
    const on = browser.pickedIn.get(node.key) ?? 0;
    return {
      checked: on > 0 && on === node.all.length,
      indeterminate: on > 0 && on < node.all.length,
    };
  };
</script>

{#snippet branch(node: TreeNode, open: boolean)}
  <input
    type="checkbox"
    data-action="tick-node"
    aria-label="Select everything in {node.label}"
    {...box(node)}
    disabled={!node.all.length}
    onchange={(e) => browser.tick(node.all, e.currentTarget.checked)}
  />
  <button
    type="button"
    class="catalog-tree-open"
    data-action="open-node"
    aria-expanded={open}
    onclick={() => browser.toggle(node.key, !open)}
  >
    <span class={['catalog-tree-chevron', open && 'catalog-tree-chevron-open']}>
      ›
    </span>
    <i
      class="catalog-tree-icon fa-sharp-duotone fa-regular {node.kind ===
      'folder'
        ? 'fa-folder'
        : 'fa-book'}"
      aria-hidden="true"
    ></i>
    <span class="catalog-tree-label">{node.label}</span>
    {#if node.note}<span class="catalog-tree-note">{node.note}</span>{/if}
    <span class="catalog-tree-count">{formatNumber(node.count)}</span>
  </button>
{/snippet}

{#snippet leaf(row: CatalogRow)}
  {@const check = latestCheck(row.uuid, checks)}
  <label class="catalog-tree-document">
    <input
      type="checkbox"
      data-action="tick-row"
      checked={browser.picked.has(row.uuid)}
      onchange={(e) => browser.tick([row], e.currentTarget.checked)}
    />
    <i
      class="catalog-tree-icon fa-sharp-duotone fa-regular {ICONS[row.doc] ??
        'fa-file'}"
      aria-hidden="true"
      title={DOC_LABELS[row.doc] ?? row.doc}
    ></i>
    <span class="catalog-tree-label">{row.name}</span>
    <span class="catalog-tree-note">
      {describe(row)}{row.rules ? ` · ${row.rules}` : ''}
    </span>
  </label>
  {#if check}<VerdictTag {check} uuid={row.uuid} name={row.name} />{/if}
  <Button
    size="small"
    variant="outlined"
    data-action="open-in-foundry"
    aria-label="Open {row.name} in Foundry"
    disabled={browser.opening === row.uuid}
    onclick={() => browser.open(row)}
  >
    Open in Foundry
  </Button>
{/snippet}

<ul class="catalog-tree">
  {#each browser.lines as line (line.key)}
    <li class="catalog-tree-line" style:--depth={line.depth}>
      {#if line.kind === 'node'}
        {@render branch(line.node, line.open)}
      {:else if line.kind === 'row'}
        {@render leaf(line.row)}
      {:else}
        <Button
          size="small"
          variant="text"
          data-action="show-more"
          onclick={() => browser.showMore(line.node)}
        >
          Show {formatNumber(Math.min(PAGE_SIZE, line.left))} more of {formatNumber(
            line.left,
          )}
        </Button>
      {/if}
    </li>
    {#if line.kind === 'node' && line.node.kind === 'pack' && line.open && browser.loading && !line.node.all.length}
      <li
        class="catalog-tree-line catalog-tree-note"
        style:--depth={line.depth + 1}
      >
        Reading…
      </li>
    {/if}
  {/each}
</ul>

<style>
  /* ── Catalog Tree - Lines ───────────────────────────────────────────────── */
  .catalog-tree {
    margin: 0;
    padding: var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg-panel);
    font-size: var(--text-sm);
    list-style: none;

    & input {
      flex: none;
      inline-size: 1rem;
      block-size: 1rem;
      margin: 0;
      accent-color: var(--gold);
    }
  }

  .catalog-tree-line {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-block-size: 2rem;
    padding-inline: calc(var(--space-2) + var(--depth) * var(--space-6))
      var(--space-2);
    border-radius: var(--radius-sm);

    &:hover {
      background: var(--bg-hover);
    }
  }

  /* ── Catalog Tree - Folders ─────────────────────────────────────────────── */
  .catalog-tree-open {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-2);
    min-inline-size: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;

    &:focus-visible {
      outline: var(--hm-space-0-5) solid var(--gold);
      outline-offset: var(--hm-space-0-5);
    }
  }

  .catalog-tree-chevron {
    color: var(--gold);
    transition: rotate 0.12s;
  }

  .catalog-tree-chevron-open {
    rotate: 90deg;
  }

  .catalog-tree-count {
    margin-inline-start: auto;
    color: var(--text-muted);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }

  /* ── Catalog Tree - Documents ───────────────────────────────────────────── */
  .catalog-tree-document {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-2);
    min-inline-size: 0;
    cursor: pointer;
  }

  /* ── Catalog Tree - Text ────────────────────────────────────────────────── */
  .catalog-tree-icon {
    flex: none;
    inline-size: 1.25rem;
    color: var(--text-muted);
    text-align: center;
  }

  .catalog-tree-label,
  .catalog-tree-note {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* The note is cut short first, the name only when it alone is too long. */
  .catalog-tree-label {
    flex: none;
    max-inline-size: calc(100% - 4.5rem);
  }

  .catalog-tree-note {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }
</style>
