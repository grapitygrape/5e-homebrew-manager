<!--
  RecordPeek - a record's name, set as a quiet link. Hovering it shows the
  record rendered in a card beside it, as the 5etools site does; Shift+click
  pins the card open with a Close button (a plain click or Enter pins it too,
  as there is nothing else to open). A native popover placed by script, as
  Menu's is, so it sits above everything and stays on screen. The preview is
  drawn only while the card is open: a list can hold hundreds of names.
-->
<script lang="ts">
  import type { Edition } from '#lib/engine/preview.ts';
  import Button from '#lib/ui/Button.svelte';
  import EntityPreview from './EntityPreview.svelte';

  let {
    type,
    entity,
    doc,
    label,
  }: {
    /** The brew's list the record is in ("monster", "item", …). */
    type: string;
    entity: unknown;
    /** The whole brew: its edition, and what a class or subrace takes from it. */
    doc?: Record<string, unknown>;
    /** The text shown; the record's name by default. */
    label?: string;
  } = $props();

  const id = $props.id();
  const name = $derived(
    label ??
      (typeof (entity as { name?: unknown })?.name === 'string'
        ? (entity as { name: string }).name
        : type),
  );
  const edition = $derived(
    (doc?._meta as { edition?: Edition } | undefined)?.edition,
  );
  let trigger = $state<HTMLButtonElement>();
  let card = $state<HTMLDivElement>();
  let open = $state(false);
  let pinned = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  // A short wait either way: moving across a list doesn't flash every card, and the pointer can reach the card.
  const HOVER_MS = 250;

  function show() {
    clearTimeout(timer);
    if (!card?.matches(':popover-open')) card?.showPopover();
  }

  function showSoon() {
    clearTimeout(timer);
    timer = setTimeout(show, HOVER_MS);
  }

  function hideSoon() {
    clearTimeout(timer);
    if (!pinned) timer = setTimeout(() => card?.hidePopover(), HOVER_MS);
  }

  function close() {
    pinned = false;
    card?.hidePopover();
    trigger?.focus();
  }

  function pin(e: MouseEvent) {
    e.preventDefault();
    pinned = true;
    show();
  }

  /** Under the name, start edges lined up; above it when there's no room below. Kept on screen. */
  function place() {
    if (!card || !trigger) return;
    const box = trigger.getBoundingClientRect();
    const pad = 8;
    const below = box.bottom + 4;
    const y =
      below + card.offsetHeight > innerHeight - pad
        ? box.top - 4 - card.offsetHeight
        : below;
    card.style.insetInlineStart = `${Math.max(pad, Math.min(box.left, innerWidth - card.offsetWidth - pad))}px`;
    card.style.insetBlockStart = `${Math.max(pad, y)}px`;
  }

  function ontoggle(e: ToggleEvent) {
    open = e.newState === 'open';
    if (!open) pinned = false;
    // Placed once drawn, when its size is known.
    else requestAnimationFrame(place);
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Escape' && open) {
      e.stopPropagation();
      close();
    }
  }
</script>

<button
  bind:this={trigger}
  type="button"
  class="record-peek"
  aria-expanded={open}
  aria-controls={id}
  data-action="peek-record"
  onpointerenter={showSoon}
  onpointerleave={hideSoon}
  onclick={pin}
  {onkeydown}>{name}</button
>

<div
  bind:this={card}
  {id}
  popover="manual"
  tabindex="-1"
  role="dialog"
  aria-label={name}
  class="record-peek-card"
  class:record-peek-pinned={pinned}
  onpointerenter={() => clearTimeout(timer)}
  onpointerleave={hideSoon}
  {ontoggle}
  {onkeydown}
>
  {#if pinned}
    <div class="record-peek-head">
      <span class="record-peek-hint">Pinned</span>
      <Button
        variant="outlined"
        size="small"
        data-action="close-peek"
        onclick={close}>Close</Button
      >
    </div>
  {/if}
  {#if open}<EntityPreview {type} {entity} {edition} {doc} />{/if}
</div>

<style>
  /* ── Record Peek - Name ────────────────────────────────────────────────── */
  /* A link, but not the gold of the page's own: there may be dozens in a list. */
  .record-peek {
    padding: 0;
    border: 0;
    background: none;
    color: var(--text-figure);
    font: inherit;
    text-align: start;
    text-decoration: underline dotted
      color-mix(in oklab, currentcolor 55%, transparent);
    text-underline-offset: 0.2em;
    cursor: help;
  }

  .record-peek:is(:hover, :focus-visible, [aria-expanded='true']) {
    color: var(--text-main);
    text-decoration-style: solid;
  }

  .record-peek:focus-visible {
    outline: var(--hm-space-0-5) solid var(--gold);
    outline-offset: var(--hm-space-0-5);
  }

  /* ── Record Peek - Card ────────────────────────────────────────────────── */
  /* Placed by script (see place()), so the popover's centring is undone. A set width:
     the preview is a size container, which gives a shrink-to-fit box no width at all. */
  .record-peek-card {
    position: fixed;
    inset: auto;
    overflow: auto;
    inline-size: min(36rem, calc(100vw - 1rem));
    max-block-size: min(32rem, calc(100vh - 1rem));
    margin: 0;
    padding: var(--space-2);
    border: 0;
    border-radius: var(--radius-sm);
    background: var(--bg-elevated);
    box-shadow:
      var(--panel-lip),
      inset 0 0 0 1px var(--border-strong),
      0 12px 32px -8px hsl(0 0% 0% / 0.7);
    color: var(--text-main);
  }

  .record-peek-pinned {
    box-shadow:
      var(--panel-lip),
      inset 0 0 0 1px var(--button-outlined-border),
      0 12px 32px -8px hsl(0 0% 0% / 0.7);
  }

  .record-peek-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-block-end: var(--space-1);
  }

  .record-peek-hint {
    color: var(--text-faint);
    font-size: var(--text-xs);
  }
</style>
