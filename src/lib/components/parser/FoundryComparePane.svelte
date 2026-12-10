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
  import type { BridgeClientInfo, CopyGroup, CopyMatch } from '#lib/engine/foundry/types.ts';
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

  const copyLabel = (c: CopyMatch): string =>
    c.where.actor ? `${c.where.label} (${c.where.actor.type})` : c.where.label;

  const unique = (items: (string | undefined)[]): string[] => [
    ...new Set(items.filter((s): s is string => !!s)),
  ];

  const tagSourceOf = (g: CopyGroup): string =>
    unique(g.copies.map((c) => c.importTag?.source)).join(', ');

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
        {@const n = session.differences(group.copies[0])}
        <section class="foundry-compare-group">
          <header class="foundry-compare-group-head">
            <Badge variant={n ? 'warning' : 'positive'}>{n ? `${n} differ` : 'Matches'}</Badge>
            {#if tagSource}<span class="foundry-compare-tag" title="Imported by Plutonium from"
                >{tagSource}</span
              >{/if}
            {#if group.copies.length > 1}<span class="foundry-compare-count"
                >{group.copies.length} copies</span
              >{/if}
          </header>
          {#each group.copies as c (c.uuid)}
            <div class="foundry-compare-copy">
              <button
                class="foundry-compare-copy-pick"
                data-action="select-copy"
                data-uuid={c.uuid}
                title="Compare with this copy"
                onclick={() => pick(c.uuid)}
              >
                <span class="foundry-compare-copy-label">{copyLabel(c)}</span>
                <i class="fa-sharp-duotone fa-regular fa-chevron-right" aria-hidden="true"></i>
              </button>
              <Button
                variant="text"
                size="small"
                data-action="open-copy"
                data-uuid={c.uuid}
                title="Open this copy in Foundry"
                aria-label="Open {copyLabel(c)} in Foundry"
                onclick={() => open(c.uuid)}
              >
                <i
                  class="fa-sharp-duotone fa-regular fa-arrow-up-right-from-square"
                  aria-hidden="true"
                ></i>
              </Button>
            </div>
          {/each}
        </section>
      {/each}
      {#if openError && !session.selected}<p class="foundry-compare-error" role="alert">
          {openError}
        </p>{/if}

      {#if session.selected}
        <FoundryCompareModal
          {session}
          entryName={node.entity.name ?? 'This entry'}
          where={copyLabel(session.selected)}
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
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
      font-size: var(--text-xs);
      color: var(--text-muted);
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
    }

    .foundry-compare-copy-pick {
      display: flex;
      flex: 1;
      align-items: center;
      gap: 0.5rem;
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

      i {
        font-size: var(--text-xs);
        color: var(--text-faint);
      }

      &:hover {
        background: var(--bg-hover);
      }
    }

    .foundry-compare-copy-label {
      flex: 1;
      min-inline-size: 0;
      overflow-wrap: anywhere;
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
