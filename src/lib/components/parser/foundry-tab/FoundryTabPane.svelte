<!--
  FoundryTabPane - the Homebrew Builder's Foundry tab: the entry under the
  cursor, the world it's about, and its cards (CardList), or one of them opened
  over the list with Back: Image (IconPickerPane, in dev builds that found
  Foundry's icons, `index`), PrepareCard, SendCard, ViewCard or UpdateCard.
  The state is lib/state/foundry-tab.svelte.ts, kept by OutlinePane so an open
  card is still open after a look at another tab. While this is on screen it
  tells that state where the cursor is, when the file was saved, and to look
  again at what a coding agent did (also while another tab was shown). It has
  it look for the entry's copies in the world and compare it with what's there,
  and the world's line reads what the world has, as on the Send to Foundry page.
  The box and the list that several cards have are styled here.
-->
<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import WorldRow from '#lib/components/foundry-send/WorldRow.svelte';
  import type { FoundryInstall } from '#lib/data/config.ts';
  import { INTAKE_CHANGED } from '#lib/intake-agent.ts';
  import type { FoundryIconIndex } from '#lib/state/foundry-icons.svelte.ts';
  import type {
    FoundryCard,
    FoundryTab,
  } from '#lib/state/foundry-tab.svelte.ts';
  import type { ParserController } from '#lib/state/parser-controller.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import IconPickerPane from '../IconPickerPane.svelte';
  import CardList, { CARDS } from './CardList.svelte';
  import PrepareCard from './PrepareCard.svelte';
  import SendCard from './SendCard.svelte';
  import UpdateCard from './UpdateCard.svelte';
  import { press } from './press.ts';
  import ViewCard from './ViewCard.svelte';

  let {
    ctl,
    tab,
    index,
  }: {
    ctl: ParserController;
    tab: FoundryTab;
    index: FoundryIconIndex | null;
  } = $props();

  const page = $derived(tab.page);
  const cards = $derived(tab.cards.filter((c) => c.id !== 'image' || index));
  const heading = $derived(tab.heading);
  const open = $derived(tab.open === 'image' && !index ? null : tab.open);
  /** An open Prepare, Send, View or Update isn't about what is being typed. */
  const held = $derived(!!open && open !== 'image');

  $effect(() => {
    const node = ctl.activeNode;
    const at = node && {
      prop: node.type,
      entity: node.entity,
      dirty: ctl.dirty,
    };
    untrack(() => tab.follow(at));
  });

  $effect(() => {
    const saved = ctl.diskVersion;
    // A save made while the page is busy is read when it's done.
    void page?.busy;
    untrack(() => void tab.read(saved));
  });

  // A save of a big book is read when something needs it (`tab.unreadSave`).
  const unreadEntry = $derived(tab.unreadEntry);
  $effect(() => {
    void unreadEntry;
    return untrack(() => tab.readSoon());
  });

  // Derived first: the bridge is polled, and only another question is news.
  const toFind = $derived(tab.toFind);
  $effect(() => {
    void toFind;
    return untrack(() => tab.lookSoon());
  });
  const toCompare = $derived(tab.updating.toCompare);
  $effect(() => {
    void toCompare;
    return untrack(() => tab.updating.compareSoon());
  });

  // A coding agent ran a step on this file (lib/intake-agent.ts), now or while
  // another tab was shown. After the effect that reads: on a first look the
  // page is reading already, and this does nothing.
  onMount(() => {
    tab.refresh();
    const changed = (e: Event) => {
      if ((e as CustomEvent<{ file: string }>).detail?.file === page?.file)
        tab.refresh();
    };
    window.addEventListener(INTAKE_CHANGED, changed);
    return () => {
      window.removeEventListener(INTAKE_CHANGED, changed);
      tab.dropQuestions();
    };
  });

  let installs = $state<FoundryInstall[]>([]);
  let root = $state<HTMLElement>();
  /** Open a card, or go back with null. The button pressed goes away, so focus moves to the one that undoes it. `of`: the row of another entry, to open Update of. */
  async function show(card: FoundryCard | null, of?: string): Promise<void> {
    const next = card ? 'foundry-back' : `foundry-card-${open}`;
    if (of) tab.openUpdateOf(of);
    else tab.open = card;
    await tick();
    const find = (selector: string) =>
      root?.querySelector<HTMLElement>(selector);
    // That card may be off now, or not listed: then the first that isn't.
    (
      find(`[data-action="${next}"]:enabled`) ??
      find('[data-action^="foundry-card-"]:enabled')
    )?.focus();
  }
</script>

<div class="foundry-tab" tabindex="-1" bind:this={root}>
  {#if page}
    <header class="foundry-tab-heading">
      {#if heading.name}
        <div class="foundry-tab-entry">
          <strong>{heading.name}</strong>
          <small>{heading.about}</small>
        </div>
      {/if}
      <!-- Stays while the cursor moves: drawing it again reads the world again. -->
      <div
        class={[
          'foundry-tab-world',
          page.worldOpen && 'foundry-tab-world-open',
        ]}
      >
        <WorldRow
          {page}
          disabled={page.sending !== null}
          off="Send, View and Update stay"
          bind:installs
        />
      </div>
    </header>
    {#if ctl.dirty && tab.row}
      <p class="foundry-tab-note foundry-tab-unsaved">
        You have unsaved edits. This is about the saved file; Prepare, Send and
        Update save it first.
      </p>
    {/if}
    {#if page.checkProblem}
      <div>
        <StatusText as="p" variant="warning" class="foundry-tab-note">
          Couldn't read what {page.worldName} has, so this may be out of date. {page.checkProblem}
        </StatusText>
        <Button
          variant="text"
          size="small"
          data-action="check-world"
          onclick={() =>
            void press(
              () => root,
              () => page.checkWorld(tab.world),
              '[data-action="check-world"], [data-action="foundry-back"], [data-action^="foundry-card-"]:enabled',
            )}
        >
          Try again
        </Button>
      </div>
    {/if}
  {/if}

  <!-- Above the list too: the reason can be what closed the card. An unreadable file is said below. -->
  {#if tab.problem && !page?.loadError}
    <StatusText as="p" variant="error" class="foundry-tab-note" role="alert">
      {tab.problem}
    </StatusText>
  {/if}

  {#if ctl.parseError && !held}
    <EmptyState variant="error">{ctl.parseError}</EmptyState>
    {#if page?.loadError}
      <EmptyState variant="error">{tab.nothing}</EmptyState>
    {/if}
  {:else if page && !page.entries && !page.loadError}
    <EmptyState>Reading the file…</EmptyState>
  {:else}
    {#if tab.nothing}
      <EmptyState variant={page?.loadError ? 'error' : 'default'}>
        {tab.nothing}
      </EmptyState>
    {/if}
    {#if open && (held || cards.length)}
      <div class="foundry-tab-open">
        <Button
          variant="text"
          size="small"
          data-action="foundry-back"
          onclick={() => void show(null)}
        >
          <i
            class="fa-sharp-duotone fa-regular fa-chevron-left"
            aria-hidden="true"
          ></i>
          Back
        </Button>
        <strong>{CARDS[open].name}</strong>
      </div>
      {#if open === 'image' && index}
        <div class="foundry-tab-image"><IconPickerPane {ctl} {index} /></div>
      {:else if open === 'prepare'}
        <PrepareCard {tab} />
      {:else if open === 'send'}
        <SendCard {tab} {installs} onopen={(card, of) => void show(card, of)} />
      {:else if open === 'view'}
        <ViewCard {tab} />
      {:else if open === 'update'}
        <UpdateCard {tab} onopen={(card) => void show(card)} />
      {/if}
    {:else if cards.length}
      <CardList {cards} onopen={(card) => void show(card)} />
    {/if}
  {/if}
</div>

<style>
  .foundry-tab {
    --foundry-tab-pad: var(--space-3);

    display: grid;
    gap: var(--space-3);
    padding: var(--hm-space-1-5) var(--foundry-tab-pad);
  }

  /* ── Foundry Tab - Heading ────────────────────────────────────────────── */
  /* The world goes under the name when the two don't fit beside each other. */
  .foundry-tab-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--space-1) var(--space-2);
  }

  .foundry-tab-entry {
    & strong,
    & small {
      display: block;
    }
  }

  .foundry-tab-entry small,
  .foundry-tab-world {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  .foundry-tab-world :global(p) {
    margin-block: var(--space-1) 0;
  }

  .foundry-tab-world-open::before {
    content: '● ';
    color: var(--ok);
  }

  /* ── Foundry Tab - Open Card ──────────────────────────────────────────── */
  .foundry-tab-open {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    /* Back's arrow lines up with the text above it. */
    margin-inline-start: calc(-1 * var(--space-2));
  }

  /* The picker has its own room at the sides. */
  .foundry-tab-image {
    margin-inline: calc(-1 * var(--foundry-tab-pad));
  }

  :global(.foundry-tab-note) {
    margin: 0;
    font-size: var(--text-sm);
  }

  .foundry-tab-unsaved {
    color: var(--text-muted);
  }

  /* ── Foundry Tab - Focus ──────────────────────────────────────────────── */
  /* A card, or what a press came to (press.ts). */
  :where(.foundry-tab) :global([tabindex='-1']:focus-visible) {
    outline: var(--hm-space-0-5) solid var(--gold);
    outline-offset: var(--hm-space-0-5);
  }

  /* ── Foundry Tab - Notice ─────────────────────────────────────────────── */
  /* A box for what needs care before a press: SendCard, UpdateCard. */
  :where(.foundry-tab) :global(.foundry-tab-notice) {
    display: grid;
    gap: var(--space-2);
    padding-block: var(--space-2);
    padding-inline: var(--hm-space-2-5);
    border-inline-start: 0.1875rem solid var(--warn);
    border-radius: var(--radius-sm);
    background: var(--bg-hover);

    & :global(ul) {
      margin: 0;
      padding-inline-start: var(--space-4);
    }
  }

  /* ── Foundry Tab - List ───────────────────────────────────────────────── */
  /* The entry's parts, or its copies: PrepareCard, ViewCard. */
  :where(.foundry-tab) :global(.foundry-tab-list) {
    margin: 0;
    padding: 0;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    list-style: none;

    & > :global(li) {
      padding-block: var(--space-2);
      padding-inline: var(--space-3);
      overflow-wrap: anywhere;
    }

    & > :global(li + li) {
      border-block-start: 1px solid var(--border);
    }
  }
</style>
