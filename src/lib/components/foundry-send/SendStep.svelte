<!--
  SendStep - Send to Foundry, step 3: which world, what goes, and afterwards
  what's left to do by hand. The send is the usual one (lib/foundry-export.ts)
  with its defaults; "More options" opens the full dialog. What the answers left
  for a person goes along as a journal, Manual Steps, in the book's folder.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { getSettings } from '#lib/api/index.ts';
  import FoundryExportModal from '#lib/components/FoundryExportModal.svelte';
  import type { FoundryInstall } from '#lib/data/config.ts';
  import { BRIDGE_FEATURES } from '#lib/engine/foundry/types.ts';
  import { worldLabel } from '#lib/engine/foundry/world-label.ts';
  import { planFoundryExport, runFoundryExport, type ExportOutcome, type ExportProgress } from '#lib/foundry-export.ts';
  import { foundry } from '#lib/state/foundry.svelte.ts';
  import type { SendPage } from '#lib/state/send-page.svelte.ts';
  import Bar from '#lib/ui/Bar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Link from '#lib/ui/Link.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { errorText, formatNumber, plural } from '#lib/util.ts';
  import BookFileModal from './BookFileModal.svelte';
  import FolderName from './FolderName.svelte';
  import StepHead from './StepHead.svelte';

  let { page }: { page: SendPage } = $props();

  /** Names shown before "and N more". */
  const LISTED = 3;

  let installs = $state<FoundryInstall[]>([]);
  let chosen = $state('');
  let working = $state(false);
  let progress = $state<ExportProgress | null>(null);
  let outcome = $state.raw<ExportOutcome | null>(null);
  let sentTo = $state('');
  let error = $state('');
  let options = $state(false);
  let bookFile = $state(false);
  let folderName = $state('');

  const clients = $derived(foundry.status.clients);
  // With several worlds nothing is picked for you, so a book can't land in the wrong one.
  const world = $derived(clients.find((c) => c.clientId === chosen) ?? (clients.length === 1 ? clients[0] : undefined));
  const tooOld = $derived(!!world && !(world.features ?? []).includes(BRIDGE_FEATURES.packLayout));

  const total = $derived(page.entries?.length ?? 0);
  const setUp = $derived(new Set(page.ready.map((e) => e.id)));
  const plain = $derived((page.entries ?? []).filter((e) => !setUp.has(e.id)));
  const wrote = $derived(outcome?.packs.reduce((n, p) => n + p.written, 0) ?? 0);
  const refused = $derived([...(outcome?.failed ?? []), ...(outcome?.packs.flatMap((p) => p.failed) ?? [])]);
  const reload = $derived(outcome?.packs.some((p) => p.reload));
  const fields = $derived(
    Object.values(page.files?.overlay.records ?? {}).filter((r) => r.native?.some((n) => !n.written)).length,
  );
  const book = $derived(page.title || page.file);

  // A world that goes away takes its choice with it.
  $effect(() => {
    if (chosen && !clients.some((c) => c.clientId === chosen)) chosen = '';
  });

  onMount(() => {
    // Install addresses only make the world names clearer.
    getSettings().then(
      (s) => (installs = s.app.foundryInstalls ?? []),
      () => {},
    );
  });

  async function send() {
    const to = world;
    if (!to || working) return;
    working = true;
    error = '';
    progress = null;
    let step = '';
    try {
      const plan = await planFoundryExport(page.file);
      const packs = Object.fromEntries(plan.choices.filter((c) => c.supported).map((c) => [c.key, c.packLabel]));
      outcome = await runFoundryExport({
        file: page.file,
        clientId: to.clientId,
        packs,
        clear: false,
        manualSteps: page.manual,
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

  {#if page.manual.length}
    <section class="send-manual">
      <h3>Manual steps</h3>
      <p class="send-muted">
        Foundry can't automate these.{outcome.manualSteps
          ? " They're also in the Manual Steps journal in the book's folder, which you can delete."
          : ''}
      </p>
      <dl class="send-rows send-rows-long">
        {#each page.manual as m, i (i)}
          <div class="send-manual-row">
            <dt>{m.name}</dt>
            {#each m.notes as n, j (j)}<dd>{n}</dd>{/each}
          </div>
        {/each}
      </dl>
    </section>
  {/if}
{:else}
  <!-- ── Ready to send ─────────────────────────────────────────────────── -->
  <StepHead title={`${formatNumber(total)} ${plural(total, 'entry is', 'entries are')} ready`}>
    {#snippet actions()}
      <Button variant="text" disabled={working} onclick={() => (page.step = 1)}>Back</Button>
      <Button variant="primary" data-action="send" disabled={!world || tooOld || working || page.busy} onclick={send}
        >{working ? 'Sending…' : `Send ${formatNumber(total)} ${plural(total, 'entry', 'entries')}`}</Button
      >
    {/snippet}
  </StepHead>

  {#if error}<StatusText as="p" variant="error">{error}</StatusText>{/if}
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
        {#if !clients.length}
          <StatusText variant="warning">No world is open.</StatusText> Open yours in Foundry with the Homebrew Manager module
          on, and it shows up here.
        {:else if clients.length === 1}
          {worldLabel(clients[0], installs)}
        {:else}
          <SelectInput bind:value={chosen} aria-label="World" disabled={working}>
            <option value="">Choose a world</option>
            {#each clients as c (c.clientId)}<option value={c.clientId}>{worldLabel(c, installs)}</option>{/each}
          </SelectInput>
        {/if}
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
    <div class="send-row">
      <dt>Set up</dt>
      <dd>{formatNumber(page.ready.length)} {plural(page.ready.length, 'entry', 'entries')}</dd>
    </div>
    {#if plain.length}
      <div class="send-row">
        <dt>Text only</dt>
        <dd>
          {plain.slice(0, LISTED).map((e) => e.name).join(', ')}{plain.length > LISTED
            ? ` and ${formatNumber(plain.length - LISTED)} more`
            : ''}
          {#if page.look.length}
            <p class="send-muted">
              {formatNumber(page.look.length)} still {plural(page.look.length, 'needs', 'need')} a look.
            </p>
          {/if}
        </dd>
      </div>
    {/if}
    {#if page.manual.length}
      <div class="send-row">
        <dt>Manual steps</dt>
        <dd>A journal with notes for {formatNumber(page.manual.length)} {plural(page.manual.length, 'entry', 'entries')}</dd>
      </div>
    {/if}
  </dl>

  <div class="send-more">
    <Button variant="text" disabled={working || page.busy} onclick={() => (options = true)}>More options</Button>
    {#if fields}
      <Button variant="text" disabled={working || page.busy} onclick={() => (bookFile = true)}
        >Update the book file ({formatNumber(fields)})</Button
      >
    {/if}
  </div>
{/if}

{#if options}
  <FoundryExportModal file={page.file} {clients} onclose={() => (options = false)} />
{/if}
{#if bookFile}
  <BookFileModal file={page.file} onclose={() => (bookFile = false)} onwritten={() => page.open()} />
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

  .send-rows-long {
    max-block-size: 28rem;
    overflow-y: auto;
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

  /* ── Send - Manual Steps ──────────────────────────────────────────────── */
  .send-manual {
    display: grid;
    gap: var(--space-2);

    & h3 {
      margin: 0;
      font-size: var(--text-base);
    }
  }

  .send-manual-row {
    padding-block: var(--space-2);
    border-block-start: 1px solid var(--border);

    & dt {
      font-weight: var(--font-weight-semibold);
    }

    & dd {
      color: var(--text-figure);
      font-size: var(--text-sm);
      text-wrap: pretty;
    }
  }

  .send-refused {
    margin-block: 0 var(--space-4);
    padding-inline-start: var(--space-5);
    font-size: var(--text-sm);
  }
</style>
