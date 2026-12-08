<!--
  Setup — four-step first-run walkthrough (Repos, Folders, Download, Deployment).
  A first run opens on SetupStart, which can deploy with the defaults instead;
  Back from the first step returns there. A rerun from Settings shows Cancel
  in place of Back, which returns to Settings without saving.
  State and actions live in `state/setup-page.svelte.ts`. Nothing is saved until
  Finish; downloads in step 3 run as you go, and portable copies can import an
  existing installed setup via SetupImportBanner.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Panel from '#lib/ui/Panel.svelte';
  import Steps from '#lib/ui/Steps.svelte';
  import View from '#lib/ui/View.svelte';
  import ViewHeader from '#lib/ui/ViewHeader.svelte';
  import {
    SETUP_CARD_TITLES,
    SETUP_STEPS,
    SetupPage,
  } from '#lib/state/setup-page.svelte.ts';
  import SetupImportBanner from './SetupImportBanner.svelte';
  import SetupStart from './SetupStart.svelte';
  import SetupReposStep from './SetupReposStep.svelte';
  import SetupFoldersStep from './SetupFoldersStep.svelte';
  import SetupDownloadStep from './SetupDownloadStep.svelte';
  import SetupDeployStep from './SetupDeployStep.svelte';

  const page = new SetupPage();

  onMount(() => page.mount());
</script>

<View width="narrow" class="setup">
  <ViewHeader class={['setup-head', page.showStart && 'setup-head-start']}>
    <img src="/icons/192x192.png" alt="" />
    <div class="setup-head-text">
      <h1>Set up Homebrew tools</h1>
      <p>Your repos, where they live, and where your homebrew goes.</p>
    </div>
  </ViewHeader>

  {#if !page.desktop}
    <EmptyState>Setup runs in the desktop app.</EmptyState>
  {:else if page.loadError}
    <EmptyState variant="error"
      >Couldn't read the config: {page.loadError}</EmptyState
    >
  {:else if !page.draft || page.completed === undefined}
    <EmptyState>Reading the current config…</EmptyState>
  {:else}
    <SetupImportBanner {page} />

    {#if page.showStart}
      <SetupStart {page} draft={page.draft} />
    {:else}
      <Steps
        steps={SETUP_STEPS}
        current={page.step}
        canGoTo={(i) => page.canGoTo(i)}
        onselect={(i) => (page.step = i)}
      />

      <Panel class="setup-panel">
        <div class="setup-card-head">
          <h2>{SETUP_CARD_TITLES[page.step]}</h2>
          <div class="setup-nav">
            <!-- A rerun has the step list for going back, so this closes it. -->
            {#if page.completed}
              <Button
                variant="text"
                disabled={page.syncing || page.finishing}
                onclick={page.cancel}
              >
                Cancel
              </Button>
            {:else}
              <Button
                variant="text"
                disabled={!page.canGoBack}
                onclick={page.back}
              >
                Back
              </Button>
            {/if}
            {#if page.step < SETUP_STEPS.length - 1}
              <Button
                variant="primary"
                disabled={(page.step === 0 && !page.requiredUrlsSet) ||
                  page.syncing}
                onclick={() => page.step++}
              >
                Next
              </Button>
            {:else}
              <Button
                variant="primary"
                disabled={page.finishing}
                onclick={page.finish}
              >
                {page.finishing ? 'Saving…' : 'Finish'}
              </Button>
            {/if}
          </div>
        </div>

        {#if page.step === 0}
          <SetupReposStep {page} draft={page.draft} />
        {:else if page.step === 1}
          <SetupFoldersStep {page} draft={page.draft} />
        {:else if page.step === 2}
          <SetupDownloadStep {page} draft={page.draft} />
        {:else}
          <SetupDeployStep {page} draft={page.draft} />
        {/if}
      </Panel>
    {/if}
  {/if}
</View>

<style>
  /* ── Setup - Layout ───────────────────────────────────────────────────── */
  /* View caps each child's width but leaves it on the left; setup is a
     standalone flow, so centre the column in the window. */
  :global(.setup > *) {
    margin-inline: auto;
  }

  /* ── Setup - Header ───────────────────────────────────────────────────── */
  :global(.setup-head) {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-block-end: var(--space-5);

    img {
      inline-size: 3rem;
      block-size: 3rem;
      filter: drop-shadow(
        0 0 0.625rem color-mix(in oklab, var(--gold) 22%, transparent)
      );
    }
  }

  :global(.setup-head) .setup-head-text :global(p) {
    margin-block-end: 0;
  }

  /* The start screen centres everything under a larger logo. */
  :global(.setup-head-start) {
    flex-direction: column;
    text-align: center;

    img {
      inline-size: 4rem;
      block-size: 4rem;
    }
  }

  /* ── Setup - Step indicator ───────────────────────────────────────────── */
  :global(.setup) {
    --steps-space-after: var(--space-4);
  }

  /* ── Setup - Card header row ──────────────────────────────────────────── */
  .setup-card-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--hm-space-2-5);
    margin-block-end: var(--space-4);

    & h2 {
      margin: 0;
    }
  }

  .setup-nav {
    display: flex;
    gap: var(--space-2);
  }

  /* ── Setup - Shared across steps ──────────────────────────────────────── */
  :global(:where(.setup) .setup-intro) {
    margin-block: 0 var(--space-4);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  :global(:where(.setup) .setup-field) {
    margin-block-end: var(--space-4);
  }

  :global(:where(.setup) .setup-field label) {
    display: block;
    margin-block-end: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  :global(:where(.setup) .setup-field .text-input) {
    inline-size: 100%;
    font-family: var(--font-mono);
  }

  :global(.setup-note) {
    margin-block: var(--space-1) 0;
    font-size: var(--text-xs);
  }

  :global(:where(.setup) .setup-actions) {
    display: flex;
    gap: var(--hm-space-2-5);
  }
</style>
