<!--
  PreparePanel - Deploy step 1: what Prepare does, in order, each step ticked
  as the run reaches it, the Prepare button in the card head, and when it last
  ran. "Update and deploy" lives in the page header.
  Shared deploy styles (.deploy-lede, .action-row, .last-run,
  .faint-note) come from routes/deploy/+page.svelte.
-->
<script lang="ts">
  import Panel from '#lib/ui/Panel.svelte';
  import StepList from '#lib/ui/StepList.svelte';
  import PanelHead from '#lib/ui/PanelHead.svelte';
  import Button from '#lib/ui/Button.svelte';
  import type { DeployProgress } from '#lib/services/deploy-progress.ts';
  import { dateOf, type DeployPage } from '#lib/state/deploy-page.svelte.ts';
  import StepStatus, { STEP_LABELS } from './StepStatus.svelte';
  import RunLog from './RunLog.svelte';

  let { page }: { page: DeployPage } = $props();

  const supportedTag = $derived(
    page.supportedSite?.tag ||
      (page.supportedSite?.version ? `v${page.supportedSite.version}` : null),
  );
</script>

{#snippet stepStatus(progress: DeployProgress | null, id: string)}
  {#if progress}
    {@const state = progress.steps[id] ?? 'pending'}
    <StepStatus {state} label={STEP_LABELS[state]} />
  {/if}
{/snippet}

<Panel>
  <PanelHead>
    <h2>1. Prepare the build</h2>
    <div class="card-actions">
      <Button variant="outlined" disabled={!!page.busy} onclick={page.prepare}>
        Prepare deployment
      </Button>
    </div>
  </PanelHead>
  <p class="deploy-lede">
    Build an updated copy of the site for testing before publishing. In order, this will:
  </p>
  <StepList>
    <li>
      {@render stepStatus(page.prepareProgress, 'repos')}
      Update each repo to the version set in <a href="/sources">Source Data</a>.
      {#if page.siteMode === 'supported' && supportedTag}
        5e tracks the app-supported version ({supportedTag}).
      {:else if page.siteMode === 'latest'}
        5e is set to Latest upstream (advanced).
      {/if}
      {#if page.lockedRepos.length}
        Locked repos will not be updated: {page.lockedRepos.join(', ')}.
      {/if}
      {#if page.homebrewAnchored}
        The homebrew repo is locked to the version of the site it was released with.
      {/if}
    </li>
    <li>
      {@render stepStatus(page.prepareProgress, 'homebrew')}
      Refresh your homebrew files from 5e-homebrew, keeping any you've edited.
    </li>
    <li>
      {@render stepStatus(page.prepareProgress, 'reset')}
      Reset the 5e checkout, throwing away any edits made there by hand, then updates
      it.
    </li>
    <li>
      {@render stepStatus(page.prepareProgress, 'block')}
      Block any new content brew added since the last full update until you manually add it and confirm you own it in
      <a href="/blocklist">Choose Content</a>.
    </li>
    <li>
      {@render stepStatus(page.prepareProgress, 'index')}
      Rebuild the homebrew index.
    </li>
    <li>
      {@render stepStatus(page.prepareProgress, 'modules')}
      Apply the customizations switched on in
      <a href="/customize">Customize Site</a> ({page.enabledModules.length} of
      {page.modules.length}).
    </li>
    <li>
      {@render stepStatus(page.prepareProgress, 'worker')}
      Rebuild the service worker so browsers pick up the changes.
    </li>
    <li>
      {@render stepStatus(page.prepareProgress, 'preview')}
      Serve the result on the local server{page.previewUrl
        ? ` (${page.previewUrl})`
        : ''} to look over.
    </li>
  </StepList>
  <div class="action-row">
    {#if page.busy}
      <span class="faint-note">{page.busy}…</span>
    {/if}
    <span class="last-run">
      {#if page.review?.prepare}
        Last prepared: {dateOf(page.review.prepare.at)}{page.review.prepare
          .siteVersion
          ? ` · site v${page.review.prepare.siteVersion}`
          : ''}
      {:else}
        Not prepared yet
      {/if}
    </span>
  </div>
  <RunLog {page} place="prepare" />
</Panel>
