<!--
  ReplyChanges - a reply under review beside the file: each entry it replaces
  with the lines that change, before and after, and the new ones by name.
-->
<script lang="ts">
  import type { ReplyChange } from '#lib/reply-check.ts';
  import DiffLines from './DiffLines.svelte';
  import EntityLabel from './EntityLabel.svelte';

  let { changes }: { changes: ReplyChange[] } = $props();

  const changed = $derived(changes.filter((c) => c.kind === 'changed'));
  const same = $derived(changes.filter((c) => c.kind === 'same').length);
  const added = $derived(changes.filter((c) => c.kind === 'new'));
</script>

{#if changed.length || same}
  <section class="reply-changes" aria-labelledby="reply-changes-heading">
    <h4 id="reply-changes-heading" class="reply-changes-heading">
      What changes in your file
    </h4>
    {#each changed as c (`${c.prop}|${c.name}|${c.source}`)}
      <div data-slot="reply-change">
        <EntityLabel type={c.prop} name={c.name} />
        <DiffLines lines={c.diff} />
      </div>
    {/each}
    {#if added.length}<p class="reply-changes-note">
        New: {added.map((c) => c.name).join(', ')}
      </p>{/if}
    {#if same}<p class="reply-changes-note">
        {same === 1 ? '1 entry is' : `${same} entries are`} the same as in your file.
      </p>{/if}
  </section>
{/if}

<style>
  /* ── Reply Changes - Layout ───────────────────────────────────────────── */
  .reply-changes {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .reply-changes-heading {
    margin: 0;
    font-size: var(--text-sm);
  }

  .reply-changes-note {
    margin: 0;
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
</style>
