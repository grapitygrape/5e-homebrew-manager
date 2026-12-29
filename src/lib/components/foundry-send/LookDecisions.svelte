<!--
  LookDecisions - what the creator can decide about one translation: Looks
  right, Ask again (with a note) and text only, of those `can` names. Make one
  for each entry (`{#key}`), so a note stays with its own. Cancel goes away when
  it's pressed, so focus goes back to Ask again.
-->
<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import type { StagedDecision } from '#lib/engine/intake/index.ts';
  import Button from '#lib/ui/Button.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';

  let {
    id,
    can,
    disabled = false,
    size,
    textOnly,
    onaccept,
    onask,
    ontextonly,
    children,
  }: {
    /** For the note's field, unique on the page. */
    id: string;
    can: StagedDecision['decision'][];
    disabled?: boolean;
    size?: 'small';
    /** What the text only button says. */
    textOnly: string;
    onaccept: () => void;
    onask: (note: string) => void;
    ontextonly: () => void;
    /** More for the end of the row. */
    children?: Snippet;
  } = $props();

  let asking = $state(false);
  let note = $state('');
  let row = $state<HTMLElement>();

  async function cancel() {
    asking = false;
    await tick();
    row?.querySelector<HTMLElement>('[data-action="ask-again"]')?.focus();
  }

  function ask() {
    const said = note.trim();
    if (!said) return;
    asking = false;
    note = '';
    onask(said);
  }
</script>

{#if asking}
  <form
    class="look-decisions-ask"
    onsubmit={(e) => {
      e.preventDefault();
      ask();
    }}
  >
    <label for={id}>What needs to change?</label>
    <TextInput
      {id}
      bind:value={note}
      placeholder="The bonus is +1, not +2"
      autofocus
    />
    <div class="look-decisions">
      <Button
        type="submit"
        variant="primary"
        {size}
        disabled={disabled || !note.trim()}
      >
        Ask again
      </Button>
      <Button variant="text" {size} onclick={() => void cancel()}>
        Cancel
      </Button>
    </div>
  </form>
{:else}
  <div class="look-decisions" bind:this={row}>
    {#if can.includes('accept')}
      <Button
        variant="primary"
        {size}
        {disabled}
        data-action="looks-right"
        onclick={onaccept}
      >
        Looks right
      </Button>
    {/if}
    {#if can.includes('redo')}
      <Button
        {size}
        {disabled}
        data-action="ask-again"
        onclick={() => (asking = true)}
      >
        Ask again
      </Button>
    {/if}
    {#if can.includes('reject')}
      <Button
        variant={can.includes('accept') ? 'text' : 'primary'}
        {size}
        {disabled}
        data-action="text-only"
        title="It goes to Foundry with its fields and text, and no buttons"
        onclick={ontextonly}
      >
        {textOnly}
      </Button>
    {/if}
    {@render children?.()}
  </div>
{/if}

<style>
  /* ── Look Decisions - Buttons ─────────────────────────────────────────── */
  .look-decisions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .look-decisions-ask {
    display: grid;
    gap: var(--space-2);
  }
</style>
