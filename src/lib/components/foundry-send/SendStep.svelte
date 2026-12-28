<!--
  SendStep - Send to Foundry, step 3: which world, which of the ticked entries
  go with buttons and which with text, and afterwards what's left to do by hand.
  A send replaces what's there, so it warns when some of them are in the world.
  "More options" opens the full dialog. What the answers left for a person goes
  along as a journal, Manual Steps, in the book's folder.
-->
<script lang="ts">
  import FoundryExportModal from '#lib/components/FoundryExportModal.svelte';
  import type { FoundryInstall } from '#lib/data/config.ts';
  import { BRIDGE_FEATURES } from '#lib/engine/foundry/types.ts';
  import { worldLabel } from '#lib/engine/foundry/world-label.ts';
  import type { ExportOutcome, ExportProgress } from '#lib/foundry-export.ts';
  import { foundry } from '#lib/state/foundry.svelte.ts';
  import type { Prepared, SendPage } from '#lib/state/send-page.svelte.ts';
  import Bar from '#lib/ui/Bar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Link from '#lib/ui/Link.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { errorText, formatNumber, plural } from '#lib/util.ts';
  import FolderName from './FolderName.svelte';
  import LeftOutNote from './LeftOutNote.svelte';
  import ManualNotes from './ManualNotes.svelte';
  import SourceFixesNote from './SourceFixesNote.svelte';
  import StepHead from './StepHead.svelte';
  import WorldRow from './WorldRow.svelte';

  let { page }: { page: SendPage } = $props();

  /** Names shown before "and N more". */
  const LISTED = 3;

  let installs = $state<FoundryInstall[]>([]);
  let working = $state(false);
  let progress = $state<ExportProgress | null>(null);
  let outcome = $state.raw<ExportOutcome | null>(null);
  let sentTo = $state('');
  let error = $state('');
  let options = $state(false);
  let folderName = $state('');

  const world = $derived(page.world.world(foundry.status.clients));
  const tooOld = $derived(!!world && !(world.features ?? []).includes(BRIDGE_FEATURES.packLayout));

  const total = $derived(page.tickedRows.length);
  const stand = (...at: Prepared[]) => page.tickedRows.filter((r) => at.includes(page.prepared(r)));
  const setUp = $derived(stand('ready'));
  const earlier = $derived(stand('changed'));
  const plain = $derived(stand('look', 'new', 'text-only'));
  const linked = $derived(page.linksOut.map((l) => l.row));
  /** Ticked entries the world has, or some of: one of several documents may be left of a removed one. */
  const there = $derived(
    page.tickedRows.filter((r) => {
      const { is } = page.inWorld(r);
      return is !== 'not-sent' && !(is === 'removed' && r.docs.length === 1);
    }).length,
  );
  const wrote = $derived(outcome?.packs.reduce((n, p) => n + p.written, 0) ?? 0);
  const refused = $derived([...(outcome?.failed ?? []), ...(outcome?.packs.flatMap((p) => p.failed) ?? [])]);
  const reload = $derived(outcome?.packs.some((p) => p.reload));
  const book = $derived(page.title || page.file);

  /** The first few by name. */
  const names = (rows: { name: string }[]): string =>
    rows.slice(0, LISTED).map((r) => r.name).join(', ') + (rows.length > LISTED ? ` and ${formatNumber(rows.length - LISTED)} more` : '');

  async function send() {
    const to = world;
    if (!to || working) return;
    working = true;
    error = '';
    progress = null;
    let step = '';
    try {
      outcome = await page.send(to, {
        folderName,
        onProgress: (p) => {
          progress = p;
          step = p.step;
        },
      });
      sentTo = to.world;
      void page.sent(worldLabel(to, installs));
    } catch (e) {
      error = [step, errorText(e)].filter(Boolean).join(': ');
    } finally {
      working = false;
    }
  }
</script>

{#if outcome}
  <!-- ── Sent ──────────────────────────────────────────────────────────── -->
  <StepHead title={`${book} is in ${sentTo}`} text={`${formatNumber(wrote)} ${plural(wrote, 'document')} sent.${reload ? ' Reload Foundry (F5) to see all of it.' : ''}`}>
    {#snippet actions()}
      <Button variant="text" onclick={() => (outcome = null)}>Send again</Button>
      <Link variant="primary" href="/files">Done</Link>
    {/snippet}
  </StepHead>

  {#each outcome.warnings as w (w)}<StatusText as="p" variant="warning">{w}</StatusText>{/each}
  {#if refused.length}
    <StatusText as="p" variant="error"
      >{formatNumber(refused.length)} {plural(refused.length, "entry didn't", "entries didn't")} go:</StatusText
    >
    <ul class="send-refused">
      {#each refused as f, i (i)}<li><b>{f.name}</b>: {f.error}</li>{/each}
    </ul>
  {/if}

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
      <Button variant="primary" data-action="send" disabled={!world || tooOld || !total || working || page.busy} onclick={send}
        >{working ? 'Sending…' : `Send ${formatNumber(total)} ${plural(total, 'entry', 'entries')}`}</Button
      >
    {/snippet}
  </StepHead>

  {#if error}<StatusText as="p" variant="error">{error}</StatusText>{/if}
  {#if there}
    <StatusText as="p" variant="warning" data-action="overwrites"
      >Changes you made in Foundry to {plural(there, 'this entry', `these ${formatNumber(there)} entries`)} will be overwritten.</StatusText
    >
  {/if}
  {#if working}
    <div class="send-progress" role="status">
      <Bar variant="live" value={progress?.total ? (100 * progress.done) / progress.total : 0} />
      <span class="send-muted">{progress?.step ?? 'Starting'}</span>
    </div>
  {/if}

  <dl class="send-rows">
    <div class="send-row">
      <dt>World</dt>
      <dd>
        <WorldRow {page} disabled={working} bind:installs />
        {#if tooOld}
          <StatusText as="p" variant="error"
            >The module in this world is too old. Update it from Settings, then reload the world.</StatusText
          >
        {/if}
      </dd>
    </div>
    <div class="send-row">
      <dt>Compendium folder</dt>
      <dd><FolderName file={page.file} title={book} client={world} disabled={working} bind:name={folderName} /></dd>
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
        <dd>{names(earlier)}, with what was set up for the earlier text</dd>
      </div>
    {/if}
    {#if plain.length}
      <div class="send-row">
        <dt>Text only</dt>
        <dd>
          {names(plain)}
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
          {names(linked)}
          <p class="send-muted">
            What you picked links to {plural(linked.length, 'this', 'these')}, and {plural(linked.length, "it isn't", "they aren't")} in the
            world.
            <Button variant="text" size="small" data-action="add-linked" disabled={working || page.busy} onclick={page.addLinked}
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
    <Button variant="text" data-action="more-options" disabled={!total || working || page.busy} onclick={() => (options = true)}>More options</Button>
  </div>
  <SourceFixesNote {page} disabled={working} />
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
  .send-progress {
    display: grid;
    gap: var(--space-1);
    margin-block-end: var(--space-4);
  }

  /* ── Send - Refused ───────────────────────────────────────────────────── */
  .send-refused {
    margin-block: 0 var(--space-4);
    padding-inline-start: var(--space-5);
    font-size: var(--text-sm);
  }
</style>
