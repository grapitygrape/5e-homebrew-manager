<!--
  SendStep - Send to Foundry, step 3: which world, which of the ticked entries
  go with buttons and which with text, and afterwards what's left to do by hand.
  A send keeps what was edited in Foundry. When nothing tells that, it asks
  first (ReplaceQuestion), or warns before when the world's module is too old to
  say (OverwritesNote). "More options" opens the full dialog. What the answers left for a person goes
  along as a journal, Manual Steps, in the book's folder.
-->
<script lang="ts">
  import FoundryExportModal from '#lib/components/FoundryExportModal.svelte';
  import type { FoundryInstall } from '#lib/data/config.ts';
  import { worldLabel } from '#lib/engine/foundry/world-label.ts';
  import { tooOldToSend } from '#lib/foundry-send.ts';
  import { BookSend } from '#lib/state/book-send.svelte.ts';
  import { foundry } from '#lib/state/foundry.svelte.ts';
  import type { Prepared, SendPage } from '#lib/state/send-page.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Link from '#lib/ui/Link.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { formatNumber, listNames, plural } from '#lib/util.ts';
  import FolderName from './FolderName.svelte';
  import LeftOutNote from './LeftOutNote.svelte';
  import ManualNotes from './ManualNotes.svelte';
  import OldModuleNote from './OldModuleNote.svelte';
  import OverwritesNote from './OverwritesNote.svelte';
  import ReplaceQuestion from './ReplaceQuestion.svelte';
  import SendProblems from './SendProblems.svelte';
  import SendProgress from './SendProgress.svelte';
  import SourceFixesNote from './SourceFixesNote.svelte';
  import StepHead from './StepHead.svelte';
  import WorldRow from './WorldRow.svelte';

  let {
    page,
    sending = new BookSend(page),
  }: {
    page: SendPage;
    /** Its own; a test hands one that has been somewhere. */
    sending?: BookSend;
  } = $props();

  let installs = $state<FoundryInstall[]>([]);
  let options = $state(false);
  let folderName = $state('');

  const { working, progress, outcome, asks, error, sentTo } = $derived(sending);
  const world = $derived(page.world.world(foundry.status.clients));
  /** A send of this book is going, this step's or another's. */
  const held = $derived(working || page.sending !== null);
  const tooOld = $derived(!!world && tooOldToSend(world));

  const total = $derived(page.tickedRows.length);
  const stand = (...at: Prepared[]) => page.tickedRows.filter((r) => at.includes(page.prepared(r)));
  const setUp = $derived(stand('ready'));
  const earlier = $derived(stand('changed'));
  const plain = $derived(stand('look', 'new', 'text-only'));
  const linked = $derived(page.linksOut.map((l) => l.row));
  const wrote = $derived(outcome?.packs.reduce((n, p) => n + p.written, 0) ?? 0);
  const reload = $derived(outcome?.packs.some((p) => p.reload));
  /** Everything was there already, as it is in the file. */
  const nothingNew = $derived(
    !!outcome &&
      !wrote &&
      !outcome.both?.length &&
      !outcome.left?.length &&
      !outcome.failed.length &&
      !outcome.packs.some((p) => p.failed.length),
  );
  const nothing = $derived(
    outcome?.kept?.length
      ? 'Nothing had changed in the file, so nothing was sent. The edits made in Foundry were kept.'
      : 'Nothing had changed, so nothing was sent.',
  );
  /** What it did, in a line. */
  const summary = $derived(
    [
      wrote || !(nothingNew || sending.leftNote) ? `${formatNumber(wrote)} ${plural(wrote, 'document')} sent.` : '',
      sending.leftNote || (nothingNew ? nothing : ''),
      reload ? 'Reload Foundry (F5) to see all of it.' : '',
    ]
      .filter(Boolean)
      .join(' '),
  );
  const book = $derived(page.title || page.file);

  /** Send, or answer its question. */
  async function go(how?: 'replace' | 'leave') {
    const to = world;
    if (!to) return;
    const went = how ? await sending.answer(how) : await sending.send(to, { folderName });
    if (went) void page.sent(worldLabel(to, installs));
  }
</script>

