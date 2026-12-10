<!--
  GetStartedCard - the Dashboard's "Get started" checklist: a row per page a
  new user should visit, each with its link and a dismiss button, and Dismiss
  all beside the heading above the card. Gone once every row is dismissed.
  Which rows show is kept by state/get-started. The Foundry row also carries
  the switch that turns Foundry integration on or off; off, its link goes and
  every Foundry view in the app and on the site hides.
-->
<script lang="ts">
  import type { GetStarted } from '#lib/state/get-started.svelte.ts';
  import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
  import { errorText } from '#lib/util.ts';
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Link from '#lib/ui/Link.svelte';
  import Panel from '#lib/ui/Panel.svelte';
  import RowCard from '#lib/ui/RowCard.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';

  let {
    progress,
    done = [],
  }: {
    progress: GetStarted;
    /** Ids of steps already done, such as the site reskin being on. */
    done?: readonly string[];
  } = $props();

  let switching = $state(false);
  let switchError = $state('');

  async function setFoundry(on: boolean) {
    switching = true;
    switchError = '';
    try {
      await foundryEnabled.save(on);
    } catch (e) {
      switchError = errorText(e);
    } finally {
      switching = false;
    }
  }
</script>

{#if progress.steps.length}
  <div class="get-started-head">
    <h2 id="get-started-heading">Get started</h2>
    <Button
      size="small"
      variant="text"
      data-action="dismiss-all"
      onclick={() => progress.dismissAll()}
    >
      <i class="fa-sharp-duotone fa-regular fa-xmark" aria-hidden="true"></i>
      Dismiss all
    </Button>
  </div>
  <Panel flush class="get-started" aria-labelledby="get-started-heading">
    {#each progress.steps as step (step.id)}
      {@const isDone = done.includes(step.id)}
      <RowCard>
        <div class="get-started-text">
          <span class="get-started-title">
            {step.title}
            {#if isDone}
              <Badge variant="accent">Applied</Badge>
            {:else if step.recommended}
              <Badge>Recommended</Badge>
            {/if}
          </span>
          {#if step.foundrySwitch && !foundryEnabled.on}
            <span class="get-started-note"
              >Off: Foundry views here and the site's Send to Foundry buttons
              are hidden. Turn it back on here or in Settings.</span
            >
          {:else}
            <span class="get-started-note">{step.text}</span>
          {/if}
          {#if step.foundrySwitch && switchError}
            <StatusText variant="error">{switchError}</StatusText>
          {/if}
        </div>
        <div class="get-started-actions">
          {#if step.foundrySwitch}
            <label class="get-started-switch">
              <input
                type="checkbox"
                data-action="toggle-foundry"
                checked={foundryEnabled.on}
                disabled={switching}
                onchange={(e) => setFoundry(e.currentTarget.checked)}
              />
              I use Foundry VTT
            </label>
          {/if}
          {#if !step.foundrySwitch || foundryEnabled.on}
            <Link href={step.href}>
              <i
                class="fa-sharp-duotone fa-regular {step.icon}"
                aria-hidden="true"
              ></i>
              {step.action}
            </Link>
          {/if}
          <Button
            size="small"
            variant="text"
            aria-label="Dismiss {step.title}"
            title="Dismiss"
            onclick={() => progress.dismiss(step.id)}
          >
            <i class="fa-sharp-duotone fa-regular fa-xmark" aria-hidden="true"
            ></i>
          </Button>
        </div>
      </RowCard>
    {/each}
  </Panel>
{/if}

<style>
  /* ── Get Started - Head ────────────────────────────────────────────────── */
  /* Above the card, spaced like the Dashboard's Content Overview heading. */
  .get-started-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-3);
    margin-block-end: var(--hm-space-2-5);

    h2 {
      margin: 0;
    }
  }

  /* ── Get Started - Rows ────────────────────────────────────────────────── */
  /* About 6px tighter top and bottom than a standard row. */
  :global(.get-started) {
    --row-card-padding-block: var(--hm-space-2-5);
  }

  .get-started-text {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .get-started-title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    color: var(--text-main);
    font-size: var(--text-base);
    font-weight: var(--font-weight-medium);
  }

  .get-started-note {
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  /* ── Get Started - Foundry Switch ──────────────────────────────────────── */
  .get-started-switch {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--text-main);
    font-size: var(--text-sm);
    white-space: nowrap;
    cursor: pointer;

    input {
      margin: 0;
    }
  }

  /* ── Get Started - Actions ─────────────────────────────────────────────── */
  .get-started-actions {
    display: flex;
    align-items: center;
    justify-content: end;
    gap: var(--hm-space-1-5);
  }

  @media (max-width: 720px) {
    .get-started-actions {
      justify-content: start;
    }
  }
</style>
