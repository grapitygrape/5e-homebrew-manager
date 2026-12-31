<!--
  FoundryExportModal — Send to Foundry's "More options", over the page's last
  step.

  What goes is what the page has ticked. Each compendium that gets some of it is
  named here (editable); types the exporter can't write yet are listed so
  nothing is silently skipped. A send keeps what was edited in Foundry, unless
  "Replace everything" or "Empty each compendium first" is ticked; then it says
  first how many edits that loses. The result says what landed, what was
  replaced, what was left as it was, what the world refused and what the
  exporter couldn't carry over.
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { BRIDGE_FEATURES } from '#lib/engine/foundry/types.ts';
  import {
    planFoundryExport,
    type ExportChoice,
    type ExportIo,
    type ExportRequest,
  } from '#lib/foundry-export.ts';
  import {
    moduleFieldProblem,
    moduleFields,
    runModuleExport,
    type ModuleExportOutcome,
  } from '#lib/foundry-module-export.ts';
  import FolderName from '#lib/components/foundry-send/FolderName.svelte';
  import KeptEntries from '#lib/components/foundry-send/KeptEntries.svelte';
  import ManualNotes from '#lib/components/foundry-send/ManualNotes.svelte';
  import OverwritesNote from '#lib/components/foundry-send/OverwritesNote.svelte';
  import ReplaceQuestion from '#lib/components/foundry-send/ReplaceQuestion.svelte';
  import { BookSend, canKeepEdits } from '#lib/state/book-send.svelte.ts';
  import { foundry } from '#lib/state/foundry.svelte.ts';
  import type { SendPage } from '#lib/state/send-page.svelte.ts';
  import { errorText, formatNumber, listNames, plural } from '#lib/util.ts';
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';

  interface Props {
    page: SendPage;
    onclose: () => void;
    /** Its own; a test hands one that has been somewhere. */
    sending?: BookSend;
  }

  let { page, onclose, sending = new BookSend(page) }: Props = $props();

  /** What the file has that the exporter can't write yet. */
  let unsupported = $state<ExportChoice[]>([]);
  /** The compendium names typed here, by type. */
  let labels = $state<Record<string, string>>({});
  /** What the book's folder is called (FolderName). */
  let folderName = $state('');
  let clear = $state(false);
  /** Write over what was edited in Foundry. */
  let replace = $state(false);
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

  const { working: running, progress, outcome, asks, lost, lookProblem, looking } = $derived(sending);
  const file = $derived(page.file);
  const title = $derived(page.title || page.file);
  const clients = $derived(foundry.status.clients);
  const client = $derived(page.world.world(clients));
  const gone = $derived(page.world.gone(clients));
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
  const modProblem = $derived(
    asModule && modulePacks
      ? modLoadError || moduleFieldProblem(modId, modVersion)
      : '',
  );
  /** A module's compendia are its own. */
  const canKeep = $derived(!!client && canKeepEdits(client) && !asModule);
  /** What the send loses of what is there: what goes there again, or all of it. */
  const loses = $derived(
    !canKeep ? '' : clear && page.allTicked ? 'all' : replace ? 'sent' : '',
  );
  // Derived first: the bridge is polled, and only another question is news.
  const toLook = $derived(
    loses && !outcome && !running
      ? [loses, client!.clientId, page.written, page.copyOfficial].join(' ')
      : '',
  );
  $effect(() => {
    void toLook;
    untrack(() => {
      if (toLook) void sending.look(client!, { emptied: loses === 'all' });
      else sending.dropLook();
    });
  });
  const canExport = $derived(
    !!client &&
      !tooOld &&
      page.tickedRows.length > 0 &&
      !running &&
      page.sending === null &&
      !page.busy &&
      !asks &&
      !looking &&
      !modProblem,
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
      unsupported = plan.choices.filter((c) => !c.supported);
    } catch (e) {
      loadError = errorText(e);
    }
  });

  async function run() {
    if (!client) return;
    const origin = client.origin;
    const moduleId = modId.trim();
    const moduleVersion = modVersion.trim();
    await sending.send(client, {
      packs: Object.fromEntries(
        page.compendia.map((c) => [c.key, labels[c.key]?.trim() || c.label]),
      ),
      clear: clear && page.allTicked,
      references: copies ? 'copies' : 'links',
      worldTargets,
      ...(replace && canKeep && { existing: 'replace' }),
      // What was counted is what the yes is for.
      ...(loses && sending.lost && { asked: sending.lost.stamps }),
      // A module's compendia go in the module's own folder.
      ...(asModule && modulePacks
        ? {
            module: true,
            run: (r: ExportRequest, io: ExportIo) =>
              runModuleExport({ ...r, origin, moduleId, moduleVersion }, io),
          }
        : { folderName }),
    });
  }
