<!--
  ParserToolbar — the Parser's header: title and issue stats (Errors/Warnings
  jump to the next issue, Alt+E), the file and prompt actions, and a status
  line with the open file, schema status, the last action's outcome and the
  Shortcuts popover. An open homebrew-folder file has the same ⋮ menu as its
  Files row, except that scan and lint open the Validate tab (`onvalidate`).
-->
<script lang="ts">
  import type { ParserController } from '#lib/state/parser-controller.svelte.ts';
  import { FilesPage } from '#lib/state/files-page.svelte.ts';
  import { unreleased } from '#lib/state/unreleased.svelte.ts';
  import { goto } from '$app/navigation';
  import { fileActions } from '#lib/components/files/file-actions.ts';
  import FoundryExportModal from '#lib/components/FoundryExportModal.svelte';
  import FoundryReportModal from '#lib/components/FoundryReportModal.svelte';
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Menu from '#lib/ui/Menu.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';

  let {
    ctl,
    onvalidate = () => {},
  }: { ctl: ParserController; onvalidate?: () => void } = $props();

  const files = new FilesPage();
  const file = $derived(ctl.fileParam);
  const actions = $derived(
    fileActions(files, file, {
      invalid: !!ctl.parseError,
      offerUnreleased: unreleased.on,
      deploy: ctl.canSave
        ? {
            busy: ctl.deploying,
            title: `Save any changes, then copy ${ctl.fileName} to the deploy folders in Settings`,
            run: ctl.deploy,
          }
        : undefined,
      remove,
      validate: onvalidate,
      onnote: (note) => (ctl.note = note),
      unsaved: ctl.dirty,
    }),
  );
  /** What the status line says while an action that reports there runs. */
  const working = $derived(
    files.prompting.has(file)
      ? 'Copying fixes…'
      : files.checking.has(file)
        ? 'Checking Foundry…'
        : '',
  );

  /** The check again, on the world picked after it asked for one. */
  async function checkWorld() {
    ctl.note = null;
    await files.checkFoundry(file);
    const text = files.checkErrors[file];
    if (text) ctl.note = { ok: false, text };
  }

  async function remove() {
    // The file is gone, so there's nothing left here to edit.
    if (await files.remove(file)) await goto('/files');
    else if (files.libraryNote) ctl.note = files.libraryNote;
  }

  // The Shortcuts popover. Keys are `+`-joined.
  const SHORTCUTS: [string, string][] = [
    ['Ctrl+Space', 'Suggest properties, values and templates'],
    ['Alt+E', 'Next error or warning'],
    ['F8', 'Next schema error'],
    ['Alt+T', 'Wrap the selection in a {@tag}'],
    ['Ctrl+S', 'Save'],
    ['Ctrl+F', 'Find and replace'],
  ];
</script>