{#if outcome}
  <!-- ── Sent ──────────────────────────────────────────────────────────── -->
  <StepHead title={`${book} is in ${sentTo}`} text={summary}>
    {#snippet actions()}
      <Button variant="text" onclick={() => (sending.outcome = null)}>Send again</Button>
      <Link variant="primary" href="/files">Done</Link>
    {/snippet}
  </StepHead>

  <SendProblems {outcome} one="entry" many="entries" file={page.file} />

  <SourceFixesNote {page} />
  {#if page.allTicked}<LeftOutNote {page} />{/if}

  {#if page.manual.length}
    <ManualNotes steps={page.manual} journal={!!outcome.manualSteps} onopen={(id) => page.openEntry(id)} canOpen={page.canOpen} />
  {/if}
{:else}
  <!-- ── Ready to send ─────────────────────────────────────────────────── -->
  <StepHead title={total ? `${formatNumber(total)} ${plural(total, 'entry is', 'entries are')} ready` : 'Nothing is picked'}>
    {#snippet actions()}
      <Button variant="text" disabled={working} onclick={() => (page.step = 1)}>Back</Button>
      <Button variant="primary" data-action="send" disabled={!world || tooOld || !total || held || page.busy || !!asks} onclick={() => void go()}
        >{working ? 'Sending…' : `Send ${formatNumber(total)} ${plural(total, 'entry', 'entries')}`}</Button
      >
    {/snippet}
  </StepHead>

  {#if error}<StatusText as="p" variant="error">{error}</StatusText>{/if}
  {#if held && !working}
    <StatusText as="p" variant="warning">This book is being sent. Send is off until that's done.</StatusText>
  {/if}
  {#if asks}
    <ReplaceQuestion {asks} disabled={held || page.busy} onanswer={(how) => void go(how)} oncancel={() => sending.dropQuestion()} />
  {:else}
    <OverwritesNote rows={sending.overwrites} steps={sending.overwritesSteps} />
  {/if}
  {#if working}
    <div class="send-working"><SendProgress {progress} /></div>
  {/if}

  <dl class="send-rows">
    <div class="send-row">
      <dt>World</dt>
      <dd>
        <WorldRow {page} disabled={held} bind:installs />
        {#if tooOld}<OldModuleNote />{/if}
      </dd>
    </div>
    <div class="send-row">
      <dt>Compendium folder</dt>
      <dd><FolderName file={page.file} title={book} client={world} disabled={held || !!asks} bind:name={folderName} /></dd>
    </div>
    {#if setUp.length}
      <div class="send-row">
        <dt>Set up</dt>
        <dd>{formatNumber(setUp.length)} {plural(setUp.length, 'entry', 'entries')}</dd>
      </div>
    {/if}
    {#if earlier.length}
      <div class="send-row">
        <dt>Text changed</dt>
        <dd>{listNames(earlier)}, with what was set up for the earlier text</dd>
      </div>
    {/if}
    {#if plain.length}
      <div class="send-row">
        <dt>Text only</dt>
        <dd>
          {listNames(plain)}
          {#if page.look.length}
            <p class="send-muted">
              {formatNumber(page.look.length)} still {plural(page.look.length, 'needs', 'need')} a look.
            </p>
          {/if}
        </dd>
      </div>
    {/if}
    {#if linked.length}
      <div class="send-row">
        <dt>Not going</dt>
        <dd>
          {listNames(linked)}
          <p class="send-muted">
            What you picked links to {plural(linked.length, 'this', 'these')}, and {plural(linked.length, "it isn't", "they aren't")} in the
            world.
            <Button variant="text" size="small" data-action="add-linked" disabled={held || page.busy} onclick={page.addLinked}
              >Add {plural(linked.length, 'it', 'them')}</Button
            >
          </p>
        </dd>
      </div>
    {/if}
    {#if page.manual.length}
      <div class="send-row">
        <dt>Manual steps</dt>
        <dd>
          A journal with notes for {formatNumber(page.manual.length)} {plural(page.manual.length, 'entry', 'entries')}
          <details class="send-manual">
            <summary>Read them</summary>
            <ManualNotes steps={page.manual} onopen={(id) => page.openEntry(id)} canOpen={page.canOpen} />
          </details>
        </dd>
      </div>
    {/if}
  </dl>

  <div class="send-more">
    <Button variant="text" data-action="more-options" disabled={!total || held || page.busy || !!asks} onclick={() => (options = true)}>More options</Button>
  </div>
  <SourceFixesNote {page} disabled={held} />
{/if}

{#if options}
  <FoundryExportModal {page} onclose={() => (options = false)} />
{/if}

<style>
  /* ── Send - Rows ──────────────────────────────────────────────────────── */
  .send-rows {
    margin: 0;
    border-block-end: 1px solid var(--border);

    & dd {
      margin: 0;
    }
  }

  .send-row {
    display: grid;
    grid-template-columns: 8rem minmax(0, 1fr);
    align-items: baseline;
    gap: var(--space-3);
    padding-block: var(--space-3);
    border-block-start: 1px solid var(--border);

    & dt {
      color: var(--text-muted);
    }
  }

  .send-muted {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .send-manual {
    margin-block-start: var(--space-2);
    font-size: var(--text-sm);

    & > summary {
      cursor: pointer;
    }

    &[open] > summary {
      margin-block-end: var(--space-2);
    }
  }

  .send-more {
    display: flex;
    gap: var(--space-2);
    margin-block-start: var(--space-3);
    margin-inline-start: calc(-1 * var(--hm-space-1-5));
  }

  /* ── Send - Progress ──────────────────────────────────────────────────── */
  .send-working {
    margin-block-end: var(--space-4);
  }
</style>
