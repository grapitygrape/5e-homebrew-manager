<!--
  SetupDownloadStep — Step 3: git detection, ZIP fallback when git is missing,
  per-repo sync progress rows, and the Download / update all trigger.
-->
<script lang="ts">
  import Bar from '#lib/ui/Bar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import StepStatus, {
    STEP_LABELS,
  } from '#lib/components/deploy/StepStatus.svelte';
  import { openExternalTarget, type SetupDraft } from '#lib/api/index.ts';
  import {
    gitProgressParts,
    zipUrl,
    type SetupPage,
  } from '#lib/state/setup-page.svelte.ts';

  interface Props {
    page: SetupPage;
    draft: SetupDraft;
  }

  let { page, draft }: Props = $props();
</script>

{#if page.git === null}
  <div class="setup-no-git">
    <p>
      <strong>Git needs to be installed on your machine.</strong>
      <a href="https://git-scm.com/install/">Install it</a> and press Re-check, or
      download each repo as a ZIP, extract it, and pick that folder in the Folders
      step. Updating then means downloading again.
    </p>
    <div class="setup-actions">
      <Button
        size="small"
        onclick={() => openExternalTarget('https://git-scm.com/downloads')}
      >
        Get Git
      </Button>
      <Button size="small" variant="outlined" onclick={page.checkGit}
        >Re-check</Button
      >
    </div>
    <ul class="setup-zip-links">
      {#each page.activeRepos as r (r.id)}
        {#if draft.repos[r.id].url.trim()}
          <li>
            <Button
              size="small"
              variant="text"
              onclick={() => openExternalTarget(zipUrl(draft.repos[r.id].url))}
            >
              {r.label} ZIP
            </Button>
          </li>
        {/if}
      {/each}
    </ul>
  </div>
{/if}

<div class="setup-repo-rows">
  <div class="setup-repo-row setup-repo-columns">
    <span>Repo</span>
    <span>Status</span>
  </div>
  {#each page.activeRepos as r (r.id)}
    {@const run = page.runs[r.id]}
    {@const status = page.rowStatus(r.id)}
    <div class="setup-repo-row">
      <StepStatus state={status.state} label={STEP_LABELS[status.state]} />
      <div class="setup-repo-head">
        <strong>{r.label}</strong>
        <code>{draft.repos[r.id].path || 'no folder set'}</code>
      </div>
      {#if run?.state === 'running'}
        {@const progress = gitProgressParts(run.message)}
        <div class="setup-repo-progress" title={run.message}>
          <Bar value={run.percent ?? 0} variant="live" />
          <div class="setup-repo-progress-text">
            <span>{progress.phase}</span>
            {#if progress.transfer}<span>{progress.transfer}</span>{/if}
          </div>
        </div>
      {:else}
        <StatusText
          class="setup-repo-status"
          variant={status.state === 'failed' ? 'error' : 'default'}
        >
          {status.text}
        </StatusText>
      {/if}
    </div>
  {/each}
</div>

{#if page.git === undefined}
  <p class="setup-git-note">Looking for git…</p>
{:else if page.git}
  <div class="setup-actions setup-download-actions">
    <Button
      variant="primary"
      data-action="sync-all"
      disabled={page.syncing}
      onclick={page.syncAll}
    >
      {page.syncing ? 'Working…' : 'Download / update all'}
    </Button>
    <span class="setup-git-note">Git installed at v{page.git}</span>
  </div>
{/if}
{#if page.quickError}
  <StatusText as="p" variant="error">{page.quickError}</StatusText>
{/if}

<style>
  .setup-no-git {
    margin-block-end: var(--space-4);
    padding: var(--space-3);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);

    & p {
      margin-block: 0 var(--hm-space-2-5);
    }
  }

  .setup-zip-links {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-block: var(--hm-space-2-5) 0;
    padding: 0;
    list-style: none;
  }

  /* ── Download - Repo rows ─────────────────────────────────────────────── */
  /* One row per repo, like the Deploy steps: status glyph, name and folder,
     then a one-line status or the progress bar. */
  .setup-repo-rows {
    margin-block-end: var(--space-4);
    border-block: 1px solid var(--border);
  }

  .setup-repo-row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) 16rem;
    column-gap: var(--space-3);
    align-items: center;
    min-block-size: 2.25rem;
    padding-block: var(--space-1);
    font-size: var(--text-sm);
  }

  .setup-repo-row + .setup-repo-row {
    border-block-start: 1px solid var(--border);
  }

  .setup-repo-row :global(.setup-repo-status) {
    color: var(--text-muted);
  }

  .setup-repo-row :global(.status-text-error) {
    color: var(--danger);
  }

  /* Column labels, styled like the app's table headers. */
  .setup-repo-columns {
    min-block-size: 0;
    color: var(--text-faint);
    font-size: var(--text-xs);
    font-weight: var(--font-weight-semibold);
    letter-spacing: var(--tracking-wide);
    text-transform: uppercase;

    & span:first-child {
      grid-column: 1 / 3;
    }
  }

  /* ── Download - Actions ───────────────────────────────────────────────── */
  .setup-download-actions {
    align-items: center;
  }

  .setup-git-note {
    margin-block: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  /* ── Download - Progress ──────────────────────────────────────────────── */
  .setup-repo-progress {
    display: grid;
    gap: var(--space-1);
    min-inline-size: 0;
  }

  /* Phase on the start, size and speed on the end; never wraps. */
  .setup-repo-progress-text {
    display: flex;
    justify-content: space-between;
    gap: var(--space-2);
    color: var(--text-muted);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;

    & span {
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  /* ── Download - Repo name and folder ──────────────────────────────────── */
  .setup-repo-head {
    display: flex;
    align-items: baseline;
    gap: var(--hm-space-2-5);
    min-inline-size: 0;

    & code {
      overflow: hidden;
      color: var(--text-faint);
      font-size: var(--text-xs);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
</style>
