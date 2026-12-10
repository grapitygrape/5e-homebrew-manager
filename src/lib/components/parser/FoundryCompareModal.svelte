<!--
  FoundryCompareModal — one Foundry copy set beside the Parser's active entry,
  one row per fact, with a checkbox to take what Foundry has back into the
  entry. Foundry to file only: Merge changes the editor text as one undoable
  change and never saves. It stays open after a merge, so the rows show what
  now matches; the session's note says what was merged.
-->
<script lang="ts">
  import type { FactKey, FactRow, FactStatus, TakeKey } from '#lib/engine/foundry/types.ts';
  import type { CompareSession } from '#lib/state/foundry-compare.svelte.ts';
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import Modal from '#lib/ui/Modal.svelte';

  interface Props {
    session: CompareSession;
    /** The entry's name and where the copy is, for the heading. */
    entryName: string;
    where: string;
    onopen: (uuid: string) => void;
    openError?: string;
    onclose: () => void;
  }

  let { session, entryName, where, onopen, openError = '', onclose }: Props = $props();

  const FACT_LABELS: Record<FactKey, string> = {
    level: 'Level',
    school: 'School',
    activation: 'Casting time',
    range: 'Range',
    duration: 'Duration',
    concentration: 'Concentration',
    damage: 'Damage',
    damageTypes: 'Damage types',
    saves: 'Saves',
    scales: 'Upcast scaling',
    activities: 'Activities',
    img: 'Art',
    rarity: 'Rarity',
    attunement: 'Attunement',
    magicalBonus: 'Magic bonus',
    baseDamage: 'Weapon damage',
    versatile: 'Versatile',
    properties: 'Properties',
    unmapped: 'No Foundry property',
    uses: 'Uses',
  };

  const STATUS: Record<
    FactStatus,
    { label: string; variant: 'default' | 'accent' | 'positive' | 'danger' | 'warning' }
  > = {
    same: { label: 'Same', variant: 'positive' },
    differs: { label: 'Differs', variant: 'warning' },
    missing: { label: 'Missing in Foundry', variant: 'danger' },
    textOnly: { label: 'Only in the text', variant: 'warning' },
    noEquivalent: { label: 'No Foundry equivalent', variant: 'default' },
    foundryOnly: { label: 'Foundry only', variant: 'accent' },
  };

  const TAKE_LABELS: Record<TakeKey, string> = {
    img: 'the art',
    activities: 'all the activities',
    'system:properties': 'the properties',
    'system:damage.base': 'the weapon damage',
    'system:damage.versatile': 'the versatile damage',
    'system:uses': 'the uses',
  };

  const copy = $derived(session.selected);
  const picked = $derived(
    session.picks.img || session.picks.activities || session.picks.system.length > 0,
  );
  // One checkbox covers every row that shares a take: it sits on the first.
  const takeRows = $derived.by(() => {
    const seen = new Set<TakeKey>();
    const first = new Set<FactRow>();
    for (const row of session.rows) {
      if (row.take && !seen.has(row.take)) {
        seen.add(row.take);
        first.add(row);
      }
    }
    return first;
  });

  function isTaken(take: TakeKey): boolean {
    if (take === 'img') return session.picks.img;
    if (take === 'activities') return session.picks.activities;
    return session.picks.system.includes(take.slice('system:'.length) as never);
  }
</script>

{#snippet subtitle()}
  <b>{entryName}</b> against {where}{#if session.foundIn}
    in {session.foundIn.name}{/if}
{/snippet}

{#snippet footer()}
  <div class="foundry-compare-modal-status">
    {#if session.error}<p class="foundry-compare-modal-error" role="alert">{session.error}</p>{/if}
    {#if openError}<p class="foundry-compare-modal-error" role="alert">{openError}</p>{/if}
    {#if session.note}<p class="foundry-compare-modal-note" role="status">{session.note}</p>{/if}
  </div>
  {#if copy}
    <Button
      variant="text"
      data-action="open-copy"
      data-uuid={copy.uuid}
      title="Open this copy in Foundry"
      onclick={() => onopen(copy.uuid)}
    >
      <i class="fa-sharp-duotone fa-regular fa-arrow-up-right-from-square" aria-hidden="true"></i>
      Open in Foundry
    </Button>
  {/if}
  <Button data-action="close-compare" onclick={onclose}>Close</Button>
  <Button
    variant="primary"
    data-action="pull-into-entry"
    disabled={!picked || session.busy}
    title={picked ? undefined : 'Tick what to take from Foundry first.'}
    onclick={() => session.pull()}
  >
    Merge into entry
  </Button>
{/snippet}

<Modal title="Compare with Foundry" {onclose} {subtitle} {footer}>
  <div class="foundry-compare-modal">
    {#if session.rows.length === 0}
      <EmptyState>Neither side states anything to compare.</EmptyState>
    {:else}
      <table class="foundry-compare-modal-facts">
        <thead>
          <tr>
            <th scope="col">Fact</th>
            <th scope="col">This file</th>
            <th scope="col">Foundry</th>
            <th scope="col">Status</th>
            <th scope="col">Take</th>
          </tr>
        </thead>
        <tbody>
          {#each session.rows as row (row.fact)}
            {@const status = STATUS[row.status]}
            <tr class:same={row.status === 'same'}>
              <th scope="row">{FACT_LABELS[row.fact]}</th>
              <td>{row.file}</td>
              <td>{row.foundry}</td>
              <td><Badge variant={status.variant}>{status.label}</Badge></td>
              <td class="foundry-compare-modal-take">
                {#if row.take && takeRows.has(row)}
                  {@const why = session.canTake(row.take)}
                  <input
                    type="checkbox"
                    data-action="toggle-take"
                    data-take={row.take}
                    aria-label="Take {TAKE_LABELS[row.take]} from Foundry"
                    checked={isTaken(row.take)}
                    disabled={!why.ok}
                    title={why.ok ? undefined : why.why}
                    onchange={() => session.toggle(row.take!)}
                  />
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </div>
</Modal>

<style>
  .foundry-compare-modal {
    font-size: var(--text-sm);

    /* ── Foundry Compare Modal - Facts ────────────────────────────────────── */
    .foundry-compare-modal-facts {
      inline-size: 100%;
      border-collapse: collapse;

      :is(th, td) {
        padding-block: 0.375rem;
        padding-inline: 0.5rem;
        text-align: start;
        vertical-align: top;
        overflow-wrap: anywhere;
        border-block-end: 1px solid var(--border);
      }

      thead th {
        font-size: var(--text-xs);
        font-weight: normal;
        text-transform: uppercase;
        letter-spacing: var(--tracking-wide);
        color: var(--text-faint);
      }

      tbody th {
        font-weight: normal;
        color: var(--text-muted);
        white-space: nowrap;
      }

      tr:where(.same) td {
        color: var(--text-muted);
      }

      .foundry-compare-modal-take {
        text-align: center;
      }
    }
  }

  /* ── Foundry Compare Modal - Footer ───────────────────────────────────── */
  .foundry-compare-modal-status {
    flex: 1;
    min-inline-size: 0;
    font-size: var(--text-sm);

    p {
      margin: 0;
    }

    .foundry-compare-modal-error {
      color: var(--danger);
    }

    .foundry-compare-modal-note {
      color: var(--ok);
    }
  }
</style>
