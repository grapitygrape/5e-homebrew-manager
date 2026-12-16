<!--
  Prepare for Foundry - the LLM intake for one homebrew file (?file=), from
  the Files card's menu. Finds records whose Foundry export misses what their
  text says, writes a request for each group (answered by Claude Code with
  the homebrew-intake skill, or pasted by hand below), checks the answers,
  and lists each proposal by family to accept, reject or ask again.
  Decisions are staged until Apply; Apply backs up first, and "Undo last
  apply" restores. Accepted results live in the app data and go into Export
  to Foundry; the homebrew file is never changed.
  Logic: lib/state/intake-page.svelte.ts → lib/intake-run.ts, engine/intake/review.ts.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { beforeNavigate } from '$app/navigation';
  import { page as route } from '$app/state';
  import View from '#lib/ui/View.svelte';
  import ViewHeader from '#lib/ui/ViewHeader.svelte';
  import Banner from '#lib/ui/Banner.svelte';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import ProposalCard from '#lib/components/intake/ProposalCard.svelte';
  import WaitingCall from '#lib/components/intake/WaitingCall.svelte';
  import { IntakePage } from '#lib/state/intake-page.svelte.ts';
  import { copyText } from '#lib/clipboard.ts';
  import { formatNumber, plural } from '#lib/util.ts';

  const file = route.url.searchParams.get('file') ?? '';
  const page = new IntakePage(file);
  let showHelp = $state(false);

  onMount(() => {
    if (file) page.open();
  });

  beforeNavigate(({ cancel }) => {
    if (
      page.stagedCount &&
      !confirm(`You have ${page.stagedCount} ${plural(page.stagedCount, 'decision')} not applied. Leave anyway?`)
    )
      cancel();
  });

  const s = $derived(page.summary);
  const counts = $derived(
    s
      ? [
          { label: 'Records', value: s.records, title: 'Records in the file' },
          { label: 'Picked', value: s.gated, title: "Records whose Foundry version misses something their text says" },
          { label: 'Requests', value: s.calls, title: 'Requests written for the model' },
          { label: 'Answered', value: s.replied, title: 'Requests with an answer' },
          { label: 'Checked', value: s.checked, title: 'Answers the checks have read' },
          { label: 'Accepted', value: s.accepted },
          { label: 'Rejected', value: s.rejected },
          { label: 'Out of date', value: s.stale, title: 'Accepted, but the record has changed since', warn: !!s.stale },
        ]
      : [],
  );
  const unchecked = $derived(page.review?.unchecked.length ?? 0);
  const skillMessage = $derived(
    `Run the homebrew intake on "${file}"${page.files?.dataRoot ? `, app data "${page.files.dataRoot}"` : ''}.`,
  );
  const busyText: Record<string, string> = {
    plan: 'Reading the file and writing requests…',
    check: 'Checking answers…',
    apply: 'Applying…',
    undo: 'Undoing…',
  };
</script>

