<!--
  ConversionSummary - the "Conversion summary" card on Build New Source, once
  the file is written: what the run made, by type, with every note under
  the type it is about, and the change box.

  General comes first, for notes about no one type; then the book, with how
  much of the text made it, the words that didn't and the whole book to read
  (BookPreview); then each type the file has. A record's notes sit beside
  its name; a type's notes that name no one record (a section that never
  made it in) sit above its records. By default only what has notes shows.

  Pick records, say what to change in each (a box opens on its row) and, if
  anything, in all of them, and the creator's agent makes it; each record's
  notes go with its own change. Its answer is merged into the brew, which is
  kept first, and the run goes back to the Foundry stage so the changed
  records' Foundry data is asked again. The agent is the run's own, picked
  here with the page's picker (`picker`), as Convert is closed by now.
  Changes queue: the creator can keep adding them while one is made or the
  agent answers requests, and the page (lib/state/build-page.svelte.ts)
  makes them in turn. Hover a record's name to see what the run made of it.
-->
<script lang="ts">
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextareaInput from '#lib/ui/TextareaInput.svelte';
  import RecordPeek from '#lib/components/preview/RecordPeek.svelte';
  import BookPreview from '#lib/components/preview/BookPreview.svelte';
  import LastChange from './LastChange.svelte';
  import { isBookProp, needsLook, type PickableRecord, type SummaryGroup } from '#lib/engine/build/index.ts';
  import { passageLine, type Coverage } from '#lib/engine/convert/index.ts';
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
  const chosenIssues = $derived(chosen.some((r) => needsLook(page.notesOf(r.prop, r.name))));

  const hasNotes = (r: PickableRecord): boolean => !!page.notesOf(r.prop, r.name)?.length;
  const total = $derived(page.pickable.reduce((n, g) => n + g.records.length, 0));
  /** A caveat alone ("no PDF was given") doesn't hide the records; a problem or a record's note does. */
  const anyNotes = $derived(page.summary.some((g) => g.notes.some((n) => n.tone === 'issue') || g.records.some(hasNotes)));
  // Only what has notes, by default when anything has; null until the creator says.
  let showAll = $state<boolean | null>(null);
  const everything = $derived(showAll ?? !anyNotes);
  /** Each group's rows as shown: the book's always, as its text is what a missing passage goes back into. */
  const rowsOf = (g: SummaryGroup): PickableRecord[] => (everything || g.key === 'book' ? g.records : g.records.filter(hasNotes));
  const groups = $derived(
    page.summary.filter((g) => everything || g.key === 'book' || g.notes.length || g.records.some(hasNotes)),
  );
  /** A book's text has no name of its own: it is the book's text. */
  const rowLabel = (r: PickableRecord): string => (r.prop === 'bookData' || r.prop === 'adventureData' ? 'The text' : r.name);
  const percent = (c: Coverage) => `${c.percent.toFixed(1)}%`;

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

