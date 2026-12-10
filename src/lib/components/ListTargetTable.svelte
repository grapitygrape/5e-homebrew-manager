<!--
  ListTargetTable - pick one Foundry target (or source) from a long list.

  A world can offer hundreds of actors, folders and compendiums, which a
  select can't search or sort. Kinds are a side list, each with how many match
  the search; beside it, a search over a table of the chosen kind (or all), a
  radio per row, sorted by its headers (engine/foundry/list-send.ts). Blocked
  rows show why and can't be picked. In a flex column it grows to fill the
  space, and is never shorter than the kinds.
-->
<script lang="ts">
  import ListItem from '#lib/ui/ListItem.svelte';
  import SearchInput from '#lib/ui/SearchInput.svelte';
  import type { ListTarget, ListTargetKind } from '#lib/engine/foundry/types.ts';
  import { arrangeTargets, targetKindLabel, targetKinds, type TargetSort } from '#lib/engine/foundry/list-send.ts';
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
  /** The kind clicked in the side list; 'all' for every kind, '' before any click. */
  let chosenKind = $state<ListTargetKind | 'all' | ''>('');

  const COLUMNS: { key: TargetSort; label: string }[] = [
    { key: 'name', label: 'Name' },
    { key: 'kind', label: 'Kind' },
    { key: 'folder', label: 'Folder' },
  ];

  const kinds = $derived(targetKinds(targets ?? [], query));
  const total = $derived(kinds.reduce((n, k) => n + k.count, 0));
  // Until a kind is clicked (or when a new world lacks it), open on the
  // picked target's kind, else the first.
  const kind = $derived.by((): ListTargetKind | 'all' => {
    if (chosenKind === 'all' || kinds.some((k) => k.kind === chosenKind)) return chosenKind as ListTargetKind | 'all';
    return targets?.find((t) => t.uuid === value)?.kind ?? kinds[0]?.kind ?? 'all';
  });
  const kindLabel = $derived(kinds.find((k) => k.kind === kind)?.label ?? '');
  // The kind column only says something when every kind is shown.
  const columns = $derived(COLUMNS.filter((c) => c.key !== 'kind' || kind === 'all'));
  const sortKey = $derived(columns.some((c) => c.key === sort) ? sort : 'name');
  const rows = $derived(
    arrangeTargets(targets ?? [], { query, kind: kind === 'all' ? null : kind, sort: sortKey, desc }),
  );

  function sortBy(key: TargetSort) {
    if (sortKey === key) desc = !desc;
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
  {#if kinds.length}
    <div class="target-table-kinds" role="group" aria-label="Kind">
      <ListItem current={kind === 'all'} data-action="kind-all" onclick={() => (chosenKind = 'all')}>
        All
        {#snippet meta()}{formatNumber(total)}{/snippet}
      </ListItem>
      {#each kinds as k (k.kind)}
        <ListItem current={kind === k.kind} data-action="kind-{k.kind}" onclick={() => (chosenKind = k.kind)}>
          {k.label}
          {#snippet meta()}{formatNumber(k.count)}{/snippet}
        </ListItem>
      {/each}
    </div>
  {/if}

  <div class="target-table-main">
    <SearchInput
      bind:value={query}
      placeholder="Filter by name, folder or kind."
      aria-label="Search {label}"
      data-field="target-search"
      disabled={!targets}
    />
    <div class="target-table-scroll">
      <table aria-label={label}>
        <thead>
          <tr>
            <th class="target-table-pick" aria-label="Pick"></th>
            {#each columns as c (c.key)}
              <th aria-sort={sortKey === c.key ? (desc ? 'descending' : 'ascending') : undefined}>
                <button type="button" class="target-table-sort" data-sort={c.key} onclick={() => sortBy(c.key)}
                  >{c.label}<span class="target-table-arrow" aria-hidden="true"
                    >{sortKey === c.key ? (desc ? '▼' : '▲') : ''}</span
                  ></button
                >
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each rows as t (t.uuid)}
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
      </table>
      {#if loading}
        <p class="target-table-empty">Looking in the world…</p>
      {:else if targets && !targets.length}
        <p class="target-table-empty">Nothing in this world fits this kind of list.</p>
      {:else if targets && !rows.length && total}
        <p class="target-table-empty">Nothing in {kindLabel} matches “{query}”; other kinds do.</p>
      {:else if targets && !rows.length}
        <p class="target-table-empty">Nothing matches “{query}”.</p>
      {/if}
    </div>
  </div>
</div>

<style>
  /* ── Target table - Layout ──────────────────────────────────────────────── */
  /* Grows in a flex column; its smallest height is the kinds' own. */
  .target-table {
    display: flex;
    flex: 1;
    gap: 1.5rem;
    min-inline-size: 0;
  }

  .target-table-kinds {
    display: flex;
    flex: 0 0 12rem;
    flex-direction: column;
    gap: 0.125rem;
  }

  .target-table-main {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.5rem;
    min-inline-size: 0;

    & > :global(.search-input) {
      max-inline-size: 20rem;
    }
  }

  /* Sized by the space it's given, not its rows, so a long table scrolls
     instead of stretching the dialog. */
  .target-table-scroll {
    flex: 1;
    min-block-size: 12rem;
    overflow-y: auto;
    contain: size;
  }

  /* ── Target table - Table ───────────────────────────────────────────────── */
  table {
    inline-size: 100%;
    border-collapse: collapse;
    font-size: var(--text-sm);
  }

  :is(th, td) {
    padding-block: 0.375rem;
    padding-inline: 0.625rem;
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
    color: var(--text-faint);
    font: inherit;
    font-size: var(--text-xs);
    letter-spacing: var(--tracking-caps);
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
    padding-block: 0.75rem;
    padding-inline: 0.625rem;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
</style>
