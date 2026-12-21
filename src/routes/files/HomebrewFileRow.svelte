<!--
  HomebrewFileRow - one homebrew file in the Files list: a one-line toggle
  (name, then a byline of source, file name, authors, date, size and any
  newer upstream copy), expanding to its entity counts and each action's
  result. The actions (Parser, scan, lint, fix prompt, Foundry check, export and
  prepare, deploy, remove) are in the row's ⋮ menu, which a right-click on the
  row also opens.
  A double-click opens the file in the Parser. A file Build New Source made
  links back to its build, which says where it stands (Foundry, review).
  The results live in FilesPage so they survive a search.
-->
<script lang="ts">
  import { formatFileSize, formatLocalDate, formatNumber } from '#lib/util.ts';
  import type { HomebrewFiles } from '#lib/api/index.ts';
  import type { FilesPage } from '#lib/state/files-page.svelte.ts';
  import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
  import { unreleased } from '#lib/state/unreleased.svelte.ts';
  import { goto } from '$app/navigation';
  import Menu, { type MenuItem } from '#lib/ui/Menu.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import Badge from '#lib/ui/Badge.svelte';
  import SourceTag from '#lib/components/SourceTag.svelte';
  import Link from '#lib/ui/Link.svelte';
  import { listingState, type BuildListing } from '#lib/engine/build/index.ts';
  import CheckIssueList from '#lib/components/checks/CheckIssueList.svelte';
  import ScanSummary from './ScanSummary.svelte';

  type FileRow = HomebrewFiles['homebrew']['files'][number];
  type Upstream = HomebrewFiles['upstream'][string];

  let {
    f,
    build,
    upstream,
    canDeploy,
    page,
    showUnreleased,
  }: {
    f: FileRow;
    /** The Build New Source run that made this file, if one did. */
    build?: BuildListing;
    /** The homebrew repo's newer copy of this file, if there is one. */
    upstream?: Upstream;
    canDeploy: boolean;
    page: FilesPage;
    /** Offer Export to Foundry and Prepare for Foundry; tests set it, the app follows state/unreleased. */
    showUnreleased?: boolean;
  } = $props();

  const offerUnreleased = $derived(showUnreleased ?? unreleased.on);

  type BylinePart = {
    kind: 'source' | 'file' | 'authors' | 'date' | 'size' | 'upstream';
    text: string;
  };

  const byline = $derived(
    (
      [
        // The brew's own source id; SourceTag draws it as its prefix.
        { kind: 'source', text: f.sources[0]?.json ?? '' },
        { kind: 'file', text: f.file },
        { kind: 'authors', text: f.authors },
        { kind: 'date', text: formatLocalDate(f.mtime) },
        { kind: 'size', text: formatFileSize(f.size) },
        {
          kind: 'upstream',
          text: upstream
            ? `Repo updated ${formatLocalDate(upstream.updated * 1000)}`
            : '',
        },
      ] satisfies BylinePart[]
    ).filter((p) => p.text),
  );

  /** Hover text for the upstream warning: what's newer and why it matters. */
  const upstreamTitle = $derived(
    upstream
      ? `The homebrew repo's ${upstream.folder}/${f.file} changed on ${formatLocalDate(upstream.updated * 1000)}, after this copy (${formatLocalDate(upstream.local * 1000)}). Update this copy from the repo before fixing it, or the fixed file will undo upstream's changes.`
      : '',
  );

  const open = $derived(page.expanded.has(f.file));
  const s = $derived(page.scans[f.file]);

  // Each action that reads the file needs it to be valid JSON. While one runs,
  // its item says so and waits.
  const busy = (set: { has(file: string): boolean }) => set.has(f.file);
  const openInParser = () =>
    goto(`/parser?file=${encodeURIComponent(f.file)}`);
  const actions = $derived<MenuItem[]>([
    {
      label: 'Open in Parser',
      action: 'open-parser',
      icon: 'fa-brackets-curly',
      onselect: openInParser,
    },
    {
      label: busy(page.scanning) ? 'Scanning…' : 'Scan for errors',
      action: 'scan',
      icon: 'fa-magnifying-glass',
      disabled: !!f.error || busy(page.scanning),
      onselect: () => page.scan(f.file),
    },
    {
      label: busy(page.linting) ? 'Linting…' : 'Submission lint',
      action: 'lint',
      icon: 'fa-list-check',
      title:
        "Run the homebrew repo's contribution checks (_meta, timestamps, file name, sources, edition, dependencies) and list this file's collisions",
      disabled: !!f.error || busy(page.linting),
      onselect: () => page.lint(f.file),
    },
    {
      label: busy(page.prompting) ? 'Copying…' : 'Copy fixes',
      action: 'copy-fixes',
      icon: 'fa-clipboard',
      title:
        "Scan and lint this file, then copy a prompt listing every problem, the entities' JSON and the guides to follow, for a model to fix",
      disabled: !!f.error || busy(page.prompting),
      onselect: () => page.copyPrompt(f.file),
    },
    ...(foundryEnabled.on
      ? [
          {
            label: busy(page.checking) ? 'Checking…' : 'Check Foundry',
            action: 'check-foundry',
            icon: 'fa-dice-d20',
            title: page.bridge.connected
              ? 'Look for this file’s items, spells and features in the connected world'
              : 'Needs a Foundry world connected via the Homebrew Manager Bridge module',
            disabled:
              !!f.error || !page.bridge.connected || busy(page.checking),
            onselect: () => page.checkFoundry(f.file),
          },
        ]
      : []),
    ...(foundryEnabled.on && offerUnreleased
      ? [
          {
            label: 'Export to Foundry',
            action: 'export-foundry',
            icon: 'fa-file-export',
            title: page.bridge.connected
              ? 'Build Foundry documents from this file and write them into compendia in the connected world'
              : 'Needs a Foundry world connected via the Homebrew Manager Bridge module',
            disabled: !!f.error || !page.bridge.connected,
            onselect: () => page.exportToFoundry(f.file),
          },
          {
            label: 'Prepare for Foundry',
            action: 'prepare-foundry',
            icon: 'fa-wand-magic-sparkles',
            title:
              'Have Claude fill in the actions, saves and uses the Foundry export misses, and review what it proposes. Needs no world.',
            disabled: !!f.error,
            onselect: () =>
              goto(`/files/foundry-prep?file=${encodeURIComponent(f.file)}`),
          },
        ]
      : []),
    ...(canDeploy
      ? [
          {
            label: busy(page.deploying) ? 'Deploying…' : 'Deploy',
            action: 'deploy',
            icon: 'fa-rocket-launch',
            title:
              'Copy this file into the configured Foundry and/or Deployed homebrew folders, overwriting',
            disabled: !!f.error || busy(page.deploying),
            divider: true,
            onselect: () => page.deploy(f.file),
          },
        ]
      : []),
    {
      label: busy(page.removing) ? 'Removing…' : 'Remove',
      action: 'remove',
      icon: 'fa-trash-can',
      title:
        'Move this file into unused/ in the homebrew + Deployed homebrew folders and drop it from index.json',
      disabled: busy(page.removing),
      danger: true,
      divider: true,
      onselect: () => page.remove(f.file),
    },
  ]);

  let menu = $state<Menu>();

  function oncontextmenu(e: MouseEvent) {
    e.preventDefault();
    menu?.openAt(e.clientX, e.clientY);
  }
