<!--
  MakeChanges - the "Make changes" card on Build New Source, once the file is
  written.

  Pick records (by type, then name), say what to change in each (a box opens
  on its row, beside its notes) and, if anything, in all of them, and the
  creator's agent makes it; each record's notes go with its own change. Its answer is merged into the brew, which is kept first, and
  the run goes back to the Foundry stage so the changed records' Foundry data
  is asked again. The agent is the run's own, picked here with the page's
  picker (`picker`), as Convert is closed by now. Changes queue: the creator
  can keep adding them while one is made or the agent answers requests, and
  the page (lib/state/build-page.svelte.ts) makes them in turn. Hover a
  record's name to see what the run made of it before asking for a change.
-->
<script lang="ts">
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextareaInput from '#lib/ui/TextareaInput.svelte';
  import RecordPeek from '#lib/components/preview/RecordPeek.svelte';
  import LastChange from './LastChange.svelte';
  import { isBookProp, needsLook, type PickableRecord } from '#lib/engine/build/index.ts';
  import StepList from '#lib/ui/StepList.svelte';
  import StepStatus from '#lib/components/deploy/StepStatus.svelte';
  import { plural } from '#lib/util.ts';
  import { BUSY_TEXT, changeLabel, type BuildPage } from '#lib/state/build-page.svelte.ts';
  import type { Snippet } from 'svelte';

  let { page, picker }: { page: BuildPage; picker?: Snippet } = $props();

  let picked = $state<Record<string, boolean>>({});
  /** What to change in each picked record, by row. */
  let rowNote = $state<Record<string, string>>({});
  /** What to change in all of them. */
  let note = $state('');

  const keyOf = (r: PickableRecord): string => `${r.prop}\0${r.index}`;
  const chosen = $derived(page.pickable.flatMap((g) => g.records).filter((r) => picked[keyOf(r)]));
  const ready = $derived(chosen.length > 0 && (note.trim() !== '' || chosen.some((r) => rowNote[keyOf(r)]?.trim())));
  // Records with something to look at, by default when there are any; null until the creator says.
  let onlyLook = $state<boolean | null>(null);
  const filtering = $derived(onlyLook ?? page.needLook > 0);
  const groups = $derived(
    filtering
      ? page.pickable
          .map((g) => ({ ...g, records: g.records.filter((r) => needsLook(page.notesOf(r.prop, r.name))) }))
          .filter((g) => g.records.length)
      : page.pickable,
  );
  const chosenIssues = $derived(chosen.some((r) => needsLook(page.notesOf(r.prop, r.name))));

  /** Queued, so the boxes clear for the next one at once. */
  function add() {
    void page.queueChange(
      chosen.map((r) => ({ record: r, note: rowNote[keyOf(r)] ?? '' })),
      note,
    );
    picked = {};
    rowNote = {};
    note = '';
  }

  /** A row's box takes the typing as soon as the row is picked. */
  const focusOnOpen = (el: HTMLElement) => el.focus();
  // Something else holds the page; changes start once it's done.
  const waitingOn = $derived(page.busy && page.busy !== 'ask-change' && page.busy !== 'change' ? page.busy : '');
</script>

