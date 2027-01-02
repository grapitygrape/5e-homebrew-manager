<!--
  SiteCheckModal - a comparison's window: the picked documents, each with its
  local copy or the text pasted for it, what the agent says of the two, and
  "Update Foundry" to have the differences corrected there. What's ticked goes
  by the buttons at the foot; each document has its own beside it. Only the
  list scrolls. Opened from a tag in the tree, it shows that one document.
  Closing leaves a run going (state/site-check.svelte.ts).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import AgentPicker from '#lib/components/AgentPicker.svelte';
  import type { CatalogRow } from '#lib/engine/foundry/types.ts';
  import type { SiteCheck } from '#lib/state/site-check.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { formatNumber, plural } from '#lib/util.ts';
  import PasteText from './PasteText.svelte';
  import SiteCheckRow from './SiteCheckRow.svelte';

  let {
    check,
    placeOf,
    isPackaged,
    onopen,
  }: {
    check: SiteCheck;
    /** Where a document is, for the line beside its name. */
    placeOf: (row: CatalogRow) => string;
    /** It's in a module's or the system's own compendium, which an update of that replaces. */
    isPackaged: (row: CatalogRow) => boolean;
    onopen: (row: CatalogRow) => void;
  } = $props();

  /** Rows drawn at first, and added by Show more. */
  const PAGE = 200;
  let shown = $state(PAGE);

  // What needs a look first, then what matches, then the rest.
  const ORDER = { wrong: 0, minor: 1, right: 3 } as const;
  const rankOf = (row: CatalogRow): number => {
    const r = check.results[row.uuid];
    if (!r) return 4;
    if (r.state === 'checked') return ORDER[r.verdict];
    return r.state === 'failed' ? 2 : 5;
  };
  // Sorted when the window opens and when a run ends, so no row moves from under the pointer.
  let rows = $state.raw<CatalogRow[]>([]);
  $effect.pre(() => {
    void check.running;
    void check.looking;
    const view = check.view;
    untrack(() => {
      rows = [...view].sort((a, b) => rankOf(a) - rankOf(b));
    });
  });

  const text = $derived(check.basis === 'text');
  const total = $derived(check.view.length);
  const ticked = $derived(check.tickedCount);
  const packaged = $derived(check.toFix.filter(isPackaged).length);
  const disabled = $derived(
    check.looking || !check.pick.ready || !!check.undoing,
  );
  const title = $derived(check.pick.ready ? undefined : 'Pick an agent first');
  const count = (n: number) => (n ? ` ${formatNumber(n)}` : '');
</script>

<Modal
  title={text
    ? 'Compare with pasted text'
    : 'Compare Foundry items to local content'}
  onclose={() => (check.shown = false)}
