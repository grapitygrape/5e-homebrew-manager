<!--
  PrepareCard - the Foundry tab's Prepare: who reads the entry and the button,
  then each part of it with where it stands and what a player gets. One that
  needs a look is decided here, and with no agent the requests are answered
  here, as on the Send to Foundry page.
-->
<script lang="ts">
  import ConfirmRow from '#lib/components/foundry-send/ConfirmRow.svelte';
  import LookDecisions from '#lib/components/foundry-send/LookDecisions.svelte';
  import WaitingCalls from '#lib/components/foundry-send/WaitingCalls.svelte';
  import WhoDoesIt from '#lib/components/foundry-send/WhoDoesIt.svelte';
  import type { FoundryTab } from '#lib/state/foundry-tab.svelte.ts';
  import type { Prepared } from '#lib/state/send-page.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import { formatNumber, plural } from '#lib/util.ts';
  import RunNote from './RunNote.svelte';

  let { tab }: { tab: FoundryTab } = $props();

  const STANDS: Readonly<Record<Prepared, string>> = {
    look: 'Needs a look',
    changed: 'Text changed',
    new: 'Not prepared',
    'text-only': 'Text only',
    ready: 'Ready',
    none: '',
  };

  const page = $derived(tab.page);
  const row = $derived(tab.row);
  const parts = $derived(page && row ? page.partsOf(row) : []);
  const calls = $derived(page?.byHand && row ? page.waitingOf(row) : []);

  /** Something of it was answered before. */
  const answered = $derived(parts.some((p) => p.stand !== 'new'));
  const todo = $derived(
    parts.filter((p) => p.stand === 'new' || p.stand === 'changed'),
  );
  const changed = $derived(parts.filter((p) => p.stand === 'changed').length);
  // Every part left to do has its request here: nothing to press for.
  const asked = $derived.by(() => {
    const ids = new Set(
      calls.flatMap((c) =>
        c.records.flatMap((r) => [r.id, ...(r.twins ?? []).map((t) => t.id)]),
      ),
    );
    return calls.length > 0 && todo.every((p) => ids.has(p.id));
  });
  // "Changed" only when that's all it asks about.
  const label = $derived(
    !changed || parts.some((p) => p.stand === 'new')
      ? 'Prepare'
      : changed === 1
        ? 'Prepare the changed one'
        : `Prepare the ${formatNumber(changed)} changed`,
  );

  let sure = $state(false);
</script>

{#if page && row}
  <div class="prepare-card">
    {#if !answered}
      <p>
        {page.byHand
          ? 'An AI chat reads it and builds what Foundry needs: copy each request into one, then paste the whole answer back.'
          : 'Your AI app reads it, builds what Foundry needs, then checks it against the text.'}
      </p>
    {:else}
      <ul class="prepare-parts">
        {#each parts as part (part.id)}
          <li>
            <div class="prepare-part-head">
              <strong>{part.name}</strong>
              <span class={['prepare-stand', `prepare-stand-${part.stand}`]}>
                {STANDS[part.stand]}
              </span>
            </div>
            {#if part.stand !== 'new' && part.stand !== 'text-only'}
              {#each part.parts as got, i (i)}
                <span class="prepare-got">{got.label}: {got.value}</span>
              {/each}
            {/if}
            {#if part.stand === 'look'}
              <div class="prepare-look">
                {#if part.why}<p>{part.why}</p>{/if}
                <LookDecisions
                  id="prepare-note-{part.id}"
                  can={part.can}
                  size="small"
                  textOnly="Text only"
                  disabled={tab.blocked}
                  onaccept={() => void tab.looksRight(part.id)}
                  onask={(note) => void tab.askAgain(part.id, note)}
                  ontextonly={() => void tab.asTextOnly(part.id)}
                />
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}

    <RunNote {tab} />
    {#if tab.runState === 'sending'}
      <p role="status">This entry is being sent to Foundry.</p>
    {/if}

    {#if calls.length}
      <WaitingCalls
        {page}
        {calls}
        disabled={tab.blocked}
        onsave={(call, reply) => void tab.paste(call, reply)}
      />
    {/if}

    {#if !asked}
      {#if todo.length}
        <div>
          <Button
            variant="primary"
            size="small"
            data-action="prepare"
            disabled={tab.blocked}
            onclick={() => void tab.prepare()}
          >
            {label}
          </Button>
        </div>
      {:else}
        <ConfirmRow
          bind:sure
          label="Prepare again"
          variant="secondary"
          question="Prepare it again? The new {plural(
            parts.length,
            'result replaces the one it has',
            'results replace these',
          )}."
          yes="Yes, prepare again"
          action="prepare-again"
          yesAction="confirm-prepare-again"
          disabled={tab.blocked}
          onyes={() => void tab.prepare(true)}
        />
      {/if}
    {/if}

    <WhoDoesIt {page} />
  </div>
{/if}

<style>
  /* ── Prepare Card - Base ──────────────────────────────────────────────── */
  .prepare-card {
    display: grid;
    gap: var(--space-3);
    font-size: var(--text-sm);

    & p {
      margin: 0;
    }
  }

  /* ── Prepare Card - Parts ─────────────────────────────────────────────── */
  .prepare-parts {
    margin: 0;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    list-style: none;

    & li {
      padding-block: var(--space-2);
      padding-inline: var(--space-3);
      overflow-wrap: anywhere;
    }

    & li + li {
      border-block-start: 1px solid var(--border);
    }
  }

  .prepare-part-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-2);
  }

  .prepare-got {
    display: block;
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .prepare-look {
    display: grid;
    gap: var(--space-2);
    margin-block-start: var(--space-2);
  }

  /* ── Prepare Card - Stands ────────────────────────────────────────────── */
  .prepare-stand {
    color: var(--text-muted);
    font-size: var(--text-xs);
    white-space: nowrap;
  }

  .prepare-stand-ready {
    color: var(--ok);
  }

  .prepare-stand-look,
  .prepare-stand-changed {
    color: var(--warn);
  }
</style>
