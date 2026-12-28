<!--
  ConfirmRow - a button for something that throws work away: pressed, it turns
  into the question, with a yes and Cancel. The pressed button goes away, so
  focus goes to the yes, and back again on Cancel.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import Button from '#lib/ui/Button.svelte';

  let {
    sure = $bindable(false),
    label,
    question,
    yes,
    action,
    yesAction,
    disabled = false,
    variant = 'text',
    onyes,
  }: {
    sure?: boolean;
    label: string;
    question: string;
    yes: string;
    action: string;
    yesAction: string;
    disabled?: boolean;
    /** How the first button looks. */
    variant?: 'text' | 'secondary';
    onyes: () => void;
  } = $props();

  let root: HTMLElement;
  async function turn(on: boolean, focus: string): Promise<void> {
    sure = on;
    await tick();
    const find = (of: string) =>
      root.querySelector<HTMLElement>(`[data-action="${of}"]:enabled`);
    // The yes can be off for now.
    (find(focus) ?? find(`cancel-${action}`))?.focus();
  }
</script>

<div class="confirm-row" bind:this={root}>
  {#if sure}
    <span>{question}</span>
    <Button
      size="small"
      data-action={yesAction}
      {disabled}
      onclick={() => {
        sure = false;
        onyes();
      }}
    >
      {yes}
    </Button>
    <Button
      variant="text"
      size="small"
      data-action="cancel-{action}"
      onclick={() => void turn(false, action)}
    >
      Cancel
    </Button>
  {:else}
    <Button
      {variant}
      size="small"
      data-action={action}
      {disabled}
      onclick={() => void turn(true, yesAction)}
    >
      {label}
    </Button>
  {/if}
</div>

<style>
  /* ── Confirm Row - Base ───────────────────────────────────────────────── */
  .confirm-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }
</style>
