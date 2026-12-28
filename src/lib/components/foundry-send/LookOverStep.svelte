<!--
  LookOverStep - Send to Foundry, step 2: the entries that need the creator, each
  with why, its text and what Foundry gets. A decision is saved at once and the
  next entry comes up. "Everything" lists the rest too.
-->
<script lang="ts">
  import type { SendEntry, SendPage } from '#lib/state/send-page.svelte.ts';
  import { allowedDecisions } from '#lib/engine/intake/index.ts';
  import Button from '#lib/ui/Button.svelte';
  import SearchInput from '#lib/ui/SearchInput.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { formatNumber, plural } from '#lib/util.ts';
  import LookDecisions from './LookDecisions.svelte';
  import StepHead from './StepHead.svelte';

  let { page }: { page: SendPage } = $props();

  /** Entries in the list before a search box helps. */
  const SEARCH_FROM = 12;

  let search = $state('');
  let saving = $state(false);

  const left = $derived(page.look.length);
  const rows = $derived(page.shown.filter((e) => e.name.toLowerCase().includes(search.trim().toLowerCase())));
  const entry = $derived(page.current);
  const can = $derived(entry && !entry.item.redo ? allowedDecisions(entry.item) : []);

  const title = $derived(
    left ? `${formatNumber(left)} ${plural(left, 'entry needs', 'entries need')} a look` : 'All looked over',
  );
  const text = $derived(
    page.busy
      ? 'More may turn up: the book is still being translated.'
      : left
        ? `The other ${formatNumber(page.list.length - left)} are ready to send.`
        : `${formatNumber(page.ready.length)} ${plural(page.ready.length, 'entry is', 'entries are')} ready to send.`,
  );

  const stand = (e: SendEntry): string =>
    e.stand === 'ready' ? 'Ready' : e.stand === 'look' ? 'Needs a look' : e.stand === 'text-only' ? 'Text only' : redone(e) ? 'Being redone' : 'Not checked yet';
  const redone = (e: SendEntry): boolean => e.item.redo !== undefined || e.item.status === 'sent';

  function choose(e: SendEntry) {
    page.choose(e.id);
  }

  async function decide(fn: () => Promise<void>) {
    saving = true;
    try {
      await fn();
    } finally {
      saving = false;
    }
  }

</script>

