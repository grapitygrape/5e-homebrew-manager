<!--
  SendCard - the Foundry tab's Send: where the entry goes and Send. One that's
  there goes to Update instead, or is replaced, once it has listed the edits
  that would lose. One that may be there, as the world couldn't be read, asks
  first too. A send that finds something it would lose writes nothing: the card
  says why, and asks. Then what the send did, also once its world is closed, with
  what it kept or left alone and the way to that one's Update.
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
  import { lostBy, type LostOne } from '#lib/state/foundry-work.svelte.ts';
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
    /** Open another card; Update of another entry, by its row's id. */
    onopen: (card: FoundryCard, of?: string) => void;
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
  /** The question was asked, and what the world has is looked at again. It stays meanwhile, with the focus in it. */
  const asksStill = $derived(stand === 'reading' && tab.replacing);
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
  const outcome = $derived(tab.outcome);
  const wrote = $derived(
    outcome?.packs.reduce((n, p) => n + p.written, 0) ?? 0,
  );
  /** What became of the edits there; '' when it had none. */
  const keptText = $derived.by(() => {
    const kept = outcome?.kept ?? [];
    const others = kept.filter((k) => k.name !== row?.name);
    if (!kept.length) return '';
    return others.length < kept.length
      ? 'The edits made in Foundry were kept.'
      : `The edits made in Foundry to ${listNames(others)} were kept.`;
  });
  const didText = $derived.by(() => {
    const to = tab.lastWritten?.world;
    if (wrote)
      return `${formatNumber(wrote)} ${plural(wrote, 'document')} sent to ${to}.`;
    const isLeft =
      !!outcome?.both?.length ||
      !!outcome?.left?.length ||
      !!outcome?.failed.length ||
      !!outcome?.packs.some((p) => p.failed.length);
    if (isLeft) return `Nothing was sent to ${to}.`;
    return keptText
      ? 'Nothing had changed in the file, so nothing was sent.'
      : 'Nothing had changed, so nothing was sent.';
  });
  /** The entries whose Update has what was kept or left alone. */
  const toSettle = $derived.by(() => {
    if (!world || !page || !outcome || updating.tooOld) return [];
    const { both = [], left = [], kept = [] } = outcome;
    const ids = new Set([...both, ...left, ...kept].map((e) => e.row));
    return page.rows.filter((r) => ids.has(r.id));
  });

  /** The send left some of this entry for a person. */
  const byHand = $derived(
    !!page &&
      !!row &&
      !!tab.outcome?.manualSteps &&
      page.manual.some((m) => row.records.includes(m.id)),
  );

  const updating = $derived(tab.updating);
  /** This send, or one before, took some of it out without meaning to. */
  const isMissing = $derived(
    !!world && !updating.tooOld && tab.hasMissing && !outcome?.left?.length,
  );
  /** It's there, and what differs can be told. */
  const canCompare = $derived(
    (there || asksStill) && !updating.tooOld && !updating.inModule,
  );
  const comparison = $derived(updating.isCurrent ? updating.comparison : null);
  /** The documents replacing it writes over: edits to what only goes along with it stay. */
  const own = $derived(
    page && row && tab.replacing ? page.ownDocsOf(row) : new Set<string>(),
  );
  /** Its own that are missing there, though nobody removed them. */
  const lost = $derived(comparison?.lost.filter((l) => own.has(l.key)) ?? []);
  /** Those with edits only the app still has, which go with a replacement. */
  const dropped = $derived(lost.filter((l) => l.drops));
  const differences = $derived(
    comparison?.differences.filter((d) => own.has(d.doc)) ?? [],
  );
  /** Replacing it loses these, there or kept. */
  const edits = $derived(
    [...differences, ...dropped.flatMap((l) => l.drops!.differences)].filter(
      (d) => d.under === 'foundry' || d.under === 'both',
    ),
  );
  const added = $derived([
    ...(comparison?.added.filter((a) => own.has(a.doc)) ?? []),
    ...dropped.flatMap((l) => l.drops!.added),
  ]);
  const untold = $derived(
    differences.filter((d) => d.under === 'unknown').length,
  );
  const allOf = (docs: readonly LostOne[]) => listNames(docs, docs.length);
  /** Whether an Undo can put it back after a replacement; null for one that goes with it, or that no undo has. */
  const after = (l: LostOne) => (l.drops ? null : updating.backAfterReplace(l));
  /** What an update's undo has, which a replacement leaves in the app. The entry's next update doesn't. */
  const keptTexts = $derived.by(() => {
    const by = new Map<string, LostOne[]>();
    for (const l of lost) {
      const id = `${after(l) ?? ''}\n${l.row ?? ''}`;
      by.set(id, [...(by.get(id) ?? []), l]);
    }
    return [...by.values()].flatMap((docs) => {
      const it = plural(docs.length, 'it', 'them');
      const entry = page?.rows.find((r) => r.id === docs[0].row);
      const undo = `Undo last update${entry ? ` for ${entry.name}` : ''}`;
      const until = `until the next update of ${(entry ?? row!).name}`;
      const cant = `${undo} can't put back ${allOf(docs)}`;
      const deleted = 'as a compendium was deleted in Foundry since';
      switch (after(docs[0])) {
        case 'yes':
          return `${undo} can still put back ${allOf(docs)} after this, as Foundry had ${it}, ${until}.`;
        case 'again':
          return `${cant} now, ${deleted}. This makes it again: then Undo can, ${until}.`;
        case 'no':
          return `${cant} now, ${deleted}, and this doesn't make it again. Once it's there, Undo can, ${until}.`;
        case 'unlisted':
          return `${cant}, as the entry that update was of isn't in this file any more. The app keeps what Foundry had of ${it}.`;
        default:
          return [];
      }
    });
  });
  const areAt = (is: 'reading' | 'unread') =>
    lost.filter((l) => updating.backOf(l) === is || after(l) === is);
  const reading = $derived(areAt('reading'));
  const unreadUndo = $derived(areAt('unread'));
  /** Nothing to say of what a replacement loses or leaves. */
  const hasNone = $derived(
    [edits, added, dropped, keptTexts, reading, unreadUndo].every(
      (of) => !of.length,
    ) && !untold,
  );
  /** What a replacement loses isn't known yet. */
  const isLooking = $derived(
    canCompare && (!!reading.length || (!comparison && !updating.problem)),
  );

  /** Why the last send wrote nothing. */
  const asksText = $derived.by(() => {
    const { asks } = tab;
    if (!asks) return '';
    if (asks.why === 'changed')
      return 'Foundry has another version of it now, so nothing was sent.';
    const { documents, why } = asks;
    // A class's features are named, as the card doesn't show them otherwise.
    const what = documents.some((d) => d.name !== row?.name)
      ? listNames(documents)
      : 'this';
    return `Foundry has ${what} already, and ${
      why === 'no-copy'
        ? 'the app has no copy to tell what was edited there'
        : "this world's module can't tell what was changed there"
    }, so nothing was sent.`;
  });

  // A result on screen has been seen, so it goes when the card is left.
  $effect(() => {
    if (tab.outcome || tab.asks || tab.sendError) untrack(() => tab.seen());
  });

  let root = $state<HTMLElement>();
  const send = (replace = false) =>
    void press(
      () => root,
      () => tab.send(installs, { replace }),
    );
