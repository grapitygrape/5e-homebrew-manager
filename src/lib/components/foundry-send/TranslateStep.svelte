<!--
  TranslateStep - Send to Foundry, step 1: what to convert, who does it, and how
  far it is. While it runs the rows count up; with no agent it lists the requests
  to answer by hand.
-->
<script lang="ts">
  import AgentPicker from '#lib/components/AgentPicker.svelte';
  import WaitingCall from '#lib/components/intake/WaitingCall.svelte';
  import type { SendPage } from '#lib/state/send-page.svelte.ts';
  import { runtime } from '#lib/state/runtime.svelte.ts';
  import Badge from '#lib/ui/Badge.svelte';
  import Banner from '#lib/ui/Banner.svelte';
  import Bar from '#lib/ui/Bar.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Link from '#lib/ui/Link.svelte';
  import { formatNumber, plural } from '#lib/util.ts';
  import StepHead from './StepHead.svelte';

  let { page }: { page: SendPage } = $props();

  /** Names listed before "and N more". */
  const LISTED = 8;

  let picking = $state(false);

  const running = $derived(page.busy && page.phase !== 'reading-file');
  const left = $derived(page.todo.length);
  // Only what's new or edited, after a run that finished.
  const changed = $derived(page.ran && left > 0 && page.todo.every((e) => e.is !== 'same') && page.done > 0);
  const answering = $derived(page.byHand && page.waiting.length > 0);
  const asking = $derived([...new Set(Object.values(page.asking))]);

  const title = $derived.by(() => {
    if (running || answering) return `${formatNumber(page.done)} of ${formatNumber(page.total)} done`;
    if (!left) return 'Everything is translated';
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
    if (answering) return 'Copy each request into an AI chat, then paste the whole answer back.';
    if (!left) return "Nothing new since last time. Edit the book and the changed entries show up here.";
    if (changed) return `Only ${left === 1 ? 'this one is' : 'these are'} redone. The other ${formatNumber(page.done)} don't change.`;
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
      {#if answering || !left}
        <Button variant="primary" disabled={!page.ran} onclick={() => (page.step = page.look.length ? 1 : 2)}>Next</Button>
      {:else}
        {#if page.problem && page.ran}
          <Button variant="text" onclick={() => (page.step = page.look.length ? 1 : 2)}>Go on without {left === 1 ? 'it' : 'them'}</Button>
        {/if}
        <Button variant="primary" data-action="start" disabled={page.busy || !page.total} onclick={page.start}>{start}</Button>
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
{:else if changed && !running}
  <!-- ── What changed ──────────────────────────────────────────────────── -->
  <ul class="translate-rows">
    {#each page.todo.slice(0, LISTED) as e (e.id)}
      <li class="translate-row">
        <span>{e.name}</span>
        <span class="translate-count">{e.is === 'new' ? 'New' : 'Text changed'}</span>
      </li>
    {/each}
    {#if left > LISTED}<li class="translate-row translate-count">and {formatNumber(left - LISTED)} more</li>{/if}
  </ul>
{:else}
  <!-- ── What to convert ───────────────────────────────────────────────── -->
  <ul class="translate-rows">
    {#each page.kinds as k (k.kind)}
      <li>
        <label class={['translate-row', !k.on && 'translate-row-off']}>
          {#if !running}
            <input type="checkbox" checked={k.on} disabled={page.busy} onchange={() => page.toggle(k.kind)} />
          {/if}
          <span>{k.label}</span>
          {#if k.untested}<Badge variant="warning">Untested</Badge>{/if}
          <span class="translate-count"
            >{(running || k.done) && k.on ? `${formatNumber(k.done)} of ` : ''}{formatNumber(k.total)}</span
          >
        </label>
      </li>
    {/each}
  </ul>
  {#if !running && page.kinds.some((k) => k.untested)}
    <p class="translate-note">
      Untested kinds come out wrong more often. You can still tick them, and check those entries before you send. What you
      leave unticked goes with its text and no buttons.
    </p>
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

    & input {
      inline-size: 1rem;
      block-size: 1rem;
      margin: 0;
      accent-color: var(--gold);
    }
  }

  .translate-count {
    margin-inline-start: auto;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
  }

  .translate-row-off {
    color: var(--text-muted);
  }

  /* ── Translate - Progress ─────────────────────────────────────────────── */
  :global(.translate-bar),
  :global(.translate-problem) {
    margin-block-end: var(--space-4);
  }

  .translate-calls {
    display: grid;
    gap: var(--space-2);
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
