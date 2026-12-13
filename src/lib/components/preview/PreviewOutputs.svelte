<!--
  PreviewOutputs — one entity's preview (engine/preview.ts) as the site,
  Obsidian, Discord or a plain-text paste would show it, with the output and
  style switches and a Copy button for whichever is showing. Every preview of
  an entity or entry goes through here, so they all switch alike;
  the chosen output and style are shared (state/preview-prefs.svelte.ts).

  The caller builds `rich` with the current style, so the switch takes
  effect. An optional `note` (such as what a `_copy` object copies) sits on
  the output's top edge, below the switches.
-->
<script lang="ts">
  // The JSON renderer's card look: shared first, then each type's own.
  import '../../engine/json-renderer/core/print/card.css';
  import '../../engine/json-renderer/spell/spell.css';
  import '../../engine/json-renderer/item/item.css';
  import '../../engine/json-renderer/creature/creature.css';
  import '../../engine/json-renderer/class/class.css';
  import '../../engine/json-renderer/race/race.css';
  import '../../engine/json-renderer/optionalfeature/optionalfeature.css';
  import '../../engine/json-renderer/conditiondisease/conditiondisease.css';
  import '../../engine/json-renderer/action/action.css';
  import '../../engine/json-renderer/deity/deity.css';
  import '../../engine/json-renderer/object/object.css';
  import '../../engine/json-renderer/vehicle/vehicle.css';
  import '../../engine/json-renderer/traphazard/traphazard.css';
  import '../../engine/json-renderer/reward/reward.css';
  import '../../engine/json-renderer/language/language.css';
  import '../../engine/json-renderer/table/table.css';
  import '../../engine/json-renderer/recipe/recipe.css';
  import '../../engine/json-renderer/facility/facility.css';
  import '../../engine/json-renderer/deck/deck.css';
  import '../../engine/json-renderer/object/object.css';
  import type { Snippet } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import type { RichPreview } from '#lib/engine/preview.ts';
  import { copyRich, copyText } from '#lib/clipboard.ts';
  import { openSiteBrowser } from '#lib/api/index.ts';
  import {
    previewPrefs,
    type PreviewFormat,
  } from '#lib/state/preview-prefs.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import DiscordEmbedPreview from './DiscordEmbedPreview.svelte';

  let { rich, note }: { rich: RichPreview; note?: Snippet } = $props();

  const FORMATS: { id: PreviewFormat; label: string; copies: string }[] = [
    {
      id: 'card',
      label: 'Card',
      copies: 'the card, formatted, with plain text for plain editors',
    },
    {/*  */
      id: 'markdown',
      label: 'Markdown',
      copies: 'Markdown for an Obsidian note',
    },
    { id: 'discord', label: 'Discord', copies: 'a Discord message' },
    { id: 'text', label: 'Text', copies: 'plain text' },
  ];

  // The card links to site paths ("spells.html#…"); open them on the local
  // preview site, which has this homebrew loaded, not inside the manager.
  const openSiteLinks: Attachment<HTMLElement> = (el) => {
    const onclick = (e: MouseEvent) => {
      const a = (e.target as Element).closest('a[href]');
      const href = a?.getAttribute('href') ?? '';
      if (!href || /^[a-z]+:/i.test(href)) return;
      e.preventDefault();
      void openSiteBrowser(href);
    };
    el.addEventListener('click', onclick);
    return () => el.removeEventListener('click', onclick);
  };
  const format = $derived(previewPrefs.format);
  const copies = $derived(FORMATS.find((f) => f.id === format)?.copies ?? '');

  let copyState = $state<'idle' | 'done' | 'failed'>('idle');
  const copyLabel = $derived(
    copyState === 'done'
      ? 'Copied'
      : copyState === 'failed'
        ? 'Copy blocked'
        : 'Copy',
  );
  let copyTimer: ReturnType<typeof setTimeout> | undefined;

  async function copy(): Promise<void> {
    try {
      if (format === 'card') await copyRich(rich.shareHtml, rich.text);
      else
        await copyText(
          format === 'markdown'
            ? rich.markdown
            : format === 'discord'
              ? rich.discord
              : rich.text,
        );
      copyState = 'done';
    } catch {
      copyState = 'failed';
    }
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => (copyState = 'idle'), 1600);
  }
</script>

