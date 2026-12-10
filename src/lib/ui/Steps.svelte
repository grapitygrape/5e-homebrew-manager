<!--
  Steps — numbered steps joined by a line, for a walkthrough (Setup, the
  Builder's Homebrew wizard). Done steps are ticked. Each step is a button
  that jumps there; `canGoTo` decides which ones are open. A parent sets
  `--steps-space-after` for the gap below. Inline margins are left to the
  parent, so Setup's centred column can centre it.
-->
<script lang="ts">
  interface Props {
    steps: string[];
    current: number;
    canGoTo?: (i: number) => boolean;
    onselect: (i: number) => void;
  }

  let {
    steps,
    current,
    canGoTo = (i) => i !== current,
    onselect,
  }: Props = $props();
</script>

<ol class="steps">
  {#each steps as label, i (label)}
    <li
      class="steps-item"
      class:steps-item-current={i === current}
      class:steps-item-done={i < current}
      aria-current={i === current ? 'step' : undefined}
    >
      <button
        type="button"
        class="steps-button"
        disabled={!canGoTo(i)}
        onclick={() => onselect(i)}
      >
        <span class="steps-number"
          >{#if i < current}<i
              class="fa-sharp-duotone fa-regular fa-check"
              aria-label="Done"
            ></i>{:else}{i + 1}{/if}</span
        >
        {label}
      </button>
    </li>
  {/each}
</ol>

<style>
  /* ── Steps - Base ─────────────────────────────────────────────────────── */
  .steps {
    display: flex;
    margin-block: 0 var(--steps-space-after, 0);
    padding: 0;
    list-style: none;
    color: var(--text-faint);
    font-size: var(--text-sm);
  }

  .steps-item {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-2);
    white-space: nowrap;

    &:last-child {
      flex: 0;
    }

    &:not(:last-child)::after {
      content: '';
      flex: 1;
      block-size: 1px;
      margin-inline: var(--space-2);
      background: var(--border-strong);
    }
  }

  /* Disabled for the current step and blocked ones. */
  .steps-button {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;

    &:disabled {
      cursor: default;
    }

    &:not(:disabled):is(:hover, :focus-visible) {
      color: var(--text-main);
    }
  }

  .steps-number {
    display: grid;
    place-items: center;
    inline-size: 1.5rem;
    block-size: 1.5rem;
    border-radius: 50%;
    background: var(--bg-field);
    box-shadow: inset 0 0 0 1px var(--border-strong);
    font-size: var(--text-xs);
    font-weight: var(--font-weight-semibold);
  }

  /* ── Steps - States ───────────────────────────────────────────────────── */
  .steps-item-done {
    color: var(--text-muted);

    & .steps-number {
      background: color-mix(in oklab, var(--ok) 16%, transparent);
      box-shadow: none;
      color: var(--ok);
    }

    &::after {
      background: color-mix(in oklab, var(--ok) 35%, transparent);
    }
  }

  .steps-item-current {
    color: var(--text-main);
    font-weight: var(--font-weight-medium);

    & .steps-number {
      background: var(--gold);
      box-shadow: none;
      color: var(--button-primary-text);
    }
  }
</style>
