<!--
  SetupStart — the first-run screen: deploy with the defaults in one press, or
  customize through the steps, or close and set up later.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import Button from '$lib/ui/Button.svelte';
  import StatusText from '$lib/ui/StatusText.svelte';
  import type { SetupDraft } from '$lib/api';
  import type { SetupPage } from '$lib/state/setup-page.svelte.ts';

  interface Props {
    page: SetupPage;
    draft: SetupDraft;
  }

  let { page, draft }: Props = $props();
</script>

<div class="setup-start">
  <Button
    variant="primary"
    class="setup-start-deploy"
    disabled={!page.quickReady || page.syncing}
    onclick={page.quickStart}
  >
    Deploy site using default settings
  </Button>
  {#if page.quickReady}
    <p class="setup-start-where">
      Downloads the repos to <code>{draft.parent}</code> and deploys the site to
      <code>{draft.siteDeployFolders[0]}</code>.
    </p>
  {:else}
    <StatusText as="p" class="setup-start-where" variant="warning">
      {page.quickBlocker}
    </StatusText>
  {/if}

  <div class="setup-start-other">
    <Button variant="outlined" onclick={() => (page.customizing = true)}>
      Customize install
    </Button>
    <Button variant="text" onclick={() => goto('/')}>Close</Button>
  </div>
</div>

<style>
  /* ── Setup Start - Layout ─────────────────────────────────────────────── */
  .setup-start {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--space-4);
    max-inline-size: 36rem;
    margin-inline: auto;
    padding-block: var(--space-5);
    text-align: center;
  }

  /* ── Setup Start - Deploy button ──────────────────────────────────────── */
  .setup-start :global(.setup-start-deploy) {
    inline-size: 100%;
    padding-block: var(--space-5);
    font-size: var(--text-lg);
  }

  .setup-start :global(.setup-start-where) {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  /* ── Setup Start - Other choices ──────────────────────────────────────── */
  .setup-start-other {
    display: flex;
    gap: var(--space-2);
  }
</style>
