<!--
  EntityPreview — one entity as the site, Obsidian, Discord or a plain-text
  paste would show it, with a Copy button for whichever is showing.

  Types 5etools-rebuild renders (engine/preview.ts: spells, items,
  creatures, classes, feats and more) get every output; other types show
  engine/render's sheet alone. The chosen output and style are shared by
  every preview (state/preview-prefs.svelte.ts).
-->
<script lang="ts">
  // The rebuild's card look: shared first, then each type's own.
  import '../../engine/rebuild/core/print/card.css';
  import '../../engine/rebuild/spell/spell.css';
  import '../../engine/rebuild/item/item.css';
  import '../../engine/rebuild/creature/creature.css';
  import '../../engine/rebuild/class/class.css';
  import '../../engine/rebuild/race/race.css';
  import '../../engine/rebuild/optionalfeature/optionalfeature.css';
  import { onMount } from 'svelte';
  import type { Attachment } from 'svelte/attachments';
  import { richPreview, type Edition } from '#lib/engine/preview.ts';
  import { renderEntityPreview } from '#lib/validate-json.ts';
  import { copyRich, copyText } from '#lib/clipboard.ts';
  import { openSiteBrowser } from '#lib/api/index.ts';
  import { loadSiteLinks, siteLinks } from '#lib/state/site-links.svelte.ts';
  import {
    loadPreviewData,
    previewData,
  } from '#lib/state/preview-data.svelte.ts';
  import { errorText, escapeHtml } from '#lib/util.ts';
  import {
    previewPrefs,
    type PreviewFormat,
  } from '#lib/state/preview-prefs.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import DiscordEmbedPreview from './DiscordEmbedPreview.svelte';

  let {
    type,
    entity,
    entityType,
    edition,
    doc,
  }: {
    /** The brew file's array key ("spell", "magicvariant", …). */
    type: string;
    entity: unknown;
    /** engine/render's key when it differs from `type`. */
    entityType?: string;
    /** The file's `_meta.edition`. */
    edition?: Edition;
    /** The whole file, when there is one: classes take their features
     * from it, subraces their race. */
    doc?: Record<string, unknown>;
  } = $props();

  const FORMATS: { id: PreviewFormat; label: string; copies: string }[] = [
    {
      id: 'card',
      label: 'Card',
      copies: 'the card, formatted, with plain text for plain editors',
    },
    {
      id: 'markdown',
      label: 'Markdown',
      copies: 'Markdown for an Obsidian note',
    },
    { id: 'discord', label: 'Discord', copies: 'a Discord message' },
    { id: 'text', label: 'Text', copies: 'plain text' },
  ];

  const rich = $derived(
    richPreview(type, entity, {
      style: previewPrefs.style,
      edition,
      siteBase: siteLinks.publicBase,
      doc,
      itemData: previewData.items,
    }),
  );

  onMount(() => {
    void loadSiteLinks();
    void loadPreviewData();
  });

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
  const sheetHtml = $derived.by(() => {
    if (rich) return '';
    try {
      return renderEntityPreview(type, entity, entityType);
    } catch (e) {
      return `<div class="status-text-error">Preview error: ${escapeHtml(errorText(e))}</div>`;
    }
  });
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
    if (!rich) return;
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

<div class="entity-preview">
  {#if rich}
    <div class="entity-preview-bar">
      <div class="entity-preview-switch" role="tablist" aria-label="Preview as">
        {#each FORMATS as f (f.id)}
          <button
            type="button"
            role="tab"
            class="entity-preview-switch-option"
            aria-selected={format === f.id}
            onclick={() => (previewPrefs.format = f.id)}>{f.label}</button
          >
        {/each}
      </div>
      <div
        class="entity-preview-switch"
        role="radiogroup"
        aria-label="Style"
        title="Upstream's two display styles: 2024 wording (its default) or 2014"
      >
        {#each [['one', '2024'], ['classic', '2014']] as const as [id, label] (id)}
          <button
            type="button"
            role="radio"
            class="entity-preview-switch-option"
            aria-checked={previewPrefs.style === id}
            onclick={() => (previewPrefs.style = id)}>{label}</button
          >
        {/each}
      </div>
      <Button
        size="small"
        variant="outlined"
        class="entity-preview-copy"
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
        <span class="entity-preview-copy-label">{copyLabel}</span>
      </Button>
    </div>
  {/if}

  <div class="entity-preview-body">
    {#if !rich}
      {@html sheetHtml}
    {:else if format === 'card'}
      <div class="entity-preview-card" {@attach openSiteLinks}>
        {@html rich.html}
      </div>
    {:else if format === 'discord'}
      <DiscordEmbedPreview embed={rich.embed} length={rich.embedLength} />
    {:else}
      <pre class="entity-preview-source">{format === 'markdown'
          ? rich.markdown
          : rich.text}</pre>
    {/if}
  </div>
</div>

<style>
  /* ── Entity Preview - Layout ────────────────────────────────────────────── */
  .entity-preview {
    container: entity-preview / inline-size;
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    min-inline-size: 0;
  }

  /* ── Entity Preview - Bar ───────────────────────────────────────────────── */
  .entity-preview-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);

    & :global(.entity-preview-copy) {
      margin-inline-start: auto;
    }
  }

  .entity-preview-switch {
    display: inline-flex;
    padding: 0.125rem;
    border: 1px solid var(--border);
    border-radius: var(--radius-sm);
    background: var(--bg-field);
  }

  .entity-preview-switch-option {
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

  /* ── Entity Preview - Card ──────────────────────────────────────────────── */
  /* The rebuild's card stylesheets draw the card; these pick its fonts and
     colors. */
  .entity-preview-card {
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

  /* ── Entity Preview - Source ────────────────────────────────────────────── */
  .entity-preview-source {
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

  /* ── Entity Preview - Responsive ────────────────────────────────────────── */
  /* In the editor's side pane the bar fits on one line with an icon-only Copy. */
  @container entity-preview (inline-size < 24rem) {
    .entity-preview-copy-label {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
</style>
