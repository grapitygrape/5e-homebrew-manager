<!--
  StepList - a numbered list of steps, each line led by a StepStatus glyph
  (components/deploy/StepStatus.svelte) once its run has started: Deploy's
  Prepare and Publish, and the stages of a Build New Source run.
-->
<script lang="ts">
  import type { HTMLAttributes } from 'svelte/elements';
  import type { Snippet } from 'svelte';

  let {
    children,
    class: className,
    ...rest
  }: HTMLAttributes<HTMLOListElement> & { children?: Snippet } = $props();
</script>

<ol {...rest} class={['step-list', className]}>
  {@render children?.()}
</ol>

<style>
  /* ── Step List ──────────────────────────────────────────────────────────── */
  .step-list {
    display: grid;
    gap: var(--hm-space-1-5);
    margin-block: 0 var(--space-5);
    padding-inline-start: var(--space-6);
    color: var(--text-muted);
    font-size: var(--text-sm);
    line-height: var(--line-height-normal);
  }
</style>
