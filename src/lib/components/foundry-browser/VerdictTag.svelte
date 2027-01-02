<!--
  VerdictTag - a document's verdict in the tree, as a button. Hovering it (or
  reaching it with the keyboard) shows the comparison's summary, or its
  differences when it has none; clicking opens the comparison. The card is a
  native popover placed by script, as RecordPeek's is, and drawn only while
  it's open: the tree can hold hundreds of tags.
-->
<script lang="ts">
  import type { SiteCheck } from '#lib/state/site-check.svelte.ts';
  import DifferenceTable from './DifferenceTable.svelte';
  import VerdictBadge from './VerdictBadge.svelte';

  let { check, uuid, name }: { check: SiteCheck; uuid: string; name: string } =
    $props();

  const result = $derived(check.results[uuid]);
  const fix = $derived(check.fixes[uuid]);
  const id = $props.id();
  let trigger = $state<HTMLButtonElement>();
  let card = $state<HTMLDivElement>();
  let open = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  // Moving across the list doesn't flash every card, and the pointer can reach the card.
  const HOVER_MS = 250;
  function showSoon() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (card && !card.matches(':popover-open')) card.showPopover();
    }, HOVER_MS);
  }
  function hideSoon() {
    clearTimeout(timer);
    timer = setTimeout(hide, HOVER_MS);
  }
  function hide() {
    clearTimeout(timer);
    if (card?.matches(':popover-open')) card.hidePopover();
  }
  $effect(() => () => clearTimeout(timer));

  /** Under the tag, end edges lined up; above it when there's no room below. */
  function place() {
    if (!card || !trigger) return;
    const box = trigger.getBoundingClientRect();
    const pad = 8;
    const below = box.bottom + 4;
    const y =
      below + card.offsetHeight > innerHeight - pad
        ? box.top - 4 - card.offsetHeight
        : below;
    card.style.insetInlineStart = `${Math.max(pad, box.right - card.offsetWidth)}px`;
    card.style.insetBlockStart = `${Math.max(pad, y)}px`;
  }
</script>

{#if result}
  <button
    bind:this={trigger}
    type="button"
    class="verdict-tag"
    data-action="show-comparison"
    aria-label="Show the comparison of {name}"
    aria-describedby={open ? id : undefined}
    onpointerenter={showSoon}
    onpointerleave={hideSoon}
    onfocus={showSoon}
    onblur={hideSoon}
    onkeydown={(e) => e.key === 'Escape' && hide()}
    onclick={() => {
      hide();
      check.show(uuid);
    }}
  >
    <VerdictBadge {result} {fix} />
  </button>
  <div
    bind:this={card}
    {id}
    popover="manual"
    role="tooltip"
    class="verdict-tag-card"
    onpointerenter={() => clearTimeout(timer)}
    onpointerleave={hideSoon}
    ontoggle={(e) => {
      open = e.newState === 'open';
      // Placed once drawn, when its size is known.
      if (open) requestAnimationFrame(place);
    }}
  >
    {#if open}
      {#if fix?.state === 'done' && fix.changes.length}
        <p>Updated in Foundry since. Run the check again to compare it.</p>
      {/if}
      {#if result.state === 'none'}
        <p>
          {check.basis === 'text'
            ? 'The pasted text has nothing about it.'
            : 'There is no local copy to compare it with.'}
        </p>
      {:else if result.state === 'failed'}
        <p>{result.why}</p>
      {:else if result.summary}
        <p>{result.summary}</p>
      {:else if result.differences.length}
        <DifferenceTable
          differences={result.differences}
          theirs={check.basis === 'text' ? 'Pasted text' : 'Local'}
        />
      {:else}
        <p>No differences.</p>
      {/if}
    {/if}
  </div>
{/if}

<style>
  /* ── Verdict Tag - Tag ──────────────────────────────────────────────────── */
  .verdict-tag {
    flex: none;
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    font: inherit;
    cursor: pointer;

    &:is(:hover, :focus-visible) {
      filter: brightness(1.25);
    }

    &:focus-visible {
      outline: var(--hm-space-0-5) solid var(--gold);
      outline-offset: var(--hm-space-0-5);
    }
  }

  /* ── Verdict Tag - Card ─────────────────────────────────────────────────── */
  /* Placed by script (see place()), so the popover's centring is undone. */
  .verdict-tag-card {
    position: fixed;
    inset: auto;
    overflow: auto;
    inline-size: max-content;
    max-inline-size: min(30rem, calc(100vw - 1rem));
    max-block-size: min(24rem, calc(100vh - 1rem));
    margin: 0;
    padding: var(--space-3);
    border: 0;
    border-radius: var(--radius-sm);
    background: var(--bg-elevated);
    box-shadow:
      var(--panel-lip),
      inset 0 0 0 1px var(--border-strong),
      0 12px 32px -8px hsl(0 0% 0% / 0.7);
    color: var(--text-main);
    font-size: var(--text-sm);

    & p {
      margin: 0;
    }

    & p + :global(*) {
      margin-block-start: var(--space-2);
    }
  }
</style>
