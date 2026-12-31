<!--
  OutlinePane — the Parser's right-hand pane, its tabs:
  - Outline (Preview for a bare entry): search, and the tree grouped by
    type. Rows that use `_copy`/`_versions` carry an
    icon whose tooltip says what they build from.
  - Preview (brew files): the object under the editor cursor, rendered
    (ObjectPreviewPane).
  - Validate: Fix issues (FixIssuesDialog; a wand on an object or an issue
    opens it for that alone), then ChecksPanel (homebrew repo checks, Submission)
    around the schema and link issues of every flagged object (click to jump
    to the spot in the editor).
  - Foundry (with Foundry on and Send to Foundry released): cards for the entry
    under the cursor, to pick images, prepare it, send it, find its copies in
    the world and update it there (FoundryTabPane). Its state is kept here, so an open card
    survives a look at another tab.
  All document state lives in the ParserController; the tab, filter and which
  rows have their issues expanded are this pane's own. Preview opens first.
  When the page is scrolled down so the panes fill the window (`fillsWindow`),
  the tab bar gets a Collapse button that scrolls back up (`oncollapse`).
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import { extractGroup, extractPropName } from '#lib/engine/audit/index.ts';
  import { downloadBlob, toggleSet } from '#lib/util.ts';
  import type {
    LinkIssue,
    NodeLinkIssues,
    ParsedNode,
  } from '#lib/engine/audit/index.ts';
  import {
    entityLabel,
    inheritNote,
    keyOf,
    pageOf,
    type ParserController,
  } from '#lib/state/parser-controller.svelte.ts';
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import ChecksPanel from '#lib/components/checks/ChecksPanel.svelte';
  import EntityLabel from './EntityLabel.svelte';
  import IssueItem from './IssueItem.svelte';
  import PreviewPane from './PreviewPane.svelte';
  import ObjectPreviewPane from './ObjectPreviewPane.svelte';
  import FoundryTabPane from './foundry-tab/FoundryTabPane.svelte';
  import { unreleased } from '#lib/state/unreleased.svelte.ts';
  import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
  import {
    foundryIcons,
    type FoundryIcons,
  } from '#lib/state/foundry-icons.svelte.ts';
  import { objectAt } from '#lib/engine/foundry/send-rows.ts';
  import { FoundryTab } from '#lib/state/foundry-tab.svelte.ts';
  import { sendPageFor } from '#lib/state/send-page.svelte.ts';

  let {
    ctl,
    tab: picked = $bindable('preview'),
    at = '',
    fillsWindow = false,
    oncollapse,
    devTools,
    icons = foundryIcons,
  }: {
    ctl: ParserController;
    tab?: 'nav' | 'preview' | 'validate' | 'foundry';
    /** An entry of Send to Foundry, by its row's id, to go to and open Update of; read once. */
    at?: string;
    fillsWindow?: boolean;
    oncollapse?: () => void;
    /** Show dev-only parts; defaults to the unreleased flag, tests set it. */
    devTools?: boolean;
    icons?: FoundryIcons;
  } = $props();

  // Picking images is unreleased: a release build or Settings > Developer hides it.
  const dev = $derived(devTools ?? unreleased.on);
  // The icon index only exists on the dev server.
  $effect(() => {
    if (dev && foundryEnabled.on) void icons.load();
  });
  const iconIndex = $derived(dev && icons.index?.configured ? icons.index : null);
  const showsFoundry = $derived(
    !ctl.isEntry && foundryEnabled.on && unreleased.shows('send'),
  );
  // Read once: a new source that gets its file isn't about it.
  let toOpen = untrack(() => at);
  let toShow = toOpen;
  // Made when the tab is first drawn, and again when a new source gets its file.
  const foundryTab = $derived.by(() => {
    const file = ctl.fileParam;
    return untrack(() => {
      const made = new FoundryTab({
        page: file ? sendPageFor(file) : null,
        saveFirst: ctl.saveFirst,
        changeFile: ctl.changeFields,
      });
      if (toOpen) made.openAt(toOpen);
      toOpen = '';
      return made;
    });
  });
  // The editor goes there too, once it and the tab have both read the file.
  $effect(() => {
    if (!toShow || !showsFoundry) return;
    const rows = foundryTab.page?.rows;
    const nodes = ctl.parsed?.nodes;
    if (!rows?.length || !nodes) return;
    const node = objectAt(rows, toShow, nodes);
    toShow = '';
    if (node) untrack(() => ctl.navigateTo(node));
  });

  // A bare entry has no separate Preview tab: its first tab is the preview.
  // A hidden Foundry tab falls back to Preview.
  const tab = $derived(
    picked === 'foundry' && !showsFoundry
      ? 'preview'
      : ctl.isEntry && picked === 'preview'
        ? 'nav'
        : picked,
  );
  let filter = $state('');
  let expanded = $state(new Set<string>());
  let collapsed = $state(new Set<string>());

  function toggleGroup(type: string): void {
    collapsed = toggleSet(collapsed, type);
  }

  // Save one group as its own brew file: same _meta, only this type's objects.
  function downloadGroup(type: string, roots: ParsedNode[]): void {
    if (!ctl.docRecord) return;
    const doc = extractGroup(ctl.docRecord, roots);
    downloadBlob(
      `${JSON.stringify(doc, null, 2)}\n`,
      `${ctl.fileName.replace(/\.json$/i, '')} (${type}).json`,
    );
  }

  const linkFor = (n: ParsedNode): NodeLinkIssues | undefined =>
    ctl.linkIssues.get(keyOf(n));

  const filteredNodes = $derived.by(() => {
    const q = filter.toLowerCase().trim();
    if (!q || !ctl.parsed) return [];
    return ctl.parsed.nodes.filter(
      (n) =>
        (n.entity.name ?? '').toLowerCase().includes(q) ||
        n.type.toLowerCase().includes(q),
    );
  });

  // Every node with any issue, in file order, for the Validate tab.
  interface IssueEntry {
    node: ParsedNode;
    key: string;
    errors: string[];
    warnings: string[];
    linkErrors: LinkIssue[];
    linkWarnings: LinkIssue[];
  }
  const issueList = $derived.by((): IssueEntry[] => {
    if (!ctl.parsed) return [];
    const out: IssueEntry[] = [];
    for (const n of ctl.parsed.nodes) {
      const li = ctl.linkIssues.get(keyOf(n));
      const linkErrors = li?.errors ?? [];
      const linkWarnings = li?.warnings ?? [];
      if (
        n.errors.length +
          n.warnings.length +
          linkErrors.length +
          linkWarnings.length ===
        0
      )
        continue;
      out.push({
        node: n,
        key: keyOf(n),
        errors: n.errors,
        warnings: n.warnings,
        linkErrors,
        linkWarnings,
      });
    }
    return out;
  });

  /** Open Fix issues for one object, or one issue of it. */
  function fix(node: ParsedNode, issue?: string): void {
    ctl.openFix({
      type: node.type,
      entityIdx: node.entityIdx,
      name: entityLabel(node),
      ...(issue === undefined ? {} : { issue }),
    });
  }

  function toggleIssues(node: ParsedNode): void {
    expanded = toggleSet(expanded, keyOf(node));
  }

  const issueCounts = (n: ParsedNode) => {
    const li = linkFor(n);
    const linkErr = li?.errors.length ?? 0;
    const linkWarn = li?.warnings.length ?? 0;
    return {
      err: n.errors.length,
      warn: n.warnings.length,
      linkErr,
      linkWarn,
      clean: !n.errors.length && !n.warnings.length && !linkErr && !linkWarn,
    };
  };
