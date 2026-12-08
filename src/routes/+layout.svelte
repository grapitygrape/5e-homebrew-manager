<!--
  +layout.svelte - the app shell (Svelte 5 runes).

  INTENT: a quiet, dark developer-tool frame. Sidebar nav + content slot. The
  chrome disappears; each route fills <main>. Active-route highlight uses
  $app/state (the modern, store-free page object). Add a view = add a route
  folder + one nav entry below. Collapse to an icon rail is a class on <html>
  so first paint matches localStorage (see the boot script in app.html).

  SETUP GATE: the desktop app goes to /setup until setup has been finished
  once, and /setup renders without the shell.

  LOADING: a first visit to a view waits for its data before the route
  changes, so the nav item it's heading for spins meanwhile. A revisit draws
  remembered data at once (state/page-cache) and the bar along the top of
  <main> says it's being re-read.
-->
<script lang="ts">
  // mimic-ui first: its layers sit under app.css and every component style.
  import '#lib/ui/mimic/mimic-tokens.css';
  import '#lib/ui/mimic/mimic-components.css';
  import '#lib/ui/colors.css';
  import '../app.css';
  import { onMount } from 'svelte';
  import { navigating, page } from '$app/state';
  import { afterNavigate, goto } from '$app/navigation';
  import {
    getCapabilities,
    isSetupCompleted,
    loadAppFonts,
    useSiteIcons,
  } from '#lib/api/index.ts';
  import RunCard from '#lib/components/RunCard.svelte';
  import { loadRadioactiveName } from '#lib/state/radioactive.svelte.ts';
  import UpdateCard from '#lib/components/UpdateCard.svelte';
  import Badge from '#lib/ui/Badge.svelte';
  import { deployRun } from '#lib/state/deploy-run.svelte.ts';
  import {
    indexMismatch,
    refreshIndexMismatch,
  } from '#lib/state/index-mismatch.svelte.ts';
  import { cacheActivity } from '#lib/state/page-cache.svelte.ts';
  import {
    siteModules,
    shopsNavLabel,
    refreshSiteModules,
  } from '#lib/state/site-modules.svelte.ts';
  import { startFoundryBridge } from '#lib/state/foundry.svelte.ts';
  import { startAppUpdates } from '#lib/state/app-update.svelte.ts';
  import {
    isTauri,
    getLocalServerStatus,
    openExternalTarget,
    openSiteBrowser,
    type LocalServerStatus,
  } from '#lib/tauri-bridge.ts';

  let { children } = $props();

  const STORAGE_KEY = 'hbm-sidebar-collapsed';

  // `divider` draws a rule above the item to start a new group.
  const nav: {
    href: string;
    label: string;
    icon: string;
    divider?: boolean;
  }[] = [
    { href: '/', label: 'Dashboard', icon: 'fa-gauge-high' },
    { href: '/deploy', label: 'Deploy Site', icon: 'fa-rocket-launch', divider: true },
    { href: '/blocklist', label: 'Manage Sources & Content', icon: 'fa-books', divider: true  },
    { href: '/files', label: 'Manage Homebrew Files', icon: 'fa-files' },
    {
      href: '/replacement',
      label: 'Replace Content',
      icon: 'fa-swap',
    },
    // Label follows the Add shops module; see navLabel.
    { href: '/shops', label: 'Shops and Prices', icon: 'fa-store' },
    {
      href: '/parser',
      label: 'Homebrew Builder',
      icon: 'fa-brackets-curly',
      divider: true,
    },
    { href: '/guides', label: 'Conversion Guides', icon: 'fa-book-open-cover' },
    { href: '/reference', label: 'Schema Reference', icon: 'fa-list-tree' },
    {
      href: '/customize',
      label: 'Customize Site',
      icon: 'fa-palette',
      divider: true,
    },
    {
      href: '/sources',
      label: 'Source Data Repos',
      icon: 'fa-code-branch',
    },
    { href: '/settings', label: 'Settings', icon: 'fa-gear' },
  ];

  let collapsed = $state(false);

  const navLabel = (href: string, label: string): string =>
    href === '/shops' ? shopsNavLabel(siteModules.shops) : label;

  function navTitle(href: string, label: string): string {
    const n = href === '/files' ? indexMismatch.count : 0;
    return n ? `${label} (${n} not matching index.json)` : label;
  }
  // In the desktop app the shell waits for the setup check, so it never flashes.
  let ready = $state(!isTauri());
  let serverStatus = $state<LocalServerStatus | null>(null);
  let siteBrowserError = $state<string | null>(null);

  function launchSiteBrowser() {
    siteBrowserError = null;
    openSiteBrowser().catch((err: Error) => (siteBrowserError = err.message));
  }

  // Files the homebrew folder and its index.json disagree on: checked at
  // startup, after each run (Prepare can reveal one) and on navigation.
  $effect(() => {
    if (!deployRun.busy) void refreshIndexMismatch();
  });

  // Sovereignty and Modesto live in the data folder; until they load, headings
  // use Nodesto. Checked again after each run: Apply customizations can fetch them.
  $effect(() => {
    if (!deployRun.busy) void loadAppFonts();
  });
  afterNavigate(() => void refreshIndexMismatch());

  onMount(() => {
    // Releases are checked in the desktop app and a container, not in dev.
    let stopUpdates: (() => void) | undefined;
    collapsed =
      document.documentElement.classList.contains('sidebar-collapsed');
    // The gist may name the Foundry importer; until it answers, the last name is shown.
    void loadRadioactiveName();
    // Free icons until the Tools source checkout supplies its Pro ones.
    void useSiteIcons();
    void refreshSiteModules();
    // In a plain browser tab there is no Rust server to report on.
    if (isTauri()) {
      isSetupCompleted()
        .then((done) =>
          done || page.url.pathname === '/setup' ? null : goto('/setup'),
        )
        .catch(() => null)
        .finally(() => (ready = true));
      getLocalServerStatus()
        .then((status) => (serverStatus = status))
        .catch(() => (serverStatus = null));
      stopUpdates = startAppUpdates();
    } else {
      void getCapabilities()
        .then((caps) => {
          if (caps.localSite) {
            getLocalServerStatus()
              .then((status) => (serverStatus = status))
              .catch(() => (serverStatus = null));
          }
          if (caps.containerMode) {
            stopUpdates = startAppUpdates();
            isSetupCompleted()
              .then((done) =>
                done || page.url.pathname === '/setup' ? null : goto('/setup'),
              )
              .catch(() => null);
          }
        })
        .catch(() => null);
    }
    // Single Foundry bridge polling loop: keeps every view's status fresh and
    // auto-syncs mappings and Neptunium settings to newly connected worlds.
    const stopBridge = startFoundryBridge();
    return () => {
      stopBridge();
      stopUpdates?.();
    };
  });

  const matches = (href: string, pathname: string): boolean =>
    href === '/' ? pathname === '/' : pathname.startsWith(href);

  const isActive = (href: string): boolean => matches(href, page.url.pathname);

  // Only once the target differs from here; a reload of this view isn't a trip.
  const isLoading = (href: string): boolean => {
    const to = navigating.to?.url.pathname;
    return !!to && matches(href, to) && !isActive(href);
  };

  const busy = $derived(!!navigating.to || cacheActivity.refreshing);

  function toggleCollapsed() {
    collapsed = !collapsed;
    document.documentElement.classList.toggle('sidebar-collapsed', collapsed);
    localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0');
  }