<StepHead {title} {text}>
  {#snippet actions()}
    <Button variant="text" onclick={() => (page.step = 0)}>Back</Button>
    <Button variant={left ? 'secondary' : 'primary'} onclick={() => (page.step = 2)}>Next</Button>
  {/snippet}
</StepHead>

{#if page.problem}<StatusText as="p" variant="error">{page.problem}</StatusText>{/if}

<div class="look-over">
  <!-- ── The list ──────────────────────────────────────────────────────── -->
  <div class="look-over-side">
    <div class="look-over-tabs" role="group" aria-label="Which entries to list">
      <button type="button" class="look-over-tab" aria-pressed={page.tab === 'look'} onclick={() => (page.tab = 'look')}
        >Needs a look</button
      >
      <button type="button" class="look-over-tab" aria-pressed={page.tab === 'all'} onclick={() => (page.tab = 'all')}
        >Everything</button
      >
    </div>
    {#if page.shown.length > SEARCH_FROM}
      <SearchInput bind:value={search} placeholder="Find an entry" aria-label="Find an entry" />
    {/if}
    <ul class="look-over-list">
      {#each rows as e (e.id)}
        <li>
          <button
            type="button"
            class="look-over-row"
            aria-current={e.id === entry?.id ? 'true' : undefined}
            onclick={() => choose(e)}
          >
            <span>{e.name}</span>
            {#if page.tab === 'all' || e.stand !== 'look'}
              <span class={['look-over-stand', e.stand === 'look' && 'look-over-stand-look']}>{stand(e)}</span>
            {/if}
          </button>
        </li>
      {:else}
        <li class="look-over-muted">{search ? 'No match.' : 'Nothing needs a look.'}</li>
      {/each}
    </ul>
  </div>

  <!-- ── One entry ─────────────────────────────────────────────────────── -->
  {#if entry}
    <article class="look-over-entry" aria-labelledby="look-over-name">
      <h3 id="look-over-name" class="look-over-name">{entry.name}</h3>
      {#if entry.why}<p class="look-over-why">{entry.why}</p>{/if}

      <div class="look-over-compare">
        <section>
          <h4 class="look-over-label">In the book</h4>
          {#each page.text(entry.id) as p, i (i)}
            {#if p.heading}<h5 class="look-over-heading">{p.text}</h5>{:else}<p>{p.text}</p>{/if}
          {:else}
            <p class="look-over-muted">This entry isn't in the file any more.</p>
          {/each}
        </section>
        <section>
          <h4 class="look-over-label">In Foundry</h4>
          <dl class="look-over-parts">
            {#each page.parts(entry.id) as part, i (i)}
              <div class="look-over-part">
                <dt>{part.label}</dt>
                <dd>{part.value}</dd>
              </div>
            {/each}
          </dl>
        </section>
      </div>

      {#if entry.stand === 'reading'}
        <p class="look-over-muted">{stand(entry)}{page.busy ? '.' : ': press Continue in step 1.'}</p>
      {:else}
        {#key entry.id}
          <!-- The page takes a note and starts; the creator goes on with the next entry. -->
          <LookDecisions
            id="look-over-note"
            {can}
            disabled={saving}
            textOnly="Send as text only"
            onaccept={() => decide(() => page.looksRight(entry.id))}
            onask={(note) => void page.askAgain(entry.id, note)}
            ontextonly={() => decide(() => page.asTextOnly(entry.id))}
          >
            {#if page.decided}
              <Button variant="text" class="look-over-undo" disabled={saving || page.busy} onclick={page.undo}>Undo</Button>
            {/if}
          </LookDecisions>
        {/key}
      {/if}
    </article>
  {/if}
</div>

<style>
  /* ── Look Over - Layout ───────────────────────────────────────────────── */
  .look-over {
    display: grid;
    grid-template-columns: minmax(11rem, 14rem) minmax(0, 1fr);
    margin-inline: calc(-1 * var(--space-5));
    margin-block-end: calc(-1 * var(--space-5));
    border-block-start: 1px solid var(--border);
  }

  .look-over-side {
    display: grid;
    align-content: start;
    gap: var(--space-3);
    padding: var(--space-4);
    border-inline-end: 1px solid var(--border);
  }

  .look-over-entry {
    display: grid;
    align-content: start;
    gap: var(--space-4);
    padding: var(--space-5);

    & :is(p, h3, h4, h5) {
      margin: 0;
    }
  }

  /* ── Look Over - Tabs ─────────────────────────────────────────────────── */
  .look-over-tabs {
    display: flex;
    gap: var(--space-1);
    padding: var(--space-1);
    border-radius: var(--radius-sm);
    background: var(--bg-field);
  }

  .look-over-tab {
    flex: 1;
    padding-block: var(--space-1);
    padding-inline: var(--space-2);
    border: 0;
    border-radius: var(--space-1);
    background: none;
    color: var(--text-muted);
    font: inherit;
    font-size: var(--text-xs);
    white-space: nowrap;
    cursor: pointer;

    &[aria-pressed='true'] {
      background: var(--bg-elevated);
      color: var(--text-main);
    }
  }

  /* ── Look Over - List ─────────────────────────────────────────────────── */
  .look-over-list {
    display: grid;
    gap: var(--hm-space-0-5);
    max-block-size: 32rem;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }

  .look-over-row {
    display: grid;
    inline-size: 100%;
    padding-block: var(--hm-space-1-5);
    padding-inline: var(--space-2);
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: inherit;
    font: inherit;
    font-size: var(--text-sm);
    text-align: start;
    cursor: pointer;

    &:is(:hover, [aria-current='true']) {
      background: var(--bg-hover);
    }
  }

  .look-over-stand {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .look-over-stand-look {
    color: var(--warn);
  }

  .look-over-muted {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  /* ── Look Over - Entry ────────────────────────────────────────────────── */
  .look-over-name {
    font-family: var(--font-display);
    font-size: var(--text-xl);
    line-height: var(--line-height-display);
  }

  .look-over-why {
    padding-block: var(--space-2);
    padding-inline: var(--space-3);
    border-radius: var(--radius-sm);
    background: color-mix(in oklab, var(--warn) 14%, transparent);
    text-wrap: pretty;
  }

  .look-over-compare {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr));
    gap: var(--space-6);

    & section {
      display: grid;
      align-content: start;
      gap: var(--space-2);
    }
  }

  .look-over-label {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .look-over-heading {
    font-size: var(--text-sm);
    font-weight: var(--font-weight-semibold);
  }

  .look-over-parts {
    margin: 0;
  }

  .look-over-part {
    padding-block: var(--space-2);
    border-block-end: 1px solid var(--border);

    &:first-child {
      padding-block-start: 0;
    }

    & dt {
      font-weight: var(--font-weight-semibold);
    }

    & dd {
      margin: 0;
      color: var(--text-figure);
      overflow-wrap: anywhere;
    }
  }

  /* ── Look Over - Decisions ────────────────────────────────────────────── */
  .look-over-entry :global(.look-over-undo) {
    margin-inline-start: auto;
  }

  /* ── Look Over - Narrow Windows ───────────────────────────────────────── */
  @media (max-width: 720px) {
    .look-over {
      grid-template-columns: minmax(0, 1fr);
    }

    .look-over-side {
      border-block-end: 1px solid var(--border);
      border-inline-end: 0;
    }
  }
</style>
