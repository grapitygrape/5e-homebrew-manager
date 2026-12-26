<!--
  FoundryExportModal — Send to Foundry's "More options" for one homebrew file.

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
  import type { ExportRequest, ManualSteps } from '#lib/foundry-export.ts';
  import {
    moduleFieldProblem,
    moduleFields,
    runModuleExport,
    type ModuleExportOutcome,
  } from '#lib/foundry-module-export.ts';
  import FolderName from '#lib/components/foundry-send/FolderName.svelte';
  import ManualNotes from '#lib/components/foundry-send/ManualNotes.svelte';
  import type { WorldPick } from '#lib/state/world-pick.svelte.ts';
  import { errorText, formatNumber, plural } from '#lib/util.ts';
  import type { IntakeGaps } from '#lib/engine/intake/review.ts';
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';

  interface Props {
    file: string;
    /** The connected worlds; the export goes to the one `pick` has. */
    clients: BridgeClientInfo[];
    pick: WorldPick;
    /** What a person does by hand, written as a journal as the page does. */
    manual?: ManualSteps[];
    /** Done first, so the send has what the page shows. */
    before?: () => Promise<void>;
    onclose: () => void;
  }

  let { file, clients, pick, manual = [], before, onclose }: Props = $props();

  let title = $state('');
  let choices = $state<ExportChoice[]>([]);
  let picked = $state<Record<string, boolean>>({});
  let labels = $state<Record<string, string>>({});
  /** What the book's folder is called (FolderName). */
  let folderName = $state('');
  let clear = $state(false);
  /** Copy a creature's spells onto it instead of linking the world's. */
  let copies = $state(false);
  /** Export into a Foundry module of the book's own ("Export as module"). */
  let asModule = $state(false);
  /** The module's id (editable until its module.json exists) and version. */
  let modId = $state('');
  let modVersion = $state('');
  let modIdLocked = $state(false);
  let modTarget = $state<string | null>(null);
  let modLoadError = $state('');
  /** The world origin the module fields were read for. */
  let modLoadedFor = '';
  /** Links may land on the world's own items and actors too. */
  let worldTargets = $state(false);
  let loadError = $state('');
  let running = $state(false);
  let progress = $state<ExportProgress | null>(null);
  let outcome = $state<ExportOutcome | null>(null);
  let runError = $state('');
  /** The intake's open gaps and out-of-date results, once counted. */
  let gaps = $state<IntakeGaps | null>(null);

  const client = $derived(pick.world(clients));
  const gone = $derived(pick.gone(clients));
  const tooOld = $derived(
    !!client &&
      !(client.features ?? []).includes(BRIDGE_FEATURES.packLayout),
  );
  /** The world's bridge opens module compendia (module 1.16.0). */
  const modulePacks = $derived(
    !!client && (client.features ?? []).includes(BRIDGE_FEATURES.modulePacks),
  );
  const moduleInfo = $derived(
    outcome && 'module' in outcome
      ? (outcome as ModuleExportOutcome).module
      : null,
  );
  const supported = $derived(choices.filter((c) => c.supported));
  const unsupported = $derived(choices.filter((c) => !c.supported));
  const chosen = $derived(
    supported.filter((c) => picked[c.key] && labels[c.key]?.trim()),
  );
  const modProblem = $derived(
    asModule && modulePacks
      ? modLoadError || moduleFieldProblem(modId, modVersion)
      : '',
  );
  const canExport = $derived(
    !!client && !tooOld && chosen.length > 0 && !running && !modProblem,
  );

  // The module's id and version, read once "Export as a module" is ticked.
  $effect(() => {
    if (!asModule || !modulePacks || !client) return;
    const origin = client.origin;
    if (modLoadedFor === origin) return;
    modLoadedFor = origin;
    modLoadError = '';
    moduleFields(file, origin).then(
      (f) => {
        modId = f.id;
        modIdLocked = f.idLocked;
        modVersion = f.version;
        modTarget = f.target;
      },
      (e) => {
        modLoadError = errorText(e);
        modLoadedFor = '';
      },
    );
  });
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
    progress = null;
    let step = '';
    outcome = null;
    try {
      const origin = client.origin;
      const to = client.clientId;
      await before?.();
      const exportTo =
        asModule && modulePacks
          ? (r: ExportRequest) =>
              runModuleExport({
                ...r,
                origin,
                moduleId: modId.trim(),
                moduleVersion: modVersion.trim(),
              })
          : runFoundryExport;
      outcome = await exportTo({
        file,
        clientId: to,
        packs: Object.fromEntries(
          chosen.map((c) => [c.key, labels[c.key].trim()]),
        ),
        clear,
        references: copies ? 'copies' : 'links',
        worldTargets,
        // A module's compendia go in the module's own folder, and the journal isn't one of them.
        ...(!(asModule && modulePacks) && { folderName, manualSteps: manual }),
        onProgress: (p) => {
          progress = p;
          step = p.step;
        },
      });
    } catch (e) {
      runError = [step, errorText(e)].filter(Boolean).join(': ');
    } finally {
      running = false;
    }
  }
</script>

