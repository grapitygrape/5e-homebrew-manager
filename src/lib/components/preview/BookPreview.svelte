<!--
  BookPreview — a file's whole book text as the site reads it, opened from
  the Conversion summary to see where missing text belongs. Drawn the first
  time it opens and kept while closed. Where it was scrolled to is kept by
  file, so closing it, or the summary drawing again after a change, keeps
  the place. Its bottom edge drags for more height. `controls` sit in the
  bar beside its button.

  With `onmark`, selecting text shows "Fix this…" by the selection; it opens
  a note over the book, and Add hands the passage (the headings above it and
  the text) and the note to `onmark`, which says why not if it can't take it.
  The note keeps its text, whatever the selection does, until Add or Cancel.
-->
<script module lang="ts">
  /** Where each file's book was scrolled to, while the app is open. */
  const scrolled = new Map<string, number>();
</script>

<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import type { Snippet } from 'svelte';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextareaInput from '#lib/ui/TextareaInput.svelte';
  import { booksHtml } from '#lib/engine/preview.ts';
  import type { PassageAnchor } from '#lib/engine/build/index.ts';
  import RendererCard from './RendererCard.svelte';

  let {
    doc,
    file,
    controls,
    onmark,
  }: {
    doc: Record<string, unknown>;
    file: string;
    controls?: Snippet;
    /** Takes a marked passage and its note: '' when it did, else why not. */
    onmark?: (anchor: PassageAnchor, note: string) => string;
  } = $props();

  let open = $state(false);
  /** Opened once: drawn from then on, so opening again is quick. */
  let drawn = $state(false);
  const html = $derived(drawn ? booksHtml(doc) : '');

  let pane = $state<HTMLDivElement>();
  /** Where "Fix this…" sits, in the pane's scrolled coordinates; null with nothing selected. */
  let markAt = $state<{ top: number; left: number } | null>(null);
  /** The passage being noted, and where its note opened. */
  let marking = $state<{ anchor: PassageAnchor; top: number } | null>(null);
  let markNote = $state('');
  let markError = $state('');

  function toggle() {
    open = !open;
    if (open) drawn = true;
  }

  /** The selection, when it is text inside the book. */
  function selected(): Range | null {
    const sel = document.getSelection();
    if (
      !pane ||
      !sel ||
      sel.isCollapsed ||
      !sel.rangeCount ||
      !sel.toString().trim()
    )
      return null;
    const range = sel.getRangeAt(0);
    return pane.contains(range.commonAncestorContainer) ? range : null;
  }

  // While the book is open, "Fix this…" follows the selection's end.
  $effect(() => {
    if (!open || !onmark) return;
    const follow = () => {
      const range = selected();
      if (!range || !pane) return void (markAt = null);
      const rects = range.getClientRects();
      const end = rects[rects.length - 1] ?? range.getBoundingClientRect();
      const box = pane.getBoundingClientRect();
      markAt = {
        top: end.bottom - box.top + pane.scrollTop,
        // Kept inside the pane, as the button has its own width.
        left: Math.max(
          0,
          Math.min(end.right - box.left, pane.clientWidth - 112),
        ),
      };
    };
    document.addEventListener('selectionchange', follow);
    return () => document.removeEventListener('selectionchange', follow);
  });

  /**
   * Text as the book shows it, from a copy: without the page cites, which
   * aren't in the file, and with a space after each cell and block, which a
   * range's own text runs together.
   */
  function shownText(copy: DocumentFragment | Element): string {
    for (const cite of copy.querySelectorAll('.entry-cite')) cite.remove();
    for (const block of copy.querySelectorAll(
      'p, li, td, th, tr, div, h1, h2, h3, h4, h5, h6',
    ))
      block.append(' ');
    return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
  }

  /** The book's headings above where the selection starts, outermost first. */
  function headingsAbove(range: Range): string[] {
    const stack: { level: number; text: string }[] = [];
    for (const h of pane?.querySelectorAll('h1, h2, h3, h4, h5, h6') ?? []) {
      if (range.comparePoint(h, 0) >= 0) break;
      const level = Number(h.tagName[1]);
      while (stack.length && stack[stack.length - 1].level >= level)
        stack.pop();
      stack.push({ level, text: shownText(h.cloneNode(true) as Element) });
    }
    return stack.map((s) => s.text);
  }

  function startMark() {
    const range = selected();
    if (!range || !markAt) return;
    marking = {
      anchor: {
        headings: headingsAbove(range),
        quote: shownText(range.cloneContents()),
      },
      top: markAt.top,
    };
    markNote = '';
    markError = '';
    markAt = null;
  }

  function addMark() {
    if (!marking || !onmark) return;
    const why = onmark($state.snapshot(marking.anchor), markNote);
    if (why) return void (markError = why);
    marking = null;
    document.getSelection()?.removeAllRanges();
  }

  function cancelMark() {
    marking = null;
    markError = '';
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
    {@render controls?.()}
  </div>
  {#if drawn}
    <div
      bind:this={pane}
      class="book-preview-pane"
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
      {#if markAt && !marking}
        <!-- Pressed without taking the selection away. -->
        <div
          class="book-preview-mark"
          style:inset-block-start="{markAt.top}px"
          style:inset-inline-start="{markAt.left}px"
        >
          <Button
            size="small"
            variant="primary"
            data-action="mark-passage"
            onmousedown={(e) => e.preventDefault()}
            onclick={startMark}>Fix this…</Button
          >
        </div>
      {/if}
      {#if marking}
        <div
          class="book-preview-note"
          style:inset-block-start="{marking.top}px"
          role="dialog"
          aria-label="What to fix in this passage"
          tabindex="-1"
          onkeydown={(e) => e.key === 'Escape' && cancelMark()}
        >
          <p class="book-preview-note-where">
            {marking.anchor.headings.length
              ? `Under ${marking.anchor.headings.join(' › ')}`
              : 'At the start of the book'}
          </p>
          <TextareaInput
            compact
            rows={3}
            aria-label="What to fix"
            placeholder="For example: make the spells a list, one spell per item"
            data-action="passage-note"
            bind:value={markNote}
            {@attach (el: HTMLElement) => el.focus()}
          />
          {#if markError}<StatusText as="p" variant="error"
              >{markError}</StatusText
            >{/if}
          <div class="book-preview-note-actions">
            <Button
              size="small"
              variant="text"
              data-action="cancel-passage"
              onclick={cancelMark}>Cancel</Button
            >
            <Button
              size="small"
              variant="primary"
              data-action="add-passage"
              disabled={!markNote.trim()}
              onclick={addMark}>Add</Button
            >
          </div>
        </div>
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
  /* Scrolls inside itself; drag its bottom edge for more. */
  .book-preview-pane {
    position: relative;
    block-size: 40rem;
    min-block-size: 10rem;
    overflow-y: auto;
    resize: block;

    &[hidden] {
      display: none;
    }
  }

  .book-preview-empty {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  /* ── Book Preview - Marking A Passage ──────────────────────────────────── */
  /* Both sit over the book text, just under the selection, and scroll with it. */
  .book-preview-mark {
    position: absolute;
    margin-block-start: var(--space-1);
  }

  .book-preview-note {
    position: absolute;
    inset-inline: var(--space-2);
    display: grid;
    gap: var(--space-2);
    max-inline-size: 32rem;
    margin-block-start: var(--space-1);
    padding: var(--space-3);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    background: var(--bg-elevated);
    box-shadow: var(--shadow-lg);
  }

  .book-preview-note-where {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .book-preview-note-actions {
    display: flex;
    justify-content: end;
    gap: var(--space-2);
  }
</style>
