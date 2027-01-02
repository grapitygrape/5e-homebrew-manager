<!--
  ConversionSummary - the "Conversion summary" card on Build New Source, once
  the file is written: what the run made, by type, with every note under
  the type it is about, and the change box. Every row is built the same: what
  it is about (with a box to tick when it is a record), what to check, and
  the answer to it at the end.

  Above the types, the whole book to read (BookPreview) and which records
  show. General comes first, for notes about no one type; then the book, with
  how much of the text made it and the words that didn't; then each type the
  file has. A record's notes sit beside its name; a type's notes that name no
  one record (a section that never made it in) sit above its records. By
  default only what has notes shows.

  A note can be right as it is (a minion has no challenge rating): "It's fine"
  settles it. A settled note shows only with all records, where it can be
  taken back.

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
  makes them in turn. What was asked stays with its answer, and can go back in
  the box: for the same records, or for the whole file. Hover a record's name to see what the run made of it.
-->
<script lang="ts">
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextareaInput from '#lib/ui/TextareaInput.svelte';
  import RecordPeek from '#lib/components/preview/RecordPeek.svelte';
  import BookPreview from '#lib/components/preview/BookPreview.svelte';
  import LastChange from './LastChange.svelte';
  import { isBookProp, looseKey, needsLook, noteKey, recordLabel, sentence, type PassageAnchor, type PickableRecord, type SummaryGroup } from '#lib/engine/build/index.ts';
  import { passageMissing, passageWhere, type Coverage } from '#lib/engine/convert/index.ts';
  import StepList from '#lib/ui/StepList.svelte';
  import StepStatus from '#lib/components/deploy/StepStatus.svelte';
  import { plural } from '#lib/util.ts';
  import { askedOf, askedText, BUSY_TEXT, changeLabel, type BuildPage, type QueuedChange } from '#lib/state/build-page.svelte.ts';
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
  /** Records to take out: book text is changed by passage, never removed whole. */
  const removable = $derived(chosen.length && !chosenPassages.length && !chosen.some((r) => isBookProp(r.prop)) ? chosen : []);
  const canRemove = $derived(!page.busy && !page.changing && !page.changeQueue.length);
  function removePicked() {
    const records = removable.map(({ prop, index, name }) => ({ prop, index, name }));
    clearPicked();
    void page.removeRecords(records);
  }
  const chosenIssues = $derived(chosen.some((r) => needsLook(page.notesOf(r.prop, r.name))));

  /** Something to check, or changed since and worth another look; that the agent wrote it is only to know. */
  const hasNotes = (r: PickableRecord): boolean => !!page.notesOf(r.prop, r.name)?.some((n) => n.tone === 'issue' && !n.settled);
  /** A caveat alone ("no PDF was given") doesn't hide the records; a problem or a record's note does. */
  const anyNotes = $derived(page.summary.some((g) => g.notes.some((n) => n.tone === 'issue' && !n.settled) || g.records.some(hasNotes)));
  // Only what has notes, by default when anything has; null until the creator says.
  let showAll = $state<boolean | null>(null);
  const everything = $derived(showAll ?? !anyNotes);
  /** Each group's rows as shown: the book's always, as its text is what a missing passage goes back into. */
  const rowsOf = (g: SummaryGroup): PickableRecord[] => (everything || g.key === 'book' ? g.records : g.records.filter(hasNotes));
  const groups = $derived(
    page.summary.filter((g) => everything || g.key === 'book' || g.notes.some((n) => !n.settled) || g.records.some(hasNotes)),
  );
  const rowLabel = (r: PickableRecord): string => recordLabel(r.prop, r.name);
  /** A record's count says nothing for a book: its two rows are parts of one. */
  const counted = (g: SummaryGroup): boolean => g.records.length > 0 && !g.records.some((r) => isBookProp(r.prop));
  /** What a part of the book is there to be ticked for. */
  const bookHint = (prop: string): string =>
    prop === 'book' || prop === 'adventure' ? 'Tick to change the title or the list of chapters.' : "Tick to change the book's text, such as putting missing words back.";

  /** One thing said in a row. */
  interface RowLine {
    text: string;
    /** To look at; else only to know. */
    check?: boolean;
    /** What it is marked fine by; none when there is nothing to answer. */
    key?: string;
    settled?: boolean;
  }
  /** The notes as shown: the settled ones only with everything. */
  const shown = <T extends { settled?: boolean }>(notes: readonly T[] | undefined): T[] => (notes ?? []).filter((n) => everything || !n.settled);
  /** One number for everything listed to check: a record once, however many notes it has. */
  const toCheck = $derived(page.needLook + page.notesNeedLook);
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

  let box = $state<HTMLElement>();
  /** Put back in the box, after anything already typed there; nothing is sent. */
  function fill(text: string) {
    const typed = note.trim();
    if (text && typed !== text) note = typed ? `${typed}\n\n${text}` : text;
    box?.querySelector('textarea')?.focus();
  }

  /** The change as it was asked: its records or passage picked, with what to change in each. */
  function askAgain(c: QueuedChange) {
    clearPicked();
    if (c.kind === 'passage') {
      passages.push({ id: ++passageId, anchor: c.anchor, heading: c.heading, note: c.note, picked: true });
      fill(c.all);
      return;
    }
    for (const { record, note } of page.recordsOf(c) ?? []) {
      picked[keyOf(record)] = true;
      rowNote[keyOf(record)] = note;
    }
    fill(c.note);
  }

  function askWholeFile(c: QueuedChange) {
    clearPicked();
    fill(askedText(c));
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

<!-- A row's right side: each thing said, with its answer at the end of its line. -->
{#snippet lines(about: string, all: RowLine[], slot: string)}
  <ul class="conversion-summary-lines">
    {#each all as line, i (i)}
      <li class="conversion-summary-line" class:conversion-summary-line-check={line.check && !line.settled} data-slot={slot}>
        <span class="conversion-summary-line-text">{line.settled ? 'Marked as fine: ' : ''}{line.text}</span>
        {#if line.key !== undefined}
          {@const key = line.key}
          <Button
            variant="secondary"
            size="small"
            data-action={line.settled ? 'unsettle-note' : 'settle-note'}
            aria-label="{line.settled ? 'Undo marking as fine' : 'Mark as fine'}: {about}, {line.text}"
            disabled={!!page.busy}
            onclick={() => page.settleNote(key, !line.settled)}>{line.settled ? 'Undo' : 'Mark as fine'}</Button
          >
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

<!-- A row about no one record: a page, a heading, a table. Nothing to tick. -->
{#snippet plainRow(about: string, line: RowLine, slot: string)}
  <div class="conversion-summary-item">
    <div class="conversion-summary-name"><span class="conversion-summary-name-text">{about}</span></div>
    {@render lines(about, [line], slot)}
  </div>
{/snippet}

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
      The file has {percent(c.markdown)} of the words in your text{#if c.pdf}{' '}and {percent(c.pdf)} of the words in the PDF{/if}.
      {#if page.build?.lossAcceptedAt}You accepted the loss.{/if}
    </p>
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
      onclick={() => (showAll = true)}>Show everything</Button
    >
    <Button
      size="small"
      variant="text"
      data-action="show-only-issues"
      aria-pressed={!everything}
      onclick={() => (showAll = false)}>Show only what to check</Button
    >
  </div>
  {#if toCheck}
    <StatusText as="span" variant="warning" data-slot="records-need-look">{toCheck} {plural(toCheck, 'thing')} to check</StatusText>
  {:else if !anyNotes}
    <span class="conversion-summary-muted">Nothing to check.</span>
  {/if}
{/snippet}

<!-- What the creator wrote for a change, whole, and the ways to ask it again. -->
{#snippet askedChange(c: QueuedChange)}
  <p class="conversion-summary-muted">What you asked for ({askedOf(c)}):</p>
  <p data-slot="asked-text">{askedText(c)}</p>
  <div class="conversion-summary-row">
    {#if c.kind === 'passage' || !c.records.length || page.recordsOf(c)}
      <Button size="small" data-action="ask-again" onclick={() => askAgain(c)}>Edit and ask again</Button>
    {/if}
    {#if c.kind === 'records' && c.records.length}
      <Button size="small" data-action="ask-whole-file" onclick={() => askWholeFile(c)}>Ask for the whole file instead</Button>
    {/if}
  </div>
{/snippet}

<section class="conversion-summary" id="build-conversion-summary" data-slot="conversion-summary" aria-labelledby="build-summary-title">
  <h3 id="build-summary-title">Conversion summary</h3>
  {#if page.pickable.length}
    <p class="conversion-summary-muted">
      Below is what ended up in your file, and anything worth checking. If something is wrong, tick it and say what to
      change; your agent does the rest. To fix a piece of the book's text, open the book, select the text and choose
      “Fix this…”. If something is right as it is, choose “Mark as fine”. Point at a name to see the record.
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
    {#if page.oldCopies.length}
      <div class="conversion-summary-copies" data-slot="old-copies">
        <StatusText as="p" variant="warning">
          {page.oldCopies.length} {plural(page.oldCopies.length, 'record')} {page.oldCopies.length === 1 ? 'is' : 'are'} in the file twice: once under an old name and once under the right one.
        </StatusText>
        <details>
          <summary>See what is removed and what is kept</summary>
          <ul class="conversion-summary-pairs">
            {#each page.oldCopies as c (`${c.prop}-${c.index}`)}<li><span>Remove “{c.name}”</span> <span>Keep “{c.to}”</span></li>{/each}
          </ul>
        </details>
        <div class="conversion-summary-row">
          <Button size="small" data-action="remove-old-copies" disabled={!canRemove} onclick={() => page.removeRecords(page.oldCopies)}
            >{page.oldCopies.length === 1 ? 'Remove the old copy' : `Remove the ${page.oldCopies.length} old copies`}</Button
          >
          <span class="conversion-summary-muted">Links in the book are updated to match. A backup of the file is kept.</span>
        </div>
      </div>
    {/if}
    <div class="conversion-summary-groups">
      {#each groups as group (group.key)}
        {@const rows = rowsOf(group)}
        {@const groupNotes = shown(group.notes)}
        <fieldset class="conversion-summary-group" data-slot="summary-group" data-group={group.key}>
          <legend>
            {group.label}
            {#if counted(group)}<span class="conversion-summary-muted">{group.records.length} in the file</span>{/if}
          </legend>
          {#if group.key === 'book'}{@render bookPart()}{/if}
          <div class="conversion-summary-list">
            {#if group.key === 'book'}
              {#each shown(page.lostPassages) as p (p.key)}
                {@render plainRow(passageWhere(p.passage), { text: passageMissing(p.passage), check: true, key: p.key, settled: p.settled }, 'lost-passage')}
              {/each}
              {#each page.coverage?.pdf?.passages ?? [] as p, i (i)}
                {@render plainRow(passageWhere(p), { text: `In the PDF: ${passageMissing(p)}. Your text may not have them either.` }, 'lost-pdf-passage')}
              {/each}
            {/if}
            {#each groupNotes as n, i (i)}
              {@render plainRow(
                n.about ?? 'From the converter',
                { text: sentence(n.text), check: true, key: looseKey(n), settled: n.settled },
                'group-note',
              )}
            {/each}
            {#each rows as r (keyOf(r))}
              {@const notes = shown(page.notesOf(r.prop, r.name))}
              <div class="conversion-summary-item" data-slot="record-row">
                <label class="conversion-summary-name">
                  <input type="checkbox" data-action="pick-record" bind:checked={picked[keyOf(r)]} />
                  <span class="conversion-summary-name-text">
                    {#if page.brew && !isBookProp(r.prop)}
                      <RecordPeek type={r.prop} entity={(page.brew[r.prop] as unknown[])[r.index]} doc={page.brew} label={r.name} />
                    {:else}{rowLabel(r)}{/if}
                  </span>
                </label>
                {#if isBookProp(r.prop)}
                  {@render lines(rowLabel(r), [{ text: bookHint(r.prop) }], 'book-hint')}
                {:else if notes.length}
                  {@render lines(
                    r.name,
                    notes.map((n) => ({
                      text: `${n.changed ? 'You changed this record since. Before that: ' : ''}${sentence(n.text)}`,
                      check: n.tone === 'issue' && !n.changed,
                      key: noteKey(r.prop, r.name, n.text),
                      settled: n.settled,
                    })),
                    'record-note',
                  )}
                {/if}
                {#if picked[keyOf(r)]}
                  <TextareaInput
                    class="conversion-summary-item-box"
                    compact
                    rows={2}
                    aria-label="What to change in {rowLabel(r)}"
                    placeholder="What should change here?"
                    data-action="record-change-note"
                    bind:value={() => rowNote[keyOf(r)] ?? '', (v) => (rowNote[keyOf(r)] = v)}
                    {@attach focusOnOpen}
                  />
                {/if}
              </div>
            {/each}
            {#if group.key === 'book'}
              <!-- Passages marked in the book: each its own change, for its section alone. -->
              {#each passages as p (p.id)}
                <div class="conversion-summary-item" data-slot="passage-row">
                  <label class="conversion-summary-name">
                    <input type="checkbox" data-action="pick-passage" bind:checked={p.picked} />
                    <span class="conversion-summary-name-text">{p.heading}</span>
                  </label>
                  <div class="conversion-summary-line">
                    <span class="conversion-summary-line-text">You selected {quoteLine(p.anchor.quote)}</span>
                    <Button
                      variant="secondary"
                      size="small"
                      data-action="remove-passage"
                      onclick={() => (passages = passages.filter((x) => x.id !== p.id))}>Take off the list</Button
                    >
                  </div>
                  {#if p.picked}
                    <TextareaInput
                      class="conversion-summary-item-box"
                      compact
                      rows={2}
                      aria-label="What to change in {p.heading}"
                      placeholder="What should change here?"
                      data-action="passage-change-note"
                      bind:value={p.note}
                    />
                  {/if}
                </div>
              {/each}
            {/if}
          </div>
        </fieldset>
      {/each}
    </div>
  {/if}
</section>

<!-- The change box, always there: for what's picked, or with nothing picked for the whole file; then its queue. -->
{#snippet changeBox()}
  <div class="conversion-summary-change">
  <div class="conversion-summary-compose" data-slot="change-compose" bind:this={box}>
    <label class="conversion-summary-field">
      {#if pickedCount === 1}
        What to change in {chosen.length ? rowLabel(chosen[0]) : chosenPassages[0].heading}, and nothing else
      {:else if pickedCount}
        What to change in all {pickedCount} you ticked, and nothing else (optional)
      {:else}
        What to change in the whole file
      {/if}
      <TextareaInput
        bind:value={note}
        compact
        rows={2}
        data-action="change-note"
        placeholder={pickedCount
          ? 'For example: put the missing words back'
          : 'For example: fix the problems listed below'}
      />
    </label>
    {#if chosenIssues}
      <p class="conversion-summary-muted">Your agent is also told what the list below says about them.</p>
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
        <Button variant="text" size="small" data-action="clear-picked" onclick={clearPicked}>Untick all</Button>
      {/if}
      {#if removable.length}
        <Button size="small" data-action="remove-picked" disabled={!canRemove} onclick={removePicked}
          >Delete {removable.length} {plural(removable.length, 'record')} from the file</Button
        >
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
    {#if page.changing}
      <div class="conversion-summary-asked" data-slot="changing-asked">{@render askedChange(page.changing)}</div>
    {/if}
  {/if}
  {#each page.asked as a (a.change.id)}
    <div class="conversion-summary-asked" data-slot="asked-change">
      {@render askedChange(a.change)}
      {#if a.said !== undefined}
        <StatusText as="p" variant="warning">Your agent looked and changed nothing.</StatusText>
        <p>{a.said ? `It said: ${a.said}` : "It didn't say why. Say in more detail what should be different, and ask again."}</p>
      {/if}
      {#if a.error}<StatusText as="p" variant="error">{a.error}</StatusText>{/if}
      {#if a.outcome}<LastChange change={a.outcome} title="What it did" />{/if}
    </div>
  {/each}
  <!-- An error of no asked change's own. -->
  {#if page.changeError && !page.asked.some((a) => a.error)}
    <StatusText as="p" variant="error">
      {#each page.changeError.split('\n') as line, i (i)}{#if i}<br />{/if}{line}{/each}
    </StatusText>
  {/if}
  {#if page.lastChange && !page.asked.some((a) => a.outcome === page.lastChange)}<LastChange change={page.lastChange} />{/if}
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
      font-weight: var(--font-weight-medium);
    }
  }

  .conversion-summary-loss,
  .conversion-summary-copies {
    display: grid;
    gap: var(--space-2);
  }

  .conversion-summary-copies {
    font-size: var(--text-sm);

    & > :global(.status-text) {
      margin: 0;
    }
  }

  /* What goes and what stays, side by side down the list. */
  .conversion-summary-pairs {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;

    & li {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--space-3);
      padding-block: var(--space-1);
      border-block-start: 1px solid var(--border);
    }
  }

  /* ── Conversion Summary - Rows ─────────────────────────────────────────── */
  /* One shape for all: a tick box's place, the name, what's said, its answer. */
  .conversion-summary-list {
    display: grid;
    font-size: var(--text-sm);
  }

  .conversion-summary-item {
    display: grid;
    grid-template-columns: minmax(0, 18rem) minmax(0, 1fr);
    gap: var(--space-1) var(--space-3);
    align-items: start;
    padding-block: 0.0625rem;
    border-block-start: 1px solid var(--border);

    & > :global(.conversion-summary-item-box) {
      grid-column: 1 / -1;
    }
  }

  /* Every line is as tall as its button, so a row without one lines up too. */
  .conversion-summary-name,
  .conversion-summary-line {
    display: grid;
    gap: var(--space-2);
    align-items: center;
    min-block-size: var(--control-block-size-small);
  }

  .conversion-summary-name {
    grid-template-columns: 1rem minmax(0, 1fr);

    & input {
      margin: 0;
    }
  }

  /* Without a tick box the name keeps its column. */
  .conversion-summary-name-text {
    grid-column: 2;
  }

  .conversion-summary-lines {
    display: grid;
    gap: var(--space-1);
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .conversion-summary-line {
    grid-template-columns: minmax(0, 1fr) auto;
    color: var(--text-muted);
  }

  .conversion-summary-line-check {
    color: var(--warn);
  }

  /* ── Conversion Summary - Narrow ───────────────────────────────────────── */
  @media (max-width: 720px) {
    .conversion-summary-item {
      grid-template-columns: minmax(0, 1fr);
    }

    /* Under the name, past the tick box. */
    .conversion-summary-item > :is(.conversion-summary-lines, .conversion-summary-line) {
      padding-inline-start: calc(1rem + var(--space-2));
    }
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

  /* A change and its answer. Both keep their line breaks, as they were written. */
  .conversion-summary-asked {
    display: grid;
    gap: var(--space-1);
    padding-block-start: var(--space-2);
    border-block-start: 1px solid var(--border);
    font-size: var(--text-sm);

    & > p,
    & > :global(.status-text) {
      white-space: pre-line;
    }
  }
</style>
