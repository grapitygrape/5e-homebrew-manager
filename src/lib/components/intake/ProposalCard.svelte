<!--
  ProposalCard - one record's answer on the Prepare for Foundry page: why the
  model proposes it, the record's text with the sentences it quoted marked,
  the Foundry document before and after (from the dry run), what it left
  out, and its flags up top. Accept, Reject and Ask again stage a decision;
  nothing is written until the page's Apply.
-->
<script lang="ts">
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
  import TextareaInput from '#lib/ui/TextareaInput.svelte';
  import {
    allowedDecisions,
    FLAG_TEXT,
    lineChanges,
    markQuotes,
    recordParagraphs,
    type ReviewItem,
    type StagedDecision,
  } from '#lib/engine/intake/index.ts';
  import type { Obj } from '#lib/util.ts';

  let {
    item,
    staged,
    sample = false,
    text,
    onstage,
    onunstage,
  }: {
    item: ReviewItem;
    staged?: StagedDecision;
    /** One of the family's spot checks. */
    sample?: boolean;
    /** The record's text, once the file has been read. */
    text?: Obj;
    onstage: (d: StagedDecision) => void;
    onunstage: () => void;
  } = $props();

  const r = $derived(item.result);
  const allowed = $derived(allowedDecisions(item));
  const lines = $derived(lineChanges(r.before, r.after));
  const marked = $derived(
    text ? markQuotes(recordParagraphs(text), r.quotes.map((q) => q.quote)) : null,
  );
  const STATUS: Record<string, { label: string; variant: 'default' | 'accent' | 'positive' | 'danger' | 'warning' }> = {
    proposed: { label: 'To review', variant: 'accent' },
    accepted: { label: 'Accepted', variant: 'positive' },
    rejected: { label: 'Rejected', variant: 'default' },
    invalid: { label: 'Failed the checks', variant: 'danger' },
    kept: { label: 'No change needed', variant: 'default' },
  };
  const status = $derived(STATUS[item.status] ?? { label: item.status, variant: 'default' as const });
  const STAGED: Record<StagedDecision['decision'], string> = {
    accept: 'Will accept',
    reject: 'Will reject',
    redo: 'Will ask again',
  };

  /** The note typed for a reject or an ask-again, before it's staged. */
  let note = $state('');
  let asking = $state<'' | 'reject' | 'redo'>('');

  function confirmNote() {
    if (asking === 'redo') onstage({ decision: 'redo', note: note.trim() || 'Try again.' });
    else if (asking === 'reject') onstage({ decision: 'reject', note: note.trim() });
    asking = '';
    note = '';
  }
</script>

<article
  class="proposal-card"
  class:proposal-card-staged={!!staged}
  aria-label={item.key.name}
