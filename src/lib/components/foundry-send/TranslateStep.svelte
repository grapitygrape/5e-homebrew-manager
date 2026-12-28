<!--
  TranslateStep - Send to Foundry, step 1: which entries (EntryPicker), who
  translates them, and how far it is. While it runs the picked kinds count up;
  with no agent it lists the requests to answer by hand, above the picker.
-->
<script lang="ts">
  import AgentPicker from '#lib/components/AgentPicker.svelte';
  import WaitingCall from '#lib/components/intake/WaitingCall.svelte';
  import type { SendPage } from '#lib/state/send-page.svelte.ts';
  import { runtime } from '#lib/state/runtime.svelte.ts';
  import Banner from '#lib/ui/Banner.svelte';
  import Bar from '#lib/ui/Bar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Link from '#lib/ui/Link.svelte';
  import { formatNumber, plural } from '#lib/util.ts';
  import EntryPicker from './EntryPicker.svelte';
  import LeftOutNote from './LeftOutNote.svelte';
  import StepHead from './StepHead.svelte';

  let { page }: { page: SendPage } = $props();

  let picking = $state(false);
  /** "Translate again" was pressed, and waits for a yes. */
  let sure = $state(false);

  const running = $derived(page.busy && page.phase !== 'reading-file');
  const left = $derived(page.todo.length);
  // Translated before, and edited since.
  const changed = $derived(left > 0 && page.todo.every((e) => e.is === 'changed'));
  const answering = $derived(page.byHand && page.waiting.length > 0);
  // Ticked since the requests were written: Start writes theirs.
  const unasked = $derived.by(() => {
    const written = new Set(page.waiting.flatMap((c) => c.records.flatMap((r) => [r.id, ...(r.twins ?? []).map((t) => t.id)])));
    return page.todo.some((e) => !written.has(e.id));
  });
  const none = $derived(!page.tickedRows.length);
  // Start does the same when what is ticked is all there is to do.
  const wholeBook = $derived(!page.byHand && page.uncheckedInBook > left);
  const asking = $derived([...new Set(Object.values(page.asking))]);

  const title = $derived.by(() => {
    if (none && !running) return 'Choose what to convert';
    if (running || answering) return `${formatNumber(page.done)} of ${formatNumber(page.total)} done`;
    if (!left) return page.total ? 'What you picked is translated' : 'What you picked is ready to send';
    if (changed) return `${formatNumber(left)} ${plural(left, 'entry', 'entries')} changed`;
    if (page.done) return `${formatNumber(page.done)} of ${formatNumber(page.total)} done`;
    return 'Choose what to convert';
  });

  const text = $derived.by(() => {
    if (page.stopping) return 'Stopping…';
    if (page.phase === 'checking')
      return page.secondRead
        ? `Checking each result against the book, ${page.secondRead.done} of ${page.secondRead.total}`
        : 'Checking each result against the book';
    if (page.phase === 'saving') return 'Saving…';
    if (running) return asking.length ? `Translating ${asking.join(', ')} and others` : 'Translating…';
    if (none) return 'Each entry becomes a Foundry document with working rolls, then gets checked against the book.';
    if (answering) return 'Copy each request into an AI chat, then paste the whole answer back.';
    if (!left)
      return page.total
        ? 'Send it, pick something else, or edit the book: an entry whose text changes is translated again.'
        : 'Nothing in it has to be translated.';
    if (changed)
      return `Only ${left === 1 ? 'this one is' : 'these are'} redone.${page.done ? ` The other ${formatNumber(page.done)} won't change.` : ''}`;
    return 'Each entry becomes a Foundry document with working rolls, then gets checked against the book.';
  });

  const start = $derived(
    changed ? `Translate ${left === 1 ? 'it' : `these ${formatNumber(left)}`}` : page.done ? 'Continue' : 'Start',
  );
</script>

