<script lang="ts">
  import type { HTMLSelectAttributes } from 'svelte/elements';
  import type { Snippet } from 'svelte';

  let {
    value = $bindable(''),
    children,
    class: className,
    ...rest
  }: HTMLSelectAttributes & { children?: Snippet; value?: string } = $props();
</script>

<select {...rest} bind:value class={['text-input', className]}>
  {@render children?.()}
</select>

<style>
  @import './field-input.css';

  /* ── Select - Chevron ─────────────────────────────────────────────────── */
  /* Our own arrow, inset like the text, in place of the native one that sits
     against the edge and draws its own frame over the field's border. */
  .text-input {
    --select-chevron-size: 0.3rem;

    appearance: none;
    padding-inline-end: calc(
      var(--hm-space-2-5) * 2 + var(--select-chevron-size) * 2
    );
    background-image:
      linear-gradient(45deg, transparent 50%, var(--text-muted) 50%),
      linear-gradient(135deg, var(--text-muted) 50%, transparent 50%);
    background-position:
      calc(100% - var(--hm-space-2-5) - var(--select-chevron-size)) 55%,
      calc(100% - var(--hm-space-2-5)) 55%;
    background-size: var(--select-chevron-size) var(--select-chevron-size);
    background-repeat: no-repeat;
    cursor: pointer;
  }
</style>
