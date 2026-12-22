<!--
  IssueItem — one clickable error or warning in the Parser's outline (the
  Validate tab, and the issues expanded under an outline row). `html` is the
  engine's message markup; `link` marks a content-link issue with an icon.
  `inset` is for issues inside an expanded row, which supplies its own indent.
  `onfix` adds a button that opens Fix issues for this one alone.
-->
<script lang="ts">
  let {
    severity,
    html,
    link = false,
    inset = false,
    title,
    onactivate,
    onfix,
  }: {
    severity: 'err' | 'warn';
    html: string;
    link?: boolean;
    inset?: boolean;
    title?: string;
    onactivate: () => void;
    onfix?: () => void;
  } = $props();
</script>

{#snippet item()}
<div
  class="issue {severity}"
  class:fixable={onfix}
  class:link
  class:inset
  {title}
  role="button"
  tabindex="0"
  onclick={onactivate}
  onkeydown={(e) => e.key === 'Enter' && onactivate()}
>
  {#if link}<i class="fa-sharp-duotone fa-regular fa-link" aria-hidden="true"
    ></i>{/if}
  {@html html}
</div>
{/snippet}

{#if onfix}
  <div class="issue-line">
    {@render item()}
    <button
      class="issue-fix"
      class:inset
      data-action="fix-issue"
      title="Fix only this"
      aria-label="Fix only this"
      onclick={onfix}
    >
      <i
        class="fa-sharp-duotone fa-regular fa-wand-magic-sparkles"
        aria-hidden="true"
      ></i>
    </button>
  </div>
{:else}
  {@render item()}
{/if}

<style>
  .issue {
    font-size: var(--text-xs);
    padding: 0.25rem 0.5rem;
    border-radius: 0.25rem;
    background: var(--bg-sidebar);
    cursor: pointer;
    margin: 0 0.75rem 0.125rem 1.625rem;
  }
  .issue.inset {
    margin: 0;
  }
  .issue.err {
    color: var(--danger);
  }
  .issue.warn {
    color: var(--warn);
  }
  .issue.link {
    opacity: 0.95;
  }

  /* ── Issue Item - Fix Button ──────────────────────────────────────────── */
  .issue-line {
    position: relative;
  }
  .issue.fixable {
    padding-inline-end: 1.75rem;
  }
  /* Over the row's own end, past the margin a row has outside an expanded one. */
  .issue-fix {
    position: absolute;
    inset-block-start: 0;
    inset-inline-end: 0.75rem;
    padding-block: 0.25rem;
    padding-inline: 0.5rem;
    font-size: var(--text-xs);
    color: var(--text-muted);
    background: none;
    border: none;
    cursor: pointer;
    opacity: 0;
  }
  .issue-fix.inset {
    inset-inline-end: 0;
  }
  .issue-line:is(:hover, :focus-within) .issue-fix {
    opacity: 1;
  }
  .issue-fix:is(:hover, :focus-visible) {
    color: var(--gold);
  }

  @media (hover: none) {
    .issue-fix {
      opacity: 1;
    }
  }
</style>
