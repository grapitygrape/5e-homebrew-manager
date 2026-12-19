<!--
  MakeChanges - the "Make changes" card on Build New Source, once the file is
  written.

  Pick records (by type, then name), say what to change, and the creator's
  agent makes it. Its answer is merged into the brew, which is kept first, and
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
  import { isBookProp, type PickableRecord } from '#lib/engine/build/index.ts';
  import StepList from '#lib/ui/StepList.svelte';
  import StepStatus from '#lib/components/deploy/StepStatus.svelte';
  import { plural } from '#lib/util.ts';
  import { BUSY_TEXT, type BuildPage, type QueuedChange } from '#lib/state/build-page.svelte.ts';
  import type { Snippet } from 'svelte';

  let { page, picker }: { page: BuildPage; picker?: Snippet } = $props();

  let picked = $state<Record<string, boolean>>({});
  let note = $state('');

  const keyOf = (r: PickableRecord): string => `${r.prop}\0${r.index}`;
  const chosen = $derived(page.pickable.flatMap((g) => g.records).filter((r) => picked[keyOf(r)]));
  const ready = $derived(chosen.length > 0 && note.trim() !== '');

  /** Queued, so the boxes clear for the next one at once. */
  function add() {
    void page.queueChange(chosen, note);
    picked = {};
    note = '';
  }

  const changeLine = (c: QueuedChange): string => `${c.records.map((r) => r.name).join(', ')}: ${c.note}`;
  // Something else holds the page; changes start once it's done.
  const waitingOn = $derived(page.busy && page.busy !== 'ask-change' && page.busy !== 'change' ? page.busy : '');
</script>

<section class="make-changes" id="build-make-changes" data-slot="make-changes" aria-labelledby="build-changes-title">
  <h3 id="build-changes-title">Make changes</h3>
  {#if page.pickable.length}
    <p class="make-changes-muted">
      Hover a name to see the record; Shift+click keeps it open. Add as many changes as you like: your agent makes them
      in turn, then answers the Foundry requests they bring.
    </p>
  {/if}

  <!-- ── Records ─────────────────────────────────────────────────────── -->
  {#if !page.pickable.length}
    <p class="make-changes-muted">The file has no records to change yet.</p>
  {:else}
    <div class="make-changes-records">
      {#each page.pickable as group (group.prop)}
        <fieldset class="make-changes-group">
          <legend>{group.prop} <span class="make-changes-muted">{group.records.length}</span></legend>
          {#each group.records as r (keyOf(r))}
            <label class="make-changes-record">
              <input type="checkbox" data-action="pick-record" bind:checked={picked[keyOf(r)]} />
              {#if page.brew && !isBookProp(r.prop)}
                <RecordPeek type={r.prop} entity={(page.brew[r.prop] as unknown[])[r.index]} doc={page.brew} label={r.name} />
              {:else}{r.name}{/if}
            </label>
          {/each}
        </fieldset>
      {/each}
    </div>
  {/if}

  <!-- ── The change ──────────────────────────────────────────────────── -->
  <label class="make-changes-field">
    What to change
    <TextareaInput
      bind:value={note}
      rows={3}
      data-action="change-note"
      placeholder="For example: make these very rare, or add a charge to each"
    />
  </label>

  <!-- ── Who makes it ────────────────────────────────────────────────── -->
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
    <span class="make-changes-muted">
      {#if !chosen.length}Pick at least one record and say what to change.
      {:else if !page.canChange && page.desktop}Pick the agent that makes it.
      {:else}{chosen.length} {plural(chosen.length, 'record')} picked.{/if}
    </span>
  </div>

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
        <li><StepStatus state="running" label="Making it" />{changeLine(page.changing)}</li>
      {/if}
      {#each page.changeQueue as c (c.id)}
        <li data-slot="queued-change">
          <StepStatus state="pending" label="Queued" />{changeLine(c)}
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
</style>