</script>

{#snippet goToUpdate()}
  <Button
    variant="primary"
    size="small"
    data-action="go-to-update"
    onclick={() => onopen('update')}
  >
    Go to Update
  </Button>
{/snippet}

{#snippet missing()}
  Some of it is missing in {world?.world}, though nobody removed it there. Update
  says how to get it back.
{/snippet}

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

    {#if outcome}
      <p role="status" tabindex="-1" data-outcome>
        {didText}
        {keptText}
        {outcome.packs.some((p) => p.reload)
          ? 'Reload Foundry (F5) to see all of it.'
          : ''}
      </p>
      {#if byHand}
        <p>
          Some of it is left for you to do by hand. The {MANUAL_STEPS} journal in
          the book's folder says what.
        </p>
      {/if}
      <SendProblems {outcome} one="document" many="documents" />
      <!-- What was left says that itself. -->
      {#if isMissing}
        <StatusText as="p" variant="warning">{@render missing()}</StatusText>
      {/if}
      <div class="send-card-actions">
        {#if isMissing && !toSettle.some((r) => r.id === row.id)}
          {@render goToUpdate()}
        {/if}
        {#each toSettle as r (r.id)}
          {#if r.id === row.id}
            {@render goToUpdate()}
          {:else}
            <Button
              size="small"
              data-action="go-to-update-of"
              onclick={() => onopen('update', r.id)}
            >
              Go to Update of {r.name}
            </Button>
          {/if}
        {/each}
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
      {#if asksText}
        <StatusText
          as="p"
          variant="warning"
          role="status"
          tabindex={-1}
          data-outcome
        >
          {asksText}
        </StatusText>
      {/if}
      <p>
        {unread
          ? "Can't tell whether it's already in"
          : tab.isLost
            ? `${lostBy(updating.comparison!.lost)} took it, without meaning to, out of`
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
      {#if stand === 'reading' && !(asksStill && canCompare)}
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
      {#if there || unread || asksStill}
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
            {#if tab.isLost}
              {tab.howBack}
            {:else if tab.mayBeLost}
              Someone removed it there, or an update or a send took it out
              without meaning to. Update says what the app couldn't read.
            {:else if tab.hasMissing}
              {@render missing()}
            {:else}
              Update changes only what's different and keeps edits made there.
            {/if}
          </p>
          {#if !tab.isLost || tab.updateHelps}
            <div>{@render goToUpdate()}</div>
          {/if}
        {:else}
          <div class="foundry-tab-notice" role="status">
            {#if comparison}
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
              {#if dropped.length}
                <p>
                  Only the app still has {allOf(dropped)},
                  as {dropped.every((l) => l.bySend)
                    ? 'a send'
                    : 'a send or an update'} took {plural(
                    dropped.length,
                    'it',
                    'them',
                  )} out, and this loses that. Update says whether Undo can put {plural(
                    dropped.length,
                    'it',
                    'them',
                  )} back first.
                </p>
              {/if}
              {#each keptTexts as text (text)}<p>{text}</p>{/each}
              {#if reading.length}
                <p>Checking whether Undo can put back {allOf(reading)}…</p>
              {/if}
              {#if unreadUndo.length}
                <p>
                  The app couldn't read whether Undo can put back {allOf(
                    unreadUndo,
                  )}: {updating.undoProblem(unreadUndo)}
                </p>
              {/if}
              {#if untold}
                <p>
                  {formatNumber(untold)}
                  {plural(untold, 'thing differs', 'things differ')} from this file,
                  and the app can't tell which were changed in Foundry. Update lists
                  them.
                </p>
              {/if}
              {#if hasNone}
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
            {#if asksText}<div>{@render goToUpdate()}</div>{/if}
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
          disabled={tab.blocked ||
            tooOld ||
            asksStill ||
            (tab.replacing && isLooking)}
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

  .send-card-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-2);
  }
</style>
