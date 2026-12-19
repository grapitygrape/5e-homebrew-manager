<!--
  BookPreview — a file's whole book text as the site reads it, opened from
  the Conversion summary to see where missing text belongs. Drawn the first
  time it opens and kept while closed. Where it was scrolled to is kept by
  file, so closing it, or the summary drawing again after a change, keeps
  the place. Taller gives it most of the window; its bottom edge drags too.
-->
<script module lang="ts">
  /** Where each file's book was scrolled to, while the app is open. */
  const scrolled = new Map<string, number>();
</script>

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import Button from '#lib/ui/Button.svelte';
  import { booksHtml } from '#lib/engine/preview.ts';
  import RendererCard from './RendererCard.svelte';

  let { doc, file }: { doc: Record<string, unknown>; file: string } = $props();

  let open = $state(false);
  let tall = $state(false);
  /** Opened once: drawn from then on, so opening again is quick. */
  let drawn = $state(false);
  const html = $derived(drawn ? booksHtml(doc) : '');

  let pane = $state<HTMLDivElement>();

  /** A dragged height would hold the pane where it was. */
  function taller() {
    tall = !tall;
    pane?.style.removeProperty('block-size');
  }

  function toggle() {
    open = !open;
    if (open) drawn = true;
  }

  // Each time it opens, back to where it was (once it's shown, so it can scroll).
  const keepPlace: Attachment<HTMLElement> = (el) => {
    if (!open) return;
    const at = scrolled.get(file) ?? 0;
    requestAnimationFrame(() => (el.scrollTop = at));
  };
</script>

<div class="book-preview">
  <div class="book-preview-bar">
    <Button
      size="small"
      variant="outlined"
      data-action="show-book"
      aria-expanded={open}
      onclick={toggle}>{open ? 'Hide the book' : 'Show the book'}</Button
    >
    {#if open}
      <Button
        size="small"
        variant="text"
        data-action="book-taller"
        aria-pressed={tall}
        onclick={taller}>{tall ? 'Shorter' : 'Taller'}</Button
      >
    {/if}
  </div>
  {#if drawn}
    <div
      bind:this={pane}
      class="book-preview-pane"
      class:book-preview-pane-tall={tall}
      hidden={!open}
      data-slot="book-preview"
      onscroll={(e) => open && scrolled.set(file, e.currentTarget.scrollTop)}
      {@attach keepPlace}
    >
      {#if html}
        <RendererCard html={`<div class="entries-card">${html}</div>`} />
      {:else}
        <p class="book-preview-empty">The file has no book text.</p>
      {/if}
    </div>
  {/if}
</div>

<style>
  /* ── Book Preview - Layout ─────────────────────────────────────────────── */
  .book-preview {
    display: grid;
    gap: var(--space-2);
  }

  .book-preview-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  /* ── Book Preview - Pane ───────────────────────────────────────────────── */
  /* Scrolls inside itself; drag its bottom edge, or Taller, for more. */
  .book-preview-pane {
    --book-preview-size: 24rem;

    block-size: var(--book-preview-size);
    min-block-size: 10rem;
    overflow-y: auto;
    resize: block;

    &[hidden] {
      display: none;
    }
  }

  .book-preview-pane-tall {
    --book-preview-size: 80dvb;
  }

  .book-preview-empty {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
</style>
