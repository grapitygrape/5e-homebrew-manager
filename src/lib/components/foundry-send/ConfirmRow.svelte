<!--
  ConfirmRow - a button for something that throws work away: pressed, it turns
  into the question, with a yes and Cancel.
-->
<script lang="ts">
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
</script>

<div class="confirm-row">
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
    <Button variant="text" size="small" onclick={() => (sure = false)}>
      Cancel
    </Button>
  {:else}
    <Button
      {variant}
      size="small"
      data-action={action}
      {disabled}
      onclick={() => (sure = true)}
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