<!-- How much of the text made it, what didn't, and the book to look through. -->
{#snippet bookPart()}
  {@const c = page.coverage}
  {#if page.lossWaiting}
    <div class="conversion-summary-loss">
      <StatusText as="p" variant="warning">
        The run waits for you: the file lost more of the text than it should. Check what's missing below; if the file
        can do without it, accept the loss. You can send to Foundry either way.
      </StatusText>
      <div class="conversion-summary-row">
        <Button data-action="accept-loss" disabled={!!page.busy} onclick={page.acceptLoss}>Accept the loss</Button>
      </div>
    </div>
  {/if}
  {#if c}
    <p class="conversion-summary-muted" data-slot="coverage">
      {percent(c.markdown)} of your text's words are in the file{#if c.pdf}, and {percent(c.pdf)} of the PDF's{/if}.
      {#if page.build?.lossAcceptedAt}You accepted the loss.{/if}
    </p>
    {#if c.markdown.passages.length}
      <p class="conversion-summary-muted">Missing from the file, longest first:</p>
      <ul class="conversion-summary-notes" data-slot="coverage-missing">
        {#each c.markdown.passages as p, i (i)}<li class="conversion-summary-note-issue">{passageLine(p)}</li>{/each}
      </ul>
    {/if}
    {#if c.pdf?.passages.length}
      <p class="conversion-summary-muted">In the PDF but not in the file (your text may have lost these too), longest first:</p>
      <ul class="conversion-summary-notes">
        {#each c.pdf.passages as p, i (i)}<li>{passageLine(p)}</li>{/each}
      </ul>
    {/if}
  {/if}
  {#if page.brew}<BookPreview doc={page.brew} file={page.file} />{/if}
{/snippet}

<section class="conversion-summary" id="build-conversion-summary" data-slot="conversion-summary" aria-labelledby="build-summary-title">
  <h3 id="build-summary-title">Conversion summary</h3>
  {#if page.pickable.length}
    <p class="conversion-summary-muted">
      Each note is under the type it's about. Pick records and say what to change in each: your agent makes it, then
      answers the Foundry requests it brings. You can add more while it works. Hover a name to see the record;
      Shift+click keeps it open.
    </p>
  {/if}

  <!-- ── Groups ──────────────────────────────────────────────────────── -->
  {#if !page.pickable.length && !page.summary.length}
    <p class="conversion-summary-muted">The file has no records to change yet.</p>
  {:else}
    <div class="conversion-summary-filter">
      {#if page.needLook}
        <StatusText as="span" variant="warning" data-slot="records-need-look">
          {page.needLook} {plural(page.needLook, 'record')} {page.needLook === 1 ? 'needs' : 'need'} a look.
        </StatusText>
      {:else if !anyNotes}
        <span class="conversion-summary-muted">Nothing stood out.</span>
      {/if}
      <label>
        <input type="checkbox" data-action="show-all-records" bind:checked={() => everything, (v) => (showAll = v)} />
        Show all {total} {plural(total, 'record')}, not only those with notes
      </label>
    </div>
    <div class="conversion-summary-groups">
      {#each groups as group (group.key)}
        {@const rows = rowsOf(group)}
        <fieldset class="conversion-summary-group" data-slot="summary-group" data-group={group.key}>
          <legend>
            {group.label}
            {#if group.records.length}<span class="conversion-summary-muted">{group.records.length}</span>{/if}
          </legend>
          {#if group.key === 'book'}{@render bookPart()}{/if}
          {#if group.notes.length}
            <ul class="conversion-summary-notes" data-slot="group-notes">
              {#each group.notes as n, i (i)}
                <li data-slot="group-note" class:conversion-summary-note-issue={n.tone === 'issue'}>{n.text}</li>
              {/each}
            </ul>
          {/if}
          {#if rows.length}
            <div class="conversion-summary-rows">
              {#each rows as r (keyOf(r))}
                {@const notes = page.notesOf(r.prop, r.name)}
                <div class="conversion-summary-row-record" data-slot="record-row">
                  <label class="conversion-summary-record">
                    <input type="checkbox" data-action="pick-record" bind:checked={picked[keyOf(r)]} />
                    {#if page.brew && !isBookProp(r.prop)}
                      <RecordPeek type={r.prop} entity={(page.brew[r.prop] as unknown[])[r.index]} doc={page.brew} label={r.name} />
                    {:else}{rowLabel(r)}{/if}
                  </label>
                  {#if notes?.length}
                    <ul class="conversion-summary-notes">
                      {#each notes as n, i (i)}
                        <li
                          data-slot="record-note"
                          class:conversion-summary-note-issue={n.tone === 'issue' && !n.changed}
                          class:conversion-summary-note-changed={n.changed}
                        >
                          {n.changed ? 'You changed it since: ' : ''}{n.text}
                        </li>
                      {/each}
                    </ul>
                  {/if}
                  {#if picked[keyOf(r)]}
                    <TextareaInput
                      class="conversion-summary-row-note"
                      compact
                      rows={2}
                      aria-label="What to change in {rowLabel(r)}"
                      placeholder="Add changes…"
                      data-action="record-change-note"
                      bind:value={() => rowNote[keyOf(r)] ?? '', (v) => (rowNote[keyOf(r)] = v)}
                      {@attach focusOnOpen}
                    />
                  {/if}
                </div>
              {/each}
            </div>
          {/if}
        </fieldset>
      {/each}
    </div>
  {/if}

  <!-- ── The change: asked for once something is picked ───────────────── -->
  {#if chosen.length}
    <div class="conversion-summary-compose" data-slot="change-compose">
      <label class="conversion-summary-field">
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
        <p class="conversion-summary-muted">Each record's notes go to the agent with its change.</p>
      {/if}
      {#if page.desktop && picker}
        {@render picker()}
      {:else if page.desktop}
        <p class="conversion-summary-muted">Made by the agent picked under Convert.</p>
      {:else}
        <p class="conversion-summary-muted">Changes are made by your agent, which only the desktop app can start.</p>
      {/if}
      <div class="conversion-summary-row">
        <Button variant="primary" data-action="make-change" disabled={!ready || !page.canChange} onclick={add}
          >{page.changing || page.busy ? 'Add to the queue' : 'Make the change'}</Button
        >
        <Button variant="text" size="small" data-action="clear-picked" onclick={() => (picked = {})}>Clear</Button>
        {#if !page.canChange && page.desktop}<span class="conversion-summary-muted">Pick the agent that makes it.</span>{/if}
      </div>
    </div>
  {/if}

  <!-- ── The queue ───────────────────────────────────────────────────── -->
  {#if page.changing || page.changeQueue.length}
    {#if waitingOn}
      <p class="conversion-summary-muted" data-slot="changes-waiting">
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
  /* ── Conversion Summary - Card ─────────────────────────────────────────── */
  /* The same card as the Done section's other slot (BuildView's .build-slot). */
  .conversion-summary {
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

  .conversion-summary-muted {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .conversion-summary-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .conversion-summary-field {
    display: grid;
    gap: var(--space-1);
    font-size: var(--text-sm);
  }

  .conversion-summary-filter {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-3);
    font-size: var(--text-sm);

    & label {
      display: flex;
      align-items: center;
      gap: var(--space-1);
    }
  }

  /* ── Conversion Summary - Groups ───────────────────────────────────────── */
  .conversion-summary-groups {
    display: grid;
    gap: var(--space-3);
  }

  .conversion-summary-group {
    display: grid;
    gap: var(--space-2);
    margin: 0;
    padding: 0;
    border: 0;

    & legend {
      padding: 0;
      font-size: var(--text-sm);
      font-weight: var(--font-weight-medium);
    }
  }

  .conversion-summary-loss {
    display: grid;
    gap: var(--space-2);
  }

  /* A long type scrolls inside its group, so the next type's heading stays near. */
  .conversion-summary-rows {
    display: grid;
    gap: var(--space-1);
    max-block-size: 20rem;
    overflow-y: auto;
  }

  .conversion-summary-record {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    font-size: var(--text-sm);
  }

  /* ── Conversion Summary - Record Row ───────────────────────────────────── */
  /* The name, then its notes beside it; a picked row's box goes under both, the row's full width. */
  .conversion-summary-row-record {
    display: grid;
    grid-template-columns: minmax(10rem, 18rem) 1fr;
    gap: var(--space-1) var(--space-3);
    align-items: start;

    & .conversion-summary-notes {
      grid-column: 2;
    }

    & :global(.conversion-summary-row-note) {
      grid-column: 1 / -1;
    }
  }

  /* ── Conversion Summary - Notes ────────────────────────────────────────── */
  .conversion-summary-notes {
    margin: 0;
    padding: 0;
    color: var(--text-muted);
    font-size: var(--text-xs);
    list-style: none;
  }

  .conversion-summary-note-issue {
    color: var(--warn);
  }

  .conversion-summary-note-changed {
    color: var(--text-faint);
  }

  /* ── Conversion Summary - Compose ──────────────────────────────────────── */
  /* Shown once something is picked, right under the list it is about. */
  .conversion-summary-compose {
    display: grid;
    gap: var(--space-2);
    padding-block-start: var(--space-2);
    border-block-start: 1px solid var(--border);
  }
</style>
