<!--
  ListTargetTable - pick one Foundry target (or source) from a long list.

  A world can offer hundreds of actors, folders and compendiums, which a
  select can't search or sort. This is a radio per row in a scrolling table:
  search narrows it, the headers sort it, and it groups by kind, folder or
  not at all (engine/foundry/list-send.ts arrangeTargets). Blocked rows show
  why and can't be picked.
-->
<script lang="ts">
  import SearchInput from '#lib/ui/SearchInput.svelte';
  import type { ListTarget } from '#lib/engine/foundry/types.ts';
  import {
    arrangeTargets,
    targetKindLabel,
    type TargetGrouping,
    type TargetSort,
  } from '#lib/engine/foundry/list-send.ts';
  import { formatNumber } from '#lib/util.ts';

  interface Props {
    targets: ListTarget[] | null;
    value: string;
    loading?: boolean;
    /** Says what the table is for, to screen readers. */
    label: string;
    onpick?: (uuid: string) => void;
  }

  let { targets, value = $bindable(''), loading = false, label, onpick }: Props = $props();

  const id = $props.id();
  let query = $state('');
  let sort = $state<TargetSort>('name');
  let desc = $state(false);
  let groupBy = $state<TargetGrouping>('kind');

  const GROUPINGS: { key: TargetGrouping; label: string }[] = [
    { key: 'kind', label: 'Kind' },
    { key: 'folder', label: 'Folder' },
    { key: 'none', label: 'None' },
  ];
  const COLUMNS: { key: TargetSort; label: string }[] = [
    { key: 'name', label: 'Name' },
    { key: 'kind', label: 'Kind' },
    { key: 'folder', label: 'Folder' },
  ];

  const groups = $derived(arrangeTargets(targets ?? [], { query, sort, desc, groupBy }));
  const shown = $derived(groups.reduce((n, g) => n + g.targets.length, 0));
  // The column a grouping already names is left out.
  const columns = $derived(COLUMNS.filter((c) => c.key !== groupBy));

  function sortBy(key: TargetSort) {
    if (sort === key) desc = !desc;
    else {
      sort = key;
      desc = false;
    }
  }

  function pick(t: ListTarget) {
    if (t.blocked || t.uuid === value) return;
    value = t.uuid;
    onpick?.(t.uuid);
  }
</script>

