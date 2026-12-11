<!--
  LiveSiteCard - the Dashboard's lead card: the published site and when it
  was last published, then the local preview and the Foundry worlds online
  now (while Foundry integration is on). Open preview is the Dashboard's one
  primary action.
-->
<script lang="ts">
  import { openExternalTarget, type LastDeployRun } from '#lib/api/index.ts';
  import {
    foundry,
    isFoundryUp,
    testFoundryConnection,
  } from '#lib/state/foundry.svelte.ts';
  import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
  import type { ConnectionVerdict } from '#lib/engine/foundry/connection-test.ts';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { dateOf } from '#lib/state/deploy-page.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import Link from '#lib/ui/Link.svelte';

  let {
    siteUrl,
    previewUrl,
    published,
    foundryUrls,
  }: {
    siteUrl: string;
    /** The local preview server, when it's running. */
    previewUrl: string | null;
    published: LastDeployRun | null;
    /** Configured worlds, linked while none are online. */
    foundryUrls: string[];
  } = $props();

  const hostOf = (url: string): string => {
    try {
      return new URL(url).host;
    } catch {
      return url;
    }
  };

  // With no live URL set, the running preview is still a site to browse.
  const liveUrl = $derived(siteUrl || previewUrl || '');

  /** Test connection per server URL: true while running, then its verdict. */
  let tests = $state<Record<string, true | ConnectionVerdict>>({});

  async function runTest(url: string) {
    tests[url] = true;
    try {
      const verdict = await testFoundryConnection([url]);
      tests[url] = verdict;
      if (verdict.foundryUp !== undefined) up[url] = verdict.foundryUp;
    } catch (e) {
      tests[url] = { tone: 'error', text: (e as Error).message };
    }
  }

  /** Whether Foundry answers at each URL: the latest background check or test. */
  let up = $state<Record<string, boolean | null>>({});

  // Same cadence as the module's reconnect retries.
  const RECHECK_MS = 30_000;

  // While no world is connected, keep checking which installs are running so
  // an up-but-unbridged one shows its lock without a test.
  $effect(() => {
    if (!foundryEnabled.on || !foundry.loaded || foundry.status.clients.length)
      return;
    const urls = [...foundryUrls];
    let live = true;
    const check = () => {
      for (const url of urls)
        void isFoundryUp(url).then((answer) => {
          if (live) up[url] = answer;
        });
    };
    check();
    const timer = setInterval(check, RECHECK_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  });

  /** Keep the link's href for hover and copy, but open it outside the app. */
  function open(e: MouseEvent, url: string) {
    e.preventDefault();
    void openExternalTarget(url);
  }
</script>

{#snippet testResult(test: true | ConnectionVerdict | undefined)}
  {#if test && test !== true}
    <StatusText
      as="p"
      class="live-site-test-result"
      variant={test.tone}
      role="status">{test.text}</StatusText
    >
  {/if}
{/snippet}

<section class="live-site" aria-labelledby="live-site-label">
  <div class="live-site-main">
    <div>
      <span class="live-site-label" id="live-site-label">
        <i class="fa-sharp-duotone fa-regular fa-globe" aria-hidden="true"></i>
        Live site
      </span>
      {#if liveUrl}
        <a
          class="live-site-link"
          href={liveUrl}
          onclick={(e) => open(e, liveUrl)}
        >
          {hostOf(liveUrl)}
          <i
            class="fa-sharp-duotone fa-regular fa-arrow-up-right-from-square"
            aria-hidden="true"
          ></i>
        </a>
      {/if}
      <p class="live-site-meta">
        {#if published}
          Published {dateOf(published.at)}{#if published.siteVersion}<span
              >5etools v{published.siteVersion}</span
            >{/if}
        {:else}
          Not published yet
        {/if}
        {#if !siteUrl}
          <span class="live-site-unset">
            No live site URL, add in <a href="/settings">Settings</a>.
          </span>
        {/if}
      </p>
    </div>
    <div class="live-site-actions">
      <Link href="/deploy">
        <i
          class="fa-sharp-duotone fa-regular fa-rocket-launch"
          aria-hidden="true"
        ></i>
        Deploy site
      </Link>
      {#if liveUrl}
        <Button onclick={() => openExternalTarget(liveUrl)} variant="primary">
          <i
            class="fa-sharp-duotone fa-regular fa-arrow-up-right-from-square"
            aria-hidden="true"
          ></i>
          Browse your content
        </Button>
      {/if}
    </div>
  </div>

  <div class="live-site-subs">
    <div class="live-site-sub">
      <h3>Local preview</h3>
      {#if previewUrl}
        {@const url = previewUrl}
        <div class="live-site-line">
          <i
            class="live-icon fa-solid fa-free-solid fa-circle-check"
            role="img"
            aria-label="Running"
            title="Running"
          ></i>
          <a class="live-site-address" href={url} onclick={(e) => open(e, url)}
            >{hostOf(url)}</a
          >
          <span class="live-site-status">Online</span>
          <Button
            size="small"
            onclick={() => openExternalTarget(url)}
          >
            <i class="fa-sharp-duotone fa-regular fa-browser" aria-hidden="true"
            ></i>
            Open preview site
          </Button>
        </div>
      {:else}
        <p class="live-site-none">Not running.</p>
      {/if}
    </div>

    {#if foundryEnabled.on}
    <div class="live-site-sub">
      <h3>
        Foundry worlds
        {#if foundry.status.clients.length}
          <span>{foundry.status.clients.length} online</span>
        {/if}
      </h3>
      {#if !foundry.loaded}
        <p class="live-site-none">Checking…</p>
      {:else if foundry.status.clients.length}
        {#each foundry.status.clients as client (client.clientId)}
          {@const test = tests[client.origin]}
          <div class="live-site-line">
            <button
              type="button"
              class="live-test"
              aria-label="Bridge active - test connection"
              title="Bridge active - click to test the connection"
              disabled={test === true}
              onclick={() => runTest(client.origin)}
            >
              <i
                class="live-icon live-icon-bridge fa-solid fa-free-solid fa-dice-d20"
                class:live-icon-testing={test === true}
                aria-hidden="true"
              ></i>
            </button>
            <a
              class="live-site-address"
              href={client.origin}
              onclick={(e) => open(e, client.origin)}
              >{hostOf(client.origin)}</a
            >
            <span class="live-site-status">
              <span class="live-site-host"
                >{client.world}, {client.system}
                {client.systemVersion}</span
              ></span>
          </div>
          {@render testResult(test)}
        {/each}
      {:else}
        {#each foundryUrls as url (url)}
          {@const test = tests[url]}
          {@const locked = up[url] === true}
          {@const label = locked ? 'No world connected' : 'Offline'}
          <div class="live-site-line">
            <button
              type="button"
              class="live-test"
              aria-label="{label} - test connection"
              title="{label} - click to test the connection"
              disabled={test === true}
              onclick={() => runTest(url)}
            >
              <i
                class="live-icon fa-solid fa-free-solid {locked
                  ? 'live-icon-locked fa-lock'
                  : 'live-icon-offline fa-plug-circle-xmark'}"
                class:live-icon-testing={test === true}
                aria-hidden="true"
              ></i>
            </button>
            <a
              class="live-site-address"
              href={url}
              onclick={(e) => open(e, url)}>{hostOf(url)}</a
            >
            <span
              class="live-site-status"
              class:live-site-status-locked={locked}>{label}</span
            >
          </div>
          {@render testResult(test)}
        {/each}
      {/if}
    </div>
    {/if}
  </div>
</section>

<style>
  /* ── Live Site - Card ──────────────────────────────────────────────────── */
  /* The panel surface with a faint warm light from the top-left. */
  .live-site {
    margin-block-end: var(--space-6);
    border-radius: var(--radius);
    background:
      radial-gradient(
        40rem 12rem at 0 0,
        color-mix(in oklab, var(--gold) 8%, transparent),
        transparent 70%
      ),
      var(--panel-bg);
    box-shadow:
      var(--panel-shadow),
      inset 0 0 0 1px color-mix(in oklab, var(--gold) 16%, transparent);
  }

  .live-site-main {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-2) var(--space-6);
    align-items: center;
    padding: var(--space-3) var(--space-4) var(--space-4);
  }

  .live-site-label {
    display: flex;
    align-items: center;
    margin-bottom: var(--space-2);
    gap: var(--space-1);
    color: var(--text-muted);
    font-size: var(--text-xs);

    i {
      color: var(--gold);
    }
  }

  .live-site-link {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-family: var(--font-display);
    font-size: var(--text-2xl);
    line-height: var(--line-height-display);
    color: var(--text-main);

    i {
      font-size: var(--text-xs);
      color: var(--text-faint);
    }
  }

  .live-site-link:hover {
    color: var(--gold);
  }

  .live-site-meta {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
    margin: 0;
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  .live-site-actions {
    display: flex;
    gap: var(--hm-space-1-5);
  }

  /* ── Live Site - Preview and Foundry ───────────────────────────────────── */
  .live-site-subs {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    border-block-start: 1px solid var(--border);
  }

  /* Alone when Foundry is off, the preview takes the whole row. */
  .live-site-sub:only-child {
    grid-column: 1 / -1;
  }

  .live-site-sub {
    padding: var(--hm-space-2-5) var(--space-4) var(--space-3);

    h3 {
      display: flex;
      justify-content: space-between;
      margin: 0 0 var(--hm-space-1-5);
      color: var(--text-muted);
      font-size: var(--text-xs);
      font-weight: var(--font-weight-normal);
      letter-spacing: normal;
    }
  }

  .live-site-sub + .live-site-sub {
    border-inline-start: 1px solid var(--border);
  }

  .live-site-line {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-block-size: var(--control-block-size-small);
    font-size: var(--text-sm);
  }

  /* The address is the link, so no separate Open button is needed. */
  .live-site-address {
    font-family: var(--font-mono);
    color: var(--text-main);
  }

  .live-site-address:hover {
    color: var(--gold);
  }

  /* Pushed to the row's end; the preview's button sits after it. */
  .live-site-status {
    margin-inline-start: auto;
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  /* Foundry answered but the bridge isn't connected: say so in the lock's yellow. */
  .live-site-status-locked {
    color: var(--colors-yellow-700);
  }

  .live-site-host {
    overflow: hidden;
    color: var(--text-faint);
    font-size: var(--text-xs);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .live-site-none {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin: 0;
    color: var(--text-faint);
    font-size: var(--text-sm);
  }

  /* A small glowing status icon, green check for the running preview. */
  .live-icon {
    --live-icon-color: var(--colors-green-500);
    --live-icon-glow: 70%;

    flex-shrink: 0;
    color: var(--live-icon-color);
    font-size: calc(var(--text-xs) - 0.125rem);
    text-shadow: 0 0 0.375rem
      color-mix(in oklab, var(--live-icon-color) var(--live-icon-glow), transparent);
    cursor: help;
  }

  /* A world with the bridge connected: Foundry's orange d20. */
  .live-icon-bridge {
    --live-icon-color: var(--colors-orange-400);
  }

  /* Foundry is up but no world has connected through the bridge. */
  .live-icon-locked {
    --live-icon-color: var(--colors-yellow-700);
  }

  /* Not connected, or Foundry didn't answer: a dim red unplugged plug. */
  .live-icon-offline {
    --live-icon-color: color-mix(in oklab, var(--colors-red-400) 80%, transparent);
    --live-icon-glow: 40%;
  }

  /* ── Live Site - Connection test ───────────────────────────────────────── */
  /* The status icon is the button, so it keeps its look and gains a ring. */
  .live-test {
    display: grid;
    place-items: center;
    inline-size: 1.25rem;
    block-size: 1.25rem;
    padding: 0;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    background: transparent;
    cursor: pointer;

    & .live-icon {
      cursor: inherit;
    }

    &:is(:hover, :focus-visible):not(:disabled) {
      border-color: var(--border-strong);
      background: var(--bg-hover);
      outline: none;
    }

    &:disabled {
      cursor: progress;
    }
  }

  .live-icon-testing {
    animation: live-test-pulse 0.8s ease-in-out infinite alternate;
  }

  @keyframes live-test-pulse {
    to {
      opacity: 0.3;
    }
  }

  :global(.live-site-test-result) {
    margin: 0 0 var(--space-1);
    padding-inline-start: calc(1.25rem + var(--space-2));
    font-size: var(--text-xs);
  }

  @media (max-width: 720px) {
    .live-site-main,
    .live-site-subs {
      grid-template-columns: 1fr;
    }
  }
</style>
