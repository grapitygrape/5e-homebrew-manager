<!--
  FoundryComparePane — the Parser's Foundry tab: the active entry set beside
  its copies in a connected world, one row per fact, with a checkbox to take
  what Foundry has back into the entry. Foundry to file only; the merge
  changes the editor text as one undoable change and never saves.
  The CompareSession is the OutlinePane's, so the comparison survives a tab
  switch. Changing the active entry doesn't search again: the user clicks
  Find copies.
-->
<script lang="ts">
  import { openInFoundry } from '#lib/api/index.ts';
  import { TYPE_MAP } from '#lib/engine/foundry/candidates.ts';
  import type {
    BridgeClientInfo,
    CopyGroup,
    CopyMatch,
    FactKey,
    FactRow,
    FactStatus,
    TakeKey,
  } from '#lib/engine/foundry/types.ts';
  import { BRIDGE_FEATURES } from '#lib/engine/foundry/types.ts';
  import { foundry } from '#lib/state/foundry.svelte.ts';
  import type { CompareSession } from '#lib/state/foundry-compare.svelte.ts';
  import { keyOf, type ParserController } from '#lib/state/parser-controller.svelte.ts';
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';

  interface Props {
    ctl: ParserController;
    session: CompareSession;
    /** The connected worlds; the shared bridge status unless a test says otherwise. */
    clients?: () => BridgeClientInfo[];
  }

  let { ctl, session, clients = () => foundry.status.clients }: Props = $props();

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

  const node = $derived(ctl.activeNode);
  const worlds = $derived(clients());
  const canCompare = $derived(worlds.some((w) => w.features.includes(BRIDGE_FEATURES.compare)));
  const checkable = $derived(!!node && Object.hasOwn(TYPE_MAP, node.type));
  // The session is about this entry. The name counts too: after an insert
  // above, the same place holds another entry.
  const sameEntry = $derived(
    !!node &&
      !!session.node &&
      keyOf(session.node) === keyOf(node) &&
      session.node.entity.name === node.entity.name,
  );
  // The copies on screen are for this entry; another one needs its own search.
  const showing = $derived(sameEntry && !!session.foundIn);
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

  let openError = $state('');

  const copyLabel = (c: CopyMatch): string =>
    c.where.actor ? `${c.where.label} (${c.where.actor.type})` : c.where.label;

  const unique = (items: (string | undefined)[]): string[] => [
    ...new Set(items.filter((s): s is string => !!s)),
  ];

  const whereOf = (g: CopyGroup): string =>
    unique(g.copies.map((c) => copyLabel(c))).join(', ');

  const tagSourceOf = (g: CopyGroup): string =>
    unique(g.copies.map((c) => c.importTag?.source)).join(', ');

  function isTaken(take: TakeKey): boolean {
    if (take === 'img') return session.picks.img;
    if (take === 'activities') return session.picks.activities;
    return session.picks.system.includes(take.slice('system:'.length) as never);
  }

  async function open(uuid: string): Promise<void> {
    const id = session.clientId;
    if (!id) return;
    openError = '';
    try {
      await openInFoundry(id, uuid);
    } catch (e) {
      openError = e instanceof Error ? e.message : String(e);
    }
  }
</script>

