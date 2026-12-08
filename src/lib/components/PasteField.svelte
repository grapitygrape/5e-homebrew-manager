<!--
  PasteField — a hint, a large textarea that fills the space, and the last
  action's error. Ctrl+Enter submits when there is text. Used by PasteDialog
  and the Builder's Homebrew wizard.
-->
<script lang="ts">
  import TextareaInput from '#lib/ui/TextareaInput.svelte';

  interface Props {
    label: string;
    intro: string;
    placeholder?: string;
    value?: string;
    error?: string;
    onsubmit: () => void;
  }

  let {
    label,
    intro,
    placeholder,
    value = $bindable(''),
    error = '',
    onsubmit,
  }: Props = $props();

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && value.trim())
      onsubmit();
  }
</script>

<p class="paste-field-hint">{intro}</p>
<!-- svelte-ignore a11y_autofocus -->
<TextareaInput
  class="paste-field-input"
  mono
  autofocus
  {placeholder}
  aria-label={label}
  {onkeydown}
  bind:value
/>
{#if error}<p class="paste-field-error" role="alert">{error}</p>{/if}

<style>
  /* ── Paste Field - Base ───────────────────────────────────────────────── */
  :global(.paste-field-input) {
    flex: 1;
    resize: none;
  }

  .paste-field-hint {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  .paste-field-error {
    margin: 0;
    color: var(--danger);
    font-size: var(--text-sm);
  }
</style>