</script>

{#if page.url.pathname === '/setup'}
  <main>
    {@render children()}
  </main>
{:else if ready}
  <div class="shell">
    <aside class="sidebar">
      <nav>
        {#each nav as item (item.href)}
          {#if item.divider}
            <div class="nav-divider" role="separator"></div>
          {/if}
          <a
            href={item.href}
            class="nav-item"
            class:active={isActive(item.href)}
            aria-current={isActive(item.href) ? 'page' : undefined}
            title={collapsed
              ? navTitle(item.href, navLabel(item.href, item.label))
              : undefined}
          >
            <i
              class={[
                'nav-glyph fa-sharp-duotone fa-regular',
                isLoading(item.href) ? 'fa-spinner-third fa-spin' : item.icon,
              ]}
              aria-hidden="true"
            ></i>
            <span>{navLabel(item.href, item.label)}</span>
            {#if item.href === '/files' && indexMismatch.count}
              <Badge
                variant="warning"
                class="nav-badge"
                title="Files that don't match index.json"
                >{indexMismatch.count}</Badge
              >
            {/if}
          </a>
          <!-- Desktop only: opens the deployed site, so it sits with Deploy Site. -->
          {#if item.href === '/deploy' && isTauri()}
            <button
              type="button"
              class="nav-item nav-item-button"
              title={siteBrowserError ??
                (collapsed ? 'Open Preview Site' : undefined)}
              onclick={launchSiteBrowser}
            >
              <i
                class="nav-glyph fa-sharp-duotone fa-regular fa-browser"
                aria-hidden="true"
              ></i>
              <span>Open Preview Site</span>
            </button>
            {#if siteBrowserError}
              <p class="nav-error" role="alert">{siteBrowserError}</p>
            {/if}
          {/if}
        {/each}
      </nav>

      <div class="sidebar-bottom">
        <UpdateCard />
        <RunCard />
        <div class="sidebar-foot">
          <button
            type="button"
            class="collapse-btn"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
            onclick={toggleCollapsed}
          >
            <i
              class="collapse-glyph collapse-glyph-in fa-sharp-duotone fa-regular fa-chevrons-left"
              aria-hidden="true"
            ></i>
            <i
              class="collapse-glyph collapse-glyph-out fa-sharp-duotone fa-regular fa-chevrons-right"
              aria-hidden="true"
            ></i>
          </button>
          {#if serverStatus}
            <button
              type="button"
              class="foot-status foot-status-server"
              class:foot-status-down={!serverStatus.running}
              title={serverStatus.running
                ? `Open ${serverStatus.url}`
                : (serverStatus.error ?? 'Local 5e server is not running')}
              onclick={() => serverStatus && openExternalTarget(serverStatus.url)}
            >
              {#if serverStatus.running}
                <i
                  class="foot-status-on fa-solid fa-free-solid fa-circle-check"
                  aria-hidden="true"
                ></i>
              {:else}
                <span class="dot"></span>
              {/if}
              5e Server :{serverStatus.port}
            </button>
          {:else}
            <span class="foot-status">
              <span class="dot"></span> Local workspace
            </span>
          {/if}
        </div>
      </div>
    </aside>

    <main aria-busy={busy}>
      {#if busy}
        <div class="load-bar" role="presentation"></div>
      {/if}
      {@render children()}
    </main>
  </div>
{/if}

<style>
  .sidebar {
    background: var(--bg-sidebar);
    border-inline-end: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    padding-block: var(--space-4);
    padding-inline: var(--space-3);
    gap: 1.25rem;
  }

  nav {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
  }
  .nav-item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.5rem 0.625rem;
    border-radius: var(--radius-sm);
    color: var(--text-muted);
    font-size: var(--text-sm);
  }
  /* Groups are split by space, not a rule. */
  .nav-divider {
    block-size: var(--space-3);
    flex-shrink: 0;
  }
  .nav-item span {
    white-space: nowrap;
  }
  .nav-item:hover {
    background: var(--bg-hover);
    color: var(--text-main);
  }
  /* The current page sits on the panel surface; only its icon is gold. */
  .nav-item.active {
    background: var(--panel-bg);
    color: var(--text-main);
    box-shadow: var(--panel-lip);
  }
  .nav-glyph {
    width: 1.25rem;
    text-align: center;
    color: var(--text-faint);
    font-size: var(--text-sm);
    flex-shrink: 0;
  }
  .nav-item.active .nav-glyph {
    --fa-secondary-opacity: 0.6;

    color: var(--gold);
  }

  /* ── Shell - Nav Badge ──────────────────────────────────────────────────── */
  .nav-item :global(.nav-badge) {
    margin-inline-start: auto;
  }

  /* ── Shell - Site Browser ───────────────────────────────────────────────── */
  /* Opens a window rather than a route, so it's a button that looks like a link. */
  .nav-item-button {
    inline-size: 100%;
    border: 0;
    background: transparent;
    font-family: inherit;
    text-align: start;
    cursor: pointer;
  }
  .nav-error {
    margin: 0;
    padding-inline: 0.625rem;
    color: var(--danger);
    font-size: var(--text-xs);
  }

  /* ── Shell - Sidebar Bottom ─────────────────────────────────────────────── */
  /* The run card and the foot sit together at the bottom of the sidebar. */
  .sidebar-bottom {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    margin-block-start: auto;
  }

  .sidebar-foot {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.5rem 0.625rem;
    font-size: var(--text-xs);
    color: var(--text-faint);
  }
  .foot-status {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    white-space: nowrap;
  }
  .foot-status-server {
    padding: 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .foot-status-server:hover {
    color: var(--text-main);
  }
  .foot-status-server:focus-visible {
    outline: var(--hm-space-0-5) solid var(--gold);
    outline-offset: var(--hm-space-0-5);
  }
  /* Running: the dashboard's glowing green check. */
  .foot-status-on {
    --foot-status-on-color: var(--colors-green-500);

    flex-shrink: 0;
    color: var(--foot-status-on-color);
    font-size: calc(var(--text-xs) - 0.125rem);
    text-shadow: 0 0 0.375rem
      color-mix(in oklab, var(--foot-status-on-color) 70%, transparent);
  }
  .foot-status-down .dot {
    background: var(--danger);
    box-shadow: 0 0 0.375rem var(--danger);
  }
  .dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: var(--gold);
    box-shadow: var(--live-glow);
    flex-shrink: 0;
  }
  .collapse-btn {
    display: grid;
    place-items: center;
    flex-shrink: 0;
    width: 1.75rem;
    height: 1.75rem;
    margin-inline-start: -0.25rem;
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text-faint);
    cursor: pointer;
  }
  .collapse-btn:hover {
    background: var(--bg-hover);
    color: var(--text-main);
  }
  .collapse-btn:focus-visible {
    outline: var(--hm-space-0-5) solid var(--gold);
    outline-offset: var(--hm-space-0-5);
  }
  .collapse-glyph-out {
    display: none;
  }
  :global(html.sidebar-collapsed) .collapse-glyph-in {
    display: none;
  }
  :global(html.sidebar-collapsed) .collapse-glyph-out {
    display: inline-block;
  }

  main {
    overflow-y: auto;
    max-height: 100vh;
  }

  /* ── Shell - Load Bar ───────────────────────────────────────────────────── */
  /* Pinned to the top of the scrolling <main>; the negative margin keeps it
     from pushing the view down when it appears. */
  .load-bar {
    position: sticky;
    inset-block-start: 0;
    z-index: 10;
    block-size: 0.125rem;
    margin-block-end: -0.125rem;
    overflow: hidden;

    &::before {
      display: block;
      inline-size: 30%;
      block-size: 100%;
      background: linear-gradient(
        to right,
        transparent,
        var(--gold),
        transparent
      );
      content: '';
      animation: load-bar-sweep 1.2s ease-in-out infinite;
    }
  }

  @keyframes load-bar-sweep {
    from {
      transform: translateX(-100%);
    }

    to {
      transform: translateX(340%);
    }
  }

  @media (max-width: 720px) {
    .sidebar {
      flex-direction: row;
      flex-wrap: wrap;
      align-items: center;
    }
    .collapse-btn {
      display: none;
    }
    main {
      max-height: none;
    }
  }
</style>
