<!--
  ConversionSummary - the "Conversion summary" card on Build New Source, once
  the file is written: what the run made, by type, with every note under
  the type it is about, and the change box.

  Above the types, the whole book to read (BookPreview) and which records
  show. General comes first, for notes about no one type; then the book, with
  how much of the text made it and the words that didn't; then each type the
  file has. A record's notes sit beside its name; a type's notes that name no
  one record (a section that never made it in) sit above its records. By
  default only what has notes shows.

  Pick records, say what to change in each (a box opens on its row) and, if
  anything, in all of them, and the creator's agent makes it; each record's
  notes go with its own change. A passage selected in the book and marked
  ("Fix this…") becomes a row under the book, a change of its own for just
  its section. The box for all sits at the top, always: with nothing picked
  it is a pass over the whole file. An answer is merged into the brew, which
  is kept first, and the run goes back to the Foundry stage so the changed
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
  import { isBookProp, needsLook, type PassageAnchor, type PickableRecord, type SummaryGroup } from '#lib/engine/build/index.ts';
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

  /** Passages marked in the book, each with what to change in it. */
  let passages = $state<{ id: number; anchor: PassageAnchor; heading: string; note: string; picked: boolean }[]>([]);
  let passageId = 0;

  const keyOf = (r: PickableRecord): string => `${r.prop}\0${r.index}`;
  const chosen = $derived(page.pickable.flatMap((g) => g.records).filter((r) => picked[keyOf(r)]));
  const chosenPassages = $derived(passages.filter((p) => p.picked));
  const pickedCount = $derived(chosen.length + chosenPassages.length);
  // With nothing picked, the box alone is a pass over the whole file.
  const ready = $derived(
    note.trim() !== '' || chosen.some((r) => rowNote[keyOf(r)]?.trim()) || chosenPassages.some((p) => p.note.trim()),
  );
  const chosenIssues = $derived(chosen.some((r) => needsLook(page.notesOf(r.prop, r.name))));

  const hasNotes = (r: PickableRecord): boolean => !!page.notesOf(r.prop, r.name)?.length;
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
      chosenPassages.map(({ anchor, heading, note }) => ({ anchor: $state.snapshot(anchor), heading, note })),
    );
    picked = {};
    rowNote = {};
    note = '';
    passages = passages.filter((p) => !p.picked);
  }

  function clearPicked() {
    picked = {};
    for (const p of passages) p.picked = false;
  }

  /** A passage marked in the book: a row under the book, if the file has one section holding it. */
  function mark(anchor: PassageAnchor, text: string): string {
    const at = page.passageAt(anchor);
    if (!at) return "Couldn't find this in the file: select text inside one section.";
    passages.push({ id: ++passageId, anchor, heading: at.headings.join(' › '), note: text.trim(), picked: true });
    return '';
  }

  const quoteLine = (q: string): string => `“${q.length > 60 ? `${q.slice(0, 59)}…` : q}”`;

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
{/snippet}

