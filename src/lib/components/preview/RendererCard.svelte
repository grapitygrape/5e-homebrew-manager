<!--
  RendererCard — HTML the JSON renderer printed (a record's card, or a book
  wrapped in an entries card), in the renderer's card look with the
  manager's fonts and colors. Its references link to site paths
  ("spells.html#…"), which open on the local preview site, where this
  homebrew is loaded, not inside the manager. PreviewOutputs and BookPreview
  draw through it, so every preview looks alike.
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
  import type { Attachment } from 'svelte/attachments';
  import { openSiteBrowser } from '#lib/api/index.ts';

  let { html, class: extra = '' }: { html: string; class?: string } = $props();

  const openSiteLinks: Attachment<HTMLElement> = (el) => {
    const onclick = (e: MouseEvent) => {
      const a = (e.target as Element).closest('a[href]');
      const href = a?.getAttribute('href') ?? '';
      // An anchor within the page (a book's own sections) scrolls as usual.
      if (!href || href.startsWith('#') || /^[a-z]+:/i.test(href)) return;
      e.preventDefault();
      void openSiteBrowser(href);
    };
    el.addEventListener('click', onclick);
    return () => el.removeEventListener('click', onclick);
  };
</script>

<div class="renderer-card {extra}" {@attach openSiteLinks}>
  {@html html}
</div>

<style>
  /* ── Renderer Card - Look ──────────────────────────────────────────────── */
  /* The renderer's card stylesheets draw the card; these pick its fonts and
     colors. */
  .renderer-card {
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
</style>