>
  <div class="site-check">
    <AgentPicker pick={check.pick} disabled={check.running} none="None" />
    {#if check.error}
      <StatusText as="p" variant="error" role="alert">{check.error}</StatusText>
    {/if}

    {#if check.pasting}
      <PasteText {check} {placeOf} />
    {:else}
      <div class="site-check-bar">
        {#if total > 1}
          <label class="site-check-all">
            <input
              type="checkbox"
              data-action="tick-all"
              checked={ticked === total}
              indeterminate={ticked > 0 && ticked < total}
              onchange={(e) => check.tick(check.view, e.currentTarget.checked)}
            />
            {formatNumber(ticked)} of {formatNumber(total)} selected
          </label>
        {/if}
        <span class="site-check-status" role="status">
          {#if check.looking}
            Looking for local copies…
          {:else if check.stopping}
            Stopping…
          {:else if check.running}
            {check.job === 'fix'
              ? `Updating Foundry with ${check.pick.label}`
              : `Comparing with ${check.pick.label}`}: {formatNumber(
              check.progress.done,
            )} of {formatNumber(check.progress.total)} done.
          {:else if !text && total > 1}
            {formatNumber(check.found.length)}
            {plural(check.found.length, 'has', 'have')} a local copy. Each one compared
            or updated is a request to your agent.
          {/if}
        </span>
        {#if check.focus && check.rows.length > 1}
          <Button
            size="small"
            variant="text"
            data-action="show-all"
            onclick={() => (check.focus = '')}
          >
            Show all {formatNumber(check.rows.length)}
          </Button>
        {/if}
      </div>

      <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
      <div
        class="site-check-list"
        tabindex="0"
        role="group"
        aria-label="Documents"
      >
        <ul>
          {#each rows.slice(0, shown) as row (row.uuid)}
            <SiteCheckRow {check} {row} place={placeOf(row)} {onopen} />
          {/each}
        </ul>
        {#if rows.length > shown}
          <Button data-action="show-more" onclick={() => (shown += PAGE)}>
            Show {formatNumber(Math.min(PAGE, rows.length - shown))} more
          </Button>
        {/if}
      </div>
    {/if}
  </div>

  {#snippet footer()}
    {#if check.running}
      <Button
        data-action="stop-check"
        disabled={check.stopping}
        onclick={check.stop}
      >
        Stop
      </Button>
    {:else if check.pasting}
      <Button
        variant="primary"
        data-action="start-check"
        {title}
        disabled={disabled || check.rows.length === check.missing.length}
        onclick={() => {
          // All of it was compared before: go to what it came to.
          if (check.toAsk.length) void check.check();
          else check.pasting = false;
        }}
      >
        Compare{count(check.rows.length - check.missing.length)}
      </Button>
    {:else}
      {#if packaged}
        <span class="site-check-packaged">
          {formatNumber(packaged)}
          {plural(packaged, 'is', 'are')} in a module's or the system's own compendium:
          updating that package later brings its version back.
        </span>
      {/if}
      {#if text}
        <Button
          data-action="edit-text"
          onclick={() => {
            check.focus = '';
            check.pasting = true;
          }}
        >
          Change the text
        </Button>
      {/if}
      {#if check.toRerun.length}
        <Button
          data-action="rerun-selected"
          {title}
          {disabled}
          onclick={() => check.check(check.toRerun)}
        >
          Rerun check{count(check.toRerun.length)}
        </Button>
      {/if}
      {#if check.toAsk.length || !check.toRerun.length}
        <Button
          variant={check.toFix.length ? 'secondary' : 'primary'}
          data-action="start-check"
          {title}
          disabled={disabled || !check.toAsk.length}
          onclick={() => check.check()}
        >
          Compare{count(check.toAsk.length)}
        </Button>
      {/if}
      {#if check.toFix.length}
        <Button
          variant="primary"
          data-action="update-selected"
          {title}
          {disabled}
          onclick={() => check.fix()}
        >
          Update Foundry{count(check.toFix.length)}
        </Button>
      {/if}
    {/if}
  {/snippet}
</Modal>

<style>
  /* ── Site Check - Layout ────────────────────────────────────────────────── */
  .site-check {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--space-3);
    min-block-size: 0;
    font-size: var(--text-sm);

    & > :global(p) {
      margin: 0;
    }
  }

  .site-check-packaged {
    flex: 1;
    align-self: center;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  /* ── Site Check - Bar ───────────────────────────────────────────────────── */
  .site-check-bar {
    display: flex;
    align-items: center;
    gap: var(--space-4);
  }

  .site-check-all {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    cursor: pointer;

    & input {
      inline-size: 1rem;
      block-size: 1rem;
      margin: 0;
      accent-color: var(--gold);
    }
  }

  .site-check-status {
    flex: 1;
    color: var(--text-muted);
  }

  /* ── Site Check - Documents ─────────────────────────────────────────────── */
  .site-check-list {
    flex: 1;
    overflow-y: auto;
    min-block-size: 0;
    border-block-start: 1px solid var(--border);

    & > ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
  }
</style>
