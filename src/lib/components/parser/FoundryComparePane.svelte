<!--
  FoundryComparePane — the Parser's Foundry tab: the active entry's copies in a
  connected world, each with how many facts differ. Clicking a copy opens
  FoundryCompareModal to go through the facts and merge what Foundry has back
  into the entry. The CompareSession is the OutlinePane's, so the list survives
  a tab switch. Changing the active entry doesn't search again: the user
  clicks Find copies.
-->
<script lang="ts">
  import { openInFoundry } from '#lib/api/index.ts';
  import { TYPE_MAP } from '#lib/engine/foundry/candidates.ts';
  import type { CopyRelation } from '#lib/engine/foundry/report.ts';
  import type { BridgeClientInfo, CopyMatch } from '#lib/engine/foundry/types.ts';
  import { BRIDGE_FEATURES } from '#lib/engine/foundry/types.ts';
  import { foundry } from '#lib/state/foundry.svelte.ts';
  import type { CompareSession } from '#lib/state/foundry-compare.svelte.ts';
  import { keyOf, type ParserController } from '#lib/state/parser-controller.svelte.ts';
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import FoundryCompareModal from './FoundryCompareModal.svelte';

  interface Props {
    ctl: ParserController;
    session: CompareSession;
    /** The connected worlds; the shared bridge status unless a test says otherwise. */
    clients?: () => BridgeClientInfo[];
  }

  let { ctl, session, clients = () => foundry.status.clients }: Props = $props();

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

  let openError = $state('');

  // Copies that are another book's entry with the same name go last, folded away
  // when there's anything better to show.
  const best = $derived(session.copies.filter((c) => session.relation(c) !== 'other'));
  const others = $derived(session.copies.filter((c) => session.relation(c) === 'other'));

  // Modules before 1.12.0 don't name a pack's module; its uuid does.
  const packageId = (c: CopyMatch): string | undefined =>
    /^Compendium\.([^.]+)\./.exec(c.uuid)?.[1];

  /** Where a copy lives: pack and module, world items or an actor, then its folder. */
  function whereText(c: CopyMatch): string {
    const w = c.where;
    const pkg = w.package?.title ?? packageId(c);
    const base =
      w.kind === 'actor'
        ? `On ${w.label}${w.actor ? ` (${w.actor.type})` : ''}`
        : w.kind === 'compendium' && pkg
          ? `${w.label} · ${pkg}`
          : w.label;
    return w.folder ? `${base} › ${w.folder}` : base;
  }

  const RELATION_TONE: Record<CopyRelation, 'positive' | 'default' | 'warning'> = {
    imported: 'positive',
    source: 'positive',
    unknown: 'default',
    other: 'warning',
  };

  function relationText(c: CopyMatch): string {
    switch (session.relation(c)) {
      case 'imported':
        return `Imported by Plutonium from ${c.importTag?.source}`;
      case 'source':
        return c.source ? `Same source (${c.source})` : 'Same source';
      case 'other': {
        const from = c.source || c.sourceIds?.[0];
        return from ? `Other source: ${from}` : `From ${c.where.package?.title ?? packageId(c)}`;
      }
      default:
        return 'Source not recorded';
    }
  }

  function pick(uuid: string): void {
    openError = '';
    session.select(uuid);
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
      {#if session.copies.length === 0 && session.failures.length === 0}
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
      {#snippet copyRow(c: CopyMatch)}
        {@const n = session.differences(c)}
        <li class="foundry-compare-copy">
          <button
            class="foundry-compare-copy-pick"
            data-action="select-copy"
            data-uuid={c.uuid}
            title="Compare with this copy"
            onclick={() => pick(c.uuid)}
          >
            <span class="foundry-compare-copy-head">
              <span class="foundry-compare-copy-name">{c.name}</span>
              <Badge variant={n ? 'warning' : 'positive'}>{n ? `${n} differ` : 'Matches'}</Badge>
            </span>
            <span class="foundry-compare-copy-where">{whereText(c)}</span>
            <Badge variant={RELATION_TONE[session.relation(c)]}>{relationText(c)}</Badge>
          </button>
          <Button
            variant="text"
            size="small"
            data-action="open-copy"
            data-uuid={c.uuid}
            title="Open this copy in Foundry"
            aria-label="Open {c.name} in Foundry"
            onclick={() => open(c.uuid)}
          >
            <i class="fa-sharp-duotone fa-regular fa-arrow-up-right-from-square" aria-hidden="true"
            ></i>
          </Button>
        </li>
      {/snippet}

      {#if best.length}
        <ul class="foundry-compare-copies">
          {#each best as c (c.uuid)}{@render copyRow(c)}{/each}
        </ul>
      {/if}
      {#if others.length}
        <details class="foundry-compare-others" open={!best.length}>
          <summary>
            {others.length} with the same name from other sources
          </summary>
          <ul class="foundry-compare-copies">
            {#each others as c (c.uuid)}{@render copyRow(c)}{/each}
          </ul>
        </details>
      {/if}
      {#if openError && !session.selected}<p class="foundry-compare-error" role="alert">
          {openError}
        </p>{/if}

      {#if session.selected}
        <FoundryCompareModal
          {session}
          entryName={node.entity.name ?? 'This entry'}
          where={whereText(session.selected)}
          onopen={open}
          {openError}
          onclose={() => session.close()}
        />
      {/if}
    {/if}

    {#if (!session.node || sameEntry) && !session.selected}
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
    .foundry-compare-copies {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .foundry-compare-copy {
      display: flex;
      align-items: flex-start;
      gap: 0.25rem;
      background: var(--bg-elevated);
      border-radius: var(--radius-sm);
    }

    .foundry-compare-copy-pick {
      display: flex;
      flex: 1;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.25rem;
      min-inline-size: 0;
      padding: 0.5rem;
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

    .foundry-compare-copy-head {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      inline-size: 100%;
    }

    .foundry-compare-copy-name {
      flex: 1;
      min-inline-size: 0;
      font-weight: 600;
      overflow-wrap: anywhere;
    }

    .foundry-compare-copy-where {
      font-size: var(--text-xs);
      color: var(--text-muted);
      overflow-wrap: anywhere;
    }

    .foundry-compare-others summary {
      padding-block: 0.25rem;
      font-size: var(--text-xs);
      color: var(--text-muted);
      cursor: pointer;
    }

    /* ── Foundry Compare - Messages ───────────────────────────────────────── */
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
