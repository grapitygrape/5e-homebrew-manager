<!--
  Lists - a subtab bar over each list tool. Add a tab = add a route folder
  under lists/ and an entry in `tabs`. Lists feed Foundry as well as the
  site's shops page, so the bar shows whether or not the Add shops module is on.
-->
<script lang="ts">
  import { page } from '$app/state';

  let { children } = $props();

  const tabs = [
    { href: '/lists', label: 'Lists' },
    { href: '/lists/prices', label: 'Manage prices' },
  ];

  // /lists is also the start of every other tab's path, so it matches exactly.
  const current = (href: string): boolean =>
    href === '/lists'
      ? page.url.pathname.replace(/\/$/, '') === href
      : page.url.pathname.startsWith(href);
</script>

<nav class="shop-tabs" aria-label="Lists">
  {#each tabs as tab (tab.href)}
    <a
      class="shop-tab"
      href={tab.href}
      aria-current={current(tab.href) ? 'page' : undefined}>{tab.label}</a
    >
  {/each}
</nav>

{@render children()}

<style>
  /* ── Lists - Subtabs ──────────────────────────────────────────────────── */
  .shop-tabs {
    display: flex;
    gap: 0.25rem;
    padding-block: 0.75rem 0;
    padding-inline: 2rem;
    border-block-end: 1px solid var(--border);
  }

  .shop-tab {
    padding-block: 0.5rem;
    padding-inline: 0.875rem;
    border-block-end: 2px solid transparent;
    color: var(--text-muted);
    font-size: var(--text-sm);
    text-decoration: none;

    &:hover {
      color: var(--text-main);
    }

    &[aria-current='page'] {
      border-block-end-color: var(--gold);
      color: var(--text-main);
    }
  }
</style>