{#snippet actions()}
  <Button onclick={onclose}>{outcome ? 'Close' : 'Cancel'}</Button>
  {#if !outcome}
    <Button variant="primary" disabled={!canExport} onclick={run}
      >{running ? 'Sending…' : 'Send'}</Button
    >
  {/if}
{/snippet}

<Modal title="Send to Foundry, with options" {onclose} flush footer={actions}>
  {#snippet subtitle()}
    {title || file}{#if client}&nbsp;→ <b>{client.world}</b>{/if}
  {/snippet}

  <div class="export-body">
    <!-- ── Where it goes ─────────────────────────────────────────── -->
    {#if gone}
      <p class="export-warning">
        {gone.world} isn't open now. Send stays off until it's back{clients.length
          ? ' or you choose another'
          : ''}.
      </p>
    {/if}
    {#if !clients.length}
      {#if !gone}
        <p class="export-muted">
          No Foundry world is connected. Open a world with the Homebrew Manager
          Bridge module enabled.
        </p>
      {/if}
    {:else if clients.length > 1 || !client}
      <label class="export-field">
        World
        <select
          bind:value={() => client?.clientId ?? '',
          (id) => pick.choose(clients.find((c) => c.clientId === id))}
          disabled={running}
        >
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
          Claude hasn't read.{/if}
        {#if gaps.stale}{formatNumber(gaps.stale)} accepted
          {plural(gaps.stale, 'result is', 'results are')} out of date: the
          record changed since.{/if}
        <a href="/files/foundry?file={encodeURIComponent(file)}" onclick={onclose}
          >Translate them first</a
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
        {#if client && !asModule}
          <div class="export-type-row">
            <span>Compendium folder</span>
            <div>
              <FolderName
                {file}
                title={title || file}
                {client}
                disabled={running}
                bind:name={folderName}
              />
            </div>
          </div>
        {/if}
        {#each supported as c (c.key)}
          <div class="export-type-row">
            <label class="export-type-name">
              <input type="checkbox" bind:checked={picked[c.key]} />
              {c.label}
              <span class="export-muted"
                >({formatNumber(c.count)}){c.key === 'deck'
                  ? ' with their cards'
                  : ''}</span
              >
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
        <p class="export-muted">
          The compendia keep a fixed order in the folder, and are found again
          on the next export. Parent folder and colours: Settings, Foundry
          installs.
        </p>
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
          <input type="checkbox" bind:checked={worldTargets} />
          Link to this world's own items and actors too
          <span class="export-muted"
            >Links still go to a compendium first, then to an item in the
            world's sidebar, then to one of the world's actors.</span
          >
        </label>
        {#if modulePacks}
          <label class="export-clear">
            <input type="checkbox" bind:checked={asModule} />
            Export as a module
            <span class="export-muted"
              >For a creator publishing the book: its compendia go in a Foundry
              module of its own, which works in any world. The first export
              writes the module's module.json into this install's modules
              folder; enable the module in this world, let it reload, and
              export again. The compendium names above aren't used.</span
            >
          </label>
          {#if asModule}
            <div class="export-type-row">
              <span>Module id</span>
              <TextInput
                bind:value={modId}
                aria-label="Module id"
                disabled={modIdLocked}
              />
              <span>Version</span>
              <TextInput bind:value={modVersion} aria-label="Module version" />
            </div>
            <p class="export-muted">
              {#if modIdLocked}The id is fixed: the module is in {modTarget}, and
                links into it use the id.{:else}The id names the module's folder
                and every link into it, so it can't change after the first
                export.{/if}
            </p>
            {#if modProblem}<p class="export-error">{modProblem}</p>{/if}
          {/if}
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
      {#each outcome.warnings as w (w)}
        <p class="export-warning" data-slot="export-warning">{w}</p>
      {/each}
      {#if moduleInfo}
        <p class="export-muted">
          Module <b>{moduleInfo.id}</b> {moduleInfo.version} in {moduleInfo.target}{moduleInfo.changed
            ? '. Its module.json changed: reload any other world that uses it.'
            : '.'}
        </p>
      {/if}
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
            {#if p.folder?.in}· in {p.folder.in}{#if !p.folder.moved && p.folder.in !== p.folder.path.at(-1)}
                (kept where you put it){/if}{/if}
            {#if p.folders}· {formatNumber(p.folders)}
              {plural(p.folders, 'folder')} inside{/if}
          </p>
          {#if p.reload}
            <p class="export-muted">
              Reload Foundry (F5) to open {p.packLabel} as a book.
            </p>
          {/if}
          {#if p.failed.length}
            <p class="export-error">
              {formatNumber(p.failed.length)}
              {plural(p.failed.length, 'document')} the world refused:
            </p>
            <ul>
              {#each p.failed as f, i (i)}<li>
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
                {#each p.notes as n, i (i)}<li>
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
          {#each outcome.failed as f, i (i)}<li>
              <b>{f.name}</b>: {f.error}
            </li>{/each}
        </ul>
      {/if}
      {#if outcome.intakeMissing?.length}
        <p class="export-error">
          Left out, because the file no longer has their entry (renamed or
          removed):
        </p>
        <ul>
          {#each outcome.intakeMissing as id (id)}<li>{id}</li>{/each}
        </ul>
      {/if}
      {#if manual.length}
        <ManualNotes steps={manual} journal={!!outcome.manualSteps} />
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
  .export-intake,
  .export-warning {
    margin: 0;
    padding-block: 0.375rem;
    padding-inline: 0.75rem;
    border-inline-start: 0.1875rem solid var(--warn);
    border-radius: var(--radius-sm);
    background: color-mix(in oklch, var(--warn) 10%, transparent);
    font-size: var(--text-sm);
  }
</style>
