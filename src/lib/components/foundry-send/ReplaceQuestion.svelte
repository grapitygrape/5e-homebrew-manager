<!--
  ReplaceQuestion - Send wrote nothing: the world has some of it already, and
  nothing tells what was edited there. Asked once, for all of them. When it
  appears, focus goes to the answer that loses nothing, as the pressed button
  is off by then.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { SendAsks } from '#lib/foundry-export.ts';
  import { askedAbout } from '#lib/state/book-send.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { formatNumber, listNames, plural } from '#lib/util.ts';

  let {
    asks,
    disabled = false,
    onanswer,
    oncancel,
  }: {
    asks: SendAsks;
    disabled?: boolean;
    onanswer: (how: 'replace' | 'leave') => void;
    oncancel: () => void;
  } = $props();

  const entries = $derived(askedAbout(asks));
  const n = $derived(entries.length);
  const count = $derived(formatNumber(n));
  const uncopied = $derived(asks.why === 'no-copy');

  let root: HTMLElement;
  onMount(() =>
    root
      .querySelector<HTMLElement>(
        `[data-action="${uncopied ? 'leave-uncopied' : 'cancel-replace'}"]`,
      )
      ?.focus(),
  );
</script>

<div
  class="replace-question"
  role="group"
  aria-label="What to do with entries that are there already"
  bind:this={root}
>
  <StatusText as="p" variant="warning">
    {#if asks.again}Foundry changed meanwhile, so nothing was sent.{/if}
    {#if uncopied}
      {count}
      {plural(n, 'entry was', 'entries were')} sent before the app kept copies. Replace
      {plural(n, 'it, or leave it as it is', 'them, or leave them as they are')} in
      Foundry?
    {:else}
      Foundry has {count}
      {plural(n, 'entry', 'entries')} of this already, and this world's module can't
      tell what was changed there. Replace {plural(n, 'it', 'them')}?
    {/if}
  </StatusText>
  {#if n > 3}
    <details class="replace-question-names">
      <summary>{listNames(entries)}</summary>
      <ul>
        {#each entries as e, i (i)}<li>{e.name}</li>{/each}
      </ul>
    </details>
  {:else}
    <p class="replace-question-names">{listNames(entries)}</p>
  {/if}
  <div class="replace-question-answers">
    <Button
      size="small"
      data-action="replace-uncopied"
      {disabled}
      onclick={() => onanswer('replace')}
    >
      {uncopied
        ? plural(n, 'Replace it', `Replace these ${count}`)
        : plural(n, 'Replace it', 'Replace them')}
    </Button>
    {#if uncopied}
      <Button
        size="small"
        data-action="leave-uncopied"
        {disabled}
        onclick={() => onanswer('leave')}
      >
        {plural(n, 'Leave it', 'Leave them')}
      </Button>
    {/if}
    <Button
      variant="text"
      size="small"
      data-action="cancel-replace"
      onclick={oncancel}
    >
      Cancel
    </Button>
  </div>
</div>

<style>
  /* ── Replace Question ─────────────────────────────────────────────────── */
  .replace-question {
    display: grid;
    gap: var(--space-2);
    margin-block-end: var(--space-4);

    & :global(p) {
      margin: 0;
    }
  }

  .replace-question-names {
    color: var(--text-muted);
    font-size: var(--text-sm);

    & summary {
      cursor: pointer;
    }

    & ul {
      max-block-size: 16rem;
      margin-block: var(--space-1) 0;
      padding-inline-start: var(--space-5);
      overflow-y: auto;
    }
  }

  .replace-question-answers {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
</style>
