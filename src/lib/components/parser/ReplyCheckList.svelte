<!--
  ReplyCheckList - what the manager's check found in a reply under review
  (lib/reply-check.ts): the errors left, entry by entry, or that there are
  none. The reply can be merged either way.
-->
<script lang="ts">
  import { problemCount, type ReplyCheck } from '#lib/reply-check.ts';
  import StatusText from '#lib/ui/StatusText.svelte';

  let { check }: { check: ReplyCheck } = $props();

  const errors = $derived(problemCount(check));
  const entries = $derived(
    check.entries === 1 ? '1 entry' : `${check.entries} entries`,
  );
</script>

{#if check.unchecked}
  <StatusText as="p" data-slot="reply-check"
    >Not checked: {check.unchecked}</StatusText
  >
{:else if errors}
  <section class="reply-check" data-slot="reply-check">
    <StatusText as="p" variant="warning"
      >{errors === 1 ? '1 error' : `${errors} errors`} in this JSON. You can still
      update your file and fix {errors === 1 ? 'it' : 'them'} there.</StatusText
    >
    <ul class="reply-check-list">
      {#each check.problems as p (`${p.prop}|${p.name}|${p.source}`)}
        {#each p.lines as line (line)}
          <li><strong>{p.name}</strong> {line}</li>
        {/each}
      {/each}
    </ul>
  </section>
{:else if check.entries}
  <StatusText as="p" variant="ok" data-slot="reply-check"
    >Checked {entries} against your file: no errors.</StatusText
  >
{/if}

<style>
  /* ── Reply Check - Base ───────────────────────────────────────────────── */
  .reply-check {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .reply-check-list {
    margin: 0;
    padding-inline-start: 1.25rem;
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }
</style>