<header class="parser-head">
  <div class="head-title">
    <div class="head-name">
      <h1>Homebrew File Builder</h1>
      {#if ctl.parsed || ctl.isEntry}
        <div
          class="stats"
          class:has-issues={ctl.totalErrors + ctl.totalWarnings > 0}
        >
          {#if ctl.parsed}
            <span>Objects <b>{ctl.parsed.totals.objects}</b></span><i>·</i>
            <span>Types <b>{ctl.parsed.totals.types}</b></span><i>·</i>
          {:else}
            <span>Entry</span><i>·</i>
          {/if}
          <button
            type="button"
            class="stats-jump"
            onclick={ctl.gotoNextIssue}
            disabled={ctl.totalErrors + ctl.totalWarnings === 0}
            title="Jump to the next error or warning (Alt+E)"
          >
            <span
              >Errors <b class:err={ctl.totalErrors}>{ctl.totalErrors}</b></span
            ><i>·</i>
            <span
              >Warnings <b class:warn={ctl.totalWarnings}>{ctl.totalWarnings}</b
              ></span
            >
          </button><i>·</i>
          {#if ctl.linkTotals}
            <span
              title="Of which content-link issues: {ctl.linkTotals
                .brokenLinks} errors, {ctl.linkTotals
                .linkWarnings} warnings — see the Validate tab"
              ><i class="fa-sharp-duotone fa-regular fa-link" aria-hidden="true"
              ></i>
              <b class:err={ctl.linkTotals.brokenLinks}
                >{ctl.linkTotals.brokenLinks}</b
              >+<b class:warn={ctl.linkTotals.linkWarnings}
                >{ctl.linkTotals.linkWarnings}</b
              ></span
            ><i>·</i>
          {/if}
          {#if ctl.parsed}<span>Clean <b class="ok">{ctl.cleanCount}</b></span
            >{/if}
        </div>
      {/if}
    </div>
    <div class="head-actions">
      <!-- Only on the bare Builder: an open file or a new source has Save. -->
      {#if !ctl.fileParam && !ctl.repoFile && !ctl.isNew}
        <Button
          data-action="new-source"
          onclick={ctl.newSource}
          title="Start an empty brew in the editor with _meta prefilled."
        >
          New homebrew source
        </Button>
      {/if}
      {#if file}
        <Menu
          size="regular"
          items={actions}
          label="Actions for {ctl.fileName}"
        />
      {/if}
      <Button
        data-action="conversion-wizard"
        onclick={() => (ctl.dialog = 'wizard')}
        title="Convert pasted text into homebrew for this file with an AI model, or paste homebrew JSON to merge it in"
      >
        <i
          class="fa-sharp-duotone fa-regular fa-wand-magic-sparkles"
          aria-hidden="true"
        ></i>
        Conversion wizard
      </Button>
      {#if ctl.activeDrafts.length}
        <Button
          data-action="compare-prose"
          onclick={() => (ctl.dialog = 'prose')}
          title="Read the text this object was converted from beside its preview"
        >
          Compare with prose
        </Button>
      {/if}
      {#if ctl.canSave}
        <Button
          data-action="discard"
          onclick={ctl.discard}
          disabled={!ctl.dirty || ctl.saving}
          title={ctl.isNew
            ? 'Clear the new source from the editor without saving it'
            : `Put the editor back to the saved ${ctl.fileName} (Ctrl+Z undoes it)`}
        >
          Discard changes
        </Button>
        <Button
          variant="primary"
          data-action="save"
          onclick={ctl.save}
          disabled={!ctl.dirty || ctl.saving}
          title={ctl.isNew
            ? "Create the file in the homebrew folder, named after the first source's authors and full name (Ctrl+S)"
            : `Save the editor back to ${ctl.fileName} in the homebrew folder (Ctrl+S)`}
        >
          {ctl.saving ? 'Saving…' : 'Save'}
        </Button>
        <Button
          variant="outlined"
          data-action="deploy"
          onclick={ctl.deploy}
          disabled={ctl.deploying}
          title="Save any changes, then copy {ctl.fileName} to the deploy folders in Settings"
        >
          {ctl.deploying ? 'Deploying…' : 'Deploy'}
        </Button>
      {/if}
    </div>
  </div>
  <div class="head-status">
    {#if ctl.fileOrigin}
      <span class="open-file" title={ctl.fileName}>
        <i class="fa-sharp-duotone fa-regular fa-file-code" aria-hidden="true"
        ></i>
        <span class="open-file-name">{ctl.fileName}</span>
        <span class="open-file-origin">{ctl.fileOrigin}</span>
        {#if ctl.dirty}<Badge variant="warning">Unsaved</Badge>{/if}
        {#if ctl.repoFolder}<span class="open-file-origin"
            >· from the homebrew repo ({ctl.repoFolder})</span
          >{/if}
        {#if ctl.repoFile}<span class="open-file-origin"
            >· add it from Files to save or deploy it</span
          >{/if}
      </span>
    {:else}
      <p>
        Paste a full homebrew file to outline every object and surface
        validation issues, or a single entry to preview it.
      </p>
    {/if}
    {#if ctl.schemaStatus.state === 'fallback'}
      <StatusText
        class="head-note"
        variant="warning"
        title="Checked against each type's properties only: required properties and unknown keys, not values or nested entries"
        >Full schema checks are off: {ctl.schemaStatus.reason}.</StatusText
      >
    {/if}
    {#if working}
      <StatusText class="head-note">{working}</StatusText>
    {:else if ctl.note}
      <StatusText class="head-note" variant={ctl.note.ok ? 'ok' : 'error'}
        >{ctl.note.text}</StatusText
      >
      {#each ctl.note.warnings ?? [] as w (w)}
        <StatusText class="head-note" variant="warning">{w}</StatusText>
      {/each}
    {/if}
    <!-- With several worlds connected, the Foundry check asks for one. -->
    {#if files.checkErrors[file] && files.bridge.clients.length > 1}
      <div class="head-world">
        <SelectInput
          bind:value={files.clientId}
          aria-label="Which Foundry world to check"
        >
          {#each files.bridge.clients as c (c.clientId)}<option
              value={c.clientId}>{c.world}</option
            >{/each}
        </SelectInput>
        <Button
          size="small"
          data-action="check-world"
          disabled={!files.clientId || ctl.dirty || files.checking.has(file)}
          onclick={checkWorld}>Check this world</Button
        >
      </div>
    {/if}
    <div class="shortcut-hint">
      <button
        type="button"
        class="shortcut-hint-button"
        aria-describedby="parser-shortcuts"
      >
        <i class="fa-sharp-duotone fa-regular fa-keyboard" aria-hidden="true"
        ></i>
        Shortcuts
      </button>
      <div class="shortcut-hint-panel" id="parser-shortcuts" role="tooltip">
        <dl>
          {#each SHORTCUTS as [keys, what] (keys)}
            <dt>
              {#each keys.split('+') as k, i (i)}{#if i}+{/if}<kbd>{k}</kbd
                >{/each}
            </dt>
            <dd>{what}</dd>
          {/each}
        </dl>
        <p>
          <b>Templates:</b> in an array, press <kbd>Ctrl</kbd>+<kbd>Space</kbd>
          and pick a type (<code>list</code>, <code>vehicle</code>…). At the top
          level, pick an array name such as <code>vehicle</code> to start it with
          one template inside.
        </p>
      </div>
    </div>
  </div>
</header>

{#if files.exporting}
  <FoundryExportModal
    file={files.exporting}
    clients={files.bridge.clients}
    onclose={() => (files.exporting = null)}
  />
{/if}

{#if files.report}
  <FoundryReportModal
    report={files.report}
    onclose={() => (files.report = null)}
    onopen={files.openMatch}
  />
{/if}

<style>
  .parser-head {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    padding-block: 1.25rem 0.75rem;
    padding-inline: 2rem;
  }
  .head-title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem 1rem;
  }
  .parser-head h1 {
    margin: 0;
    font-size: var(--text-2xl);
  }
  .head-name {
    min-width: 0;
  }
  .parser-head p {
    margin: 0;
    margin-block-start: 0.25rem;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
  .head-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  /* Open file, stats and the last action's message share one line */
  .head-status {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 1.25rem;
    font-size: var(--text-xs);
  }
  .open-file {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    min-width: 0;
    color: var(--text-muted);
    font-size: var(--text-xs);
  }
  .open-file-name {
    color: var(--text-main);
    font-family: var(--font-mono);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--text-xs);
  }
  .open-file-origin {
    flex-shrink: 0;
  }
  .stats {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: var(--text-xs);
    color: var(--text-muted);
    white-space: nowrap;
  }
  .stats b {
    color: var(--text-main);
  }
  .stats b.err {
    color: var(--danger);
  }
  .stats b.warn {
    color: var(--warn);
  }
  .stats b.ok {
    color: var(--ok);
  }
  .stats i {
    color: var(--text-faint);
  }
  /* Errors and Warnings: one button that jumps to the next issue (Alt+E). */
  .stats-jump {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .stats-jump:disabled {
    cursor: default;
  }
  .stats-jump:not(:disabled):is(:hover, :focus-visible) span {
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }

  /* ── Parser Header - Foundry World ─────────────────────────────────────── */
  .head-world {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }

  /* Shortcuts popover, right-aligned on the status line */
  .shortcut-hint {
    position: relative;
    margin-inline-start: auto;
  }
  .shortcut-hint-button {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    padding-block: 0.125rem;
    padding-inline: 0.5rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: none;
    color: var(--text-muted);
    font: inherit;
    cursor: help;
  }
  .shortcut-hint-button:is(:hover, :focus-visible) {
    border-color: var(--border-strong);
    color: var(--text-main);
  }
  .shortcut-hint-panel {
    display: none;
    position: absolute;
    inset-block-start: 100%;
    inset-inline-end: 0;
    z-index: 20;
    inline-size: 24rem;
    padding: 0.75rem;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius);
    background: var(--bg-elevated);
    box-shadow: 0 0.5rem 1.5rem oklch(0% 0 0 / 40%);
    color: var(--text-main);
    font-size: var(--text-xs);
  }
  .shortcut-hint:is(:hover, :focus-within) .shortcut-hint-panel {
    display: block;
  }
  .shortcut-hint-panel dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 0.375rem 0.75rem;
    margin: 0;
  }
  .shortcut-hint-panel dt {
    white-space: nowrap;
  }
  .shortcut-hint-panel dd {
    margin: 0;
    color: var(--text-muted);
  }
  .shortcut-hint-panel p {
    margin: 0;
    margin-block-start: 0.75rem;
    padding-block-start: 0.625rem;
    border-block-start: 1px solid var(--border);
    color: var(--text-muted);
    font-size: inherit;
  }
  .shortcut-hint-panel kbd {
    padding-inline: 0.25rem;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    background: var(--bg-panel);
    font-family: var(--font-mono);
    font-size: var(--hm-text-2xs);
  }
</style>
