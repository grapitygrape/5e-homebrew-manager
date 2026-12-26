<!--
  +layout.svelte - the app shell (Svelte 5 runes).

  INTENT: a quiet, dark developer-tool frame. Sidebar nav + content slot. The
  chrome disappears; each route fills <main>. Active-route highlight uses
  $app/state (the modern, store-free page object). Add a view = add a route
  folder + one nav entry below. Collapse to an icon rail is a class on <html>
  so first paint matches localStorage (see the boot script in app.html).
  Hovering the rail, or tabbing into it, opens the full sidebar over the page.
  The Parser needs the width, so each visit starts with the rail; expanding it
  there lasts for the visit and leaves the saved choice alone.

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
    getLocalServerStatus,
    isSetupCompleted,
    loadAppFonts,
    openSiteBrowser,
    useSiteIcons,
    type LocalServerStatus,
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
  import { refreshSiteModules } from '#lib/state/site-modules.svelte.ts';
  import { startFoundryBridge } from '#lib/state/foundry.svelte.ts';
  import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
  import { startAppUpdates } from '#lib/state/app-update.svelte.ts';
  import { startIntakeAgent } from '#lib/intake-agent.ts';
  import { agentPermissions } from '#lib/state/agent-permissions.svelte.ts';
  import AgentPermissionPrompt from '#lib/components/AgentPermissionPrompt.svelte';
  import { NAV, visibleNav } from '#lib/nav.ts';
  import { unreleased } from '#lib/state/unreleased.svelte.ts';
  import { runtime } from '#lib/state/runtime.svelte.ts';

  let { children } = $props();

  const STORAGE_KEY = 'hbm-sidebar-collapsed';

  // The entries live in lib/nav.ts; one of a feature shows only while the feature does.
  const nav = $derived(visibleNav(NAV, (f) => unreleased.shows(f)));
  // The desktop app or a container: where a coding agent can reach the app.
  let agentReachable = $state(false);

  // null until localStorage is read; the boot script's classes hold till then.
  let savedCollapsed = $state<boolean | null>(null);
  let parserCollapsed = $state(true);
  const onParser = $derived(page.url.pathname.startsWith('/parser'));
  const collapsed = $derived(
    onParser ? parserCollapsed : (savedCollapsed ?? false),
  );
  // The rail is open over the page, by pointer or keyboard.
  let peeking = $state(false);
  let peekTimer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => {
    if (!onParser) parserCollapsed = true;
  });

  $effect(() => {
    if (savedCollapsed === null) return;
    const root = document.documentElement.classList;
    root.toggle('sidebar-rail', collapsed);
    root.toggle('sidebar-collapsed', collapsed && !peeking);
  });

  // The short wait keeps a pointer passing over the rail from opening it.
  function peekOnHover(e: PointerEvent) {
    if (e.pointerType === 'touch' || !collapsed) return;
    clearTimeout(peekTimer);
    peekTimer = setTimeout(() => (peeking = true), 120);
  }
  function peekOnFocus(e: FocusEvent) {
    if (collapsed && (e.target as Element).matches(':focus-visible'))
      peeking = true;
  }
  function endPeek() {
    clearTimeout(peekTimer);
    peeking = false;
  }
  function endPeekOnBlur(e: FocusEvent) {
    const sidebar = e.currentTarget as HTMLElement;
    if (!sidebar.contains(e.relatedTarget as Node | null)) endPeek();
  }

  function navTitle(href: string, label: string): string {
    const n = href === '/files' ? indexMismatch.count : 0;
    return n ? `${label} (${n} not matching index.json)` : label;
  }
  // In the desktop app the shell waits for the setup check, so it never flashes.
  let ready = $state(!runtime.tauri);
  let serverStatus = $state<LocalServerStatus | null>(null);
  let siteBrowserError = $state<string | null>(null);

  function launchSiteBrowser() {
    siteBrowserError = null;
    openSiteBrowser().catch((err: Error) => (siteBrowserError = err.message));
  }

  // The error wins; otherwise say where it opens and whether the server is up.
  function previewTitle(): string {
    if (siteBrowserError) return siteBrowserError;
    if (!serverStatus) return 'Open Preview Site';
    return serverStatus.running
      ? `Open Preview Site (${serverStatus.url})`
      : (serverStatus.error ?? 'Local 5e server is not running');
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
    savedCollapsed = localStorage.getItem(STORAGE_KEY) === '1';
    // The gist may name the Foundry importer; until it answers, the last name is shown.
    void loadRadioactiveName();
    // Free icons until the Tools source checkout supplies its Pro ones.
    void useSiteIcons();
    void refreshSiteModules();
    // In a plain browser tab there is no Rust server to report on.
    const stopProbe = runtime.whenKnown((caps) => {
      if (caps.localSite) {
        getLocalServerStatus()
          .then((status) => (serverStatus = status))
          .catch(() => (serverStatus = null));
      }
      if (runtime.tauri || caps.containerMode) {
        stopUpdates = startAppUpdates();
        agentReachable = true;
        isSetupCompleted()
          .then((done) =>
            done || page.url.pathname === '/setup' ? null : goto('/setup'),
          )
          .catch(() => null)
          .finally(() => (ready = true));
      }
    });
    void foundryEnabled.load();
    return () => {
      stopProbe();
      stopUpdates?.();
    };
  });

  // A coding agent's intake steps run here (lib/intake-agent.ts), while the
  // pages they are for show.
  $effect(() => {
    if (agentReachable && (unreleased.shows('send') || unreleased.shows('build'))) return startIntakeAgent();
  });

  // An agent the creator is watching asks here before it reads, fetches or runs anything.
  $effect(() => {
    if (runtime.tauri) return agentPermissions.start();
  });

  // Single Foundry bridge polling loop: keeps every view's status fresh and
  // auto-syncs mappings and Neptunium settings to newly connected worlds.
  // Stopped while Foundry integration is off.
  $effect(() => {
    if (foundryEnabled.on) return startFoundryBridge();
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
    endPeek();
    if (onParser) {
      parserCollapsed = !parserCollapsed;
      return;
    }
    savedCollapsed = !collapsed;
    localStorage.setItem(STORAGE_KEY, savedCollapsed ? '1' : '0');
  }
</script>

{#if page.url.pathname === '/setup'}
  <main>
    {@render children()}
  </main>
{:else if ready}
  <div class="shell">
    <aside
      class="sidebar"
      onpointerenter={peekOnHover}
      onpointerleave={endPeek}
      onfocusin={peekOnFocus}
      onfocusout={endPeekOnBlur}
    >
      <nav>
        {#each nav as item (item.href)}
          {#if item.divider}
            <div class="nav-divider" role="separator"></div>
          {/if}
          <!-- Opens the local site and doubles as the 5e server's status. -->
          {#if item.href === '/deploy' && (runtime.tauri || serverStatus)}
            <button
              type="button"
              class="nav-item nav-item-button"
              class:preview-up={serverStatus?.running}
              class:preview-down={serverStatus && !serverStatus.running}
              title={previewTitle()}
              onclick={launchSiteBrowser}
            >
              <i
                class="nav-glyph preview-glyph fa-sharp-duotone fa-regular fa-browser"
                aria-hidden="true"
              ></i>
              <span>Open Preview Site</span>
              {#if serverStatus}
                <span class="preview-port">:{serverStatus.port}</span>
              {/if}
            </button>
            {#if siteBrowserError}
              <p class="nav-error" role="alert">{siteBrowserError}</p>
            {/if}
          {/if}
          <a
            href={item.href}
            class="nav-item"
            class:active={isActive(item.href)}
            aria-current={isActive(item.href) ? 'page' : undefined}
            title={collapsed && !peeking
              ? navTitle(item.href, item.label)
              : undefined}
          >
            <i
              class={[
                'nav-glyph fa-sharp-duotone fa-regular',
                isLoading(item.href) ? 'fa-spinner-third fa-spin' : item.icon,
              ]}
              aria-hidden="true"
            ></i>
            <span>{item.label}</span>
            {#if item.href === '/files' && indexMismatch.count}
              <Badge
                variant="warning"
                class="nav-badge"
                title="Files that don't match index.json"
                >{indexMismatch.count}</Badge
              >
            {/if}
          </a>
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
            <i class="fa-sharp-duotone fa-regular fa-sidebar" aria-hidden="true"></i>
          </button>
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

<AgentPermissionPrompt />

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
    overflow: hidden;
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

  /* ── Shell - Preview Status ─────────────────────────────────────────────── */
  /* The icon and port carry the 5e server's state: green up, red down. */
  .nav-item-button:where(.preview-up, .preview-down) .preview-glyph {
    --fa-secondary-opacity: 0.6;

    color: var(--preview-color);
    text-shadow: 0 0 0.375rem
      color-mix(in oklab, var(--preview-color) 60%, transparent);
  }
  .preview-up {
    --preview-color: var(--colors-green-500);
  }
  .preview-down {
    --preview-color: var(--danger);
  }
  .preview-port {
    margin-inline-start: auto;
    color: var(--text-faint);
    font-size: var(--text-xs);
    font-variant-numeric: tabular-nums;
  }

  /* ── Shell - Sidebar Bottom ─────────────────────────────────────────────── */
  /* The cards and the collapse button sit at the bottom of the sidebar. */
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