<div class="target-table">
  <div class="target-table-tools">
    <SearchInput
      bind:value={query}
      placeholder="Search by name, folder or kind"
      aria-label="Search {label}"
      data-field="target-search"
      disabled={!targets}
    />
    <div class="target-table-grouping" role="group" aria-label="Group by">
      <span class="target-table-muted">Group by</span>
      {#each GROUPINGS as g (g.key)}
        <button
          type="button"
          class="target-table-toggle"
          aria-pressed={groupBy === g.key}
          data-action="group-{g.key}"
          onclick={() => (groupBy = g.key)}>{g.label}</button
        >
      {/each}
    </div>
  </div>

  <div class="target-table-scroll">
    <table aria-label={label}>
      <thead>
        <tr>
          <th class="target-table-pick" aria-label="Pick"></th>
          {#each columns as c (c.key)}
            <th aria-sort={sort === c.key ? (desc ? 'descending' : 'ascending') : undefined}>
              <button type="button" class="target-table-sort" data-sort={c.key} onclick={() => sortBy(c.key)}
                >{c.label}<span class="target-table-arrow" aria-hidden="true"
                  >{sort === c.key ? (desc ? '▼' : '▲') : ''}</span
                ></button
              >
            </th>
          {/each}
        </tr>
      </thead>
      {#each groups as g (g.label)}
        <tbody>
          {#if g.label}
            <tr class="target-table-group">
              <th colspan={columns.length + 1} scope="rowgroup"
                >{g.label} <span class="target-table-muted">{formatNumber(g.targets.length)}</span></th
              >
            </tr>
          {/if}
          {#each g.targets as t (t.uuid)}
            <tr
              class={['target-table-row', t.uuid === value && 'target-table-row-on', t.blocked && 'target-table-row-blocked']}
              data-target={t.uuid}
              title={t.reason}
              onclick={() => pick(t)}
            >
              <td class="target-table-pick">
                <input
                  type="radio"
                  name="target-{id}"
                  value={t.uuid}
                  checked={t.uuid === value}
                  disabled={t.blocked}
                  aria-label={t.name}
                  onchange={() => pick(t)}
                />
              </td>
              {#each columns as c (c.key)}
                {#if c.key === 'name'}
                  <td>
                    {t.name}
                    {#if t.locked}<span class="target-table-muted">locked</span>
                    {:else if t.blocked && t.reason}<span class="target-table-muted">{t.reason}</span>{/if}
                  </td>
                {:else if c.key === 'kind'}
                  <td class="target-table-muted">{targetKindLabel(t.kind)}</td>
                {:else}
                  <td class="target-table-muted">{t.folder || '—'}</td>
                {/if}
              {/each}
            </tr>
          {/each}
        </tbody>
      {/each}
    </table>
    {#if loading}
      <p class="target-table-empty">Looking in the world…</p>
    {:else if targets && !targets.length}
      <p class="target-table-empty">Nothing in this world fits this kind of list.</p>
    {:else if targets && !shown}
      <p class="target-table-empty">Nothing matches “{query}”.</p>
    {/if}
  </div>
</div>

<style>
  /* ── Target table - Tools ───────────────────────────────────────────────── */
  .target-table {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    min-inline-size: 0;
  }

  .target-table-tools {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;

    & > :first-child {
      flex: 1 1 14rem;
    }
  }

  .target-table-grouping {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .target-table-toggle {
    padding-block: 0.25rem;
    padding-inline: 0.625rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    font-size: var(--text-xs);
    cursor: pointer;

    &:hover {
      background: var(--bg-hover);
      color: var(--text-main);
    }

    &[aria-pressed='true'] {
      border-color: var(--gold);
      color: var(--text-main);
    }
  }

  /* ── Target table - Table ───────────────────────────────────────────────── */
  .target-table-scroll {
    max-block-size: 22rem;
    overflow-y: auto;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
  }

  table {
    inline-size: 100%;
    border-collapse: collapse;
    font-size: var(--text-sm);
  }

  :is(th, td) {
    padding-block: 0.3125rem;
    padding-inline: 0.5rem;
    border-block-end: 1px solid var(--border);
    text-align: start;
  }

  thead th {
    position: sticky;
    inset-block-start: 0;
    z-index: 1;
    background: var(--bg-panel);
  }

  .target-table-sort {
    display: inline-flex;
    gap: 0.25rem;
    padding: 0;
    border: 0;
    background: none;
    color: var(--text-muted);
    font: inherit;
    font-size: var(--text-xs);
    font-weight: var(--font-weight-semibold);
    letter-spacing: var(--tracking-wide);
    text-transform: uppercase;
    cursor: pointer;

    &:hover {
      color: var(--text-main);
    }
  }

  .target-table-arrow {
    font-size: 0.625rem;
  }

  .target-table-pick {
    inline-size: 2rem;
  }

  .target-table-group th {
    background: var(--bg-elevated);
    color: var(--text-main);
    font-size: var(--text-xs);
    font-weight: var(--font-weight-semibold);
    letter-spacing: var(--tracking-wide);
    text-transform: uppercase;
  }

  /* ── Target table - Rows ────────────────────────────────────────────────── */
  .target-table-row {
    cursor: pointer;

    &:hover {
      background: var(--bg-hover);
    }
  }

  .target-table-row-on {
    background: oklch(from var(--gold) l c h / 0.14);
  }

  .target-table-row-blocked {
    cursor: not-allowed;
    opacity: 0.55;
  }

  .target-table-muted {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .target-table-empty {
    margin: 0;
    padding: 0.75rem;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
</style>
