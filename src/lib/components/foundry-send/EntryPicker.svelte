<!--
  EntryPicker - Send to Foundry, step 1: every entry of the book that becomes
  something in Foundry, by kind, with a box to tick, how far its translation is
  and how it stands in the world. A kind's entries are drawn only while it's
  open: a book can hold hundreds. A search or a filter opens the kinds it finds
  something in, and their boxes then tick what is shown.
-->
<script lang="ts">
  import RecordPeek from '#lib/components/preview/RecordPeek.svelte';
  import type { InWorld } from '#lib/engine/foundry/send-log.ts';
  import { SEND_GROUPS, type SendGroup, type SendRow } from '#lib/engine/foundry/send-rows.ts';
  import { foundry } from '#lib/state/foundry.svelte.ts';
  import type { Prepared, SendPage } from '#lib/state/send-page.svelte.ts';
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
  import SearchInput from '#lib/ui/SearchInput.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { formatNumber, plural } from '#lib/util.ts';
  import WorldRow from './WorldRow.svelte';

  type Show = 'all' | 'not-sent' | 'changed';

  let {
    page,
    disabled = false,
    search = $bindable(''),
    show = $bindable('all'),
    opened = $bindable({}),
  }: {
    page: SendPage;
    disabled?: boolean;
    search?: string;
    show?: Show;
    /** The kinds opened by hand. */
    opened?: Partial<Record<SendGroup, boolean>>;
  } = $props();

  const FILTERS: { id: Show; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'not-sent', label: 'Not sent' },
    { id: 'changed', label: 'Changed since sent' },
  ];

  const PREPARED: Record<Prepared, string> = {
    look: 'Needs a look',
    changed: 'Text changed',
    new: 'Not translated',
    'text-only': 'Text only',
    ready: 'Ready',
    none: 'No translation needed',
  };
  const TODO: ReadonlySet<Prepared> = new Set(['look', 'changed']);
  /** Not in the world as a send now would put it there. */
  const AGAIN: ReadonlySet<InWorld['is']> = new Set(['changed', 'removed', 'links']);

  const words = $derived(search.trim().toLowerCase());
  const narrowed = $derived(!!words || show !== 'all');
  const fits = (r: SendRow): boolean => {
    if (words && !r.name.toLowerCase().includes(words)) return false;
    if (show === 'all') return true;
    const { is } = page.inWorld(r);
    return show === 'not-sent' ? is === 'not-sent' : AGAIN.has(is);
  };
  const groups = $derived(
    SEND_GROUPS.flatMap((g) => {
      const all = page.rows.filter((r) => r.group === g.id);
      const rows = narrowed ? all.filter(fits) : all;
      return rows.length ? [{ ...g, all, rows, picked: all.filter((r) => page.isTicked(r.id)).length, open: narrowed || !!opened[g.id] }] : [];
    }),
  );

  const picked = $derived(page.tickedRows.length);
  const world = $derived(page.worldName ? `In ${page.worldName}` : 'In Foundry');
  /** Several are open and none is chosen: the last one sent to may be among them. */
  const choosing = $derived(foundry.status.clients.length > 0);

  const YEAR = new Date().getFullYear();
  function sentOn(at: string | undefined): string {
    const d = new Date(at ?? '');
    if (Number.isNaN(d.getTime())) return 'Sent';
    const year = d.getFullYear() === YEAR ? {} : { year: 'numeric' as const };
    return `Sent ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...year })}`;
  }
  function stands(w: InWorld): string {
    if (w.is === 'sent') return sentOn(w.at);
    if (w.is === 'changed') return 'Changed since sent';
    if (w.is === 'removed') return 'Removed in Foundry';
    if (w.is === 'links') return 'Send again to link';
    return w.is === 'unknown-version' ? 'In Foundry, version unknown' : 'Not sent';
  }

  /** The state of a box over several entries. */
  const box = (rows: SendRow[]) => {
    const on = rows.filter((r) => page.isTicked(r.id)).length;
    return { checked: on > 0 && on === rows.length, indeterminate: on > 0 && on < rows.length };
  };
</script>