<section class="make-changes" id="build-make-changes" data-slot="make-changes" aria-labelledby="build-changes-title">
  <h3 id="build-changes-title">Make changes</h3>
  {#if page.pickable.length}
    <p class="make-changes-muted">
      Pick records and say what to change in each: your agent makes it, then answers the Foundry requests it brings.
      You can add more while it works. Hover a name to see the record; Shift+click keeps it open.
    </p>
  {/if}

  <!-- ── Records ─────────────────────────────────────────────────────── -->
  {#if !page.pickable.length}
    <p class="make-changes-muted">The file has no records to change yet.</p>
  {:else}
    {#if page.needLook}
      <label class="make-changes-filter">
        <input type="checkbox" data-action="only-needs-look" bind:checked={() => filtering, (v) => (onlyLook = v)} />
        Only the {page.needLook} {plural(page.needLook, 'record')} that need a look
      </label>
    {/if}
    <div class="make-changes-records">
      {#each groups as group (group.prop)}
        <fieldset class="make-changes-group">
          <legend>{group.prop} <span class="make-changes-muted">{group.records.length}</span></legend>
          {#each group.records as r (keyOf(r))}
            {@const notes = page.notesOf(r.prop, r.name)}
            <div class="make-changes-row-record" data-slot="record-row">
              <label class="make-changes-record">
                <input type="checkbox" data-action="pick-record" bind:checked={picked[keyOf(r)]} />
                {#if page.brew && !isBookProp(r.prop)}
                  <RecordPeek type={r.prop} entity={(page.brew[r.prop] as unknown[])[r.index]} doc={page.brew} label={r.name} />
                {:else}{r.name}{/if}
              </label>
              {#if notes?.length}
                <ul class="make-changes-notes">
                  {#each notes as n, i (i)}
                    <li
                      data-slot="record-note"
                      class:make-changes-note-issue={n.tone === 'issue' && !n.changed}
                      class:make-changes-note-changed={n.changed}
                    >
                      {n.changed ? 'You changed it since: ' : ''}{n.text}
                    </li>
                  {/each}
                </ul>
              {/if}
              {#if picked[keyOf(r)]}
                <TextareaInput
                  class="make-changes-row-note"
                  compact
                  rows={2}
                  aria-label="What to change in {r.name}"
                  placeholder="Add changes…"
                  data-action="record-change-note"
                  bind:value={() => rowNote[keyOf(r)] ?? '', (v) => (rowNote[keyOf(r)] = v)}
                  {@attach focusOnOpen}
                />
              {/if}
            </div>
          {/each}
        </fieldset>
      {/each}
    </div>
  {/if}

  <!-- ── The change: asked for once something is picked ───────────────── -->
  {#if chosen.length}
    <div class="make-changes-compose" data-slot="change-compose">
      <label class="make-changes-field">
        For all {chosen.length} picked {plural(chosen.length, 'record')} (optional)
        <TextareaInput
          bind:value={note}
          compact
          rows={2}
          data-action="change-note"
          placeholder="For example: put back the words the coverage check found missing"
        />
      </label>
      {#if chosenIssues}
        <p class="make-changes-muted">Each record's notes go to the agent with its change.</p>
      {/if}
      {#if page.desktop && picker}
        {@render picker()}
      {:else if page.desktop}
        <p class="make-changes-muted">Made by the agent picked under Convert.</p>
      {:else}
        <p class="make-changes-muted">Changes are made by your agent, which only the desktop app can start.</p>
      {/if}
      <div class="make-changes-row">
        <Button variant="primary" data-action="make-change" disabled={!ready || !page.canChange} onclick={add}
          >{page.changing || page.busy ? 'Add to the queue' : 'Make the change'}</Button
        >
        <Button variant="text" size="small" data-action="clear-picked" onclick={() => (picked = {})}>Clear</Button>
        {#if !page.canChange && page.desktop}<span class="make-changes-muted">Pick the agent that makes it.</span>{/if}
      </div>
    </div>
  {/if}

  <!-- ── The queue ───────────────────────────────────────────────────── -->
  {#if page.changing || page.changeQueue.length}
    {#if waitingOn}
      <p class="make-changes-muted" data-slot="changes-waiting">
        {waitingOn === 'agent'
          ? 'Your agent finishes the requests under way, then makes these.'
          : `These start once this is done: ${BUSY_TEXT[waitingOn]}`}
      </p>
    {/if}
    <StepList aria-label="Changes">
      {#if page.changing}
        <li><StepStatus state="running" label="Making it" />{changeLabel(page.changing)}</li>
      {/if}
      {#each page.changeQueue as c (c.id)}
        <li data-slot="queued-change">
          <StepStatus state="pending" label="Queued" />{changeLabel(c)}
          <Button variant="text" size="small" data-action="unqueue-change" onclick={() => page.unqueueChange(c.id)}
            >Remove</Button
          >
        </li>
      {/each}
    </StepList>
  {/if}
  {#if page.changeError}
    <StatusText as="p" variant="error">
      {#each page.changeError.split('\n') as line, i (i)}{#if i}<br />{/if}{line}{/each}
    </StatusText>
  {/if}

  <!-- ── Result ──────────────────────────────────────────────────────── -->
  {#if page.lastChange}<LastChange change={page.lastChange} />{/if}
</section>

<style>
  /* ── Make Changes - Card ───────────────────────────────────────────────── */
  /* The same card as the Done section's other slot (BuildView's .build-slot). */
  .make-changes {
    display: grid;
    align-content: start;
    gap: var(--space-2);
    padding: var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg-panel);

    & :is(h3, p) {
      margin: 0;
    }

    & h3 {
      font-size: var(--text-base);
    }
  }

  .make-changes-muted {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .make-changes-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .make-changes-field {
    display: grid;
    gap: var(--space-1);
    font-size: var(--text-sm);
  }

  /* ── Make Changes - Records ────────────────────────────────────────────── */
  .make-changes-records {
    display: grid;
    gap: var(--space-2);
    max-block-size: 16rem;
    overflow-y: auto;
  }

  .make-changes-group {
    display: grid;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    border: 0;

    & legend {
      padding: 0;
      font-size: var(--text-sm);
      font-weight: var(--font-weight-medium);
    }
  }

  .make-changes-record {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    font-size: var(--text-sm);
  }

  .make-changes-filter {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    font-size: var(--text-sm);
  }

  /* ── Make Changes - Record Row ─────────────────────────────────────────── */
  /* The name, then its notes beside it; a picked row's box goes under both, the row's full width. */
  .make-changes-row-record {
    display: grid;
    grid-template-columns: minmax(10rem, 18rem) 1fr;
    gap: var(--space-1) var(--space-3);
    align-items: start;

    & .make-changes-notes {
      grid-column: 2;
    }

    & :global(.make-changes-row-note) {
      grid-column: 1 / -1;
    }
  }

  /* ── Make Changes - Record Notes ───────────────────────────────────────── */
  .make-changes-notes {
    margin: 0;
    padding: 0;
    color: var(--text-muted);
    font-size: var(--text-xs);
    list-style: none;
  }

  .make-changes-note-issue {
    color: var(--warn);
  }

  .make-changes-note-changed {
    color: var(--text-faint);
  }

  /* ── Make Changes - Compose ────────────────────────────────────────────── */
  /* Shown once something is picked, right under the list it is about. */
  .make-changes-compose {
    display: grid;
    gap: var(--space-2);
    padding-block-start: var(--space-2);
    border-block-start: 1px solid var(--border);
  }
</style>
