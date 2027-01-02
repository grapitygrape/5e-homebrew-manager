<!--
  PasteText - "Paste text to verify", before the comparison: the text the
  picked documents are compared with, pasted all at once or for a document at a
  time. What was found in the whole text shows at each document's step, to
  correct there.
-->
<script lang="ts">
  import type { CatalogRow } from '#lib/engine/foundry/types.ts';
  import type { SiteCheck } from '#lib/state/site-check.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import TextareaInput from '#lib/ui/TextareaInput.svelte';
  import TogglePill from '#lib/ui/TogglePill.svelte';
  import { formatNumber, plural } from '#lib/util.ts';

  let {
    check,
    placeOf,
  }: { check: SiteCheck; placeOf: (row: CatalogRow) => string } = $props();

  /** Names listed of those not found. */
  const NAMED = 12;
  const total = $derived(check.rows.length);
  const have = $derived(total - check.missing.length);
  const row = $derived(check.rows[check.at]);

  // Next goes on to the next field, so it can be pasted into at once.
  const focus = (field: HTMLElement) => field.focus();
  function stepToMissing() {
    check.at = Math.max(0, check.rows.indexOf(check.missing[0]));
    check.mode = 'each';
  }
</script>

<div class="paste-text">
  {#if total > 1}
    <div class="paste-text-modes">
      <TogglePill
        pressed={check.mode === 'all'}
        data-action="paste-all"
        onclick={() => (check.mode = 'all')}
      >
        Paste it all
      </TogglePill>
      <TogglePill
        pressed={check.mode === 'each'}
        data-action="paste-each"
        onclick={() => (check.mode = 'each')}
      >
        One at a time
      </TogglePill>
    </div>
  {/if}

  {#if total > 1 && check.mode === 'all'}
    <p>
      Paste the text of everything you selected. Each part is found by its name
      on a line of its own.
    </p>
    <TextareaInput
      class="paste-text-field"
      data-action="paste-field"
      aria-label="The text to compare with"
      bind:value={check.pasted}
    />
    {#if have}
      <p class="paste-text-found" role="status">
        Text for {formatNumber(have)} of {formatNumber(total)}.
        {#if check.missing.length}
          None for {check.missing
            .slice(0, NAMED)
            .map((r) => r.name)
            .join(', ')}{check.missing.length > NAMED
            ? ` and ${formatNumber(check.missing.length - NAMED)} more`
            : ''}.
          <Button
            size="small"
            variant="text"
            data-action="paste-missing"
            onclick={stepToMissing}
          >
            Paste {plural(check.missing.length, 'it', 'them')} one at a time
          </Button>
        {/if}
      </p>
    {/if}
  {:else if row}
    <div class="paste-text-step">
      <div class="paste-text-document">
        <strong>{row.name}</strong>
        <span>{placeOf(row)}</span>
      </div>
      {#if total > 1}
        <span>
          {formatNumber(check.at + 1)} of {formatNumber(total)}, {formatNumber(
            have,
          )} with text
        </span>
        <Button
          size="small"
          data-action="paste-back"
          disabled={!check.at}
          onclick={() => check.at--}
        >
          Back
        </Button>
        <Button
          size="small"
          data-action="paste-next"
          disabled={check.at >= total - 1}
          onclick={() => check.at++}
        >
          {check.textOf(row.uuid).trim() ? 'Next' : 'Skip'}
        </Button>
      {/if}
    </div>
    {#key row.uuid}
      <TextareaInput
        class="paste-text-field"
        data-action="paste-field"
        aria-label="The text of {row.name}"
        {@attach focus}
        value={check.textOf(row.uuid)}
        oninput={(e) => check.setText(row.uuid, e.currentTarget.value)}
      />
    {/key}
  {/if}
</div>

<style>
  /* ── Paste Text - Layout ────────────────────────────────────────────────── */
  .paste-text {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--space-3);
    min-block-size: 0;

    & :global(.paste-text-field) {
      flex: 1;
      resize: none;
    }

    & p {
      margin: 0;
    }
  }

  .paste-text-modes {
    display: flex;
    gap: var(--space-2);
  }

  /* ── Paste Text - One Document ──────────────────────────────────────────── */
  .paste-text-step {
    display: flex;
    align-items: center;
    gap: var(--space-2);

    & span {
      color: var(--text-muted);
    }
  }

  .paste-text-document {
    flex: 1;
    min-inline-size: 0;

    & strong {
      margin-inline-end: var(--space-2);
      font-weight: var(--font-weight-medium);
    }
  }
</style>
