<!--
  The open list's entries, with the columns its kind edits (see list-rows.ts).
  A table's text rows are edited in place. A table row takes a weight or a
  range in one field, and beside it shows the rolls that land on it
  (engine/table-range.ts).
-->
<script lang="ts">
  import Button from '#lib/ui/Button.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { formatValue, itemTypeLabel } from '#lib/engine/index.ts';
  import type { ShopRow, UnresolvedReason } from '#lib/engine/index.ts';
  import type { ListKind } from '#lib/engine/shop-list.ts';
  import { SCHOOLS } from '#lib/engine/render/tables.ts';
  import { assignRanges } from '#lib/engine/table-range.ts';
  import { isBad, shareOf, type EditRow } from './list-rows.ts';

  let {
    kind,
    rows = $bindable(),
    onremove,
  }: { kind: ListKind; rows: EditRow[]; onremove: (id: number) => void } = $props();

  const REASONS: Record<UnresolvedReason, { text: string; title: string }> = {
    site: {
      text: 'From the site',
      title: "The manager's data doesn't have this (a magic variant the site builds, for one). It shows what the site showed when it was added.",
    },
    blocklisted: { text: 'Blocklisted', title: 'Choose Content hides this now, so it stays out of the total.' },
    stale: { text: 'Not found', title: 'Nothing with this name and source is loaded.' },
  };

  const WHAT: Record<ShopRow['kind'], string> = { item: 'Item', spell: 'Spell', creature: 'Creature' };

  const NAME_HEADS: Record<ListKind, string> = {
    items: 'Item',
    spells: 'Spell',
    creatures: 'Creature',
    table: 'Entry',
  };

  const levelText = (level: number | null): string =>
    level === null
      ? ''
      : level === 0
        ? 'Cantrip'
        : `${level}${['th', 'st', 'nd', 'rd'][level] ?? 'th'} level`;

  const gpText = (cp: number | null): string => (cp === null ? '' : String(cp / 100));

  const hasCount = $derived(kind === 'items' || kind === 'creatures');
  // A row that doesn't parse yet counts as weight 1, so the rows after it still show.
  const rolls = $derived(kind === 'table' ? assignRanges(rows.map((r) => shareOf(r) ?? {})) : []);
  const rollText = (i: number) => {
    const [lo, hi] = rolls[i] ?? [0, 0];
    return lo === hi ? `Rolls ${lo}` : `Rolls ${lo}–${hi}`;
  };
</script>