<div class="preview-outputs">
  <div class="preview-outputs-bar">
    <div class="preview-outputs-switch" role="tablist" aria-label="Preview as">
      {#each FORMATS as f (f.id)}
        <button
          type="button"
          role="tab"
          class="preview-outputs-switch-option"
          aria-selected={format === f.id}
          onclick={() => (previewPrefs.format = f.id)}>{f.label}</button
        >
      {/each}
    </div>
    <div
      class="preview-outputs-switch"
      role="radiogroup"
      aria-label="Style"
      title="Upstream's two display styles: 2024 wording (its default) or 2014"
    >
      {#each [['one', '24'], ['classic', '14']] as const as [id, label] (id)}
        <button
          type="button"
          role="radio"
          class="preview-outputs-switch-option"
          aria-checked={previewPrefs.style === id}
          onclick={() => (previewPrefs.style = id)}>{label}</button
        >
      {/each}
    </div>
    <Button
      size="small"
      variant="outlined"
      class="preview-outputs-copy"
      title={`Copy ${copies}`}
      aria-label={copyLabel}
      onclick={copy}
    >
      <i
        class="fa-sharp-duotone fa-regular {copyState === 'done'
          ? 'fa-check'
          : 'fa-copy'}"
        aria-hidden="true"
      ></i>
      <span class="preview-outputs-copy-label">{copyLabel}</span>
    </Button>
  </div>

  <div class="preview-outputs-body">
    {#if note}
      <div class="preview-outputs-note">{@render note()}</div>
    {/if}
    {#if format === 'card'}
      <div class="preview-outputs-card" {@attach openSiteLinks}>
        {@html rich.html}
      </div>
    {:else if format === 'discord'}
      <DiscordEmbedPreview embed={rich.embed} length={rich.embedLength} />
    {:else}
      <pre class="preview-outputs-source">{format === 'markdown'
          ? rich.markdown
          : rich.text}</pre>
    {/if}
  </div>
</div>

<style>
  /* ── Preview Outputs - Layout ──────────────────────────────────────────── */
  .preview-outputs {
    container: preview-outputs / inline-size;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-inline-size: 0;
  }

  /* ── Preview Outputs - Bar ─────────────────────────────────────────────── */
  .preview-outputs-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);

    & :global(.preview-outputs-copy) {
      margin-inline-start: auto;
    }
  }

  .preview-outputs-switch {
    display: inline-flex;
    padding: 0.125rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg-field);
  }

  .preview-outputs-switch-option {
    padding-block: 0.1875rem;
    padding-inline: 0.5rem;
    border: none;
    border-radius: calc(var(--radius-sm) - 0.125rem);
    background: transparent;
    color: var(--text-muted);
    font: inherit;
    font-size: var(--text-xs);
    cursor: pointer;

    &:hover {
      color: var(--text-main);
    }

    &:is([aria-selected='true'], [aria-checked='true']) {
      background: var(--bg-elevated);
      color: var(--text-main);
      box-shadow: var(--panel-lip);
    }

    &:focus-visible {
      outline: 2px solid var(--gold);
      outline-offset: 1px;
    }
  }

  /* ── Preview Outputs - Note ────────────────────────────────────────────── */
  .preview-outputs-body {
    display: flex;
    flex-direction: column;
    min-inline-size: 0;
  }

  .preview-outputs-note {
    padding-block: 0.375rem 0.25rem;
    padding-inline: 1rem;
    border: 1px solid var(--border-strong);
    border-block-end: none;
    border-start-start-radius: 0.375rem;
    border-start-end-radius: 0.375rem;
    /* The card's own surface, so the note reads as its first line. */
    background: var(--bg-app);
    color: var(--text-muted);
    font-size: var(--text-xs);
    font-style: italic;
  }

  /* The note and the output read as one box. */
  .preview-outputs-body:has(> .preview-outputs-note) {
    & .preview-outputs-card > :global(*),
    & .preview-outputs-source {
      border-start-start-radius: 0;
      border-start-end-radius: 0;
    }
  }

  /* ── Preview Outputs - Card ────────────────────────────────────────────── */
  /* The renderer's card stylesheets draw the card; these pick its fonts and
     colors. */
  .preview-outputs-card {
    --card-font-name: var(--font-display);
    --card-font-body: var(--font-sans);
    --card-size-name: 1.5rem;
    --card-size: var(--text-sm);
    --card-color-name: var(--gold-bright);
    --card-color-label: var(--text-main);
    --card-color-link: var(--gold-bright);
    --card-color-dice: var(--text-figure);
    --card-color-muted: var(--text-muted);
    --card-color-edge: var(--border-strong);
    --card-color-rule: var(--gold);
    --card-color-stripe: var(--bg-hover);
    --card-surface: var(--bg-app);

    color: var(--text-main);
    overflow-wrap: anywhere;

    & :global(.dice) {
      font-weight: var(--font-weight-medium);
    }

    /* A tag the site can't link to reads as text, not as a dead link. */
    & :global(span.ref) {
      color: inherit;
    }
  }

  /* ── Preview Outputs - Source ──────────────────────────────────────────── */
  .preview-outputs-source {
    margin: 0;
    padding: var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg-field);
    color: var(--text-main);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  /* ── Preview Outputs - Responsive ──────────────────────────────────────── */
  /* In the editor's side pane the bar fits on one line with an icon-only Copy. */
  @container preview-outputs (inline-size < 24rem) {
    .preview-outputs-copy-label {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
</style>
