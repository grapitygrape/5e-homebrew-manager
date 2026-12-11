<!--
  ProseCompareDialog — the prose a conversion came from beside the object's
  live preview, for reading one against the other. No diff: people never
  write what the renderer prints word for word.

  The prose is a draft from the homebrew repo's `_drafts` folder
  (services/drafts-service.ts), read-only. The preview is the Builder's own
  Preview pane, so `_copy` objects resolve the same way and edits show live.
-->
<script lang="ts">
  import type { ParserController } from '#lib/state/parser-controller.svelte.ts';
  import Modal from '#lib/ui/Modal.svelte';
  import ObjectPreviewPane from './ObjectPreviewPane.svelte';

  let { ctl }: { ctl: ParserController } = $props();

  let picked = $state('');
  // This object's conversions first, then the brew's others: a draft whose
  // records were renamed outside the manager is still reachable.
  const others = $derived(
    ctl.drafts.filter((d) => !ctl.activeDrafts.includes(d)),
  );
  const draft = $derived(
    ctl.drafts.find((d) => d.file === picked) ?? ctl.activeDrafts[0],
  );
  // 2026-12-10-143005.md → 2026-12-10 14:30 (a second one that second: -2)
  const dateOf = (file: string) =>
    file.replace(
      /^(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})\d{2}(?:-(\d+))?\.md$/,
      (_, day, h, m, n) => `${day} ${h}:${m}${n ? ` (${n})` : ''}`,
    );
</script>

<Modal
  title="Compare with prose"
  size="full"
  onclose={() => (ctl.dialog = null)}
>
  <div class="prose-compare">
    <section class="prose-compare-side" aria-label="Your text">
      <div class="prose-compare-head">
        <h3>Your text</h3>
        {#if ctl.drafts.length > 1}
          <select bind:value={picked} aria-label="Conversion">
            {#each ctl.activeDrafts as d (d.file)}
              <option value={d.file}>{dateOf(d.file)}</option>
            {/each}
            {#if others.length}
              <optgroup label="Other conversions in this file">
                {#each others as d (d.file)}
                  <option value={d.file}>{dateOf(d.file)}</option>
                {/each}
              </optgroup>
            {/if}
          </select>
        {:else if draft}
          <span class="prose-compare-date">{dateOf(draft.file)}</span>
        {/if}
      </div>
      {#if draft}
        <pre class="prose-compare-text">{draft.prose}</pre>
      {:else}
        <p class="prose-compare-date">No converted text for this object.</p>
      {/if}
    </section>
    <section class="prose-compare-side" aria-label="Preview">
      <div class="prose-compare-head"><h3>Preview</h3></div>
      <ObjectPreviewPane {ctl} />
    </section>
  </div>
</Modal>

<style>
  /* ── Prose Compare - Layout ─────────────────────────────────────────────── */
  .prose-compare {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-4);
    block-size: 100%;
  }

  .prose-compare-side {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-block-size: 0;
    overflow: auto;
  }

  /* ── Prose Compare - Heading ────────────────────────────────────────────── */
  .prose-compare-head {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);

    h3 {
      margin: 0;
    }
  }

  .prose-compare-date {
    color: var(--text-muted);
    font-size: var(--text-xs);
  }

  /* ── Prose Compare - Text ───────────────────────────────────────────────── */
  .prose-compare-text {
    margin: 0;
    padding-block: 0.75rem;
    padding-inline: 1rem;
    font-family: inherit;
    font-size: var(--text-sm);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
