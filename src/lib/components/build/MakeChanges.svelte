<!--
  MakeChanges - the Done section's "Make changes" card on Build New Source.

  Pick records (by type, then name), say what to change, copy the prompt (or
  open it in a chat app) and paste the reply back. The reply is merged into the
  brew, which is kept first, and the run goes back to the Foundry stage so the
  changed records' Foundry data is asked again. The steps are the page's
  (lib/state/build-page.svelte.ts), so a change can't overlap another one;
  while one runs the card says what it is waiting for. Hover a record's name to
  see what the run made of it before asking for a change.
-->
<script lang="ts">
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextareaInput from '#lib/ui/TextareaInput.svelte';
  import SendMenu from '#lib/components/intake/SendMenu.svelte';
  import RecordPeek from '#lib/components/preview/RecordPeek.svelte';
  import LastChange from './LastChange.svelte';
  import type { PickableRecord } from '#lib/engine/build/index.ts';
  import type { SendProvider } from '#lib/intake-send.ts';
  import { plural } from '#lib/util.ts';
  import { BUSY_TEXT, type BuildPage } from '#lib/state/build-page.svelte.ts';

  let { page }: { page: BuildPage } = $props();

  let picked = $state<Record<string, boolean>>({});
  let note = $state('');
  let reply = $state('');

  const keyOf = (r: PickableRecord): string => `${r.prop}\0${r.index}`;
  const chosen = $derived(page.pickable.flatMap((g) => g.records).filter((r) => picked[keyOf(r)]));
  const ready = $derived(chosen.length > 0 && note.trim() !== '');

  async function apply() {
    if (await page.applyChange(reply)) {
      picked = {};
      note = '';
      reply = '';
    }
  }
</script>

<section class="make-changes" id="build-make-changes" data-slot="make-changes" aria-labelledby="build-changes-title">
  <h3 id="build-changes-title">Make changes</h3>
  {#if page.busy}
    <p class="make-changes-muted" data-slot="changes-waiting">Waiting until this is done: {BUSY_TEXT[page.busy]}</p>
  {:else if page.pickable.length}
    <p class="make-changes-muted">Hover a name to see the record; Shift+click keeps it open.</p>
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
              <input type="checkbox" data-action="pick-record" bind:checked={picked[keyOf(r)]} disabled={!!page.busy} />
              {#if page.brew}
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
      disabled={!!page.busy}
    />
  </label>
  <div class="make-changes-row">
    <SendMenu
      disabled={!ready || !!page.busy}
      oncopy={() => page.copyChange(chosen, note)}
      onsend={(provider: SendProvider) => page.sendChange(chosen, note, provider)}
    />
    <span class="make-changes-muted">
      {chosen.length ? `${chosen.length} ${plural(chosen.length, 'record')} picked.` : 'Pick at least one record and say what to change.'}
    </span>
  </div>

  <!-- ── The reply ───────────────────────────────────────────────────── -->
  <label class="make-changes-field">
    The reply
    <TextareaInput
      bind:value={reply}
      mono
      rows={5}
      data-action="apply-change"
      placeholder="Paste the model's whole answer here"
      disabled={!!page.busy}
    />
  </label>
  {#if page.changeError}<StatusText as="p" variant="error">{page.changeError}</StatusText>{/if}
  <div class="make-changes-row">
    <Button variant="primary" data-action="apply-change-run" disabled={!!page.busy || !reply.trim()} onclick={apply}
      >Apply the change</Button
    >
  </div>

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
