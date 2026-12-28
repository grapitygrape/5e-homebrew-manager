<!--
  ViewCard - the Foundry tab's View: every copy of the entry in the chosen
  world, where it is and what it is. A press opens it in Foundry. It writes
  nothing, so it works while a run or a send goes on.
  What was found, and when it's asked for, is lib/state/foundry-tab.svelte.ts.
-->
<script lang="ts">
  import OldModuleNote from '#lib/components/foundry-send/OldModuleNote.svelte';
  import { copyPlace } from '#lib/engine/foundry/found-copies.ts';
  import type { FoundryTab } from '#lib/state/foundry-tab.svelte.ts';
  import { radioactive } from '#lib/state/radioactive.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';

  let { tab }: { tab: FoundryTab } = $props();

  const world = $derived(tab.world);
  const copies = $derived(tab.copies);
  const unread = $derived(tab.unread);
</script>

{#if world}
  <div class="view-card">
    {#if tab.tooOldToView}
      <OldModuleNote />
    {:else}
      {#if tab.openProblem}
        <StatusText as="p" variant="error" role="status">
          {tab.openProblem}
        </StatusText>
      {/if}
      {#if tab.lookProblem}
        <StatusText as="p" variant="error" role="status">
          Couldn't look in {world.world}: {tab.lookProblem}
        </StatusText>
        <div>
          <Button
            size="small"
            data-action="look-again"
            onclick={() => void tab.look()}
          >
            Try again
          </Button>
        </div>
      {/if}

      {#if unread.length}
        <StatusText as="p" variant="warning" role="status">
          Couldn't look in {unread.join(', ')}. A copy there isn't listed.
        </StatusText>
      {:else if copies && !copies.length}
        <p>Not in {world.world}.</p>
      {/if}
      {#if tab.looking || (!copies && !tab.lookProblem)}
        <p class="view-card-muted" role="status">
          {copies ? 'Looking again…' : `Looking in ${world.world}…`}
        </p>
      {:else if copies?.length}
        <p class="view-card-muted">Click one to open it in Foundry.</p>
      {/if}
      {#if copies?.length}
        <ul class="view-copies">
          {#each copies as copy (copy.uuid)}
            <li>
              <button
                type="button"
                class="view-copy"
                data-action="open-copy"
                onclick={() => void tab.openCopy(copy)}
              >
                <strong>{copy.name}</strong>
                <span class="view-copy-open">
                  Open <span aria-hidden="true">↗</span>
                </span>
                <span class="view-copy-place">{copyPlace(copy)}</span>
              </button>
              <span
                class={[
                  'view-copy-label',
                  copy.sentFromHere && 'view-copy-label-sent',
                ]}
              >
                {radioactive(copy.label)}
              </span>
            </li>
          {/each}
        </ul>
      {/if}
    {/if}
  </div>
{/if}

<style>
  /* ── View Card - Base ─────────────────────────────────────────────────── */
  .view-card {
    display: grid;
    gap: var(--space-3);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;

    /* StatusText's too. */
    & :global(p) {
      margin: 0;
    }
  }

  .view-card-muted {
    color: var(--text-muted);
  }

  /* ── View Card - Copies ───────────────────────────────────────────────── */
  .view-copies {
    margin: 0;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    list-style: none;

    & li {
      padding-block: var(--space-2);
      padding-inline: var(--space-3);
    }

    & li + li {
      border-block-start: 1px solid var(--border);
    }
  }

  .view-copy {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    column-gap: var(--space-2);
    inline-size: 100%;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }

  .view-copy-open {
    color: var(--text-muted);
  }

  .view-copy-place,
  .view-copy-label {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .view-copy-label-sent {
    color: var(--ok);
  }

  /* ── View Card - States ───────────────────────────────────────────────── */
  .view-copy:hover strong {
    color: var(--gold);
  }

  .view-copy:focus-visible {
    outline: var(--hm-space-0-5) solid var(--gold);
    outline-offset: var(--hm-space-0-5);
  }
</style>
