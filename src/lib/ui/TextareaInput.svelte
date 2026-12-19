<script lang="ts">
  import type { HTMLTextareaAttributes } from 'svelte/elements';

  let {
    value = $bindable(''),
    mono = false,
    compact = false,
    class: className,
    ...rest
  }: HTMLTextareaAttributes & {
    value?: string;
    mono?: boolean;
    /** As tall as its `rows`, not the field's usual minimum: a short note beside a list. */
    compact?: boolean;
  } = $props();
</script>

<textarea
  {...rest}
  bind:value
  class={[
    'text-input',
    mono && 'text-input-mono',
    compact && 'text-input-compact',
    className,
  ]}></textarea>

<style>
  @import './field-input.css';

  textarea.text-input {
    min-height: 10rem;
    padding-block: var(--hm-space-1-5);
    resize: vertical;
    line-height: var(--line-height-normal);
  }

  textarea.text-input-compact {
    min-height: 0;
  }

  textarea.text-input-mono {
    font-family: var(--font-mono);
    font-size: var(--text-xs);
  }
</style>
