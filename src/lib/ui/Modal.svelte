<!--
  Modal — a large dialog over a scrim, with a title, a close button, a body
  and an optional footer for the actions. Escape and the scrim close it.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    title: string;
    onclose: () => void;
    children: Snippet;
    footer?: Snippet;
  }

  let { title, onclose, children, footer }: Props = $props();

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') onclose();
  }
</script>

<svelte:window {onkeydown} />

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="modal-scrim" onclick={onclose}></div>

<div class="modal" role="dialog" aria-modal="true" aria-label={title}>
  <header class="modal-head">
    <h2>{title}</h2>
    <button class="modal-close" onclick={onclose} aria-label="Close"
      ><i class="fa-sharp-duotone fa-regular fa-xmark" aria-hidden="true"
      ></i></button
    >
  </header>
  <div class="modal-body">{@render children()}</div>
  {#if footer}<footer class="modal-foot">{@render footer()}</footer>{/if}
</div>

<style>
  /* ── Modal - Frame ────────────────────────────────────────────────────── */
  .modal-scrim {
    position: fixed;
    inset: 0;
    z-index: 40;
    background: hsl(0 0% 0% / 0.6);
  }

  .modal {
    position: fixed;
    inset: 8vh 10vw;
    z-index: 41;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    background: var(--bg-panel);
    box-shadow: 0 18px 60px hsl(0 0% 0% / 0.55);
  }

  /* ── Modal - Sections ─────────────────────────────────────────────────── */
  .modal-head {
    display: flex;
    align-items: center;
    padding-block: 1rem 0.75rem;
    padding-inline: 1.25rem;
    border-block-end: 1px solid var(--border);

    & h2 {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--text-xl);
    }
  }

  .modal-close {
    margin-inline-start: auto;
    border: none;
    background: none;
    color: var(--text-muted);
    font-size: var(--text-lg);
    cursor: pointer;

    &:hover {
      color: var(--text-main);
    }
  }

  .modal-body {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.75rem;
    min-block-size: 0;
    padding-block: 1rem;
    padding-inline: 1.25rem;
  }

  .modal-foot {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    padding-block: 0.75rem;
    padding-inline: 1.25rem;
    border-block-start: 1px solid var(--border);
  }
</style>
