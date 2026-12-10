<!--
  GetStartedCard - the Dashboard's "Get started" checklist: a row per page a
  new user should visit, each with its link and a dismiss button, and Dismiss
  all beside the heading above the card. Gone once every row is dismissed.
  Which rows show is kept by state/get-started.
-->
<script lang="ts">
  import type { GetStarted } from '#lib/state/get-started.svelte.ts';
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Link from '#lib/ui/Link.svelte';
  import Panel from '#lib/ui/Panel.svelte';
  import RowCard from '#lib/ui/RowCard.svelte';

  let {
    progress,
    done = [],
  }: {
    progress: GetStarted;
    /** Ids of steps already done, such as the site reskin being on. */
    done?: readonly string[];
  } = $props();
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
          <span class="get-started-note">{step.text}</span>
        </div>
        <div class="get-started-actions">
          <Link href={step.href}>
            <i class="fa-sharp-duotone fa-regular {step.icon}" aria-hidden="true"
            ></i>
            {step.action}
          </Link>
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
