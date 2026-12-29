<!--
  Homebrew Builder (Phase 2).

  A CodeMirror 6 JSON editor on the left, a validated/nested outline on the right,
  kept in sync both ways. The *logic* (collect arrays → validate → nest → link
  audit) lives in the pure, tested engine; ParserController
  (lib/state/parser-controller.svelte.ts) owns the editor, the parse pipeline
  and the position cache that maps outline rows ↔ editor offsets, and
  lib/editor/parser-cm.ts holds the CodeMirror decorations.

  - ParserToolbar: title, stats, file and prompt actions (Save changes /
    Discard changes for a working-folder file or a new source from
    ?new=1), status line.
  - RepoEditWarning: on the first edit to a file that came from the homebrew
    repo, says it will stop getting the repo's updates.
  - OutlinePane: the Outline tab (Conversion wizard, search, the object tree)
    and the Validate tab: Fix issues, the homebrew repo's CI rules +
    collisions for the whole document (POST /api/lint with the editor text),
    every object's schema and link issues, and where to submit the file. And
    the Foundry tab: the entry under the cursor, to prepare and send. With
    ?at=<entry> the page opens there, on that entry's Update card.
  - CompactOutline: every object's name, small, left of the editor; shown
    only when the Parser is wider than 1100px.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { replaceState } from '$app/navigation';
  import { ParserController } from '#lib/state/parser-controller.svelte.ts';
  import HomebrewWizard from '#lib/components/parser/HomebrewWizard.svelte';
  import FixIssuesDialog from '#lib/components/parser/FixIssuesDialog.svelte';
  import ProseCompareDialog from '#lib/components/parser/ProseCompareDialog.svelte';
  import ParserToolbar from '#lib/components/parser/ParserToolbar.svelte';
  import OutlinePane from '#lib/components/parser/OutlinePane.svelte';
  import CompactOutline from '#lib/components/parser/CompactOutline.svelte';
  import RepoEditWarning from '#lib/components/parser/RepoEditWarning.svelte';
  import Banner from '#lib/ui/Banner.svelte';
  import Button from '#lib/ui/Button.svelte';

  const ctl = new ParserController({
    file: page.url.searchParams.get('file') ?? '',
    repo: page.url.searchParams.get('repo') ?? '',
    startNew: page.url.searchParams.has('new'),
    // Point the URL at the saved file, so a reload opens it, not a new source.
    onCreated: (file) =>
      replaceState(`/parser?file=${encodeURIComponent(file)}`, {}),
  });

  /** An entry a send left to the creator, from its link on Send to Foundry. */
  const at = page.url.searchParams.get('at') ?? '';

  // Here so the header's scan and lint can open Validate.
  let tab = $state<'nav' | 'preview' | 'validate' | 'foundry'>(
    at ? 'foundry' : 'preview',
  );
  function validate(): void {
    tab = 'validate';
    ctl.revalidate();
  }

  let editorEl: HTMLDivElement;

  // Expanded: <main> is scrolled to the end, so the panes fill the window
  // and the toolbar is tucked away above.
  let mainEl: HTMLElement | null = null;
  let expanded = $state(false);
  function measure(): void {
    if (!mainEl) return;
    const { scrollTop, clientHeight, scrollHeight } = mainEl;
    expanded = scrollTop > 0 && scrollTop + clientHeight >= scrollHeight - 2;
  }
  const collapse = () => mainEl?.scrollTo({ top: 0, behavior: 'smooth' });

  onMount(() => {
    const unmount = ctl.mount(editorEl);
    mainEl = editorEl.closest('main');
    mainEl?.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    measure();
    return () => {
      unmount();
      mainEl?.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  });
</script>

<section class="parser">
  <ParserToolbar {ctl} onvalidate={validate} />

  {#if ctl.diskChanged}
    <div class="disk-changed">
      <Banner
        tone="warn"
        text={`${ctl.fileName} changed on disk. Reload it, or keep your unsaved edits and overwrite it on Save.`}
      >
        <Button size="small" variant="primary" onclick={ctl.reloadFromDisk}
          >Reload</Button
        >
        <Button size="small" onclick={ctl.keepEdits}>Keep my edits</Button>
      </Banner>
    </div>
  {/if}

  {#if ctl.repoWarning && ctl.repoFolder}
    <RepoEditWarning
      folder={ctl.repoFolder}
      onclose={() => (ctl.repoWarning = false)}
    />
  {/if}

  {#if ctl.dialog === 'wizard'}
    <HomebrewWizard {ctl} />
  {:else if ctl.dialog === 'fix'}
    <FixIssuesDialog {ctl} />
  {:else if ctl.dialog === 'prose'}
    <ProseCompareDialog {ctl} />
  {/if}

  <div class="panes" class:expanded>
    <CompactOutline {ctl} />

    <div class="editor-pane">
      <div class="cm-host" bind:this={editorEl}></div>
    </div>

    <OutlinePane
      {ctl}
      bind:tab
      {at}
      fillsWindow={expanded}
      oncollapse={collapse}
    />
  </div>
</section>

<style>
  .parser {
    container: parser / inline-size;
    display: flex;
    flex-direction: column;
  }

  /* ── Parser - Disk Change Banner ────────────────────────────────────────── */
  .disk-changed {
    padding-block-start: var(--space-2);
    padding-inline: var(--space-3);
  }

  /* ── Parser - Panes ─────────────────────────────────────────────────────── */
  /* The editor card and the outline card float on the page background. The
     panes are one viewport tall and scroll inside, so scrolling <main> down
     tucks the header away and scrolling back up brings it back. */
  .panes {
    flex: none;
    block-size: 100vh;
    display: grid;
    grid-template-columns: 1fr 380px;
    grid-template-rows: minmax(0, 1fr);
    gap: var(--space-4);
    padding-block: var(--space-2) var(--space-4);
    padding-inline: var(--space-2);
  }
  .panes > :global(.compact-outline) {
    display: none;
  }
  /* Room to spare: add the compact outline as a column left of the editor. */
  @container parser (width > 1100px) {
    .panes:has(> :global(.compact-outline)) {
      grid-template-columns: 12rem 1fr 380px;
    }
    .panes > :global(.compact-outline) {
      display: flex;
    }
    /* No gap between the outline and the editor; the editor takes the space. */
    .panes:has(> :global(.compact-outline)) > .editor-pane {
      margin-inline-start: calc(-1 * var(--space-4));
    }
  }
  .editor-pane {
    min-inline-size: 0;
    min-block-size: 0;
    display: flex;
  }
  .cm-host {
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
  :global(.cm-host .cm-editor) {
    height: 100%;
    font-size: var(--text-xs);
    line-height: var(--line-height-normal);
  }

  /* editor decoration classes (applied via CM Decoration, see lib/editor/parser-cm.ts) */
  :global(.cm-hb-highlighted) {
    background-color: hsl(38 56% 50% / 0.1);
  }
  :global(.cm-hb-highlighted-strong) {
    background-color: hsl(38 56% 50% / 0.22);
  }
  :global(.cm-hb-error-line) {
    background-color: hsl(2 70% 56% / 0.13);
  }
  :global(.cm-hb-warning-line) {
    background-color: hsl(38 80% 56% / 0.12);
  }
  :global(.cm-hb-ref) {
    background-color: hsl(210 40% 60% / 0.08);
    border-radius: 0.25rem;
  }
  :global(.cm-hb-ref-tag) {
    color: hsl(210 60% 70%);
  }
  :global(.cm-hb-ref-source) {
    color: var(--text-faint);
  }
  :global(.cm-hb-link-broken) {
    background-color: hsl(2 70% 56% / 0.2);
    text-decoration: underline wavy hsl(2 70% 60%);
    text-underline-offset: 0.25rem;
    border-radius: 0.25rem;
  }
  :global(.cm-hb-link-warn) {
    background-color: hsl(38 80% 56% / 0.16);
    text-decoration: underline wavy hsl(38 80% 56%);
    text-underline-offset: 0.25rem;
    border-radius: 0.25rem;
  }
  :global(.hb-link-tip) {
    max-width: 380px;
    padding: 0.375rem 0.625rem;
    font-size: var(--text-xs);
    line-height: var(--line-height-snug);
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
  }
  :global(.hb-link-tip.error) {
    border-left: 0.25rem solid var(--danger);
  }
  :global(.hb-link-tip.warning) {
    border-left: 0.25rem solid var(--warn);
  }

  @media (max-width: 860px) {
    .panes {
      grid-template-columns: 1fr;
    }
  }
</style>
