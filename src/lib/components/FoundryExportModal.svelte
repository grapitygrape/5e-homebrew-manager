<!--
  FoundryExportModal — "Export to Foundry" for one homebrew file.

  Lists what the file holds: each type the exporter writes gets a checkbox and
  the compendium it goes to (editable); types it can't write yet are listed so
  nothing is silently skipped. Export builds the documents in the manager
  (lib/foundry-export.ts → json-renderer/foundry) and writes them through the bridge,
  with a progress bar; the result says what landed, what was replaced, what
  the world refused and what the exporter couldn't carry over.
  Once the dialog is up it counts the records the LLM intake would still
  look at, and accepted results gone out of date, with a link to Prepare
  for Foundry; it never blocks the export.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { BridgeClientInfo } from '#lib/engine/foundry/types.ts';
  import { BRIDGE_FEATURES } from '#lib/engine/foundry/types.ts';
  import {
    planFoundryExport,
    runFoundryExport,
    type ExportChoice,
    type ExportOutcome,
    type ExportProgress,
  } from '#lib/foundry-export.ts';
  import { errorText, formatNumber, plural } from '#lib/util.ts';
  import type { IntakeGaps } from '#lib/engine/intake/review.ts';
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';

  interface Props {
    file: string;
    /** The connected worlds; the export goes to the chosen one. */
    clients: BridgeClientInfo[];
    onclose: () => void;
  }

  let { file, clients, onclose }: Props = $props();

  let title = $state('');
  let choices = $state<ExportChoice[]>([]);
  let picked = $state<Record<string, boolean>>({});
  let labels = $state<Record<string, string>>({});
  let clear = $state(false);
  /** Copy a creature's spells onto it instead of linking the world's. */
  let copies = $state(false);
  /** Chosen in the picker when more than one world is connected. */
  let clientId = $state('');
  let loadError = $state('');
  let running = $state(false);
  let progress = $state<ExportProgress | null>(null);
  let outcome = $state<ExportOutcome | null>(null);
  let runError = $state('');
  /** The intake's open gaps and out-of-date results, once counted. */
  let gaps = $state<IntakeGaps | null>(null);

  const client = $derived(
    clients.find((c) => c.clientId === clientId) ??
      (clients.length === 1 ? clients[0] : undefined),
  );
  const tooOld = $derived(
    !!client && !(client.features ?? []).includes(BRIDGE_FEATURES.packWrite),
  );
  const supported = $derived(choices.filter((c) => c.supported));
  const unsupported = $derived(choices.filter((c) => !c.supported));
  const chosen = $derived(
    supported.filter((c) => picked[c.key] && labels[c.key]?.trim()),
  );
  const canExport = $derived(
    !!client && !tooOld && chosen.length > 0 && !running,
  );
  const percent = $derived(
    progress && progress.total
      ? Math.round((progress.done / progress.total) * 100)
      : 0,
  );

  onMount(async () => {
    try {
      const plan = await planFoundryExport(file);
      title = plan.title;
      choices = plan.choices;
      picked = Object.fromEntries(
        plan.choices.filter((c) => c.supported).map((c) => [c.key, true]),
      );
      labels = Object.fromEntries(
        plan.choices.map((c) => [c.key, c.packLabel]),
      );
    } catch (e) {
      loadError = errorText(e);
      return;
    }
    // Counting reads the file as the intake does (one more build), so it
    // runs after the dialog is drawn; if it fails there's no warning.
    setTimeout(async () => {
      try {
        const { intakeStatus } = await import('#lib/intake-run.ts');
        gaps = (await intakeStatus(file)).gaps;
      } catch {
        gaps = null;
      }
    }, 0);
  });

  async function run() {
    if (!client) return;
    running = true;
    runError = '';
    outcome = null;
    try {
      outcome = await runFoundryExport({
        file,
        clientId: client.clientId,
        packs: Object.fromEntries(
          chosen.map((c) => [c.key, labels[c.key].trim()]),
        ),
        clear,
        references: copies ? 'copies' : 'links',
        onProgress: (p) => (progress = p),
      });
    } catch (e) {
      runError = errorText(e);
    } finally {
      running = false;
    }
  }
</script>