<div class="lists-table-wrap">
  <table class="lists-table">
    <thead>
      <tr>
        <th data-column="name">{NAME_HEADS[kind]}</th>
        <th data-column="source">Source</th>
        {#if kind === 'items'}
          <th data-column="type">Type</th>
        {:else if kind === 'spells'}
          <th data-column="level">Level</th>
          <th data-column="school">School</th>
        {:else if kind === 'creatures'}
          <th data-column="cr">CR</th>
          <th data-column="creature-type">Type</th>
        {:else}
          <th data-column="what">Kind</th>
        {/if}
        {#if hasCount}<th class="lists-num" data-column="count">{kind === 'items' ? 'Qty' : 'Count'}</th>{/if}
        {#if kind === 'items'}
          <th class="lists-num" data-column="cost">Cost (gp)</th>
          <th class="lists-num" data-column="weight">Weight</th>
        {/if}
        {#if kind === 'table'}
          <th class="lists-num" data-column="weight">Weight or range</th>
          <th class="lists-num" data-column="rolls">Rolls</th>
        {/if}
        <th aria-label="Actions"></th>
      </tr>
    </thead>
    <tbody>
      {#each rows as r, i (r.id)}
        <tr class={{ 'lists-row-problem': isBad(r, kind) }}>
          {#if r.type === 'text'}
            <td colspan="3">
              <TextInput
                class="lists-text"
                bind:value={r.text}
                placeholder="What this roll gives"
                aria-label="Text of this row"
                data-field="text"
              />
            </td>
          {:else}
            {@const reason = r.row.unresolvedReason}
            <td>
              <span class="lists-item">
                {r.row.name}
                {#if reason}
                  <StatusText variant={reason === 'site' ? 'default' : 'warning'} title={REASONS[reason].title}
                    >{REASONS[reason].text}</StatusText
                  >
                {/if}
              </span>
            </td>
            <td>{r.row.source}</td>
            {#if kind === 'items'}
              <td>
                {#if r.row.kind === 'spell'}
                  <span class="lists-spell">
                    <SelectInput bind:value={r.as} aria-label="Sell {r.row.name} as">
                      <option value="scroll">Scroll</option>
                      <option value="spell">Spell</option>
                    </SelectInput>
                    <span class="lists-muted">{levelText(r.row.level)}</span>
                  </span>
                {:else}
                  {r.row.found ? itemTypeLabel(r.row.type) : '—'}
                {/if}
              </td>
            {:else if kind === 'spells'}
              <td>{levelText(r.row.level)}</td>
              <td>{r.row.school ? (SCHOOLS[r.row.school] ?? r.row.school) : '—'}</td>
            {:else if kind === 'creatures'}
              <td>{r.row.cr ?? '—'}</td>
              <td class="lists-creature-type">{r.row.creatureType ?? '—'}</td>
            {:else}
              <td>{WHAT[r.row.kind]}</td>
            {/if}
            {#if hasCount}
              <td class="lists-num">
                <TextInput bind:value={r.count} inputmode="numeric" aria-label="How many of {r.row.name}" />
              </td>
            {/if}
            {#if kind === 'items'}
              <td class="lists-num">
                <TextInput
                  bind:value={r.cost}
                  inputmode="decimal"
                  placeholder={gpText(r.row.baseValueCp) || '—'}
                  title={r.row.baseValueCp === null
                    ? 'What this shop charges, in gp'
                    : `What this shop charges, in gp. Blank charges the item's own ${formatValue(r.row.baseValueCp)}.`}
                  aria-label="Cost in gp of {r.row.name}"
                />
              </td>
              <td class="lists-num">{r.row.weight != null ? `${r.row.weight} lb.` : '—'}</td>
            {/if}
          {/if}
          {#if kind === 'table'}
            <td class="lists-num">
              <TextInput
                bind:value={r.weight}
                placeholder="1"
                data-field="share"
                title="A weight (how many shares of the roll, after the row before) or a range like 5–6"
                aria-label="Weight or range of this row"
              />
            </td>
            <td class="lists-num"><span class="lists-muted">{rollText(i)}</span></td>
          {/if}
          <td class="lists-row-actions">
            <Button
              variant="text"
              size="small"
              title="Remove from this list"
              aria-label="Remove {r.type === 'text' ? 'this row' : r.row.name}"
              data-action="remove-row"
              onclick={() => onremove(r.id)}
              ><i class="fa-sharp-duotone fa-regular fa-xmark" aria-hidden="true"></i></Button
            >
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  /* ── Lists - Table ────────────────────────────────────────────────────── */
  .lists-table-wrap {
    overflow-x: auto;
  }

  .lists-table {
    inline-size: 100%;
    border-collapse: collapse;
    font-size: var(--text-sm);

    & :is(th, td) {
      padding-block: 0.25rem;
      padding-inline: 0.375rem;
      border-block-end: 1px solid var(--border);
      text-align: start;
      vertical-align: middle;
    }

    & th {
      position: sticky;
      inset-block-start: 0;
      z-index: 1;
      background: var(--bg-panel);
      color: var(--text-muted);
      font-size: var(--text-xs);
      font-weight: var(--font-weight-semibold);
      letter-spacing: var(--tracking-wide);
      text-transform: uppercase;
    }
  }

  .lists-num {
    inline-size: 6rem;
  }

  .lists-item,
  .lists-spell {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.5rem;
  }

  .lists-spell {
    align-items: center;
    flex-wrap: nowrap;
  }

  .lists-muted {
    color: var(--text-muted);
    white-space: nowrap;
  }

  .lists-row-actions {
    inline-size: 2.5rem;
    text-align: end;
  }

  /* ── Lists - Kinds ────────────────────────────────────────────────────── */
  .lists-creature-type {
    text-transform: capitalize;
  }

  .lists-table :global(.lists-text) {
    inline-size: 100%;
  }

  /* ── Lists - States ───────────────────────────────────────────────────── */
  .lists-row-problem td {
    background: hsl(38 80% 56% / 0.05);
  }
</style>
