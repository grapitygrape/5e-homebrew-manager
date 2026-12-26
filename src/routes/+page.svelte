<!--
  Dashboard — the app's name, the live site (LiveSiteCard: where it's
  published, the local preview, Foundry worlds online), the Get started
  checklist until it's dismissed (GetStartedCard), Notifications while there
  is something to act on (NotificationsCard), then one row per
  content count (sources in use, homebrew, replacements, guides) with the page
  that acts on it, then the books built here (Build New Source) and where each
  stands. Loaded by +page.ts (dashboard-service); the source counts, last
  publish, Foundry status and builds fill in after. Configured locations are
  listed at the top of Settings.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { PageProps } from './$types';
  import { aggregateAudit } from '#lib/engine/audit/index.ts';
  import { errorText, formatLocalDate, formatNumber, plural } from '#lib/util.ts';
  import { listingState, type BuildListing } from '#lib/engine/build/index.ts';
  import { unreleased } from '#lib/state/unreleased.svelte.ts';
  import {
    getDashboardContent,
    getLastDeployRun,
    getLocalServerStatus,
    getReposOverview,
    listBuilds,
    runGuideAudit,
    switch5eToSupported,
    type AuditReport,
    type DashboardContent,
    type LastDeployRun,
    type ReposOverview,
  } from '#lib/api/index.ts';
  import { peek, remember, tracked } from '#lib/state/page-cache.svelte.ts';
  import { runtime } from '#lib/state/runtime.svelte.ts';
  import SiteCompatibilityBanner from '#lib/components/SiteCompatibilityBanner.svelte';
  import NotificationsCard from '#lib/components/dashboard/NotificationsCard.svelte';
  import GetStartedCard from '#lib/components/dashboard/GetStartedCard.svelte';
  import LiveSiteCard from '#lib/components/dashboard/LiveSiteCard.svelte';
  import { GetStarted } from '#lib/state/get-started.svelte.ts';
  import { siteModules } from '#lib/state/site-modules.svelte.ts';
  import Banner from '#lib/ui/Banner.svelte';
  import { dev } from '$app/env';
  import Panel from '#lib/ui/Panel.svelte';
  import RowCard from '#lib/ui/RowCard.svelte';
  import View from '#lib/ui/View.svelte';
  import ViewHeader from '#lib/ui/ViewHeader.svelte';
  import Link from '#lib/ui/Link.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';

  let { data }: PageProps = $props();

  const CONTENT_KEY = 'dashboard-content';
  const BUILDS_KEY = 'dashboard-builds';
  const AUDIT_KEY = 'dashboard-audit';
  // Also kept across restarts: a cold index scan takes seconds, and last
  // session's counts are a better placeholder than an ellipsis.
  const STORAGE_KEY = 'hbm-dashboard-content';
  const AUDIT_STORAGE_KEY = 'hbm-dashboard-audit';

  function readStored<T>(key: string): T | undefined {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : undefined;
    } catch {
      return undefined;
    }
  }

  let content = $state<DashboardContent | undefined>(
    peek<DashboardContent>(CONTENT_KEY) ??
      readStored<DashboardContent>(STORAGE_KEY),
  );
  let contentError = $state('');
  let deferredAudit = $state<AuditReport | undefined>(
    peek<AuditReport>(AUDIT_KEY) ?? readStored<AuditReport>(AUDIT_STORAGE_KEY),
  );
  let deferredAuditError = $state('');
  let localPreviewUrl = $state<string | null>(null);
  let published = $state<LastDeployRun | null>(null);
  let reposOverview = $state<ReposOverview | null>(null);
  /** The runs Build New Source keeps; undefined until read. */
  let builds = $state<BuildListing[] | undefined>(peek<BuildListing[]>(BUILDS_KEY));
  let switchingSupported = $state(false);
  let switchError = $state('');
  const getStarted = new GetStarted();

  const siteRepo = $derived(
    reposOverview?.repos.find((r) => r.id === '5e') ?? null,
  );

  async function refreshRepos() {
    reposOverview = await getReposOverview().catch(() => null);
  }

  async function handleSwitchSupported() {
    switchingSupported = true;
    switchError = '';
    try {
      await switch5eToSupported();
      await refreshRepos();
    } catch (e: unknown) {
      switchError = errorText(e);
    } finally {
      switchingSupported = false;
    }
  }

  onMount(() => {
    // Only the desktop app and the full web server keep a publish record.
    getLastDeployRun()
      .then((run) => (published = run))
      .catch(() => (published = null));

    // A failure leaves the section offering a first build: it's a way in, not a report.
    // Where Build New Source doesn't show, there is no Builds section.
    if (unreleased.shows('build'))
      listBuilds()
        .then((b) => (builds = remember(BUILDS_KEY, b)))
        .catch(() => (builds = builds ?? []));

    const readContent = getDashboardContent();
    (content ? tracked(readContent) : readContent)
      .then((c) => {
        content = remember(CONTENT_KEY, c);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(c));
      })
      .catch((e: unknown) => {
        contentError = errorText(e);
      });

    const readAudit = runGuideAudit();
    (deferredAudit ? tracked(readAudit) : readAudit)
      .then((report) => {
        deferredAudit = remember(AUDIT_KEY, report);
        deferredAuditError = '';
        localStorage.setItem(
          AUDIT_STORAGE_KEY,
          JSON.stringify({
            timestamp: report.timestamp,
            summary: report.summary,
            details: {},
            branched: {},
          }),
        );
      })
      .catch((e: unknown) => {
        deferredAuditError = errorText(e);
      });

    return runtime.whenKnown((caps) => {
      if (caps.localSite) {
        getLocalServerStatus()
          .then((s) => (localPreviewUrl = s.running ? s.url : null))
          .catch(() => (localPreviewUrl = null));
      }
      if (caps.repos) void refreshRepos();
    });
  });

  const lastRunFormat = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const fileCount = $derived(data.homebrew.files.length);
  const invalidFiles = $derived(
    data.homebrew.files.filter((f) => f.error).length,
  );
  const activeAudit = $derived(deferredAudit ?? data.audit);
  const activeAuditError = $derived(deferredAuditError || data.auditError);
  const agg = $derived(
    activeAudit ? aggregateAudit(activeAudit.summary) : null,
  );
  // Until the index answers: a dash on failure, an ellipsis while loading.
  const pending = $derived(contentError ? '—' : '…');

  const when = (iso: string | undefined) => (iso ? formatLocalDate(Date.parse(iso)) : '');
  /** Unfinished first (the list comes sorted that way), at most three. */
  const shownBuilds = $derived((builds ?? []).slice(0, 3));
  const buildsNote = $derived.by(() => {
    if (!builds?.length) return 'Turn a book’s text into a homebrew file and send it to Foundry.';
    const notSent = builds.filter((b) => b.savedAt && !b.sentToFoundry).length;
    const going = builds.filter((b) => !b.savedAt).length;
    return [
      notSent ? `${formatNumber(notSent)} not in Foundry yet` : '',
      going ? `${formatNumber(going)} still converting` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  });
</script>

<View>
  <ViewHeader class="dashboard-brand">
    <img src="/icons/192x192.png" alt="" />
    <h1>Homebrew Manager</h1>
  </ViewHeader>

  <SiteCompatibilityBanner
    supportedSite={reposOverview?.supportedSite ?? null}
    compatibility={reposOverview?.siteCompatibility ?? 'unknown'}
    currentVersion={siteRepo?.packageVersion ?? siteRepo?.exactTag ?? null}
    busy={switchingSupported}
    onSwitch={handleSwitchSupported}
  />

  {#if switchError}
    <Banner
      tone="error"
      text={switchError}
      ondismiss={() => (switchError = '')}
    />
  {/if}

  <LiveSiteCard
    siteUrl={data.links.toolsUrl}
    previewUrl={localPreviewUrl}
    {published}
    foundryUrls={data.links.foundryUrls}
  />

  <GetStartedCard
    progress={getStarted}
    done={siteModules.reskin ? ['customize-site'] : []}
  />

  <NotificationsCard />

  <h2 id="content-heading">Content Overview</h2>
  <Panel flush aria-labelledby="content-heading">
    <RowCard>
      <div class="stat">
        <strong class="stat-value"
          >{content ? formatNumber(content.coreSources) : pending}</strong
        >
        <div class="stat-text">
          <span class="stat-label">Core sources in use</span>
          {#if contentError}
            <StatusText variant="error"
              >Couldn't read the sources: {contentError}</StatusText
            >
          {/if}
        </div>
      </div>
      <div class="actions">
        <Link href="/blocklist">
          <i class="fa-sharp-duotone fa-regular fa-ban" aria-hidden="true"></i>
          Manage sources
        </Link>
      </div>
    </RowCard>

    <RowCard>
      <div class="stat">
        <strong class="stat-value"
          >{content ? formatNumber(content.homebrewSources) : pending}</strong
        >
        <div class="stat-text">
          <span class="stat-label">
            Homebrew sources in use
            {#if content?.dependencySources}
              <span class="stat-extra"
                >(+{formatNumber(content.dependencySources)}
                {plural(
                  content.dependencySources,
                  'dependency',
                  'dependencies',
                )})</span
              >
            {/if}
          </span>
          <span class="stat-note">
            {#if data.homebrew.exists}
              {formatNumber(fileCount)}
              {plural(fileCount, 'file', 'files')} in the homebrew folder
            {:else}
              Homebrew folder not found — set it in Settings.
            {/if}
          </span>
          {#if invalidFiles}
            <StatusText variant="error">
              {invalidFiles}
              {plural(invalidFiles, 'file is', 'files are')} invalid JSON.
            </StatusText>
          {/if}
        </div>
      </div>
      <div class="actions">
        <Link href="/files">
          <i class="fa-sharp-duotone fa-regular fa-files" aria-hidden="true"
          ></i>
          Validate files
        </Link>
      </div>
    </RowCard>

    <RowCard>
      <div class="stat">
        <strong class="stat-value">{formatNumber(data.replacementCount)}</strong
        >
        <div class="stat-text">
          <span class="stat-label">Content replacements</span>
          <span class="stat-note">
            Specify content replaced by homebrew sources to automatically
            replace content in the deployed site and Foundry.
          </span>
        </div>
      </div>
      <div class="actions">
        <Link href="/replacement">
          <i class="fa-sharp-duotone fa-regular fa-swap" aria-hidden="true"></i>
          Replace content
        </Link>
      </div>
    </RowCard>

    <RowCard>
      <div class="stat">
        <strong class="stat-value">{formatNumber(data.guides.length)}</strong>
        <div class="stat-text">
          <span class="stat-label">Available content guides</span>
          {#if activeAuditError}
            <StatusText variant="error"
              >The guide audit failed: {activeAuditError}</StatusText
            >
          {:else if activeAudit && agg}
            <span class="stat-note">
              {agg.guides ? `${agg.coverage}% schema coverage, ` : ''}audit last
              run {lastRunFormat.format(activeAudit.timestamp)}
            </span>
            {#if agg.guides === 0}
              <!-- Only the dev build checks the guides against the schema. -->
              {#if dev}
                <StatusText variant="warning"
                  >No guides were checked. Check the brew schema folder in
                  Settings.</StatusText
                >
              {/if}
            {:else}
              {#if agg.missing}
                <StatusText variant="error">
                  {formatNumber(agg.missing)} undocumented
                  {plural(agg.missing, 'field', 'fields')}</StatusText
                >
              {/if}
              {#if agg.extra}
                <StatusText variant="warning">
                  {formatNumber(agg.extra)} mismatched
                  {plural(agg.extra, 'field', 'fields')}</StatusText
                >
              {/if}
            {/if}
          {/if}
        </div>
      </div>
      <div class="actions">
        <Link href="/guides">
          <i class="fa-sharp-duotone fa-regular fa-book" aria-hidden="true"></i>
          Read guides
        </Link>
        <Link href="/parser">
          <i class="fa-sharp-duotone fa-regular fa-toolbox" aria-hidden="true"
          ></i>Build a new homebrew file</Link
        >
      </div>
    </RowCard>
  </Panel>

  {#if unreleased.shows('build')}
  <h2 id="builds-heading">Builds</h2>
  <Panel flush aria-labelledby="builds-heading" data-section="builds">
    <RowCard>
      <div class="stat">
        <strong class="stat-value"
          >{builds ? formatNumber(builds.length) : '…'}</strong
        >
        <div class="stat-text">
          <span class="stat-label"
            >{plural(builds?.length ?? 0, 'Book', 'Books')} built here</span
          >
          {#if buildsNote}<span class="stat-note">{buildsNote}</span>{/if}
        </div>
      </div>
      <div class="actions">
        {#if builds && builds.length > shownBuilds.length}
          <Link href="/build" data-action="all-builds">All builds</Link>
        {/if}
        <Link href="/build" data-action="new-build">
          <i class="fa-sharp-duotone fa-regular fa-hammer" aria-hidden="true"
          ></i>
          Build a new source
        </Link>
      </div>
    </RowCard>
    {#each shownBuilds as b (b.file)}
      {@const s = listingState(b, when)}
      <RowCard>
        <div class="stat">
          <span class="stat-value build-stat-icon" aria-hidden="true"
            ><i class="fa-sharp-duotone fa-regular fa-book"></i></span
          >
          <div class="stat-text">
            <span class="stat-label">{b.full ?? b.file}</span>
            <span class="stat-note">{s.pill} · {s.line}</span>
          </div>
        </div>
        <div class="actions">
          <Link
            href="/build?file={encodeURIComponent(b.file)}"
            data-action="open-build">{s.action}</Link
          >
        </div>
      </RowCard>
    {/each}
  </Panel>
  {/if}
</View>

<style>
  /* ── Dashboard - Brand ────────────────────────────────────────────────── */
  /* The app's name lives here, not in the sidebar. */
  :global(.dashboard-brand) {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-block-end: var(--space-4);

    img {
      inline-size: 3rem;
      block-size: 3rem;
      filter: drop-shadow(
        0 0 0.625rem color-mix(in oklab, var(--gold) 22%, transparent)
      );
    }

    h1 {
      font-family: var(--font-display-black);
    }
  }

  h2 {
    margin: 0 0 var(--hm-space-2-5);
  }

  /* ── Dashboard - Stat rows ────────────────────────────────────────────── */
  /* A fixed number column, so the labels line up down the list. */
  .stat {
    display: grid;
    grid-template-columns: 4rem minmax(0, 1fr);
    gap: var(--space-4);
    align-items: center;
  }
  .stat-value {
    font-family: var(--font-display);
    font-size: var(--text-3xl);
    line-height: 1;
    color: var(--text-figure);
  }
  /* A build's row has no figure: its book icon keeps the labels lined up. */
  .build-stat-icon {
    font-size: var(--text-xl);
    color: var(--text-muted);
  }
  .stat-text {
    display: flex;
    flex-direction: column;
  }
  .stat-label {
    font-size: var(--text-base);
    font-weight: var(--font-weight-medium);
    color: var(--text-main);
  }
  .stat-extra,
  .stat-note {
    color: var(--text-faint);
    font-size: var(--text-xs);
    font-weight: var(--font-weight-normal);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: end;
    gap: var(--hm-space-1-5);
  }
  @media (max-width: 720px) {
    .actions {
      justify-content: flex-start;
    }
  }
</style>