{#snippet entry(r: SendRow, prepared: Prepared, there: InWorld)}
  <li class="entry-picker-row">
    <label class="entry-picker-entry">
      <input
        type="checkbox"
        data-action="tick-entry"
        checked={page.isTicked(r.id)}
        {disabled}
        onchange={(e) => page.tick([r.id], e.currentTarget.checked)}
      />
      <span class="entry-picker-name">
        {#if r.entity && page.brew}
          <RecordPeek type={r.prop} entity={r.entity} doc={page.brew} label={r.name} />
        {:else}{r.name}{/if}
      </span>
      <span class={['entry-picker-state', TODO.has(prepared) && 'entry-picker-state-todo']}>{PREPARED[prepared]}</span>
      <span class={['entry-picker-state', AGAIN.has(there.is) && 'entry-picker-state-todo']}
        >{stands(there)}</span
      >
    </label>
  </li>
{/snippet}

<!-- ── Which world, and what to list ─────────────────────────────────── -->
<div class="entry-picker-world">
  <span class="entry-picker-muted">World</span>
  <div><WorldRow {page} {disabled} /></div>
</div>
<div class="entry-picker-find">
  <SearchInput bind:value={search} placeholder="Find an entry" aria-label="Find an entry" />
  <div class="entry-picker-filters" role="group" aria-label="Which entries to list">
    {#each FILTERS as f (f.id)}
      <Button size="small" variant="text" data-action="show-{f.id}" aria-pressed={show === f.id} onclick={() => (show = f.id)}
        >{f.label}</Button
      >
    {/each}
  </div>
</div>
{#if page.checkProblem}
  <StatusText as="p" variant="warning" class="entry-picker-note"
    >Couldn't read what {page.worldName} has, so this is from the last send. {page.checkProblem}</StatusText
  >
{:else if !page.worldOpen && page.worldName}
  <p class="entry-picker-note entry-picker-muted">
    {choosing
      ? `Choose a world to see what it has. Until then this is from the last send, to ${page.worldName}.`
      : `${page.worldName} isn't open, so this is from the last send.`}
  </p>
{/if}

<!-- ── The entries ───────────────────────────────────────────────────── -->
<div class="entry-picker">
  <label class="entry-picker-line entry-picker-book">
    <input
      type="checkbox"
      data-action="tick-all"
      {...box(page.rows)}
      {disabled}
      onchange={(e) => page.tickAll(e.currentTarget.checked)}
    />
    <span>The whole book</span>
    <span class="entry-picker-count">{formatNumber(picked)} of {formatNumber(page.rows.length)} picked</span>
  </label>

  {#each groups as g (g.id)}
    <section class="entry-picker-group" aria-label={g.label}>
      <div class="entry-picker-line">
        <input
          type="checkbox"
          data-action="tick-group"
          aria-label={narrowed ? `Tick the ${formatNumber(g.rows.length)} shown` : `Tick all: ${g.label}`}
          {...box(g.rows)}
          {disabled}
          onchange={(e) => page.tick(g.rows.map((r) => r.id), e.currentTarget.checked)}
        />
        <button
          type="button"
          class="entry-picker-open"
          data-action="open-group"
          aria-expanded={g.open}
          disabled={narrowed}
          onclick={() => (opened = { ...opened, [g.id]: !g.open })}
        >
          <span>{g.label}</span>
          {#if page.untested.has(g.id)}<Badge variant="warning">Untested</Badge>{/if}
          {#if narrowed}<span class="entry-picker-muted">{formatNumber(g.rows.length)} shown</span>{/if}
          <span class="entry-picker-count">{formatNumber(g.picked)} of {formatNumber(g.all.length)}</span>
          <i class="fa-sharp-duotone fa-regular {g.open ? 'fa-chevron-down' : 'fa-chevron-right'}" aria-hidden="true"></i>
        </button>
      </div>
      {#if g.open}
        <div class="entry-picker-columns" aria-hidden="true">
          <span>Prepared</span>
          <span>{world}</span>
        </div>
        <ul class="entry-picker-rows">
          {#each g.rows as r (r.id)}
            {@render entry(r, page.prepared(r), page.inWorld(r))}
          {/each}
        </ul>
      {/if}
    </section>
  {:else}
    <p class="entry-picker-note entry-picker-muted">Nothing here matches.</p>
  {/each}
</div>
{#if page.notListed.length}
  <details class="entry-picker-left-out entry-picker-muted">
    <summary
      >{`${formatNumber(page.notListed.length)} ${plural(page.notListed.length, "entry isn't listed, as it", "entries aren't listed, as they")}`} can't be
      sent</summary
    >
    {#if page.siteDataMissing}<p>Some of the official site data couldn't be read, so copies of official entries may be among them.</p>{/if}
    <ul>
      {#each page.notListed as n, i (i)}<li><b>{n.name}</b>: {n.error}</li>{/each}
    </ul>
  </details>
{/if}

<style>
  /* ── Entry Picker - Finding ───────────────────────────────────────────── */
  .entry-picker-world {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: var(--space-3);
    margin-block-end: var(--space-3);
  }

  .entry-picker-find {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-2) var(--space-3);
    margin-block-end: var(--space-3);
  }

  /* Joined, as the tabs of step 2 are; the pressed one is lit. */
  .entry-picker-filters {
    display: inline-flex;
    padding: var(--hm-space-0-5);
    border-radius: var(--radius-sm);
    background: var(--bg-field);

    & :global(.button[aria-pressed='true']) {
      background: var(--bg-elevated);
      color: var(--text-main);
    }
  }

  /* ── Entry Picker - Lines ─────────────────────────────────────────────── */
  .entry-picker {
    --entry-picker-states: 11rem 13rem;

    border-block-end: 1px solid var(--border);

    & input {
      inline-size: 1rem;
      block-size: 1rem;
      margin: 0;
      accent-color: var(--gold);
    }
  }

  .entry-picker-line {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding-block: var(--space-2);
    padding-inline: var(--space-1);
    border-block-start: 1px solid var(--border);
  }

  .entry-picker-book {
    font-weight: var(--font-weight-medium);
  }

  .entry-picker-open {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-2);
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;

    &:disabled {
      cursor: default;
    }

    &:focus-visible {
      outline: var(--hm-space-0-5) solid var(--gold);
      outline-offset: var(--hm-space-0-5);
    }
  }

  /* ── Entry Picker - Entries ───────────────────────────────────────────── */
  .entry-picker-rows {
    margin: 0;
    padding: 0;
    padding-block-end: var(--space-2);
    list-style: none;
  }

  .entry-picker-entry,
  .entry-picker-columns {
    display: grid;
    align-items: center;
    gap: var(--space-3);
    padding-inline: var(--space-8) var(--space-1);
  }

  .entry-picker-entry {
    grid-template-columns: auto minmax(0, 1fr) var(--entry-picker-states);
    padding-block: var(--space-1);

    &:hover {
      background: var(--bg-hover);
    }
  }

  .entry-picker-columns {
    grid-template-columns: var(--entry-picker-states);
    justify-content: end;
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  .entry-picker-name {
    overflow-wrap: anywhere;
  }

  .entry-picker-state {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .entry-picker-state-todo {
    color: var(--warn);
  }

  /* ── Entry Picker - Text ──────────────────────────────────────────────── */
  .entry-picker-count {
    margin-inline-start: auto;
    color: var(--text-muted);
    font-weight: var(--font-weight-normal);
    font-variant-numeric: tabular-nums;
  }

  .entry-picker-muted {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .entry-picker-note,
  :global(.entry-picker-note) {
    margin-block: 0 var(--space-3);
    font-size: var(--text-sm);
  }

  .entry-picker-left-out {
    margin-block-start: var(--space-3);

    & summary {
      cursor: pointer;
    }

    & ul {
      margin-block: var(--space-2) 0;
      padding-inline-start: var(--space-5);
    }
  }

  /* ── Entry Picker - Narrow Windows ────────────────────────────────────── */
  @media (width < 48rem) {
    .entry-picker-find {
      grid-template-columns: minmax(0, 1fr);
    }

    .entry-picker {
      --entry-picker-states: 7rem 7rem;
    }
  }
</style>
