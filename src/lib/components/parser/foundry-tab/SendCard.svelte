<!--
  SendCard - the Foundry tab's Send: where the entry goes and Send. One that's
  there goes to Update instead, or is replaced, once it has listed the edits
  that would lose. One that may be there, as the world couldn't be read, asks
  first too. Then what the send did, also once its world is closed.
  Which of these it is, is the tab's `stand`. Focus after a press: press.ts.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import ConfirmRow from '#lib/components/foundry-send/ConfirmRow.svelte';
  import OldModuleNote from '#lib/components/foundry-send/OldModuleNote.svelte';
  import SendProblems from '#lib/components/foundry-send/SendProblems.svelte';
  import SendProgress from '#lib/components/foundry-send/SendProgress.svelte';
  import type { FoundryInstall } from '#lib/data/config.ts';
  import { MANUAL_STEPS } from '#lib/foundry-export.ts';
  import { tooOldToSend } from '#lib/foundry-send.ts';
  import type {
    FoundryCard,
    FoundryTab,
  } from '#lib/state/foundry-tab.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { formatNumber, listNames, plural } from '#lib/util.ts';
  import { press } from './press.ts';
  import RunNote from './RunNote.svelte';

  let {
    tab,
    onopen,
    installs = [],
  }: {
    tab: FoundryTab;
    /** Open another card. */
    onopen: (card: FoundryCard) => void;
    /** The Foundry installs in Settings, to name the world in the book's notes. */
    installs?: FoundryInstall[];
  } = $props();

  const page = $derived(tab.page);
  const row = $derived(tab.row);
  const world = $derived(tab.world);
  const tooOld = $derived(!!world && tooOldToSend(world));
  const stand = $derived(tab.stand);
  const there = $derived(stand === 'there');
  const unread = $derived(stand === 'unknown');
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

  /** The send left some of this entry for a person. */
  const byHand = $derived(
    !!page &&
      !!row &&
      !!tab.outcome?.manualSteps &&
      page.manual.some((m) => row.records.includes(m.id)),
  );

  const updating = $derived(tab.updating);
  /** It's there, and what differs can be told. */
  const canCompare = $derived(
    there && !unread && !updating.tooOld && !updating.inModule,
  );
  const differences = $derived(
    updating.isCurrent ? updating.comparison!.differences : null,
  );
  /** What a replacement loses isn't listed yet. */
  const isLooking = $derived(canCompare && !differences && !updating.problem);
  /** Replacing it loses these. */
  const edits = $derived(
    differences?.filter((d) => d.under === 'foundry' || d.under === 'both') ??
      [],
  );
  const added = $derived(updating.isCurrent ? updating.comparison!.added : []);
  const untold = $derived(
    differences?.filter((d) => d.under === 'unknown').length ?? 0,
  );

  // A result on screen has been seen, so it goes when the card is left.
  $effect(() => {
    if (tab.outcome || tab.sendError) untrack(() => tab.seen());
  });

  let root = $state<HTMLElement>();
  const send = (replace = false) =>
    void press(
      () => root,
      () => tab.send(installs, { replace }),
    );
</script>