</script>

<div
  class="file-row"
  class:open
  class:invalid={!!f.error}
  role="group"
  aria-label={f.name}
  {oncontextmenu}
>
  <div class="file-line">
    <button
      type="button"
      class="file-toggle"
      aria-expanded={open}
      onclick={() => page.toggleRow(f.file)}
      ondblclick={openInParser}
    >
      <span class="chev" class:open aria-hidden="true">›</span>
      <span class="file-text">
        <span class="fname" title={f.file}>{f.name}</span>
        <span class="fmeta">
          {#each byline as part, i (part.kind)}
            {#if i}<span class="pipe" aria-hidden="true">|</span>{/if}<span
              class="fmeta-{part.kind}"
              >{#if part.kind === 'source'}<SourceTag
                  source={part.text}
                />{:else if part.kind === 'upstream'}<StatusText
                  variant="warning"
                  title={upstreamTitle}>{part.text}</StatusText
                >{:else}{part.text}{/if}</span
            >
          {/each}
        </span>
      </span>
    </button>
    {#if build}
      <Link
        size="small"
        variant="text"
        class="file-build"
        data-action="open-build"
        href="/build?file={encodeURIComponent(f.file)}"
        title="Built here with Build New Source: open the build to review it and send it to Foundry"
        >Built here · {listingState(build, () => '').pill}</Link
      >
    {/if}
    <Menu bind:this={menu} items={actions} label="Actions for {f.name}" />
  </div>
  {#if open}
    <div class="file-detail">
      <div class="fcounts">
        {#if f.error}
          <StatusText variant="error">Invalid JSON — {f.error}</StatusText>
        {:else if Object.keys(f.counts).length}
          {#each Object.entries(f.counts) as [k, n] (k)}
            <Badge prefix={formatNumber(n)} suffix={k} />
          {/each}
        {:else}
          <span class="muted">No recognized entities</span>
        {/if}
      </div>
      {#if page.checkErrors[f.file]}
        <StatusText as="div" class="scan" variant="error"
          >{page.checkErrors[f.file]}</StatusText
        >
      {/if}
      {#if page.deployNote[f.file]?.text}
        <StatusText
          as="div"
          class="scan"
          variant={page.deployNote[f.file].ok ? 'ok' : 'error'}
        >
          {page.deployNote[f.file].text}
        </StatusText>
      {/if}
      {#if page.promptNote[f.file]}
        <StatusText
          as="div"
          class="scan"
          variant={page.promptNote[f.file].ok ? 'ok' : 'error'}
        >
          {page.promptNote[f.file].text}
        </StatusText>
      {/if}
      {#if page.lints[f.file]}
        {@const l = page.lints[f.file]}
        <div class="scan">
          {#if 'error' in l}
            <StatusText variant="error">Lint failed — {l.error}</StatusText>
          {:else}
            <div class="lhead">
              <StatusText variant={l.lint.totals.errors ? 'error' : 'ok'}
                >{l.lint.totals.errors} CI
                {l.lint.totals.errors === 1
                  ? 'failure'
                  : 'failures'}</StatusText
              >
              ·
              <StatusText
                variant={l.lint.totals.warnings ? 'warning' : 'default'}
                >{l.lint.totals.warnings}
                {l.lint.totals.warnings === 1
                  ? 'warning'
                  : 'warnings'}</StatusText
              >
              {#if l.collisions.length}
                ·
                <StatusText variant="error"
                  >{l.collisions.length}
                  {l.collisions.length === 1
                    ? 'collision'
                    : 'collisions'}</StatusText
                >
              {/if}
              {#if l.lint.folder}
                · repo folder <code>{l.lint.folder}/</code>
              {/if}
            </div>
            <CheckIssueList
              issues={l.lint.issues.filter((i) => i.rule !== 'folder')}
              collisions={l.collisions}
            />
          {/if}
        </div>
      {/if}
      {#if s}
        <div class="scan">
          <ScanSummary scan={s} />
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .file-row {
    border-block-end: 1px solid var(--border);
    border-inline-start: 0.125rem solid transparent;
  }
  .file-row.open {
    border-inline-start-color: var(--gold);
  }
  .file-row.invalid {
    border-inline-start-color: var(--danger-mark);
  }
  /* The toggle takes the row; the ⋮ menu sits at its end. */
  .file-line {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    padding-inline-end: var(--space-1);
  }
  .file-line:hover {
    background: var(--bg-hover);
  }
  /* The link back to the build sits before the ⋮ menu and never wraps. */
  .file-line :global(.file-build) {
    flex: none;
    white-space: nowrap;
  }
  .file-toggle {
    display: flex;
    align-items: baseline;
    gap: var(--hm-space-1-5);
    inline-size: 100%;
    padding-block: 0.1875rem 0.3125rem;
    padding-inline: var(--file-pad-inline);
    background: none;
    border: none;
    border-radius: var(--radius-sm);
    color: var(--text-main);
    font: inherit;
    font-size: var(--text-sm);
    text-align: start;
    cursor: pointer;
  }
  .chev {
    flex: 0 0 var(--file-chev-size);
    color: var(--gold);
    transition: transform 0.12s;
  }
  .chev.open {
    transform: rotate(90deg);
  }
  .file-text {
    flex: 1;
    min-inline-size: 0;
    display: flex;
    flex-direction: column;
  }
  .fname {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .file-row.invalid .fname {
    color: var(--danger);
  }
  .fmeta {
    display: flex;
    align-items: center;
    min-width: 0;
    font-size: var(--text-xs);
    color: var(--text-muted);
    white-space: nowrap;
    overflow: hidden;
  }
  /* Only the authors give way; prefix, filename, date and size stay whole. */
  .fmeta > span {
    flex-shrink: 0;
  }
  .fmeta > .fmeta-authors {
    flex-shrink: 1;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .pipe {
    flex-shrink: 0;
    color: var(--text-faint);
    margin-inline: 0.5rem;
  }

  /* Expanded row: indented to line up with the name, past the chevron. The
     --file-* sizes come from the list (.flist on the Files page). */
  .file-detail {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding-block: var(--space-1) var(--space-3);
    padding-inline: calc(
        var(--file-pad-inline) + var(--file-chev-size) + var(--hm-space-1-5)
      )
      var(--file-pad-inline);
  }
  .fcounts {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    font-size: var(--text-xs);
  }
  .muted {
    color: var(--text-faint);
  }
  .scan {
    font-size: var(--text-xs);
    color: var(--text-muted);
    padding-top: 0.5rem;
    border-top: 1px solid var(--border);
  }
  .lhead {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.375rem;
    margin-bottom: 0.5rem;
  }
</style>
