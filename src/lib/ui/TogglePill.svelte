<!--
  ui/TogglePill.svelte - a pill that toggles on click: lit while `pressed`.
  Built on mimic-toggle-chip; the caller keeps the state and flips it in
  `onclick` (data-mimic-manual stops mimic.js flipping it as well).
-->
<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import type { Snippet } from 'svelte';

  let {
    pressed,
    children,
    class: className,
    ...rest
  }: HTMLButtonAttributes & { pressed: boolean; children?: Snippet } =
    $props();
</script>

<button
  {...rest}
  type="button"
  class={['mimic-toggle-chip', className]}
  data-mimic-manual
  aria-pressed={pressed}
>
  {@render children?.()}
</button>