</script>

{#snippet actions()}
  <Button onclick={onclose}>{outcome ? 'Close' : 'Cancel'}</Button>
  {#if !outcome}
    <Button
      variant="primary"
      data-action="send-with-options"
      disabled={!canExport}
      onclick={run}
      >{running ? 'Sending…' : 'Send'}</Button
    >
  {/if}
{/snippet}

<Modal title="Send to Foundry, with options" {onclose} flush footer={actions}>
  {#snippet subtitle()}
    {title}{#if client}&nbsp;→ <b>{client.world}</b>{/if}
  {/snippet}

  <div class="export-body">
    {#if page.sending !== null && !running}
      <p class="export-warning">
        This book is being sent. Send is off until that's done.
      </p>
    {/if}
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
          data-action="choose-world"
          bind:value={() => client?.clientId ?? '',
          (id) => page.world.choose(clients.find((c) => c.clientId === id))}
          disabled={running || page.sending !== null}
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

    <!-- ── Not translated ────────────────────────────────────────── -->
    {#if page.untranslated}
      <p class="export-warning">
        {formatNumber(page.untranslated)} of the entries you picked {plural(
          page.untranslated,
          "isn't fully translated. It'll go with its text",
          "aren't fully translated. They'll go with their text",
        )}, but some buttons or effects may be missing.
      </p>
    {/if}

    <!-- ── What it writes ────────────────────────────────────────── -->
    {#if loadError}
      <p class="export-error">{loadError}</p>
    {:else}
      <fieldset class="export-types" disabled={running || !!outcome || !!asks}>
        <legend>Which compendium each kind goes to</legend>
        {#if client && !asModule}
          <div class="export-type-row">
            <span>Compendium folder</span>
            <div>
              <FolderName
                {file}
                {title}
                {client}
                disabled={running}
                bind:name={folderName}
              />
            </div>
          </div>
        {/if}
        {#each page.compendia as c (c.key)}
          <div class="export-type-row">
            <span
              >{c.label}{#if c.key === 'deck'}
                <span class="export-muted">with their cards</span>{/if}</span
            >
            <TextInput
              bind:value={() => labels[c.key] ?? c.label,
              (v) => (labels[c.key] = v)}
              aria-label="Compendium for {c.label}"
            />
          </div>
        {:else}
          <p class="export-muted">Nothing you picked can be exported yet.</p>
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
        {#if page.compendia.some((c) => c.key === 'monster')}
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
        {#if page.listsOfficial}
          <label class="export-clear">
            <input
              type="checkbox"
              data-action="copy-official"
              checked={page.copyOfficial}
              onchange={(e) => page.setCopyOfficial(e.currentTarget.checked)}
            />
            Copy official features this world doesn't have
            <span class="export-muted"
              >This book's classes list features of official classes. Each one
              links to this world's official modules. Without a copy, any they
              don't have are left out. In a module you publish, a copy puts
              the official text in it.</span
            >
          </label>
        {/if}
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
        {#if canKeep}
          <label class="export-clear">
            <input
              type="checkbox"
              data-action="replace-everything"
              bind:checked={replace}
            />
            Replace everything
            <span class="export-muted"
              >Otherwise what was edited in Foundry stays, and the rest becomes
              what the file has.</span
            >
          </label>
        {/if}
        <label class="export-clear">
          <input
            type="checkbox"
            data-action="empty-first"
            bind:checked={() => clear && page.allTicked, (v) => (clear = v)}
            disabled={!page.allTicked}
          />
          Empty each compendium first
          <span class="export-muted"
            >{page.allTicked
              ? 'Everything in it goes, also what you added there yourself. Otherwise that stays.'
              : 'Only when the whole book is ticked, or the rest would be lost.'}</span
          >
        </label>
        {#if sending.changed && loses === 'all'}
          <p class="export-warning" role="status">
            Foundry changed after its edits were counted, so nothing was emptied
            or sent. They're counted again now.
          </p>
        {/if}
        {#if looking}
          <p class="export-muted" role="status">
            Looking for edits made in Foundry…
          </p>
        {:else if lookProblem}
          <p class="export-warning" role="status">
            Couldn't look for edits made in Foundry: {lookProblem} Any there are will
            be lost.
          </p>
        {:else if lost?.edits || lost?.untold.length || lost?.held?.length || lost?.kept?.length}
          <p class="export-warning" role="status">
            {#if lost.edits}
              {formatNumber(lost.edits)}
              {plural(lost.edits, 'edit')} made in Foundry will be lost.
            {/if}
            {#if lost.untold.length}
              It can't tell what was edited in {listNames(
                lost.untold.map((name) => ({ name })),
              )}: any edits there will be lost too.
            {/if}
            {#if lost.others?.length}
              This isn't from the file, and goes too: {listNames(
                lost.others.map((name) => ({ name })),
              )}.
            {/if}
            {#if lost.held?.length}
              Only the app has your version of {listNames(
                lost.held.map((name) => ({ name })),
              )}, as a send or an update stopped partway: it will be lost.
              {#if !lost.heldNotes || lost.held.length > 1}
                Its Update card, in the editor, says whether Undo can put it back
                in Foundry first.
              {/if}
              {#if lost.heldNotes}
                A send that replaces nothing puts the notes back first.
              {/if}
            {/if}
            {#each lost.kept ?? [] as { id, entry, docs } (id)}
              Undo last update for {entry} can put back {listNames(
                docs.map((name) => ({ name })),
              )} as Foundry had {plural(docs.length, 'it', 'them')}, until the
              next update of {entry}.
            {/each}
          </p>
        {/if}
      </fieldset>
    {/if}
    {#if asks}
      <ReplaceQuestion
        {asks}
        disabled={running || page.sending !== null || page.busy}
        onanswer={(how) => void sending.answer(how)}
        oncancel={() => sending.dropQuestion()}
      />
    {:else if !outcome && !asModule && !clear}
      <OverwritesNote rows={sending.overwrites} steps={sending.overwritesSteps} />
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
    {#if sending.error}<p class="export-error">{sending.error}</p>{/if}

    <!-- ── Result ────────────────────────────────────────────────── -->
    {#if outcome}
      {#each outcome.warnings as w, i (i)}
        <p class="export-warning" data-slot="export-warning">{w}</p>
      {/each}
      {#if moduleInfo}
        <p class="export-muted">
          Module <b>{moduleInfo.id}</b> {moduleInfo.version} in {moduleInfo.target}{moduleInfo.changed
            ? '. Its module.json changed: reload any other world that uses it.'
            : '.'}
        </p>
      {/if}
      {#if sending.leftNote}<p>{sending.leftNote}</p>{/if}
      <KeptEntries {outcome} {file} />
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
      {#if page.manual.length}
        <ManualNotes steps={page.manual} journal={!!outcome.manualSteps} />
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