<View width="wide">
  <ViewHeader>
    <div class="prep-head">
      <h1 class="prep-title">Prepare for Foundry</h1>
      <div class="prep-actions">
        <label class="prep-everything" title="Ask about every record, not only the ones the check picks. About twice the cost.">
          <input type="checkbox" bind:checked={page.everything} disabled={!!page.busy} />
          Every record
        </label>
        <Button
          disabled={!file || !!page.busy}
          title="Find the records whose Foundry version misses something their text says, and write a request for each group"
          onclick={page.plan}>Plan a run</Button
        >
        <Button
          disabled={!file || !!page.busy}
          title="Check the answers that came back and list what they propose"
          onclick={() => page.check()}
          >Check replies{unchecked ? ` (${unchecked})` : ''}</Button
        >
        <Button variant="text" aria-expanded={showHelp} onclick={() => (showHelp = !showHelp)}
          >How to answer with Claude Code</Button
        >
      </div>
      <div class="prep-head-text">
        <p class="prep-file">{file || 'No file chosen'}</p>
        <p>
          Some of a book's rules only exist as text, so its Foundry version is
          missing actions, saves, uses or conditions. This asks Claude to fill
          them in from the text, and you decide what to keep. Your homebrew
          file is never changed: accepted results are kept by the manager and
          go into Export to Foundry.
        </p>
      </div>
    </div>
  </ViewHeader>

  {#if page.banner}
    <Banner tone={page.banner.tone} text={page.banner.text} ondismiss={() => (page.banner = null)} />
  {/if}
  {#if page.busy}
    <div class="prep-progress" role="status">
      <span>{busyText[page.busy]}{page.progress ? ` ${page.progress.done} of ${page.progress.total}` : ''}</span>
      {#if page.progress}<progress max={page.progress.total} value={page.progress.done}></progress>{/if}
    </div>
  {/if}

  {#if showHelp}
    <section class="prep-help" aria-label="How to answer with Claude Code">
      <ol>
        <li>Plan a run here. It writes one request per group of records.</li>
        <li>
          Open Claude Code in the manager's folder and ask:
          <code>{skillMessage}</code>
          <Button size="small" variant="text" onclick={() => copyText(skillMessage).catch(() => undefined)}>Copy</Button>
          It answers each request with the homebrew-intake skill and checks its own answers.
        </li>
        <li>Come back and press Check replies, then review below.</li>
      </ol>
      {#if page.files?.dir}<p class="prep-muted">The requests and answers are in <code>{page.files.dir}</code>.</p>{/if}
      <p class="prep-muted">No Claude Code? Copy each request below into a chat and paste the answer back.</p>
    </section>
  {/if}

  {#if !file}
    <EmptyState>Choose a file from Files, then Prepare for Foundry in its menu.</EmptyState>
  {:else if page.loadError}
    <EmptyState variant="error">Couldn't read this file's intake: {page.loadError}</EmptyState>
  {:else if !page.files}
    <EmptyState>Reading…</EmptyState>
  {:else}
    <dl class="prep-summary">
      {#each counts as c (c.label)}
        <div class="prep-count" class:prep-count-warn={c.warn} title={c.title}>
          <dt>{c.label}</dt>
          <dd>{c.value === undefined ? '…' : formatNumber(c.value)}</dd>
        </div>
      {/each}
    </dl>
    {#if page.brewError}
      <StatusText as="p" variant="warning">Couldn't read the file: {page.brewError}</StatusText>
    {/if}
    {#each page.files.problems as p (p)}<StatusText as="p" variant="warning">{p}</StatusText>{/each}

    {#if page.review?.waiting.length}
      <section class="prep-waiting" aria-labelledby="prep-waiting-title">
        <h2 id="prep-waiting-title">
          Waiting for an answer
          <span class="prep-muted">{page.review.waiting.length}</span>
        </h2>
        {#each page.review.waiting as call (call.id)}
          <WaitingCall
            {call}
            error={page.pasteError[call.id]}
            disabled={!!page.busy}
            oncopy={() => page.copyPrompt(call.id)}
            onsave={(text) => page.savePaste(call.id, text)}
          />
        {/each}
      </section>
    {/if}

    {#if !page.review?.families.length}
      <EmptyState>
        {page.files.calls.length
          ? 'Nothing to review yet. Answer the requests, then Check replies.'
          : 'No run yet. Plan a run to start.'}
      </EmptyState>
    {:else}
      <div class="prep-review">
        <nav class="prep-families" aria-label="Families">
          <label class="prep-kept">
            <input type="checkbox" bind:checked={page.showKept} />
            Show “no change” answers
          </label>
          <ul>
            {#each page.review.families as f (f.id)}
              <li>
                <button
                  type="button"
                  class="prep-family"
                  class:prep-family-current={page.current?.id === f.id}
                  aria-current={page.current?.id === f.id ? 'true' : undefined}
                  onclick={() => (page.family = f.id)}
                >
                  <span class="prep-family-name">{f.label}</span>
                  <span class="prep-family-counts">
                    {#if f.counts.review}<span class="prep-family-review">{f.counts.review} to review</span>{/if}
                    {#if f.counts.invalid}<span class="prep-family-invalid">{f.counts.invalid} failed</span>{/if}
                    {#if f.counts.accepted}<span>{f.counts.accepted} accepted</span>{/if}
                    {#if !f.counts.review && !f.counts.invalid && !f.counts.accepted}<span>{f.counts.kept} no change</span>{/if}
                  </span>
                </button>
              </li>
            {/each}
          </ul>
        </nav>

        <section class="prep-cards" aria-label={page.current?.label}>
          {#if page.current && page.bulk}
            <div class="prep-family-bar">
              <h2>{page.current.label}</h2>
              {#if page.bulk.sample.length}
                <span class="prep-muted">
                  {#if page.bulk.checked < page.bulk.sample.length}
                    Spot check: decide on the {page.bulk.sample.length} marked
                    proposals first ({page.bulk.checked} of {page.bulk.sample.length} done).
                  {:else}
                    Spot check done.
                  {/if}
                </span>
                <Button
                  disabled={!page.bulk.ready}
                  title={page.bulk.held.length
                    ? `Leaves out ${page.bulk.held.length} that remove your own Foundry data: decide on those one at a time.`
                    : 'Accept every proposal left in this family'}
                  onclick={() => page.acceptFamily()}>Accept all in this family ({page.bulk.ids.length})</Button
                >
              {/if}
            </div>
            {#each page.visible as item (item.id)}
              <ProposalCard
                {item}
                staged={page.staged[item.id]}
                sample={page.bulk.sample.includes(item.id)}
                text={page.texts?.get(item.id)}
                onstage={(d) => page.stage(item.id, d)}
                onunstage={() => page.unstage(item.id)}
              />
            {:else}
              <EmptyState>Only “no change” answers here.</EmptyState>
            {/each}
          {/if}
        </section>
      </div>
    {/if}

    <footer class="prep-apply" aria-label="Apply">
      <span class="prep-muted">
        {#if page.stagedCount}
          {page.stagedCount} {plural(page.stagedCount, 'decision')} not applied yet.
        {:else}
          Nothing is saved until you apply.
        {/if}
      </span>
      <Button
        disabled={!!page.busy || !page.files.canUndo}
        title="Put your decisions back as they were before the last apply"
        onclick={() => {
          if (confirm('Undo the last apply?')) page.undo();
        }}>Undo last apply</Button
      >
      <Button disabled={!!page.busy || !page.stagedCount} onclick={() => page.discard()}>Discard</Button>
      <Button variant="primary" disabled={!!page.busy || !page.stagedCount} onclick={page.apply}
        >Apply{page.stagedCount ? ` ${page.stagedCount}` : ''}</Button
      >
    </footer>
  {/if}
</View>

<style>
  /* ── Prep - Header ─────────────────────────────────────────────────────── */
  .prep-head {
    display: grid;
    grid-template-areas:
      'title actions'
      'text text';
    grid-template-columns: 1fr auto;
    align-items: center;
    column-gap: var(--space-4);
  }

  .prep-title {
    grid-area: title;
  }

  .prep-actions {
    display: flex;
    flex-wrap: wrap;
    grid-area: actions;
    align-items: center;
    justify-content: flex-end;
    gap: 0.375rem;
  }

  .prep-everything,
  .prep-kept {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    font-size: var(--text-sm);
  }

  .prep-head-text {
    grid-area: text;
    min-inline-size: 0;
    max-inline-size: 50rem;
  }

  .prep-file {
    font-weight: var(--font-weight-semibold);
  }

  .prep-muted {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  /* ── Prep - Progress and Help ──────────────────────────────────────────── */
  .prep-progress {
    display: grid;
    gap: var(--space-1);
    margin-block-end: var(--space-3);
    color: var(--text-muted);
    font-size: var(--text-xs);

    & progress {
      inline-size: 100%;
    }
  }

  .prep-help {
    margin-block-end: var(--space-3);
    padding-block: var(--space-2);
    padding-inline: var(--space-4);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg-panel);
    font-size: var(--text-sm);

    & ol {
      display: grid;
      gap: var(--space-1);
      margin: 0;
      padding-inline-start: var(--space-5);
    }

    & p {
      margin-block: var(--space-2) 0;
    }
  }

  /* ── Prep - Summary ────────────────────────────────────────────────────── */
  .prep-summary {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    margin-block: 0 var(--space-4);
  }

  .prep-count {
    min-inline-size: 6rem;
    padding-block: var(--space-1);
    padding-inline: var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg-panel);

    & dt {
      color: var(--text-muted);
      font-size: var(--text-xs);
      letter-spacing: var(--tracking-wide);
      text-transform: uppercase;
    }

    & dd {
      margin: 0;
      font-size: var(--text-lg);
      font-weight: var(--font-weight-semibold);
    }
  }

  .prep-count-warn {
    border-color: var(--warn);
  }

  /* ── Prep - Waiting ────────────────────────────────────────────────────── */
  .prep-waiting {
    margin-block-end: var(--space-4);

    & h2 {
      margin-block: 0 var(--space-1);
      font-size: var(--text-base);
    }
  }

  /* ── Prep - Review ─────────────────────────────────────────────────────── */
  .prep-review {
    display: grid;
    grid-template-columns: minmax(12rem, 16rem) minmax(0, 1fr);
    align-items: start;
    gap: var(--space-4);
  }

  .prep-families {
    position: sticky;
    inset-block-start: var(--space-2);
    display: grid;
    gap: var(--space-2);

    & ul {
      display: grid;
      gap: 0.125rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
  }

  .prep-family {
    display: grid;
    inline-size: 100%;
    padding-block: var(--space-1);
    padding-inline: var(--space-2);
    border: 0;
    border-inline-start: 0.1875rem solid transparent;
    border-radius: var(--radius-sm);
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    cursor: pointer;
  }

  .prep-family-name {
    font-weight: var(--font-weight-medium);
  }

  .prep-family-counts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .prep-family-review {
    color: var(--gold);
  }

  .prep-family-invalid {
    color: var(--danger);
  }

  .prep-cards {
    display: grid;
    gap: var(--space-3);
  }

  .prep-family-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);

    & h2 {
      margin: 0;
      font-size: var(--text-lg);
    }
  }

  /* ── Prep - Apply Bar ──────────────────────────────────────────────────── */
  .prep-apply {
    position: sticky;
    inset-block-end: 0;
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 0.375rem;
    margin-block-start: var(--space-4);
    padding-block: var(--space-2);
    border-block-start: 1px solid var(--border);
    background: var(--bg-app);

    & .prep-muted {
      margin-inline-end: auto;
    }
  }

  /* ── Prep - States ─────────────────────────────────────────────────────── */
  .prep-family:where(:hover, :focus-visible) {
    background: var(--bg-hover);
  }

  .prep-family-current {
    border-inline-start-color: var(--gold);
    background: var(--bg-hover);
  }

  /* ── Prep - Responsive ─────────────────────────────────────────────────── */
  @media (max-width: 900px) {
    .prep-head {
      grid-template-areas:
        'title'
        'actions'
        'text';
      grid-template-columns: 1fr;
      row-gap: var(--space-2);
    }

    .prep-actions {
      justify-content: flex-start;
    }

    .prep-review {
      grid-template-columns: 1fr;
    }

    .prep-families {
      position: static;
    }
  }
</style>
