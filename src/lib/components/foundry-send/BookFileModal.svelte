<!--
  BookFileModal - "Update the book file": the 5etools fields the answers filled
  in (a proficiency, a table's roll header), listed before they're all written
  into the homebrew file. The file is backed up in the app data first
  (state/source-fixes.svelte.ts).
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { previewApplyToFile, type ToFilePreview } from '#lib/intake-run.ts';
  import type { SendPage } from '#lib/state/send-page.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { errorText, formatNumber, plural } from '#lib/util.ts';

  let { page, onclose }: { page: SendPage; onclose: () => void } = $props();

  let preview = $state.raw<ToFilePreview | null>(null);
  let error = $state('');
  let writing = $state(false);

  const plan = $derived(preview?.plan);

  onMount(async () => {
    try {
      preview = await previewApplyToFile(page.file);
    } catch (e) {
      error = errorText(e);
    }
  });

  async function write() {
    if (!preview) return;
    writing = true;
    try {
      await page.fixes.write(preview);
      onclose();
    } catch (e) {
      error = errorText(e);
      writing = false;
    }
  }

  /** A field's value, short enough for a line. */
  function shown(v: unknown): string {
    if (v === undefined) return 'nothing';
    const s = JSON.stringify(v);
    return s.length > 80 ? `${s.slice(0, 80)}…` : s;
  }
</script>

<Modal size="small" title="Update the book file?" {onclose}>
  {#snippet subtitle()}{page.file}{/snippet}
  <div class="book-file">
    {#if error}<StatusText as="p" variant="error">{error}</StatusText>{/if}
    {#if !plan}
      {#if !error}<p>Reading the file…</p>{/if}
    {:else}
      {#if plan.changed}
        <p>
          {plan.records.length}
          {plural(plan.records.length, 'entry changes', 'entries change')} in the file. A copy of it as it is now is kept
          first.
        </p>
        <ul class="book-file-list">
          {#each plan.records as r (r.id)}
            <li>
              <strong>{r.key.name}</strong>
              <ul>
                {#each r.edits as e (e.field)}<li><code>{e.field}</code>: {shown(e.before)} → {shown(e.after)}</li>{/each}
              </ul>
            </li>
          {/each}
        </ul>
      {:else}
        <p>The file already has these.</p>
      {/if}
      {#if plan.skipped.length}
        <StatusText as="p" variant="warning"
          >Left out: {plan.skipped.map((k) => `${k.id} (${k.reason})`).join('; ')}.</StatusText
        >
      {/if}
      {#if !preview?.schema}
        <StatusText as="p" variant="warning">These weren't checked against the 5etools schema, which the app couldn't read.</StatusText>
      {/if}
      {#if plan.reformatted}<p class="book-file-muted">Other lines may be re-indented too.</p>{/if}
    {/if}
  </div>
  {#snippet footer()}
    <Button onclick={onclose}>Cancel</Button>
    <Button variant="primary" data-action="write-fixes" disabled={!plan || writing || (!plan.changed && !plan.marked)} onclick={write}
      >{!plan?.changed ? 'Update' : plan.records.length === 1 ? 'Add it' : `Add all ${formatNumber(plan.records.length)}`}</Button
    >
  {/snippet}
</Modal>

<style>
  /* ── Book File ────────────────────────────────────────────────────────── */
  .book-file {
    display: grid;
    gap: var(--space-2);
    font-size: var(--text-sm);

    & p {
      margin: 0;
    }
  }

  .book-file-list {
    display: grid;
    gap: var(--space-1);
    margin: 0;
    padding-inline-start: var(--space-5);

    & ul {
      margin: 0;
      padding-inline-start: var(--space-4);
    }
  }

  .book-file-muted {
    color: var(--text-muted);
  }
</style>
