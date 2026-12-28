<!--
  DifferenceTable - one difference between Foundry and the file, to pick a side
  of: a row for each with a radio and what it has there. Of a long text only the
  part that differs is shown, until "Show all".
  Used by UpdateCard. Picks nothing itself: `onpick` says which was pressed.
-->
<script lang="ts">
  import { differingPart } from '#lib/engine/foundry/differing-part.ts';
  import type { Difference, Pick } from '#lib/engine/foundry/doc-merge.ts';
  import Button from '#lib/ui/Button.svelte';

  let {
    difference: d,
    pick,
    disabled = false,
    onpick,
  }: {
    difference: Difference;
    /** The side that's picked, if any. */
    pick: Pick | undefined;
    disabled?: boolean;
    onpick: (side: Pick) => void;
  } = $props();

  const uid = $props.id();
  const SIDES = [
    { side: 'foundry', label: 'Foundry' },
    { side: 'file', label: 'This file' },
  ] as const;

  let showAll = $state(false);
  const part = $derived(
    d.prose && d.foundry && d.file ? differingPart(d.foundry, d.file) : null,
  );
  const shown = $derived(
    part && !showAll ? { foundry: part.a, file: part.b } : d,
  );
</script>

<div class="difference">
  <table>
    <caption id="{uid}-caption">
      <span class="difference-caption">
        <strong>{d.heading}</strong>
        <span class="difference-what">{d.what}</span>
      </span>
    </caption>
    <tbody>
      {#each SIDES as { side, label } (side)}
        <tr>
          <td class="difference-radio">
            <input
              type="radio"
              id="{uid}-{side}"
              name="{uid}-{d.id}"
              value={side}
              checked={pick === side}
              {disabled}
              aria-labelledby="{uid}-caption {uid}-{side}-label"
              aria-describedby="{uid}-{side}-value"
              data-action="pick-{side}"
              onchange={() => onpick(side)}
            />
          </td>
          <th scope="row" id="{uid}-{side}-label">
            <label for="{uid}-{side}">{label}</label>
          </th>
          <td id="{uid}-{side}-value">
            <label
              for="{uid}-{side}"
              class={[shown[side] === null && 'difference-not-there']}
            >
              {shown[side] ?? 'Not there'}
            </label>
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
  {#if part}
    <Button
      variant="text"
      size="small"
      data-action="show-all"
      aria-expanded={showAll}
      aria-describedby="{uid}-caption"
      onclick={() => (showAll = !showAll)}
    >
      {showAll ? 'Show less' : 'Show all'}
    </Button>
  {/if}
</div>

<style>
  /* ── Difference - Base ────────────────────────────────────────────────── */
  .difference {
    overflow: hidden;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);

    & table {
      inline-size: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }

    & tr {
      border-block-start: 1px solid var(--border);
    }

    & :is(td, th) {
      padding-block: var(--hm-space-1-5);
      padding-inline: var(--space-2);
      font-weight: normal;
      text-align: start;
      vertical-align: baseline;
    }

    & th {
      inline-size: 5rem;
      color: var(--text-muted);
    }

    & label {
      display: block;
      cursor: pointer;
    }

    & td label {
      overflow-wrap: anywhere;
      white-space: pre-line;
    }

    & input {
      margin: 0;
      accent-color: var(--gold);
      /* Focused, it isn't left under the card's own Update. */
      scroll-margin-block: var(--space-5) 4rem;
    }
  }

  /* ── Difference - Parts ───────────────────────────────────────────────── */
  /* In its own box, as a caption can't be a flex row itself. */
  .difference-caption {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0 var(--space-2);
    padding-block: var(--hm-space-1-5);
    padding-inline: var(--hm-space-2-5);
    background: var(--bg-elevated);
    text-align: start;
    overflow-wrap: anywhere;
  }

  .difference-what,
  .difference-not-there {
    color: var(--text-muted);
  }

  .difference td.difference-radio {
    inline-size: 2.25rem;
    padding-inline: var(--hm-space-2-5) 0;
  }

  /* ── Difference - States ──────────────────────────────────────────────── */
  .difference tr:has(:checked) {
    background: color-mix(in oklab, var(--gold) 8%, transparent);
  }

  .difference tr:not(:has(:checked)) {
    color: var(--text-muted);
  }
</style>
