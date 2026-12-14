<!--
  TabNav — a bar of links between a section's pages (Schema Reference's JSON
  and Foundry tabs). The current page is `aria-current="page"`. Built on
  mimic's tabs; the colours follow the Lists tab bar.
-->
<script module lang="ts">
  export interface Tab {
    href: string;
    label: string;
    current: boolean;
  }
</script>

<script lang="ts">
  let {
    tabs,
    label,
    class: className,
  }: {
    tabs: Tab[];
    /** The bar's accessible name ("Schema Reference"). */
    label: string;
    class?: string;
  } = $props();
</script>

<nav class={['mimic-tabs', 'tab-nav', className]} aria-label={label}>
  {#each tabs as tab (tab.href)}
    <a
      class="mimic-tab tab-nav-link"
      href={tab.href}
      aria-current={tab.current ? 'page' : undefined}>{tab.label}</a
    >
  {/each}
</nav>

<style>
  /* ── Tab nav - Bar ───────────────────────────────────────────────────── */
  .tab-nav {
    --mimic-tabs-gap: 0.25rem;
    --mimic-tabs-border: var(--border);
    --mimic-tab-indicator: var(--gold);
    --mimic-tab-font-size: var(--text-sm);
    --mimic-tab-padding-block: 0.5rem;
    --mimic-tab-padding-inline: 0.875rem;
    --mimic-tab-weight-active: var(--font-weight-normal);
  }

  /* ── Tab nav - Links ─────────────────────────────────────────────────── */
  /* The app's link colour would win over mimic's zero-specificity tab
     colours, so the states are set here. */
  .tab-nav-link {
    color: var(--text-muted);

    &:is(:hover, [aria-current='page']) {
      color: var(--text-main);
    }
  }
</style>