{#if page && row}
  <div
    class="send-card"
    role="group"
    aria-label="Send to Foundry"
    tabindex="-1"
    bind:this={root}
  >
    <RunNote {tab} />
    {#if tab.sendError}
      <StatusText
        as="p"
        variant="error"
        role="alert"
        tabindex={-1}
        data-outcome
      >
        {world
          ? ''
          : `Sending it to ${tab.lastWritten?.world} stopped. `}{tab.sendError}
      </StatusText>
    {/if}
    {#if tab.runState === 'sending'}
      <SendProgress progress={tab.progress} />
    {/if}

    {#if tab.outcome}
      <p role="status" tabindex="-1" data-outcome>
        {formatNumber(wrote)}
        {plural(wrote, 'document')} sent to {tab.lastWritten
          ?.world}.{tab.outcome.packs.some((p) => p.reload)
          ? ' Reload Foundry (F5) to see all of it.'
          : ''}
      </p>
      {#if byHand}
        <p>
          Some of it is left for you to do by hand. The {MANUAL_STEPS} journal in
          the book's folder says what.
        </p>
      {/if}
      <SendProblems outcome={tab.outcome} one="document" many="documents" />
      <div>
        <Button
          variant="text"
          size="small"
          data-action="clear-outcome"
          onclick={() =>
            void press(
              () => root,
              () => tab.clearOutcome(),
              '[data-action="go-to-update"], [data-action="send"]:enabled',
            )}
        >
          Done
        </Button>
      </div>
    {:else if world}
      {#if tooOld}<OldModuleNote />{/if}
      <p>
        {unread
          ? "Can't tell whether it's already in"
          : tab.isLost
            ? 'An update took it, without meaning to, out of'
            : tab.mayBeLost
              ? 'None of it is left in'
              : there
                ? "It's already in"
                : stand === 'module'
                  ? "It's in a module. This puts a copy in"
                  : 'Goes to'}
        <strong>{where}</strong>
        in {world.world}{unread || there ? '' : tab.withParts}.
      </p>
      {#if stand === 'reading'}
        <p class="send-card-muted" role="status">
          {tab.presence === 'reading'
            ? 'Reading what the world has…'
            : `Looking for what's left of it in ${world.world}…`}
        </p>
      {/if}
      {#if tab.asText}<p class="send-card-muted">{tab.asText}</p>{/if}
      {#if page.prepared(row) === 'changed' && page.hasPrepared(row)}
        <p class="send-card-muted">
          Its text changed: it goes with what was prepared for the earlier text.
        </p>
      {/if}
      {#if linked.length}
        <p class="send-card-muted">
          Not going: {listNames(linked)}. It links to {plural(
            linked.length,
            'this',
            'these',
          )}, and {plural(linked.length, "it isn't", "they aren't")} in the world.
          Send {plural(linked.length, 'it', 'them')} first, or update this one after.
        </p>
      {/if}
      {#if there || unread}
        {#if !canCompare}
          <StatusText as="p" variant="warning">
            {unread ? 'If it is, changes' : 'Changes'} you made to it in Foundry will
            be lost.
          </StatusText>
          {#if updating.tooOld && !tooOld}
            <p>
              With this world's module updated, from Settings, Update would keep
              them.
            </p>
          {/if}
          {#if unread && updating.problem}
            <p>Couldn't look for them: {updating.problem}</p>
          {/if}
        {:else if !tab.replacing}
          <p>
            {tab.howBack ||
              (tab.mayBeLost
                ? "Someone removed it there, or an update of another entry took it out without meaning to. Update says what the app couldn't read."
                : "Update changes only what's different and keeps edits made there.")}
          </p>
          <div>
            <Button
              variant="primary"
              size="small"
              data-action="go-to-update"
              onclick={() => onopen('update')}
            >
              Go to Update
            </Button>
          </div>
        {:else}
          <div class="foundry-tab-notice" role="status">
            {#if differences}
              {#if edits.length || added.length}
                <p>Replacing it loses what was changed in Foundry:</p>
                <ul>
                  {#each edits as d (d.id)}
                    <li>
                      {d.heading}: {d.what}{d.prose || d.foundry === null
                        ? ''
                        : `, ${d.foundry}`}
                    </li>
                  {/each}
                  {#each added as a (a.id)}
                    <li>{a.heading}: Added, {a.foundry}</li>
                  {/each}
                </ul>
              {/if}
              {#if untold}
                <p>
                  {formatNumber(untold)}
                  {plural(untold, 'thing differs', 'things differ')} from this file,
                  and the app can't tell which were changed in Foundry. Update lists
                  them.
                </p>
              {/if}
              {#if !edits.length && !added.length && !untold}
                <p>No changes made in Foundry were found.</p>
              {/if}
            {:else if updating.problem}
              <p>
                Couldn't look for changes made in Foundry: {updating.problem}
              </p>
              <p>Any there are will be lost.</p>
            {:else}
              <p>Looking for changes made in Foundry…</p>
            {/if}
          </div>
        {/if}
        <ConfirmRow
          bind:sure={() => tab.replacing, (on) => (tab.replacing = on)}
          label={unread ? 'Send anyway…' : 'Replace with a new copy…'}
          question={unread
            ? 'It may be there already. Send it anyway?'
            : 'Replace it with a new copy?'}
          yes={unread ? 'Send it' : 'Replace it'}
          action="replace"
          yesAction="confirm-replace"
          disabled={tab.blocked || tooOld || (tab.replacing && isLooking)}
          onyes={() => send(true)}
        />
      {:else}
        <div>
          <Button
            variant="primary"
            size="small"
            data-action="send"
            disabled={tab.blocked || tooOld || stand === 'reading'}
            onclick={() => send()}
          >
            Send
          </Button>
        </div>
      {/if}
    {/if}
    {#if !world}<p>{tab.noWorld}.</p>{/if}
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