{#snippet actions()}
  <Button onclick={onclose}>{outcome ? 'Close' : 'Cancel'}</Button>
  {#if !outcome}
    <Button variant="primary" disabled={!canExport} onclick={run}
      >{running ? 'Exporting…' : 'Export'}</Button
    >
  {/if}
{/snippet}

<Modal title="Export to Foundry — {file}" {onclose} flush footer={actions}>
  {#snippet subtitle()}
    {title}{#if client}&nbsp;→ <b>{client.world}</b>{/if}
  {/snippet}

  <div class="export-body">
    <!-- ── Where it goes ─────────────────────────────────────────── -->
    {#if !clients.length}
      <p class="export-muted">
        No Foundry world is connected. Open a world with the Homebrew Manager
        Bridge module enabled.
      </p>
    {:else if clients.length > 1}
      <label class="export-field">
        World
        <select bind:value={clientId} disabled={running}>
          <option value="">Choose a world.</option>
          {#each clients as c (c.clientId)}
            <option value={c.clientId}>{c.world}</option>
          {/each}
        </select>
      </label>
    {/if}
    {#if tooOld}
      <p class="export-error">
        The bridge module in this world is too old to take exports. Deploy it
        from Settings, then reload the world.
      </p>
    {/if}

    <!-- ── Intake gaps ───────────────────────────────────────────── -->
    {#if gaps && (gaps.open || gaps.stale)}
      <p class="export-intake">
        {#if gaps.open}{formatNumber(gaps.open)}
          {plural(gaps.open, 'record still has', 'records still have')} gaps
          Claude could fill from the text.{/if}
        {#if gaps.stale}{formatNumber(gaps.stale)} accepted
          {plural(gaps.stale, 'result is', 'results are')} out of date: the
          record changed since.{/if}
        <a href="/files/foundry-prep?file={encodeURIComponent(file)}" onclick={onclose}
          >Prepare for Foundry</a
        >
      </p>
    {/if}

    <!-- ── What it writes ────────────────────────────────────────── -->
    {#if loadError}
      <p class="export-error">{loadError}</p>
    {:else if !choices.length}
      <p class="export-muted">Reading the file…</p>
    {:else}
      <fieldset class="export-types" disabled={running || !!outcome}>
        <legend>What to export, and to which compendium</legend>
        {#each supported as c (c.key)}
          <div class="export-type-row">
            <label class="export-type-name">
              <input type="checkbox" bind:checked={picked[c.key]} />
              {c.label}
              <span class="export-muted">({formatNumber(c.count)})</span>
            </label>
            <TextInput
              bind:value={labels[c.key]}
              aria-label="Compendium for {c.label}"
              disabled={!picked[c.key]}
            />
          </div>
        {:else}
          <p class="export-muted">Nothing in this file can be exported yet.</p>
        {/each}
        {#if unsupported.length}
          <p class="export-muted">
            Not exported yet: {unsupported
              .map((c) => `${c.label} (${formatNumber(c.count)})`)
              .join(', ')}.
          </p>
        {/if}
        {#if picked.monster}
          <label class="export-clear">
            <input type="checkbox" bind:checked={copies} />
            Copy spells onto each creature
            <span class="export-muted"
              >Otherwise a creature casts the spells in this world's
              compendia, and only the ones they don't have are copied.</span
            >
          </label>
        {/if}
        <label class="export-clear">
          <input type="checkbox" bind:checked={clear} />
          Empty each compendium first
          <span class="export-muted"
            >Otherwise documents from an earlier export are replaced in place
            and anything else in the compendium stays.</span
          >
        </label>
      </fieldset>
    {/if}

    <!-- ── Progress ──────────────────────────────────────────────── -->
    {#if running && progress}
      <div class="export-progress">
        <span
          >{progress.step}{progress.total
            ? ` · ${progress.done} of ${progress.total}`
            : ''}</span
        >
        <progress max="100" value={percent}></progress>
      </div>
    {/if}
    {#if runError}<p class="export-error">{runError}</p>{/if}

    <!-- ── Result ────────────────────────────────────────────────── -->
    {#if outcome}
      {#each outcome.packs as p (p.key)}
        <section class="export-result">
          <h3>
            {p.label} → {p.packLabel}
            <span class="export-muted">{p.existed ? '' : '(new)'}</span>
          </h3>
          <p>
            Wrote {formatNumber(p.written)} of {formatNumber(p.documents)}
            {#if p.replaced}· {formatNumber(p.replaced)} replaced the earlier export{/if}
            {#if p.cleared}· emptied {formatNumber(p.cleared)} first{/if}
          </p>
          {#if p.failed.length}
            <p class="export-error">
              {formatNumber(p.failed.length)}
              {plural(p.failed.length, 'document')} the world refused:
            </p>
            <ul>
              {#each p.failed as f (f.name)}<li>
                  <b>{f.name}</b>: {f.error}
                </li>{/each}
            </ul>
          {/if}
          {#if p.notes.length}
            <details>
              <summary>
                {formatNumber(p.notes.length)}
                {plural(p.notes.length, 'entry', 'entries')} with something the exporter
                couldn't carry over
              </summary>
              <ul>
                {#each p.notes as n (n.name)}<li>
                    <b>{n.name}</b>: {n.notes.join('; ')}
                  </li>{/each}
              </ul>
            </details>
          {/if}
        </section>
      {/each}
      {#if outcome.failed.length}
        <p class="export-error">Couldn't build:</p>
        <ul>
          {#each outcome.failed as f (f.key + f.name)}<li>
              <b>{f.name}</b>: {f.error}
            </li>{/each}
        </ul>
      {/if}
      <p class="export-muted">
        Took {(outcome.elapsedMs / 1000).toFixed(1)} s.
      </p>
    {/if}
  </div>
</Modal>

<style>
  /* ── Layout ─────────────────────────────────────────────── */
  .export-body {
    flex: 1;
    overflow-y: auto;
    padding: 1rem 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  /* ── Type choices ───────────────────────────────────────── */
  .export-types {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    padding: 0.75rem 1rem;

    & legend {
      padding-inline: 0.375rem;
    }
  }
  .export-type-row {
    display: grid;
    grid-template-columns: minmax(10rem, auto) 1fr;
    align-items: center;
    gap: 0.75rem;
  }
  .export-field,
  .export-clear {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  /* ── Progress and result ────────────────────────────────── */
  .export-progress {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    font-size: var(--text-xs);
    color: var(--text-muted);

    & progress {
      inline-size: 100%;
    }
  }
  .export-result {
    border-block-start: 1px solid var(--border);
    padding-block-start: 0.5rem;

    & h3 {
      margin: 0 0 0.25rem;
      font-size: var(--text-sm);
    }
    & p,
    & ul {
      margin: 0.25rem 0;
    }
  }

  /* ── Text ───────────────────────────────────────────────── */
  .export-muted {
    margin: 0;
    font-size: var(--text-xs);
    color: var(--text-muted);
  }
  .export-error {
    margin: 0;
    color: var(--danger);
  }
  .export-intake {
    margin: 0;
    padding-block: 0.375rem;
    padding-inline: 0.75rem;
    border-inline-start: 0.1875rem solid var(--warn);
    border-radius: var(--radius-sm);
    background: color-mix(in oklch, var(--warn) 10%, transparent);
    font-size: var(--text-sm);
  }
</style>
