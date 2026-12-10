<!--
  Modal - a dialog over a scrim, with a title, a close button, a body and an
  optional footer for the actions.

  A native <dialog> opened with showModal(), so the browser keeps focus inside
  it and the page behind inert. Escape and a click on the scrim call
  `onclose`; the caller closes it by no longer drawing it. Focus goes back to
  what had it before. See modal-dialog.ts.

  `size`: `large` (the default) fills most of the window, `full` nearly all of
  it, `small` is a centred prompt. `flush` drops the body's padding for
  callers that lay out their own sections (a toolbar over a scrolling table).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { openModal } from './modal-dialog.ts';

  interface Props {
    title: string;
    onclose: () => void;
    children: Snippet;
    footer?: Snippet;
    /** A line under the title. */
    subtitle?: Snippet;
    size?: 'small' | 'large' | 'full';
    flush?: boolean;
  }

  let {
    title,
    onclose,
    children,
    footer,
    subtitle,
    size = 'large',
    flush = false,
  }: Props = $props();

  const titleId = $props.id();

  // Read through a closure: the caller may hand over a new function each render.
  const attach = (dialog: HTMLDialogElement) =>
    openModal(dialog, () => onclose());
</script>

<dialog
  class={['modal', `modal-${size}`]}
  aria-labelledby={titleId}
  {@attach attach}
>
  <div class="modal-frame">
    <header class="modal-head">
      <div class="modal-heading">
        <h2 id={titleId}>{title}</h2>
        {#if subtitle}<p class="modal-subtitle">{@render subtitle()}</p>{/if}
      </div>
      <button class="modal-close" onclick={onclose} aria-label="Close"
        ><i class="fa-sharp-duotone fa-regular fa-xmark" aria-hidden="true"
        ></i></button
      >
    </header>
    <div class={['modal-body', flush && 'modal-body-flush']}>
      {@render children()}
    </div>
    {#if footer}<footer class="modal-foot">{@render footer()}</footer>{/if}
  </div>
</dialog>

<style>
  /* ── Modal - Frame ────────────────────────────────────────────────────── */
  .modal {
    overflow: hidden;
    padding: 0;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    background: var(--bg-panel);
    color: var(--text-main);
    box-shadow: var(--modal-shadow);

    &::backdrop {
      background: var(--scrim-bg, hsl(0 0% 0% / 0.6));
    }
  }

  /* The frame fills the dialog, so a click on the dialog itself is the scrim. */
  .modal-frame {
    display: flex;
    flex-direction: column;
    block-size: 100%;
    max-block-size: inherit;
  }

  /* ── Modal - Sizes ────────────────────────────────────────────────────── */
  .modal:where(.modal-large, .modal-full) {
    inline-size: auto;
    max-inline-size: none;
    block-size: auto;
    max-block-size: none;
    margin: 0;
  }

  .modal-large {
    inset-block: 8vh;
    inset-inline: 10vw;
  }

  .modal-full {
    inset-block: 3vh;
    inset-inline: 4vw;
  }

  .modal-small {
    inline-size: min(38rem, calc(100vw - 2rem));
    max-block-size: 80vh;
  }

  /* ── Modal - Sections ─────────────────────────────────────────────────── */
  .modal-head {
    display: flex;
    align-items: center;
    gap: 1rem;
    padding-block: 1rem 0.75rem;
    padding-inline: 1.25rem;
    border-block-end: 1px solid var(--border);

    &:has(.modal-subtitle) {
      align-items: flex-start;
    }

    & h2 {
      margin: 0;
      font-family: var(--font-display);
      font-size: var(--text-xl);
    }
  }

  .modal-subtitle {
    margin-block: 0.25rem 0;
    margin-inline: 0;
    font-size: var(--text-xs);
    color: var(--text-muted);
  }

  .modal-close {
    margin-inline-start: auto;
    border: none;
    background: none;
    color: var(--text-muted);
    font-size: var(--text-lg);
    cursor: pointer;

    &:where(:hover, :focus-visible) {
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

  .modal-body-flush {
    gap: 0;
    padding: 0;
  }

  .modal-foot {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.5rem;
    padding-block: 0.75rem;
    padding-inline: 1.25rem;
    border-block-start: 1px solid var(--border);
  }
</style>
