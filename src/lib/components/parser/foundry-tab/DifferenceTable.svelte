<!--
  DifferenceTable - one difference between Foundry and the file, to pick a side
  of: a row for each with a radio and what it has there. Of a long text only the
  part that differs is shown, until "Show all". A part someone added in Foundry
  has one row and nothing to pick. With `saving` it has a checkbox under it that
  keeps Foundry's version, in the file or in the app, and what goes with that or
  why it's off.
  An edit that's saved there already has what goes to Foundry and what the file
  itself has (`words`), with Remove. What can't be told now has no row. One that
  isn't used (`aside`) says why.
  Used by UpdateCard. Changes nothing itself: `onpick`, `onsave` and `onremove`
  say what was pressed.
-->
<script lang="ts">
  import { differingPart } from '#lib/engine/foundry/differing-part.ts';
  import type {
    Added,
    Difference,
    Pick,
  } from '#lib/engine/foundry/doc-merge.ts';
  import type { SavedEdit } from '#lib/engine/foundry/saved-edits.ts';
  import type { Saving } from '#lib/state/entry-update.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { plural } from '#lib/util.ts';

  let {
    difference: d,
    pick,
    disabled = false,
    onpick = () => {},
    saving,
    held = false,
    onsave = () => {},
    words = {},
    aside = '',
    onremove = () => {},
  }: {
    difference: Difference | Added | SavedEdit;
    /** The side that's picked, if any. */
    pick?: Pick;
    disabled?: boolean;
    onpick?: (side: Pick) => void;
    /** What the checkbox says; none: it isn't there. */
    saving?: Saving;
    /** That, or Remove, can't be pressed now. */
    held?: boolean;
    onsave?: (on: boolean) => void;
    /** What a saved edit and the file have now; null: nothing. */
    words?: { saved?: string | null; file?: string | null };
    /** Why a saved edit isn't used; '' when it is. */
    aside?: string;
    onremove?: () => void;
  } = $props();

  const uid = $props.id();
  const SIDES = [
    { side: 'foundry', label: 'Foundry' },
    { side: 'file', label: 'This file' },
  ] as const;

  let showAll = $state(false);
  /** With a side to pick. */
  const sides = $derived('pick' in d ? d : null);
  const isSaved = $derived('changes' in d);
  /** With nothing to pick. */
  const rows = $derived.by((): { label: string; value: string | null }[] => {
    if ('pick' in d) return [];
    if (!('changes' in d)) return [{ label: 'Foundry', value: d.foundry }];
    const { saved, file } = words;
    return [
      ...(saved === undefined ? [] : [{ label: 'Saved', value: saved }]),
      ...(file === undefined ? [] : [{ label: 'This file', value: file }]),
    ];
  });
  const part = $derived(
    sides?.prose && sides.foundry && sides.file
      ? differingPart(sides.foundry, sides.file)
      : null,
  );
  const shown = $derived<Record<Pick, string | null>>(
    part && !showAll
      ? { foundry: part.a, file: part.b }
      : { foundry: sides?.foundry ?? null, file: sides?.file ?? null },
  );
  const note = $derived(
    !saving
      ? ''
      : saving.no ||
          [
            saving.inFile &&
              saving.takes.length &&
              `Changes with it: ${saving.takes.join('; ')}.`,
            !saving.inFile &&
              saving.takes.length &&
              `Saved with it, as it uses ${plural(saving.takes.length, 'this', 'these')}: ${saving.takes.join('; ')}.`,
            !saving.inFile &&
              saving.usedBy.length &&
              `Without it, ${plural(saving.usedBy.length, "this isn't", "these aren't")} saved either: ${saving.usedBy.join('; ')}.`,
          ]
            .filter(Boolean)
            .join(' '),
  );
</script>

<div class="difference">
  <table>
    <caption id="{uid}-caption">
      <span class="difference-caption">
        <strong>{d.heading}</strong>
        <span class="difference-what">{'what' in d ? d.what : 'Added'}</span>
      </span>
    </caption>
    <tbody>
      {#each rows as { label, value } (label)}
        <tr class="difference-only">
          <th scope="row">{label}</th>
          <td class={[value === null && 'difference-not-there']}>
            {value ?? 'Not there'}
          </td>
        </tr>
      {/each}
      {#each sides ? SIDES : [] as { side, label } (side)}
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
  {#if saving}
    <div class="difference-save">
      <label id="{uid}-save">
        <input
          type="checkbox"
          checked={saving.on}
          disabled={held || !!saving.no}
          aria-labelledby="{uid}-save {uid}-caption"
          aria-describedby={note ? `${uid}-note` : undefined}
          data-action="save-edit"
          onchange={(e) => onsave(e.currentTarget.checked)}
        />
        {saving.label}
      </label>
      {#if note}<p id="{uid}-note">{note}</p>{/if}
    </div>
  {/if}
  {#if aside}
    <div class="difference-save">
      <StatusText as="p" variant="warning">{aside}</StatusText>
    </div>
  {/if}
  {#if isSaved}
    <Button
      variant="text"
      size="small"
      data-action="remove-edit"
      aria-describedby="{uid}-caption"
      disabled={held}
      onclick={onremove}
    >
      Remove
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

    & td label,
    & .difference-only td {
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

  /* No radio before it. */
  .difference-only th {
    padding-inline-start: var(--hm-space-2-5);
  }

  /* ── Difference - Save ────────────────────────────────────────────────── */
  .difference-save {
    padding-block: var(--hm-space-1-5);
    padding-inline: var(--hm-space-2-5);
    border-block-start: 1px solid var(--border);

    & label {
      display: flex;
      align-items: baseline;
      gap: var(--space-2);
    }

    & p {
      color: var(--text-muted);
      font-size: var(--text-xs);
    }
  }

  .difference-save:has(:disabled) label {
    color: var(--text-muted);
    cursor: default;
  }

  /* ── Difference - States ──────────────────────────────────────────────── */
  .difference tr:has(:checked) {
    background: color-mix(in oklab, var(--gold) 8%, transparent);
  }

  .difference tr:not(:has(:checked), .difference-only) {
    color: var(--text-muted);
  }
</style>