<!-- Every record or only those with notes, and how many need a look. -->
{#snippet filter()}
  <div class="conversion-summary-view" role="group" aria-label="Records shown">
    <Button
      size="small"
      variant="text"
      data-action="show-all-records"
      aria-pressed={everything}
      onclick={() => (showAll = true)}>Show all records</Button
    >
    <Button
      size="small"
      variant="text"
      data-action="show-only-issues"
      aria-pressed={!everything}
      onclick={() => (showAll = false)}>Show only issues</Button
    >
  </div>
  {#if page.needLook}
    <StatusText as="span" variant="warning" data-slot="records-need-look">
      {page.needLook} {plural(page.needLook, 'record')} {page.needLook === 1 ? 'needs' : 'need'} a look.
    </StatusText>
  {:else if !anyNotes}
    <span class="conversion-summary-muted">Nothing stood out.</span>
  {/if}
{/snippet}

<section class="conversion-summary" id="build-conversion-summary" data-slot="conversion-summary" aria-labelledby="build-summary-title">
  <h3 id="build-summary-title">Conversion summary</h3>
  {#if page.pickable.length}
    <p class="conversion-summary-muted">
      Each note is under the type it's about. Pick records, or select text in the book and choose Fix this…, and say
      what to change: your agent makes it, then answers the Foundry requests it brings. You can add more while it
      works. Hover a name to see the record; Shift+click keeps it open.
    </p>
    {@render changeBox()}
  {/if}

  <!-- ── Groups ──────────────────────────────────────────────────────── -->
  {#if !page.pickable.length && !page.summary.length}
    <p class="conversion-summary-muted">The file has no records to change yet.</p>
  {:else}
    <!-- The book opens under its button, above the types. -->
    {#if page.brew}
      <BookPreview doc={page.brew} file={page.file} controls={filter} onmark={mark} />
    {:else}
      <div class="conversion-summary-filter">{@render filter()}</div>
    {/if}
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
          {#if group.key === 'book' && passages.length}
            <!-- Passages marked in the book: each its own change, for its section alone. -->
            <div class="conversion-summary-rows">
              {#each passages as p (p.id)}
                <div class="conversion-summary-row-record" data-slot="passage-row">
                  <label class="conversion-summary-record">
                    <input type="checkbox" data-action="pick-passage" bind:checked={p.picked} />
                    {p.heading}
                  </label>
                  <div class="conversion-summary-passage">
                    <span class="conversion-summary-notes">{quoteLine(p.anchor.quote)}</span>
                    <Button
                      variant="text"
                      size="small"
                      data-action="remove-passage"
                      onclick={() => (passages = passages.filter((x) => x.id !== p.id))}>Remove</Button
                    >
                  </div>
                  {#if p.picked}
                    <TextareaInput
                      class="conversion-summary-row-note"
                      compact
                      rows={2}
                      aria-label="What to change in {p.heading}"
                      placeholder="Add changes…"
                      data-action="passage-change-note"
                      bind:value={p.note}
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
</section>

<!-- The change box, always there: for what's picked, or with nothing picked for the whole file; then its queue. -->
{#snippet changeBox()}
  <div class="conversion-summary-change">
  <div class="conversion-summary-compose" data-slot="change-compose">
    <label class="conversion-summary-field">
      {pickedCount ? `For all ${pickedCount} picked (optional)` : 'For the whole file'}
      <TextareaInput
        bind:value={note}
        compact
        rows={2}
        data-action="change-note"
        placeholder={pickedCount
          ? 'For example: put back the words the coverage check found missing'
          : 'For example: fix the known problems in every record'}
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
      {#if pickedCount}
        <Button variant="text" size="small" data-action="clear-picked" onclick={clearPicked}>Clear</Button>
      {/if}
      {#if !page.canChange && page.desktop}<span class="conversion-summary-muted">Pick the agent that makes it.</span>{/if}
    </div>
  </div>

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
  {#if page.lastChange}<LastChange change={page.lastChange} />{/if}
  </div>
{/snippet}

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
    gap: var(--space-2);
    font-size: var(--text-sm);
  }

  /* ── Conversion Summary - View Toggle ──────────────────────────────────── */
  /* Two buttons joined in one frame; the pressed one is lit. */
  .conversion-summary-view {
    display: inline-flex;
    padding: var(--hm-space-0-5);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);

    & :global(.button[aria-pressed='true']) {
      background: var(--bg-elevated);
      color: var(--text-main);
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

  /* A marked passage's text and its Remove, in the notes column. */
  .conversion-summary-passage {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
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
  /* Always at the top: the box, then the queue and the last result, set off from the list below. */
  .conversion-summary-change {
    display: grid;
    gap: var(--space-2);
    padding-block-end: var(--space-3);
    border-block-end: 1px solid var(--border);
  }

  .conversion-summary-compose {
    display: grid;
    gap: var(--space-2);
  }
</style>