<div class="foundry-compare">
  {#if worlds.length === 0}
    <EmptyState>Connect a Foundry world to compare.</EmptyState>
  {:else if !canCompare}
    <EmptyState>
      This world's bridge module is too old to compare. Deploy it from Settings →
      Deployment, then reload the world.
    </EmptyState>
  {:else if !node}
    <EmptyState>Pick an object in the outline to compare it with Foundry.</EmptyState>
  {:else if !checkable}
    <EmptyState>Only items, spells and feats can be compared.</EmptyState>
  {:else}
    <!-- ── Foundry Compare - Search ──────────────────────────────────────── -->
    <div class="foundry-compare-search">
      {#if session.worlds.length > 1}
        <SelectInput
          class="foundry-compare-world"
          data-action="pick-world"
          aria-label="World to compare with"
          value={session.clientId ?? ''}
          onchange={(e) => (session.clientId = e.currentTarget.value || null)}
        >
          <option value="">Pick a world…</option>
          {#each session.worlds as w (w.clientId)}
            <option value={w.clientId}>{w.world}</option>
          {/each}
        </SelectInput>
      {/if}
      <Button
        class="foundry-compare-find"
        data-action="find-copies"
        disabled={session.busy || !session.clientId}
        title={session.clientId ? undefined : 'Pick a world first.'}
        onclick={() => session.find(node)}
      >
        <i class="fa-sharp-duotone fa-regular fa-magnifying-glass" aria-hidden="true"></i>
        {session.busy && !session.foundIn ? 'Finding…' : 'Find copies'}
      </Button>
    </div>

    {#if showing && session.foundIn}
      {#if session.groups.length === 0 && session.failures.length === 0}
        <EmptyState>
          No copies of {node.entity.name} in {session.foundIn.name}.
        </EmptyState>
      {/if}
      {#if session.failures.length}
        {@const n = session.failures.length}
        <p
          class="foundry-compare-failures"
          title={session.failures.map((f) => `${f.name} (${f.where.label}): ${f.error}`).join('; ')}
        >
          {n}
          {n === 1 ? 'copy' : 'copies'} couldn't be read.
        </p>
      {/if}

      <!-- ── Foundry Compare - Copies ──────────────────────────────────── -->
      {#each session.groups as group (group.key)}
        {@const tagSource = tagSourceOf(group)}
        <section class="foundry-compare-group">
          <header class="foundry-compare-group-head">
            <span class="foundry-compare-where">{whereOf(group)}</span>
            {#if tagSource}<span class="foundry-compare-tag" title="Imported by Plutonium from"
                >{tagSource}</span
              >{/if}
            {#if group.copies.length > 1}<Badge>{group.copies.length} copies</Badge>{/if}
          </header>
          {#each group.copies as c (c.uuid)}
            <div class="foundry-compare-copy" class:selected={session.selected?.uuid === c.uuid}>
              <button
                class="foundry-compare-copy-pick"
                data-action="select-copy"
                data-uuid={c.uuid}
                aria-pressed={session.selected?.uuid === c.uuid}
                onclick={() => session.select(c.uuid)}>{copyLabel(c)}</button
              >
              <Button
                variant="text"
                size="small"
                data-action="open-copy"
                data-uuid={c.uuid}
                title="Open this copy in Foundry"
                onclick={() => open(c.uuid)}
              >
                <i
                  class="fa-sharp-duotone fa-regular fa-arrow-up-right-from-square"
                  aria-hidden="true"
                ></i>
                Open in Foundry
              </Button>
            </div>
          {/each}
        </section>
      {/each}
      {#if openError}<p class="foundry-compare-error" role="alert">{openError}</p>{/if}

      <!-- ── Foundry Compare - Facts ───────────────────────────────────── -->
      {#if session.selected}
        {#if session.rows.length === 0}
          <EmptyState>Neither side states anything to compare.</EmptyState>
        {:else}
          <table class="foundry-compare-facts">
            <thead>
              <tr>
                <th scope="col">Fact</th>
                <th scope="col">File</th>
                <th scope="col">Foundry</th>
                <th scope="col">Status</th>
                <th scope="col">Take</th>
              </tr>
            </thead>
            <tbody>
              {#each session.rows as row (row.fact)}
                {@const status = STATUS[row.status]}
                <tr>
                  <th scope="row">{FACT_LABELS[row.fact]}</th>
                  <td>{row.file}</td>
                  <td>{row.foundry}</td>
                  <td><Badge variant={status.variant}>{status.label}</Badge></td>
                  <td class="foundry-compare-take">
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

        <!-- ── Foundry Compare - Merge ─────────────────────────────────── -->
        <div class="foundry-compare-merge">
          <Button
            variant="primary"
            data-action="pull-into-entry"
            disabled={!picked || session.busy}
            title={picked ? undefined : 'Tick what to take from Foundry first.'}
            onclick={() => session.pull()}
          >
            Merge into entry
          </Button>
        </div>
      {/if}
    {/if}

    {#if !session.node || sameEntry}
      {#if session.error}<p class="foundry-compare-error" role="alert">{session.error}</p>{/if}
      {#if session.note}<p class="foundry-compare-note" role="status">{session.note}</p>{/if}
    {/if}
  {/if}
</div>

<style>
  .foundry-compare {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding-block: 0.5rem;
    padding-inline: 0.75rem;
    font-size: var(--text-sm);

    /* ── Foundry Compare - Search ─────────────────────────────────────────── */
    .foundry-compare-search {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;

      :global(:is(.foundry-compare-world, .foundry-compare-find)) {
        inline-size: 100%;
      }
    }

    /* ── Foundry Compare - Copies ─────────────────────────────────────────── */
    .foundry-compare-group {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      padding: 0.5rem;
      background: var(--bg-elevated);
      border-radius: var(--radius-sm);
    }

    .foundry-compare-group-head {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: var(--text-xs);
      color: var(--text-muted);
    }

    .foundry-compare-where {
      flex: 1;
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }

    .foundry-compare-tag {
      padding-inline: 0.25rem;
      font-size: var(--hm-text-2xs);
      color: var(--text-faint);
      background: var(--bg-hover);
      border-radius: var(--radius-sm);
    }

    .foundry-compare-copy {
      display: flex;
      align-items: center;
      gap: 0.25rem;
      border-inline-start: 0.125rem solid transparent;
    }

    .foundry-compare-copy:where(.selected) {
      border-inline-start-color: var(--gold);
    }

    .foundry-compare-copy-pick {
      flex: 1;
      min-inline-size: 0;
      padding-block: 0.25rem;
      padding-inline: 0.5rem;
      font: inherit;
      text-align: start;
      color: var(--text-main);
      background: none;
      border: none;
      border-radius: var(--radius-sm);
      cursor: pointer;

      &:hover {
        background: var(--bg-hover);
      }
    }

    /* ── Foundry Compare - Facts ──────────────────────────────────────────── */
    .foundry-compare-facts {
      inline-size: 100%;
      border-collapse: collapse;
      font-size: var(--text-xs);

      :is(th, td) {
        padding-block: 0.25rem;
        padding-inline: 0.375rem;
        text-align: start;
        vertical-align: top;
        overflow-wrap: anywhere;
        border-block-end: 1px solid var(--border);
      }

      thead th {
        font-weight: normal;
        text-transform: uppercase;
        letter-spacing: var(--tracking-wide);
        color: var(--text-faint);
      }

      tbody th {
        font-weight: normal;
        color: var(--text-muted);
      }

      .foundry-compare-take {
        text-align: center;
      }
    }

    /* ── Foundry Compare - Merge ──────────────────────────────────────────── */
    .foundry-compare-merge {
      display: flex;
      justify-content: flex-end;
    }

    .foundry-compare-error {
      margin: 0;
      color: var(--danger);
    }

    .foundry-compare-failures {
      margin: 0;
      color: var(--warn);
    }

    .foundry-compare-note {
      margin: 0;
      color: var(--ok);
    }
  }
</style>
