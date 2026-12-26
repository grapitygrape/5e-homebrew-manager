<!--
  Schema Reference - a tab per format: the homebrew JSON a type is written in,
  and the Foundry (dnd5e) document it exports to (unreleased, so a
  release build draws no tab bar). The selected type rides
  along in `?type=`, so switching tabs shows the same type in the other
  format: a homebrew type as the document it exports to, a Foundry type as
  the first homebrew type that exports to it.
-->
<script lang="ts">
  import { page } from '$app/state';
  import TabNav from '#lib/ui/TabNav.svelte';
  import { unreleased } from '#lib/state/unreleased.svelte.ts';
  import {
    FOUNDRY_SCHEMA,
    foundrySchemaFor,
  } from '#lib/engine/json-renderer/foundry/index.ts';

  let { children } = $props();

  const onFoundry = $derived(
    page.url.pathname.startsWith('/reference/foundry'),
  );
  const type = $derived(page.url.searchParams.get('type'));

  const query = (t: string | undefined) =>
    t ? `?type=${encodeURIComponent(t)}` : '';

  const tabs = $derived([
    {
      href: `/reference${query(
        onFoundry && type
          ? FOUNDRY_SCHEMA.find((t) => t.id === type)?.brewKeys[0]
          : (type ?? undefined),
      )}`,
      label: 'Homebrew JSON',
      current: !onFoundry,
    },
    {
      href: `/reference/foundry${query(
        onFoundry
          ? (type ?? undefined)
          : type
            ? foundrySchemaFor(type)?.id
            : undefined,
      )}`,
      label: 'Foundry (dnd5e)',
      current: onFoundry,
    },
  ]);
</script>

<div class="reference-view">
  {#if unreleased.shows('schema')}
    <TabNav class="reference-tabs" label="Schema Reference" {tabs} />
  {/if}
  <div class="reference-body">{@render children()}</div>
</div>

<style>
  /* ── Schema Reference - Frame ─────────────────────────────────────────── */
  /* The tab bar on top; each tab's two panes fill the rest of the window. */
  .reference-view {
    display: flex;
    flex-direction: column;
    block-size: 100vh;
  }

  .reference-view :global(.reference-tabs) {
    flex-shrink: 0;
    padding-block: 0.75rem 0;
    padding-inline: 2rem;
  }

  .reference-body {
    flex: 1;
    min-block-size: 0;
  }
</style>
