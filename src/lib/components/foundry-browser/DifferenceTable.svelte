<!--
  DifferenceTable - where a Foundry document and what it was compared with
  differ. With `draft`, each has a box (correct it or leave it) and a note for
  the agent that corrects it.
-->
<script lang="ts">
  import type { SiteDifference } from '#lib/engine/foundry/site-check.ts';
  import Button from '#lib/ui/Button.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';

  interface Draft {
    wants(what: string): boolean;
    want(what: string, on: boolean): void;
    noteOf(what: string): string | undefined;
    setNote(what: string, text: string | undefined): void;
  }

  let {
    differences,
    theirs,
    draft,
  }: {
    differences: SiteDifference[];
    /** What the other side is called: "Local", "Pasted text". */
    theirs: string;
    draft?: Draft;
  } = $props();

  const focus = (field: HTMLElement) => field.focus();
</script>

<table class="difference-table">
  <thead>
    <tr>
      {#if draft}<td class="difference-table-box"></td>{/if}
      <th scope="col" class="difference-table-what">What</th>
      <th scope="col">Foundry</th>
      <th scope="col">{theirs}</th>
      {#if draft}<th scope="col">Note</th>{/if}
    </tr>
  </thead>
  <tbody>
    {#each differences as d (d.what)}
      {@const note = draft?.noteOf(d.what)}
      <tr
        class={draft && !draft.wants(d.what)
          ? 'difference-table-off'
          : undefined}
      >
        {#if draft}
          <td class="difference-table-box">
            <input
              type="checkbox"
              data-action="tick-difference"
              aria-label="Correct {d.what}"
              checked={draft.wants(d.what)}
              onchange={(e) => draft.want(d.what, e.currentTarget.checked)}
            />
          </td>
        {/if}
        <th scope="row">{d.what}</th>
        <td>{d.foundry || 'Nothing'}</td>
        <td>{d.local || 'Nothing'}</td>
        {#if draft}
          <td>
            {#if note === undefined}
              <Button
                class="difference-table-add"
                size="small"
                variant="text"
                data-action="add-note"
                aria-label="Add a note about {d.what}"
                disabled={!draft.wants(d.what)}
                onclick={() => draft.setNote(d.what, '')}
              >
                Add note
              </Button>
            {:else}
              <TextInput
                class="difference-table-note"
                data-action="difference-note"
                aria-label="Note about {d.what}"
                {@attach note ? undefined : focus}
                value={note}
                oninput={(e) => draft.setNote(d.what, e.currentTarget.value)}
                onblur={(e) => {
                  if (!e.currentTarget.value.trim())
                    draft.setNote(d.what, undefined);
                }}
              />
            {/if}
          </td>
        {/if}
      </tr>
    {/each}
  </tbody>
</table>

<style>
  /* ── Difference Table - Cells ───────────────────────────────────────────── */
  .difference-table {
    inline-size: 100%;
    border-collapse: collapse;
    font-size: var(--text-xs);
    line-height: 1.35;
    table-layout: fixed;

    & :is(th, td) {
      padding-block: 0.125rem;
      padding-inline: 0 var(--space-3);
      font-weight: var(--font-weight-normal);
      overflow-wrap: anywhere;
      text-align: start;
      vertical-align: baseline;
    }

    & th {
      color: var(--text-muted);
    }

    & input[type='checkbox'] {
      inline-size: 0.875rem;
      block-size: 0.875rem;
      margin: 0;
      vertical-align: -0.125rem;
      accent-color: var(--gold);
    }
  }

  .difference-table-box {
    inline-size: 1.5rem;
  }

  .difference-table-what {
    inline-size: 18%;
  }

  /* No taller than a line of the table. */
  .difference-table
    :global(:is(.difference-table-note, .difference-table-add)) {
    min-block-size: 0;
    block-size: auto;
    padding-block: 0;
    font-size: var(--text-xs);
    line-height: inherit;
  }

  .difference-table :global(.difference-table-note) {
    inline-size: 100%;
    padding-inline: var(--space-1);
  }

  .difference-table :global(.difference-table-add) {
    padding-inline: 0;
  }

  /* ── Difference Table - States ──────────────────────────────────────────── */
  .difference-table-off :is(th, td):not(.difference-table-box) {
    opacity: 0.5;
  }
</style>
