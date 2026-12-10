<!--
  ChildCascadeModal — confirmation prompt when blocking or unblocking a parent
  entity (Class, Race, Base Item, Item Group, Deck, or summoning Spell) affects
  structural children (subclasses, subraces/race variants, derived items, cards,
  or summoned creatures).
-->
<script lang="ts">
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import SourceTag from '#lib/components/SourceTag.svelte';
  import { describeChildSummary, propLabel } from '#lib/engine/blocklist/index.ts';
  import { formatNumber } from '#lib/util.ts';
  import type { CascadeChoice, CascadePrompt } from './blocklist-model.ts';

  interface Props extends CascadePrompt {
    onchoose: (choice: CascadeChoice) => void;
  }

  let { mode, parentLabel, children, onchoose }: Props = $props();
  const oncancel = () => onchoose('cancel');

  const summary = $derived(describeChildSummary(children));
  const hasMultipleTypes = $derived(
    new Set(children.map((c) => c.prop)).size > 1,
  );
  const singular = $derived(children.length === 1);
  const totalCount = $derived(formatNumber(1 + children.length));
</script>

<Modal
  title={mode === 'block'
    ? 'Also block related content?'
    : 'Also unblock related content?'}
  onclose={oncancel}
  size="small"
>
  <p class="lead">
    {#if mode === 'block'}
      Blocking <strong>{parentLabel}</strong> will also remove
      <strong>{summary}</strong> from your game:
    {:else}
      <strong>{parentLabel}</strong> has <strong>{summary}</strong> that
      {singular ? 'is' : 'are'} still blocked. Remove
      {singular ? 'it' : 'them'} from the blocklist?
    {/if}
  </p>

  <div class="scroll">
    <ul class="children">
      {#each children as child (`${child.prop}|${child.hash}|${child.source}`)}
        <li>
          <span class="name">{child.name}</span>
          {#if hasMultipleTypes}
            <span class="type">{propLabel(child.prop)}</span>
          {/if}
          <SourceTag source={child.source} class="src" />
        </li>
      {/each}
    </ul>
  </div>

  {#snippet footer()}
    <Button onclick={oncancel}>Cancel</Button>
    <Button onclick={() => onchoose('parent')}>
      {mode === 'block' ? 'Block parent only' : 'Keep children blocked'}
    </Button>
    <Button variant="primary" onclick={() => onchoose('all')}>
      {mode === 'block'
        ? `Block all (${totalCount})`
        : `Remove all (${totalCount})`}
    </Button>
  {/snippet}
</Modal>

<style>
  .lead {
    margin: 0;
    font-size: var(--text-sm);
    color: var(--text-main);
    line-height: 1.45;
  }

  .scroll {
    flex: 1;
    min-block-size: 0;
    max-block-size: 46vh;
    overflow-y: auto;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg-inset, var(--bg-app));
  }

  .children {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .children li {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    padding-block: 0.45rem;
    padding-inline: 0.75rem;
    font-size: var(--text-sm);
    border-block-end: 1px solid var(--border);
  }

  .children li:last-child {
    border-block-end: none;
  }

  .name {
    flex: 1;
    min-inline-size: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .type {
    font-size: var(--text-xs);
    color: var(--text-muted);
    flex-shrink: 0;
  }

  .children :global(.src) {
    flex-shrink: 0;
  }
</style>