<StepHead {title} {text}>
  {#snippet actions()}
    {#if running}
      <Button variant="text" disabled={page.stopping} data-action="stop" onclick={page.stop}>Stop</Button>
      <Button variant="primary" disabled={!page.ran} onclick={() => (page.step = 1)}>Next</Button>
    {:else}
      <Link variant="text" href="/files">Cancel</Link>
      {#if !none && (!left || (answering && !unasked))}
        <Button variant="primary" data-action="next" disabled={!page.canGoOn} onclick={() => (page.step = page.look.length ? 1 : 2)}
          >Next</Button
        >
      {:else}
        {#if page.problem && page.ran}
          <Button variant="text" onclick={() => (page.step = page.look.length ? 1 : 2)}>Go on without {left === 1 ? 'it' : 'them'}</Button>
        {/if}
        <Button variant="primary" data-action="start" disabled={page.busy || none} onclick={page.start}>{start}</Button>
      {/if}
    {/if}
  {/snippet}
</StepHead>

{#if page.problem}
  <Banner tone="error" text={page.halted ? `${page.agentLine || 'It'} stopped: ${page.problem}` : page.problem} class="translate-problem" />
{/if}

{#if running}
  <Bar class="translate-bar" variant="live" value={page.percent} />
{/if}

{#if answering}
  <!-- ── Answering by hand ─────────────────────────────────────────────── -->
  {#if page.note}<p class="translate-note" role="status">{page.note}</p>{/if}
  <div class="translate-calls">
    {#each page.waiting as call (call.id)}
      <WaitingCall
        {call}
        noun="entry"
        nouns="entries"
        error={page.pasteError[call.id]}
        disabled={page.busy}
        oncopy={() => page.copyPrompt(call.id)}
        onsend={(provider) => page.sendPrompt(call.id, provider)}
        onsave={(reply) => page.savePaste(call.id, reply)}
      />
    {/each}
  </div>
{/if}

{#if running}
  <!-- ── What is being converted ───────────────────────────────────────── -->
  <ul class="translate-rows">
    {#each page.progress as g (g.id)}
      <li class="translate-row">
        <span>{g.label}</span>
        <span class="translate-count">{formatNumber(g.done)} of {formatNumber(g.total)}</span>
      </li>
    {/each}
  </ul>
{:else}
  <!-- ── What to convert ───────────────────────────────────────────────── -->
  {#if wholeBook}
    <div class="translate-whole">
      <p class="translate-note">
        <strong>Check the whole book with AI.</strong>
        It sets up every entry and holds each result against the book: {formatNumber(page.uncheckedInBook)} to go. Tables, rules, decks and
        chapters go to Foundry as they are.
      </p>
      <Button data-action="check-all" disabled={page.busy} onclick={page.checkAll}>Check the whole book</Button>
    </div>
  {/if}
  <EntryPicker {page} disabled={page.busy} />
  <LeftOutNote {page} />
  {#if page.untested.size}
    <p class="translate-note">Untested kinds come out wrong more often. Check those entries before you send.</p>
  {/if}
  {#if page.again}
    <div class="translate-again">
      {#if sure}
        <span
          >Translate {formatNumber(page.again)} again? The new {plural(page.again, 'result replaces the one it has', 'results replace these')}.</span
        >
        <Button
          size="small"
          data-action="confirm-again"
          disabled={page.busy}
          onclick={() => {
            sure = false;
            void page.startOver();
          }}>Yes, translate again</Button
        >
        <Button variant="text" size="small" onclick={() => (sure = false)}>Cancel</Button>
      {:else}
        <Button variant="text" size="small" data-action="translate-again" disabled={page.busy} onclick={() => (sure = true)}
          >Translate again</Button
        >
      {/if}
    </div>
  {/if}
{/if}

<!-- ── Who does it ───────────────────────────────────────────────────── -->
{#if running}
  <p class="translate-note">
    {#if page.look.length}{formatNumber(page.look.length)} {plural(page.look.length, 'entry needs', 'entries need')} a look so far.{/if}
    You can leave this page. Progress is saved.
  </p>
{:else if !runtime.tauri}
  <p class="translate-note">In the browser you answer each request by hand. The desktop app does it for you.</p>
{:else}
  <div class="translate-agent">
    <span class="translate-note"
      >{page.pick.agent ? `Using ${page.agentLine}` : "No AI picked: you'll answer each request by hand"}</span
    >
    <Button variant="text" size="small" aria-expanded={picking} onclick={() => (picking = !picking)}
      >{picking ? 'Done' : 'Change'}</Button
    >
  </div>
  {#if picking}<AgentPicker pick={page.pick} disabled={page.busy} />{/if}
{/if}

<style>
  /* ── Translate - Rows ─────────────────────────────────────────────────── */
  .translate-rows {
    margin: 0;
    padding: 0;
    border-block-end: 1px solid var(--border);
    list-style: none;
  }

  .translate-row {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    padding-block: var(--space-2);
    padding-inline: var(--space-1);
    border-block-start: 1px solid var(--border);
  }

  .translate-count {
    margin-inline-start: auto;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }

  /* ── Translate - Progress ─────────────────────────────────────────────── */
  :global(.translate-bar),
  :global(.translate-problem) {
    margin-block-end: var(--space-4);
  }

  .translate-calls {
    display: grid;
    gap: var(--space-2);
    margin-block-end: var(--space-6);
  }

  .translate-again {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    margin-block-start: var(--space-3);
  }

  /* ── Translate - The whole book ───────────────────────────────────────── */
  .translate-whole {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: var(--space-4);
    margin-block-end: var(--space-5);

    & .translate-note {
      margin: 0;
      text-wrap: pretty;
    }
  }

  /* ── Translate - Notes ────────────────────────────────────────────────── */
  .translate-note {
    margin-block: var(--space-3) 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .translate-agent {
    display: flex;
    align-items: center;
    gap: var(--space-1);
    margin-block: var(--space-3) var(--space-2);

    & .translate-note {
      margin: 0;
    }
  }
</style>
