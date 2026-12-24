<!--
  ReferenceShell - the Schema Reference's two panes, shared by its tabs: a
  side list of types (`nav`) and the selected type's reference (`children`).
  The type list, the reference's header and its property table are styled
  here too, so both tabs read the same; pages use the class names below.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    title,
    nav,
    children,
  }: {
    /** The side list's heading ("Schema Types"). */
    title: string;
    nav: Snippet;
    children: Snippet;
  } = $props();
</script>

<section class="reference">
  <aside class="reference-nav">
    <h2>{title}</h2>
    {@render nav()}
  </aside>
  <div class="reference-main">{@render children()}</div>
</section>

<style>
  /* ── Reference - Panes ────────────────────────────────────────────────── */
  .reference {
    display: grid;
    grid-template-columns: 240px 1fr;
    block-size: 100%;
  }

  .reference-nav {
    display: flex;
    flex-direction: column;
    inline-size: 240px;
    min-block-size: 0;
    padding-block: 1.25rem;
    padding-inline: 0.875rem;
    border-inline-end: 1px solid var(--border);
    background: var(--bg-sidebar);
    overflow-y: auto;

    & h2 {
      margin-block: 0 0.625rem;
      color: var(--text-faint);
      font-size: var(--text-xs);
      letter-spacing: var(--tracking-caps);
      text-transform: uppercase;
    }

    & :global(.filter) {
      inline-size: 100%;
      margin-block-end: 0.625rem;
    }
  }

  /* ── Reference - Type list ────────────────────────────────────────────── */
  .reference-nav :global(.type-list) {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    overflow-y: auto;
  }

  .reference-nav :global(.type-group) {
    margin-block: 0.75rem 0.25rem;
    color: var(--text-faint);
    font-size: var(--text-xs);
    font-weight: var(--font-weight-normal);

    &:first-child {
      margin-block-start: 0;
    }
  }

  /* ListItem sets the key's colour; this only sets its typeface. */
  .reference-nav :global(.type-key) {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
  }

  .reference-nav :global(.muted) {
    color: var(--text-faint);
    font-size: var(--text-sm);
  }

  .reference-main {
    min-block-size: 0;
    padding-block: 1.75rem 5rem;
    padding-inline: 2rem;
    overflow-y: auto;

    & > :global(*) {
      max-inline-size: 980px;
    }
  }

  /* ── Reference - Header ───────────────────────────────────────────────── */
  .reference-main :global(.ref-head) {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;

    & :global(h1) {
      margin-block: 0 0.25rem;
      font-size: var(--text-2xl);
    }
  }

  .reference-main :global(.meta) {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  /* ── Reference - Property table ───────────────────────────────────────── */
  .reference-main :global(.props-h) {
    margin-block: 0 0.625rem;
    font-size: var(--text-base);
  }

  .reference-main :global(.table-wrap) {
    overflow-x: auto;
  }

  .reference-main :global(table) {
    inline-size: 100%;
    border-collapse: collapse;
    font-size: var(--text-sm);
  }

  .reference-main :global(:is(th, td)) {
    padding-block: 0.375rem;
    padding-inline: 0.625rem;
    border-block-end: 1px solid var(--border);
    text-align: start;
    vertical-align: top;
  }

  .reference-main :global(th) {
    color: var(--text-muted);
    font-size: var(--text-xs);
    font-weight: var(--font-weight-semibold);
    letter-spacing: var(--tracking-wide);
    text-transform: uppercase;
  }

  .reference-main :global(.ty) {
    color: var(--gold);
    font-family: var(--font-mono);
    font-size: var(--text-sm);
    white-space: nowrap;
  }

  .reference-main :global(.desc) {
    color: var(--text-muted);
  }

  @media (max-width: 860px) {
    .reference {
      grid-template-columns: 1fr;
    }
  }
</style>
