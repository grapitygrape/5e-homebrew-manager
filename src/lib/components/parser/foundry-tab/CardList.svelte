<!--
  CardList - the Foundry tab's cards, one under another: what can be done with
  the entry and where each stands. The next thing to do has the gold border.
  What the lines say is lib/state/foundry-tab.svelte.ts.
-->
<script module lang="ts">
  import type { FoundryCard } from '#lib/state/foundry-tab.svelte.ts';

  /** What each card is called, and its icon. */
  export const CARDS: Readonly<
    Record<FoundryCard, { name: string; icon: string }>
  > = {
    image: { name: 'Image', icon: 'fa-image' },
    prepare: { name: 'Prepare for Foundry', icon: 'fa-wand-magic-sparkles' },
    send: { name: 'Send to Foundry', icon: 'fa-paper-plane' },
    view: { name: 'View in Foundry', icon: 'fa-magnifying-glass' },
    update: { name: 'Update in Foundry', icon: 'fa-arrows-rotate' },
  };
</script>

<script lang="ts">
  import type { CardLine } from '#lib/state/foundry-tab.svelte.ts';

  let {
    cards,
    onopen,
  }: { cards: CardLine[]; onopen: (card: FoundryCard) => void } = $props();
</script>

<ul class="foundry-cards">
  {#each cards as card (card.id)}
    <li>
      <button
        type="button"
        class={['foundry-card', card.next && 'foundry-card-next']}
        data-action="foundry-card-{card.id}"
        disabled={card.off}
        aria-current={card.next ? 'step' : undefined}
        onclick={() => onopen(card.id)}
      >
        <span class="foundry-card-icon">
          <i
            class="fa-sharp-duotone fa-regular {CARDS[card.id].icon}"
            aria-hidden="true"
          ></i>
        </span>
        <span>
          <span class="foundry-card-name">{CARDS[card.id].name}</span>
          <span class={['foundry-card-line', `foundry-card-line-${card.tone}`]}>
            {card.line}
          </span>
        </span>
        {#if !card.off}<i
            class="foundry-card-arrow fa-sharp-duotone fa-regular fa-chevron-right"
            aria-hidden="true"
          ></i>{/if}
      </button>
    </li>
  {/each}
</ul>

<style>
  /* ── Foundry Cards - List ─────────────────────────────────────────────── */
  .foundry-cards {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .foundry-card {
    display: grid;
    grid-template-columns: 2.5rem minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-3);
    inline-size: 100%;
    padding: var(--space-3);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    background: var(--bg-elevated);
    color: inherit;
    font: inherit;
    line-height: var(--line-height-snug);
    text-align: start;
    cursor: pointer;
  }

  /* ── Foundry Cards - Parts ────────────────────────────────────────────── */
  .foundry-card-icon {
    display: grid;
    place-items: center;
    block-size: 2.5rem;
    border-radius: var(--radius-sm);
    background: var(--bg-field);
    color: var(--text-muted);
  }

  .foundry-card-name {
    display: block;
    font-weight: var(--font-weight-semibold);
  }

  .foundry-card-line {
    display: block;
    overflow-wrap: anywhere;
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .foundry-card-line-good {
    color: var(--ok);
  }

  .foundry-card-line-warning {
    color: var(--warn);
  }

  .foundry-card-arrow {
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  /* ── Foundry Cards - States ───────────────────────────────────────────── */
  .foundry-card-next {
    border-color: var(--gold);

    & .foundry-card-icon {
      color: var(--gold);
    }
  }

  .foundry-card:hover:not(:disabled) {
    background: color-mix(in oklab, var(--bg-elevated), var(--text-main) 6%);
  }

  .foundry-card:focus-visible {
    outline: var(--hm-space-0-5) solid var(--gold);
    outline-offset: var(--hm-space-0-5);
  }

  .foundry-card:disabled {
    cursor: default;

    /* Not the line, which says why. */
    & :is(.foundry-card-icon, .foundry-card-name) {
      opacity: 0.55;
    }
  }
</style>
