<!--
  SendCard - the Foundry tab's Send: where the entry goes and Send. For one
  that's there, or may be, as the world couldn't be read, it asks first. Then
  what the send did.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import ConfirmRow from '#lib/components/foundry-send/ConfirmRow.svelte';
  import OldModuleNote from '#lib/components/foundry-send/OldModuleNote.svelte';
  import SendProblems from '#lib/components/foundry-send/SendProblems.svelte';
  import SendProgress from '#lib/components/foundry-send/SendProgress.svelte';
  import type { FoundryInstall } from '#lib/data/config.ts';
  import { tooOldToSend } from '#lib/foundry-send.ts';
  import type { FoundryTab } from '#lib/state/foundry-tab.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { formatNumber, listNames, plural } from '#lib/util.ts';
  import RunNote from './RunNote.svelte';

  let {
    tab,
    installs = [],
  }: {
    tab: FoundryTab;
    /** The Foundry installs in Settings, to name the world in the book's notes. */
    installs?: FoundryInstall[];
  } = $props();

  const page = $derived(tab.page);
  const row = $derived(tab.row);
  const world = $derived(tab.world);
  const tooOld = $derived(!!world && tooOldToSend(world));
  const there = $derived(tab.there);
  const presence = $derived(tab.presence);
  const unread = $derived(presence === 'unread');
  const where = $derived(
    page && row
      ? [
          page.title || page.file,
          page
            .compendiaOf(row)
            .map((c) => c.label)
            .join(' and '),
        ]
          .filter(Boolean)
          .join(' › ')
      : '',
  );
  const linked = $derived(
    page && row ? page.linksOutOf(row).map((l) => l.row) : [],
  );
  const wrote = $derived(
    tab.outcome?.packs.reduce((n, p) => n + p.written, 0) ?? 0,
  );

  // A result on screen has been seen, so it goes when the card is left.
  $effect(() => {
    if (tab.outcome || tab.sendError) untrack(() => tab.seen());
  });
</script>

{#if page && row}
  <div class="send-card">
    <RunNote {tab} />
    {#if tab.sendError}
      <StatusText as="p" variant="error">{tab.sendError}</StatusText>
    {/if}
    {#if tab.runState === 'sending'}
      <SendProgress progress={tab.progress} />
    {/if}

    {#if tab.outcome}
      <p role="status">
        {formatNumber(wrote)}
        {plural(wrote, 'document')} sent to {world?.world}.{tab.outcome.packs.some(
          (p) => p.reload,
        )
          ? ' Reload Foundry (F5) to see all of it.'
          : ''}
      </p>
      <SendProblems outcome={tab.outcome} one="document" many="documents" />
      <div>
        <Button variant="text" size="small" onclick={() => tab.clearOutcome()}>
          Send again
        </Button>
      </div>
    {:else if world}
      {#if tooOld}<OldModuleNote />{/if}
      <p>
        {unread
          ? "Can't tell whether it's already in"
          : there
            ? "It's already in"
            : 'Goes to'}
        <strong>{where}</strong>
        in {world.world}{unread || there ? '' : tab.withParts}.
      </p>
      {#if presence === 'reading'}
        <p class="send-card-muted" role="status">Reading what the world has…</p>
      {/if}
      {#if tab.asText}<p class="send-card-muted">{tab.asText}</p>{/if}
      {#if page.prepared(row) === 'changed'}
        <p class="send-card-muted">
          Its text changed: it goes with what was set up for the earlier text.
        </p>
      {/if}
      {#if linked.length}
        <p class="send-card-muted">
          Not going: {listNames(linked)}. It links to {plural(
            linked.length,
            'this',
            'these',
          )}, and {plural(linked.length, "it isn't", "they aren't")} in the world.
        </p>
      {/if}
      {#if there || unread}
        <StatusText as="p" variant="warning">
          {unread ? 'If it is, changes' : 'Changes'} you made to it in Foundry will
          be lost.
        </StatusText>
        <ConfirmRow
          bind:sure={() => tab.replacing, (on) => (tab.replacing = on)}
          label={unread ? 'Send anyway…' : 'Replace with a new copy…'}
          question={unread
            ? 'It may be there already. Send it anyway?'
            : 'Replace it with a new copy?'}
          yes={unread ? 'Send it' : 'Replace it'}
          action="replace"
          yesAction="confirm-replace"
          disabled={tab.blocked || tooOld}
          onyes={() => void tab.send(installs, { replace: true })}
        />
      {:else}
        <div>
          <Button
            variant="primary"
            size="small"
            data-action="send"
            disabled={tab.blocked || tooOld || presence === 'reading'}
            onclick={() => void tab.send(installs)}
          >
            Send
          </Button>
        </div>
      {/if}
    {/if}
  </div>
{/if}

<style>
  /* ── Send Card - Base ─────────────────────────────────────────────────── */
  .send-card {
    display: grid;
    gap: var(--space-3);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;

    & p {
      margin: 0;
    }
  }

  .send-card-muted {
    color: var(--text-muted);
  }
</style>