</script>

<div class="outline-pane">
  <div class="tabs" role="tablist">
    <button
      class="tab"
      class:on={tab === 'nav'}
      role="tab"
      aria-selected={tab === 'nav'}
      onclick={() => (picked = 'nav')}
      >{ctl.isEntry ? 'Preview' : 'Outline'}</button
    >
    {#if !ctl.isEntry}
      <button
        class="tab"
        class:on={tab === 'preview'}
        role="tab"
        aria-selected={tab === 'preview'}
        title="The object under the editor cursor, as the site, Obsidian or Discord would show it"
        onclick={() => (picked = 'preview')}>Preview</button
      >
    {/if}
    <button
      class="tab"
      class:on={tab === 'validate'}
      role="tab"
      aria-selected={tab === 'validate'}
      title="Schema and link issues, plus the homebrew repo's submission checks and collisions"
      onclick={() => (picked = 'validate')}
    >
      Validate
      {#if ctl.totalErrors + ctl.totalWarnings > 0}<Badge
          variant={ctl.totalErrors ? 'danger' : 'warning'}
          class="tab-count">{ctl.totalErrors + ctl.totalWarnings}</Badge
        >{/if}
    </button>
    {#if showsFoundry}
      <button
        class="tab"
        class:on={tab === 'foundry'}
        role="tab"
        aria-selected={tab === 'foundry'}
        data-action="foundry-tab"
        title="Prepare the entry under the editor cursor for Foundry, send it, and update it there"
        onclick={() => (picked = 'foundry')}>Foundry</button
      >
    {/if}
    {#if fillsWindow && oncollapse}
      <button
        class="tabs-collapse"
        data-action="collapse-panes"
        title="Scroll back up to the toolbar"
        aria-label="Collapse"
        onclick={oncollapse}
      >
        <i class="fa-sharp-duotone fa-regular fa-compress" aria-hidden="true"
        ></i>
      </button>
    {/if}
  </div>
  <div class="outline-card" role="tabpanel">
    {#if tab === 'nav'}
      {#if !ctl.isEntry}
        <div class="outline-tools">
          <TextInput
            class="filter"
            placeholder="Search…"
            bind:value={filter}
            aria-label="Search the outline"
          />
        </div>
      {/if}
    {:else if tab === 'validate' && ctl.parsed && !ctl.parseError && !ctl.isEntry}
      <div class="outline-tools">
        <Button
          class="outline-tool-button"
          data-action="fix-issues"
          onclick={() => ctl.openFix()}
          disabled={!ctl.docRecord}
          title="A prompt listing every problem, the entities' JSON and their guides: run it with your agent, or copy it to a model, then review the fixes"
        >
          <i
            class="fa-sharp-duotone fa-regular fa-wand-magic-sparkles"
            aria-hidden="true"
          ></i>
          Fix issues
        </Button>
      </div>
    {/if}
    <div class="outline-body">
      {#if tab === 'foundry' && (ctl.fileParam || ctl.parsed)}
        <FoundryTabPane {ctl} tab={foundryTab} index={iconIndex} />
      {:else if ctl.parseError}
        <div class="msg err">{ctl.parseError}</div>
      {:else if ctl.isEntry}
        {#if tab === 'validate'}
          {#if ctl.fileIssues.length}
            {@render fileIssueList('entry')}
          {:else}
            <EmptyState>
              {ctl.schemaStatus.state === 'ready'
                ? 'The entry matches the schema.'
                : 'Entries are only checked with the full schema.'}
            </EmptyState>
          {/if}
        {:else}
          <PreviewPane {ctl} />
        {/if}
      {:else if !ctl.parsed}
        <EmptyState>
          Paste a homebrew file on the left to see an outline here.
        </EmptyState>
      {:else if tab === 'preview'}
        <ObjectPreviewPane {ctl} />
      {:else if tab === 'validate'}
        <ChecksPanel
          raw={ctl.docText}
          file={ctl.fileParam || ctl.repoFile}
          run={ctl.validateRuns}
        >
          {@render objectIssues()}
        </ChecksPanel>
      {:else if filter.trim()}
        {#each filteredNodes as node (keyOf(node))}
          {@render row(node)}
        {/each}
        {#if filteredNodes.length === 0}<EmptyState>
            No objects match the search.
          </EmptyState>{/if}
      {:else}
        {#each ctl.groups as [type, roots] (type)}
          {@const open = !collapsed.has(type)}
          <div class="group-head">
            <button
              class="group-toggle"
              aria-expanded={open}
              onclick={() => toggleGroup(type)}
            >
              <i
                class="fa-sharp-duotone fa-regular {open
                  ? 'fa-chevron-down'
                  : 'fa-chevron-right'}"
                aria-hidden="true"
              ></i>
              <span>{type}</span><span class="count"
                >{roots.length}
                {roots.length === 1 ? 'object' : 'objects'}</span
              >
            </button>
            <button
              class="group-download"
              title="Download the {type} objects as JSON, with this file's _meta"
              aria-label="Download {type} JSON"
              onclick={() => downloadGroup(type, roots)}
            >
              <i
                class="fa-sharp-duotone fa-regular fa-download"
                aria-hidden="true"
              ></i>
            </button>
          </div>
          {#if open}
            {#each roots as node (keyOf(node))}
              {@render tree(node)}
            {/each}
          {/if}
        {/each}
      {/if}
    </div>
  </div>
</div>

<!-- The Validate tab's schema and link issues, every flagged object in file
     order. ChecksPanel places it between the repo checks and Submission. -->
{#snippet objectIssues()}
  <section class="object-issues" aria-labelledby="validate-objects">
    <h3 class="section-label" id="validate-objects">Schema and link validation</h3>
    {#if issueList.length === 0 && ctl.fileIssues.length === 0 && ctl.fileWarnings.length === 0}
      <EmptyState>
        No errors or warnings - every object is clean. <i
          class="fa-sharp-duotone fa-regular fa-check"
          aria-hidden="true"
        ></i>
      </EmptyState>
    {:else}
      {#if ctl.fileIssues.length || ctl.fileWarnings.length}{@render fileIssueList(
          'file',
        )}{/if}
      {#each issueList as entry (entry.key)}
        <div
          class="e-head"
          role="button"
          tabindex="0"
          onclick={() => ctl.navigateTo(entry.node)}
          onkeydown={(e) => e.key === 'Enter' && ctl.navigateTo(entry.node)}
        >
          <EntityLabel type={entry.node.type} name={entityLabel(entry.node)} />
          <span class="e-counts">
            {#if entry.errors.length + entry.linkErrors.length}<Badge
                variant="danger"
                >{entry.errors.length + entry.linkErrors.length}</Badge
              >{/if}
            {#if entry.warnings.length + entry.linkWarnings.length}<Badge
                variant="warning"
                >{entry.warnings.length + entry.linkWarnings.length}</Badge
              >{/if}
          </span>
          <button
            class="e-fix"
            data-action="fix-object"
            title="Fix only {entityLabel(entry.node)}"
            aria-label="Fix only {entityLabel(entry.node)}"
            onclick={(e) => {
              e.stopPropagation();
              fix(entry.node);
            }}
            onkeydown={(e) => e.stopPropagation()}
          >
            <i
              class="fa-sharp-duotone fa-regular fa-wand-magic-sparkles"
              aria-hidden="true"
            ></i>
          </button>
        </div>
        {@render nodeIssues(
          entry.node,
          entry.errors,
          entry.warnings,
          entry.linkErrors,
          entry.linkWarnings,
          false,
        )}
      {/each}
    {/if}
  </section>
{/snippet}

{#snippet fileIssueList(label: string)}
  <div class="e-head">
    <EntityLabel
      type={label}
      name={label === 'entry' ? 'Schema' : 'Outside any object'}
    />
    <span class="e-counts">
      {#if ctl.fileIssues.length}<Badge variant="danger"
          >{ctl.fileIssues.length}</Badge
        >{/if}
      {#if ctl.fileWarnings.length}<Badge variant="warning"
          >{ctl.fileWarnings.length}</Badge
        >{/if}
    </span>
  </div>
  {#each ctl.fileIssues as fi, i (i)}
    <IssueItem
      severity="err"
      html={fi.html}
      onactivate={() => ctl.jumpTo(fi.from, fi.to)}
    />
  {/each}
  {#each ctl.fileWarnings as fw, i (i)}
    <IssueItem
      severity="warn"
      html={fw.html}
      onactivate={() => ctl.jumpTo(fw.from, fw.to)}
    />
  {/each}
{/snippet}

<!-- One object's issues. The Errors tab lists errors, then link errors, then
     warnings, then link warnings; an expanded row lists both link kinds last. -->
{#snippet nodeIssues(
  node: ParsedNode,
  errors: string[],
  warnings: string[],
  linkErrors: LinkIssue[],
  linkWarnings: LinkIssue[],
  inset: boolean,
)}
  {#each errors as msg, i (i)}
    <IssueItem
      severity="err"
      html={msg}
      {inset}
      onactivate={() => ctl.gotoIssue(node, i, msg)}
      onfix={() => fix(node, ctl.issueText(node, i, msg))}
    />
  {/each}
  {#if !inset}{@render linkIssueItems(node, linkErrors, 'err', inset)}{/if}
  {#each warnings as msg, i (i)}
    <IssueItem
      severity="warn"
      html={msg}
      {inset}
      onactivate={() => ctl.navigateTo(node, extractPropName(msg))}
      onfix={() => fix(node, msg.replace(/<[^>]+>/g, ''))}
    />
  {/each}
  {#if inset}{@render linkIssueItems(node, linkErrors, 'err', inset)}{/if}
  {@render linkIssueItems(node, linkWarnings, 'warn', inset)}
{/snippet}

{#snippet linkIssueItems(
  node: ParsedNode,
  issues: LinkIssue[],
  severity: 'err' | 'warn',
  inset: boolean,
)}
  {#each issues as li, i (i)}
    <IssueItem
      {severity}
      link
      html={li.msg}
      title={li.plain}
      {inset}
      onactivate={() => ctl.navigateTo(node, li.at)}
      onfix={() => fix(node, li.plain)}
    />
  {/each}
{/snippet}

{#snippet tree(node: ParsedNode)}
  {@render row(node)}
  {#each node.children as child (keyOf(child))}
    {@render tree(child)}
  {/each}
{/snippet}

{#snippet row(node: ParsedNode)}
  {@const b = issueCounts(node)}
  {@const li = linkFor(node)}
  {@const inherits = inheritNote(node)}
  <div
    class="row"
    class:has-error={b.err || b.linkErr}
    class:has-warning={!b.err && !b.linkErr && (b.warn || b.linkWarn)}
    class:active={ctl.activeKey === keyOf(node)}
    style="padding-left: {node.depth * 16 + 10}px"
    role="button"
    tabindex="0"
    onclick={() => ctl.navigateTo(node)}
    onkeydown={(e) => e.key === 'Enter' && ctl.navigateTo(node)}
  >
    <EntityLabel type={node.type} name={entityLabel(node)} />
    {#if inherits}<span
        class="r-inherits"
        role="img"
        title={inherits}
        aria-label={inherits}
        ><i class="fa-sharp-duotone fa-regular fa-clone" aria-hidden="true"
        ></i></span
      >{/if}
    {#if pageOf(node)}<span class="r-page" title="Page {pageOf(node)}"
        >p{pageOf(node)}</span
      >{/if}
    <span class="r-badges">
      {#if b.err}<Badge
          variant="danger"
          prefix={b.err}
          suffix={b.err === 1 ? 'error' : 'errors'}
          class="badge-click"
          role="button"
          tabindex={0}
          onclick={(e) => {
            e.stopPropagation();
            toggleIssues(node);
          }}
        />{/if}
      {#if b.warn}<Badge
          variant="warning"
          prefix={b.warn}
          suffix={b.warn === 1 ? 'warning' : 'warnings'}
          class="badge-click"
          role="button"
          tabindex={0}
          onclick={(e) => {
            e.stopPropagation();
            toggleIssues(node);
          }}
        />{/if}
      {#if b.linkErr || b.linkWarn}<Badge
          variant={b.linkErr ? 'danger' : 'warning'}
          class="badge-click"
          title="Broken content links"
          role="button"
          tabindex={0}
          onclick={(e) => {
            e.stopPropagation();
            toggleIssues(node);
          }}>{b.linkErr + b.linkWarn}</Badge
        >{/if}
      {#if b.clean}<span class="b-ok"
          ><i class="fa-sharp-duotone fa-regular fa-check" aria-hidden="true"
          ></i></span
        >{/if}
    </span>
  </div>
  {#if expanded.has(keyOf(node))}
    <div class="issues" style="padding-left: {node.depth * 16 + 28}px">
      {@render nodeIssues(
        node,
        node.errors,
        node.warnings,
        li?.errors ?? [],
        li?.warnings ?? [],
        true,
      )}
    </div>
  {/if}
{/snippet}

<style>
  .outline-pane {
    display: flex;
    flex-direction: column;
    min-block-size: 0;
  }

  /* ── Outline - Folder Tabs ──────────────────────────────────────────────── */
  /* The tabs sit on the page; the active one takes the card's top colour and
     reaches down over the card's top edge, so it reads as the card's tab. */
  .tabs {
    --tab-pad-block: 0.4375rem;
    --tab-overlap: 0.25rem;

    position: relative;
    z-index: 1;
    display: flex;
    align-items: end;
    gap: 0.125rem;
    padding-inline: var(--space-3);
  }
  .tab {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    padding-block: var(--tab-pad-block);
    padding-inline: 0.875rem;
    font: inherit;
    font-size: var(--text-sm);
    color: var(--text-muted);
    background: transparent;
    border: none;
    border-start-start-radius: var(--radius-sm);
    border-start-end-radius: var(--radius-sm);
    cursor: pointer;
  }
  .tab:hover {
    color: var(--text-main);
    background: var(--bg-hover);
  }
  .tab.on {
    margin-block-end: calc(-1 * var(--tab-overlap));
    padding-block-end: calc(var(--tab-pad-block) + var(--tab-overlap));
    color: var(--text-main);
    background: var(--panel-bg-top);
    box-shadow: var(--panel-lip);
  }
  .tabs :global(.tab-count) {
    font-size: var(--text-xs);
  }
  .tabs-collapse {
    align-self: center;
    margin-inline-start: auto;
    padding-block: 0.25rem;
    padding-inline: 0.5rem;
    font-size: var(--text-sm);
    color: var(--text-faint);
    background: transparent;
    border: none;
    border-radius: var(--radius-sm);
    cursor: pointer;
  }
  .tabs-collapse:hover {
    color: var(--text-main);
    background: var(--bg-hover);
  }

  /* ── Outline - Card ─────────────────────────────────────────────────────── */
  .outline-card {
    flex: 1;
    min-block-size: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--panel-bg);
    border-radius: var(--radius);
    box-shadow: var(--panel-shadow);
  }
  /* Tab actions (Fix issues) and the Outline search */
  .outline-tools {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding-block: 0.75rem 0.25rem;
    padding-inline: 0.75rem;
  }
  .outline-tools :global(:is(.filter, .outline-tool-button)) {
    inline-size: 100%;
  }
  .outline-body {
    flex: 1;
    overflow-y: auto;
    padding-block: 0.375rem;
  }

  .group-head {
    display: flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.5rem 0.875rem 0.25rem;
    font-size: var(--text-xs);
    text-transform: uppercase;
    letter-spacing: var(--tracking-wide);
    color: var(--text-faint);
  }
  .group-head .count {
    margin-inline-start: auto;
    text-transform: none;
    letter-spacing: var(--tracking-normal);
  }
  .group-toggle,
  .group-download {
    padding: 0;
    font: inherit;
    letter-spacing: inherit;
    color: inherit;
    background: none;
    border: none;
    cursor: pointer;
  }
  .group-toggle {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 0.375rem;
    text-transform: inherit;
    text-align: start;
  }
  .group-toggle i {
    inline-size: 0.75rem;
  }
  .group-download {
    padding-inline: 0.25rem;
  }
  .group-toggle:hover,
  .group-download:hover {
    color: var(--text-main);
  }

  .row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.25rem 0.75rem;
    cursor: pointer;
    border-left: 0.125rem solid transparent;
  }
  .row:hover {
    background: var(--bg-hover);
  }
  .row.active {
    background: var(--bg-elevated);
    border-left-color: var(--gold);
  }
  .row.has-error {
    border-left-color: var(--danger);
  }
  .row.has-warning {
    border-left-color: var(--warn);
  }
  .r-badges {
    display: flex;
    gap: 0.25rem;
    flex-shrink: 0;
  }
  .r-badges :global(.badge-click) {
    cursor: pointer;
    font-size: var(--hm-text-2xs);
  }
  .b-ok {
    color: var(--ok);
    font-size: var(--text-xs);
  }
  .r-inherits {
    flex-shrink: 0;
    font-size: var(--hm-text-2xs);
    color: var(--text-faint);
    cursor: help;
  }
  .r-page {
    flex-shrink: 0;
    font-size: var(--hm-text-2xs);
    font-variant-numeric: tabular-nums;
    color: var(--text-faint);
  }

  /* ── Outline - Validate Schema and Links ────────────────────────────────── */
  .section-label {
    margin: 0;
    padding-block: 0.25rem;
    padding-inline: 0.875rem;
    font-size: var(--text-xs);
    font-weight: normal;
    text-transform: uppercase;
    letter-spacing: var(--tracking-wide);
    color: var(--text-faint);
  }
  .e-head {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.75rem 0.25rem;
    cursor: pointer;
    margin-top: 0.25rem;
    border-top: 1px solid var(--border);
  }
  .e-head:first-of-type {
    border-top: none;
    margin-top: 0;
  }
  .e-head:hover {
    background: var(--bg-hover);
  }
  .e-counts {
    display: flex;
    gap: 0.25rem;
    flex-shrink: 0;
  }
  .e-counts :global(.badge) {
    font-size: var(--hm-text-2xs);
  }
  .e-fix {
    margin-inline-start: auto;
    padding-block: 0.125rem;
    padding-inline: 0.5rem;
    font-size: var(--text-xs);
    color: var(--text-faint);
    background: none;
    border: none;
    cursor: pointer;
  }
  .e-fix:is(:hover, :focus-visible) {
    color: var(--gold);
  }

  .object-issues {
    padding-block-start: 0.5rem;
    border-block-start: 1px solid var(--border);
  }

  .issues {
    padding-right: 0.75rem;
    padding-bottom: 0.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
  }
  .msg.err {
    color: var(--danger);
    padding: 0.75rem;
    font-size: var(--text-sm);
  }

  @media (max-width: 860px) {
    .outline-pane {
      display: none;
    }
  }
</style>
