<!--
  HomebrewFileRow - one homebrew file in the Files list: its name, a byline of
  source, file name, authors, date, size and any newer upstream copy, and a
  line of what it holds. The name's link covers the row, so a click anywhere
  opens the file in the Builder. A badge says when it differs from the
  homebrew repo's copy, and Update brings in what the repo has since changed. Details expands the rest of its contents and each
  action's result. The actions (Parser, scan, lint, fix prompt, Foundry check,
  export and prepare, deploy, remove) are in the row's ⋮ menu, which a
  right-click on the row also opens. A file Build New Source made links back
  to its build, which says where it stands (Foundry, review).
  The results live in FilesPage so they survive a search.
-->
<script lang="ts">
  import { formatFileSize, formatLocalDate, formatNumber } from '#lib/util.ts';
  import { untrack } from 'svelte';
  import type { BrewState, HomebrewFiles } from '#lib/api/index.ts';
  import { contentsLine, otherContents } from '#lib/engine/brew-contents.ts';
  import type { FilesPage } from '#lib/state/files-page.svelte.ts';
  import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
  import { unreleased } from '#lib/state/unreleased.svelte.ts';
  import { goto } from '$app/navigation';
  import Menu, { type MenuItem } from '#lib/ui/Menu.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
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

  const status = $derived(page.repoStatus?.[f.file]);
  const renamed = $derived(
    !!status?.repoFile && status.repoFile.split('/').pop() !== f.file,
  );
  const update = $derived(page.updates[f.file]);
  const waiting = $derived(
    status?.state === 'edited' ? page.updateCount(f.file) : 0,
  );
  const canUpdate = $derived(
    !f.error && (waiting > 0 || status?.state === 'outdated'),
  );
  const updateNote = $derived(page.updateNotes[f.file]);
  const badge = $derived(
    status ? repoBadge(status.state, renamed, waiting) : null,
  );

  function repoBadge(state: BrewState, isRenamed: boolean, count: number) {
    switch (state) {
      case 'local':
        return {
          text: 'Local only',
          variant: 'default' as const,
          title: 'The homebrew repo has no such file: it exists only here.',
        };
      case 'edited':
        return {
          text: count
            ? `Edited · ${formatNumber(count)} ${count === 1 ? 'update' : 'updates'}`
            : 'Edited',
          variant: 'accent' as const,
          title:
            "Differs from the homebrew repo's copy. Prepare keeps it as it is; Update brings in what the repo has changed.",
        };
      case 'outdated':
        return {
          text: 'Outdated',
          variant: 'warning' as const,
          title: isRenamed
            ? "An older version of the homebrew repo's file, which has a different filename now. Update switches to it; Prepare can't."
            : "An older version of the homebrew repo's file, not edited here. Update it now, or the next Prepare will.",
        };
      default:
        return null;
    }
  }

  const others = $derived(otherContents(f.counts));
  const contents = $derived(
    contentsLine(f.counts) ||
      others.map((c) => `${formatNumber(c.count)} ${c.label}`).join(' · ') ||
      'No recognized entities',
  );

  /** The byline's "Repo updated" goes by dates alone, so it only shows when
   * the badge and the update check can't say. */
  const guessing = $derived(
    !status ||
      (!!update && !['waiting', 'upToDate'].includes(update.outcome)),
  );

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
          text: upstream && guessing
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

  const changes = $derived(page.repoChanges[f.file]);

  // Compared only once the details are open: it reads both copies in full.
  $effect(() => {
    if (open && status?.state === 'edited')
      untrack(() => void page.loadRepoChanges(f.file));
  });

  // Each action that reads the file needs it to be valid JSON. While one runs,
  // its item says so and waits.
  const busy = (set: { has(file: string): boolean }) => set.has(f.file);
  const parserHref = $derived(`/parser?file=${encodeURIComponent(f.file)}`);
  const actions = $derived<MenuItem[]>([
    {
      label: 'Open in Parser',
      action: 'open-parser',
      icon: 'fa-brackets-curly',
      onselect: () => goto(parserHref),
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
    <div class="file-text">
      <a class="fname" href={parserHref} data-action="open-file" title={f.file}
        >{f.name}</a
      >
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
      {#if f.error}
        <StatusText class="file-contents" variant="error" title={f.error}
          >Invalid JSON: {f.error}</StatusText
        >
      {:else}
        <span class="file-contents">{contents}</span>
      {/if}
    </div>
    {#if badge}
      <Badge class="file-badge" variant={badge.variant} title={badge.title}
        >{badge.text}</Badge
      >
    {/if}
    {#if canUpdate}
      <Button
        size="small"
        class="file-update"
        data-action="update-from-repo"
        aria-label="Update {f.name} from the homebrew repo"
        disabled={page.updating.has(f.file)}
        onclick={() => page.update(f.file)}
        >{page.updating.has(f.file) ? 'Updating…' : 'Update'}</Button
      >
    {/if}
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
    <Button
      size="small"
      variant="text"
      class="file-details-toggle"
      data-action="toggle-details"
      aria-expanded={open}
      aria-label="Details for {f.name}"
      onclick={() => page.toggleRow(f.file)}>Details</Button
    >
    <Menu bind:this={menu} items={actions} label="Actions for {f.name}" />
  </div>
  {#if open}
    <div class="file-detail">
      {#if updateNote}
        <div class="update-note">
          <StatusText variant={updateNote.ok ? 'ok' : 'error'}
            >{updateNote.text}</StatusText
          >
          {#if updateNote.undo !== undefined}
            <Button
              size="small"
              variant="text"
              data-action="undo-update"
              disabled={page.updating.has(f.file)}
              onclick={() => page.undoUpdate(f.file)}>Undo</Button
            >
          {/if}
        </div>
      {/if}
      {#if renamed}
        <div>In the homebrew repo as <code>{status?.repoFile}</code></div>
      {/if}
      {#if status?.state === 'edited'}
        <div>
          {#if !changes}
            Comparing with the repo's copy…
          {:else if 'error' in changes}
            <StatusText variant="error"
              >Couldn't compare with the repo's copy: {changes.error}</StatusText
            >
          {:else if changes.types.length}
            Differs from the repo: {changes.types.join(', ')}
          {:else}
            Only its formatting differs from the repo's copy.
          {/if}
        </div>
        {#if !update}
          <div>Checking for updates from the repo…</div>
        {:else if update.outcome === 'upToDate'}
          <div>Has everything in the repo's copy but your edits.</div>
        {:else if update.outcome === 'tooDifferent'}
          <div>
            Too different from the repo's copy to update: it looks like a
            separate conversion.
          </div>
        {:else if update.outcome === 'noHistory'}
          <StatusText as="div" variant="warning"
            >Can't check for updates: the homebrew repo's history couldn't be
            read.</StatusText
          >
        {:else if update.outcome === 'failed'}
          <StatusText as="div" variant="error"
            >Couldn't check for updates: {update.error}</StatusText
          >
        {/if}
      {/if}
      {#if others.length}
        <div class="fcounts">
          {#each others as c (c.key)}
            <Badge prefix={formatNumber(c.count)} suffix={c.label} />
          {/each}
        </div>
      {:else if !f.error && status?.state !== 'edited' && !renamed}
        <div class="muted">Nothing beyond the types listed above.</div>
      {/if}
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
  .file-line {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding-block: var(--space-1) var(--hm-space-1-5);
    padding-inline: var(--file-pad-inline) var(--space-1);
    font-size: var(--text-sm);
  }
  .file-line:hover {
    background: var(--bg-hover);
  }
  /* The name's link covers the row, so what has its own click or tooltip sits
     above it. */
  .fname::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: var(--radius-sm);
  }
  .fname:focus-visible {
    outline: none;
  }
  .fname:focus-visible::after {
    outline: 1px solid var(--gold);
    outline-offset: -1px;
  }
  .file-line
    :global(
      :is(
        .file-badge,
        .file-update,
        .file-build,
        .file-details-toggle,
        .menu-trigger
      )
    ),
  .fmeta-upstream {
    position: relative;
    z-index: 1;
  }
  .file-line :global(:is(.file-badge, .file-build)) {
    flex: none;
    white-space: nowrap;
  }
  .file-text {
    flex: 1;
    min-inline-size: 0;
    display: flex;
    flex-direction: column;
    gap: var(--hm-space-0-5);
  }
  .file-text :global(.file-contents) {
    overflow: hidden;
    font-size: var(--text-xs);
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .fname {
    color: var(--text-main);
    text-decoration: none;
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

  .file-detail {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding-block: var(--space-1) var(--space-3);
    padding-inline: var(--file-pad-inline);
    font-size: var(--text-xs);
    color: var(--text-muted);
  }
  .file-detail code {
    font-size: inherit;
  }
  .update-note {
    display: flex;
    align-items: center;
    gap: var(--space-2);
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