>
  <header class="proposal-head">
    <h3 class="proposal-name">{item.key.name}</h3>
    <span class="proposal-kind">{item.key.prop}</span>
    <Badge variant={status.variant}>{status.label}</Badge>
    {#if sample}<Badge variant="warning" title="Look at this one before accepting the family in one go">Spot check</Badge>{/if}
    {#if staged}<Badge variant="positive">{STAGED[staged.decision]}</Badge>{/if}
  </header>

  {#if r.flags.some((f) => f !== 'warnings')}
    <ul class="proposal-flags">
      {#each r.flags.filter((f) => f !== 'warnings') as f (f)}
        <li class="proposal-flag proposal-flag-{f}">
          <strong>{FLAG_TEXT[f].label}.</strong>
          {FLAG_TEXT[f].detail}
        </li>
      {/each}
    </ul>
  {/if}

  {#if r.why}<p class="proposal-why">{r.why}</p>{/if}
  {#if item.redo !== undefined}
    <p class="proposal-note">Asked again on the next plan: {item.redo}</p>
  {/if}
  {#if item.reason && item.status === 'rejected'}
    <p class="proposal-note">Rejected: {item.reason}</p>
  {/if}

  {#if r.errors.length}
    <ul class="proposal-errors">
      {#each r.errors as e, i (i)}<li>{e}</li>{/each}
    </ul>
  {/if}

  <div class="proposal-body">
    <section class="proposal-text" aria-label="The record's text">
      <h4>The text</h4>
      {#if marked}
        {#each marked.paras as p, i (i)}
          <p class:proposal-text-heading={p.heading}>
            {#each p.parts as part, k (k)}{#if part.quote === undefined}{part.text}{:else}<mark
                  class="proposal-quote"
                  class:proposal-quote-left-out={r.quotes[part.quote].what === 'leftOut'}
                  title={r.quotes[part.quote].what}>{part.text}</mark
                >{/if}{/each}
          </p>
        {/each}
      {:else}
        <p class="proposal-muted">Reading the file…</p>
      {/if}
      {#if r.quotes.length}
        <details class="proposal-quotes">
          <summary>What each quote became</summary>
          <ul>
            {#each r.quotes as q, i (i)}<li><b>{q.what}</b>: “{q.quote}”</li>{/each}
          </ul>
        </details>
      {/if}
    </section>

    {#if r.before?.length || r.after?.length}
      <section class="proposal-lines" aria-label="In Foundry, before and after">
        <div>
          <h4>In Foundry now</h4>
          <ul>
            {#each lines.before as l, i (i)}<li class:proposal-line-removed={l.changed}>{l.text}</li>{:else}<li
                class="proposal-muted">Nothing</li>{/each}
          </ul>
        </div>
        <div>
          <h4>After</h4>
          <ul>
            {#each lines.after as l, i (i)}<li class:proposal-line-added={l.changed}>{l.text}</li>{:else}<li
                class="proposal-muted">Nothing</li>{/each}
          </ul>
        </div>
      </section>
    {/if}
  </div>

  {#if r.native?.length || r.options?.length}
    <ul class="proposal-native">
      {#each r.native ?? [] as n, i (i)}<li>Sets <code>{n.field}</code>: <code>{JSON.stringify(n.value)}</code></li>{/each}
      {#each r.options ?? [] as o, i (i)}<li>A choice: <code>{JSON.stringify(o.names ?? o)}</code></li>{/each}
    </ul>
  {/if}

  {#if r.leftOut.length}
    <section class="proposal-left-out" aria-label="Left out">
      <h4>Left out</h4>
      <ul>
        {#each r.leftOut as l, i (i)}
          <li class:proposal-assumed={!!l.assumed}>
            {l.quote ? `“${String(l.quote)}”: ` : ''}{String(l.reason ?? '')}
            {#if l.assumed}<Badge variant="warning">assumed rule</Badge>{/if}
          </li>
        {/each}
      </ul>
    </section>
  {/if}

  {#if r.warnings.length || r.sideNotes?.length}
    <details class="proposal-warnings">
      <summary>{r.warnings.length + (r.sideNotes?.length ?? 0)} notes from the checks</summary>
      <ul>
        {#each [...r.warnings, ...(r.sideNotes ?? [])] as w, i (i)}<li>{w}</li>{/each}
      </ul>
    </details>
  {/if}

  {#if allowed.length}
    <footer class="proposal-actions">
      {#if staged}
        <Button size="small" onclick={onunstage}>Change my mind</Button>
      {:else if asking}
        <TextareaInput
          bind:value={note}
          rows={2}
          placeholder={asking === 'redo' ? 'What should it do differently?' : 'Why (optional)'}
          aria-label={asking === 'redo' ? 'Note for asking again' : 'Reason for rejecting'}
        />
        <Button size="small" variant="primary" onclick={confirmNote}
          >{asking === 'redo' ? 'Ask again' : 'Reject'}</Button
        >
        <Button size="small" variant="text" onclick={() => (asking = '')}>Cancel</Button>
      {:else}
        {#if allowed.includes('accept')}
          <Button size="small" variant="primary" onclick={() => onstage({ decision: 'accept' })}>Accept</Button>
        {/if}
        {#if allowed.includes('reject')}
          <Button size="small" onclick={() => (asking = 'reject')}>Reject</Button>
        {/if}
        <Button size="small" variant="text" onclick={() => (asking = 'redo')}>Ask again</Button>
      {/if}
    </footer>
  {/if}
</article>

<style>
  /* ── Proposal Card - Base ──────────────────────────────────────────────── */
  .proposal-card {
    --proposal-edge: var(--border);

    display: grid;
    gap: var(--space-2);
    padding-block: var(--space-3);
    padding-inline: var(--space-4);
    border: 1px solid var(--border);
    border-inline-start: 0.1875rem solid var(--proposal-edge);
    border-radius: var(--radius-sm);
    background: var(--bg-panel);

    & h4 {
      margin: 0;
      color: var(--text-muted);
      font-size: var(--text-xs);
      font-weight: var(--font-weight-semibold);
      letter-spacing: var(--tracking-wide);
      text-transform: uppercase;
    }

    & :is(p, ul) {
      margin: 0;
    }
  }

  /* ── Proposal Card - Header ────────────────────────────────────────────── */
  .proposal-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--space-2);
  }

  .proposal-name {
    margin: 0;
    font-size: var(--text-base);
  }

  .proposal-kind,
  .proposal-muted {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  /* ── Proposal Card - Flags and Notes ───────────────────────────────────── */
  .proposal-flags {
    display: grid;
    gap: var(--space-1);
    padding: 0;
    list-style: none;
  }

  .proposal-flag {
    --flag-tone: var(--warn);

    padding-block: var(--space-1);
    padding-inline: var(--space-2);
    border-inline-start: 0.1875rem solid var(--flag-tone);
    border-radius: var(--radius-sm);
    background: color-mix(in oklch, var(--flag-tone) 12%, transparent);
    font-size: var(--text-sm);
  }

  .proposal-flag-removes-side-data {
    --flag-tone: var(--danger);
  }

  .proposal-flag-beside-side-data {
    --flag-tone: var(--gold);
  }

  .proposal-why {
    font-weight: var(--font-weight-medium);
  }

  .proposal-note {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .proposal-errors {
    padding-inline-start: var(--space-4);
    color: var(--danger);
    font-size: var(--text-sm);
  }

  /* ── Proposal Card - Text and Lines ────────────────────────────────────── */
  .proposal-body {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    gap: var(--space-4);
  }

  .proposal-text {
    display: grid;
    gap: var(--space-1);
    font-size: var(--text-sm);
  }

  .proposal-text-heading {
    font-weight: var(--font-weight-semibold);
  }

  .proposal-quote {
    padding-inline: 0.0625rem;
    border-radius: 0.125rem;
    background: color-mix(in oklch, var(--gold) 30%, transparent);
    color: inherit;
  }

  .proposal-quote-left-out {
    background: color-mix(in oklch, var(--text-muted) 22%, transparent);
  }

  .proposal-quotes,
  .proposal-warnings {
    color: var(--text-muted);
    font-size: var(--text-xs);

    & ul {
      padding-inline-start: var(--space-4);
    }
  }

  .proposal-lines {
    display: grid;
    align-content: start;
    gap: var(--space-2);

    & ul {
      padding: 0;
      font-family: var(--font-mono);
      font-size: var(--text-xs);
      list-style: none;
    }

    & li {
      padding-inline: var(--space-1);
      border-radius: 0.125rem;
    }
  }

  .proposal-line-removed {
    background: color-mix(in oklch, var(--danger) 14%, transparent);
    text-decoration: line-through;
  }

  .proposal-line-added {
    background: color-mix(in oklch, var(--ok) 16%, transparent);
  }

  /* ── Proposal Card - Native Fields and Left Out ────────────────────────── */
  .proposal-native,
  .proposal-left-out ul {
    padding-inline-start: var(--space-4);
    font-size: var(--text-sm);
  }

  .proposal-left-out {
    display: grid;
    gap: var(--space-1);
  }

  .proposal-assumed {
    color: var(--warn-darker);
  }

  /* ── Proposal Card - Actions ───────────────────────────────────────────── */
  .proposal-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);

    & :global(textarea) {
      flex: 1 1 16rem;
    }
  }

  /* ── Proposal Card - States ────────────────────────────────────────────── */
  .proposal-card:has(.proposal-flag-removes-side-data) {
    --proposal-edge: var(--danger);
  }

  .proposal-card-staged {
    --proposal-edge: var(--ok);
  }

  /* ── Proposal Card - Responsive ────────────────────────────────────────── */
  @media (max-width: 900px) {
    .proposal-body {
      grid-template-columns: 1fr;
    }
  }
</style>
