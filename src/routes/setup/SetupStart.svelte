<!--
  SetupStart — the first-run screen: whether you use Foundry (the same switch
  as Settings and the Dashboard), then deploy with the defaults in one press
  (first and biggest, with what it does and the checks it needs), or customize
  through the steps, or set up later.
-->
<script lang="ts">
  import { goto } from '$app/navigation';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import type { SetupDraft } from '#lib/api/index.ts';
  import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
  import {
    SETUP_STEPS,
    type SetupPage,
  } from '#lib/state/setup-page.svelte.ts';

  interface Props {
    page: SetupPage;
    draft: SetupDraft;
  }

  let { page, draft }: Props = $props();

  const CHECK_ICON = {
    ok: 'fa-check',
    failed: 'fa-triangle-exclamation',
    pending: 'fa-spinner-third fa-spin',
  };
  const checkState = (ok?: boolean) =>
    ok === undefined ? 'pending' : ok ? 'ok' : 'failed';
</script>

<div class="setup-start">
  <!-- Saves as it's clicked; finishing setup keeps it. -->
  <div class="setup-start-foundry">
    <label class="setup-start-foundry-switch">
      <input
        type="checkbox"
        data-action="toggle-foundry"
        checked={foundryEnabled.on}
        disabled={foundryEnabled.saving}
        onchange={(e) => foundryEnabled.change(e.currentTarget.checked)}
      />
      I use Foundry VTT
    </label>
    <p class="setup-start-foundry-note">
      {#if foundryEnabled.on}
        Shows the Foundry bridge and world views, and the site's Send to
        Foundry buttons.
      {:else}
        Foundry views and the site's Send to Foundry buttons stay hidden. You
        can turn this on later in Settings.
      {/if}
    </p>
    {#if foundryEnabled.error}
      <StatusText as="p" class="setup-start-foundry-error" variant="error">
        {foundryEnabled.error}
      </StatusText>
    {/if}
  </div>

  <div class="setup-start-card">
    <Button
      variant="primary"
      class="setup-start-deploy"
      data-action="quick-start"
      disabled={!page.quickReady || page.syncing}
      onclick={page.quickStart}
    >
      <i class="fa-sharp-duotone fa-regular fa-rocket-launch" aria-hidden="true"
      ></i>
      Get started and set up the site
    </Button>
    {#if draft.parent && draft.siteDeployFolders[0]}
      <p class="setup-start-where">
        Downloads the repos to <code>{draft.parent}</code>
        and deploys the site to <code>{draft.siteDeployFolders[0]}</code>.
      </p>
    {/if}
    <ul class="setup-start-checks">
      {#each page.quickChecks as c (c.label)}
        {@const state = checkState(c.ok)}
        <li class="setup-start-check setup-start-check-{state}">
          <i
            class="fa-sharp-duotone fa-regular {CHECK_ICON[state]}"
            aria-hidden="true"
          ></i>
          {c.label}
        </li>
      {/each}
    </ul>
    {#if !page.quickReady && page.quickBlocker}
      <StatusText as="p" class="setup-start-blocker" variant="warning">
        {page.quickBlocker}
      </StatusText>
    {/if}
  </div>

  <div class="setup-start-or">or</div>

  <Button
    class="setup-start-custom"
    data-action="customize"
    onclick={() => (page.customizing = true)}
  >
    <i class="fa-sharp-duotone fa-regular fa-sliders" aria-hidden="true"></i>
    Customize install
  </Button>
  <ol class="setup-start-steps">
    {#each SETUP_STEPS as step (step)}<li>{step}</li>{/each}
  </ol>

  <Button variant="text" data-action="later" onclick={() => goto('/')}
    >Set up later</Button
  >
</div>

<style>
  /* ── Setup Start - Layout ─────────────────────────────────────────────── */
  /* One column: the default deploy first and biggest, then the alternatives. */
  .setup-start {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    max-inline-size: 32rem;
    margin-inline: auto;
    padding-block: var(--space-2) var(--space-8);
    text-align: center;
  }

  /* ── Setup Start - Foundry switch ─────────────────────────────────────── */
  .setup-start-foundry {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin-block-end: var(--space-4);
    padding: var(--hm-space-2-5) var(--space-4);
    border-radius: var(--radius-sm);
    background: var(--bg-field);
    text-align: start;
  }

  .setup-start-foundry-switch {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--text-main);
    font-size: var(--text-sm);
    font-weight: var(--font-weight-medium);
    cursor: pointer;

    input {
      margin: 0;
    }
  }

  .setup-start-foundry-note {
    margin: 0;
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  .setup-start :global(.setup-start-foundry-error) {
    margin: 0;
    font-size: var(--text-xs);
  }

  /* ── Setup Start - Defaults card ──────────────────────────────────────── */
  .setup-start-card {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-5);
    border-radius: var(--radius);
    background:
      radial-gradient(
        28rem 10rem at 0 0,
        color-mix(in oklab, var(--gold) 8%, transparent),
        transparent 70%
      ),
      var(--panel-bg);
    box-shadow:
      var(--panel-shadow),
      inset 0 0 0 1px color-mix(in oklab, var(--gold) 16%, transparent);
  }

  /* Prominent through size and a soft drop, not a glow. */
  .setup-start :global(.setup-start-deploy) {
    gap: var(--hm-space-2-5);
    min-block-size: 3rem;
    border-radius: var(--hm-space-2-5);
    font-size: var(--text-lg);
    font-weight: var(--font-weight-semibold);
    box-shadow:
      inset 0 1px 0 color-mix(in oklab, white 40%, transparent),
      0 6px 18px -8px color-mix(in oklab, var(--gold) 70%, transparent);
  }

  .setup-start :global(.setup-start-deploy:disabled) {
    box-shadow: none;
  }

  .setup-start-where {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);

    code {
      font-size: inherit;
    }
  }

  .setup-start-checks {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-1) var(--space-4);
    margin: 0;
    padding: var(--hm-space-2-5) var(--space-4);
    border-radius: var(--radius-sm);
    background: var(--bg-field);
    list-style: none;
    text-align: start;
  }

  .setup-start-check {
    display: flex;
    align-items: baseline;
    gap: var(--hm-space-1-5);
    color: var(--text-muted);
    font-size: var(--text-xs);

    i {
      inline-size: 1rem;
      text-align: center;
    }
  }

  .setup-start-check-ok i {
    color: var(--ok);
  }

  .setup-start-check-failed {
    color: var(--text-main);

    i {
      color: var(--warn);
    }
  }

  .setup-start :global(.setup-start-blocker) {
    margin: 0;
    font-size: var(--text-xs);
  }

  /* ── Setup Start - Other choices ──────────────────────────────────────── */
  .setup-start-or {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-block: var(--space-5) var(--space-4);
    color: var(--text-faint);
    font-size: var(--text-xs);

    &::before,
    &::after {
      content: '';
      flex: 1;
      block-size: 1px;
      background: var(--border);
    }
  }

  .setup-start :global(.setup-start-custom) {
    min-block-size: 2.5rem;
    font-size: var(--text-base);
  }

  .setup-start-steps {
    display: flex;
    justify-content: center;
    gap: var(--space-2);
    margin: var(--space-2) 0 var(--space-4);
    padding: 0;
    list-style: none;
    color: var(--text-faint);
    font-size: var(--text-xs);

    li + li::before {
      content: '›';
      margin-inline-end: var(--space-2);
    }
  }
</style>
