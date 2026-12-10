<!--
  NotificationsCard - the Dashboard's "Notifications": rows laid out like Get
  started, for things that need doing now. Today that's the Foundry bridge
  module: a data-folder install is out of date when its files differ from the
  bundled module (so unbumped edits count), and Deploy bridge copies it to
  every folder that needs it, as a Settings save does. A manifest install has
  no folder to copy into, so it shows when its connected world reports an
  older version, and is updated from Foundry's own module manager. The card
  is gone when there's nothing to show.
-->
<script lang="ts" module>
  import type { InstallBridgeStatus } from '#lib/api/index.ts';
  import type { BridgeClientInfo } from '#lib/engine/foundry/types.ts';
  import { toOrigin } from '#lib/engine/foundry/connection-test.ts';

  export interface BridgeUpdates {
    /** Data-folder installs whose copy differs from the bundled module. */
    outdated: InstallBridgeStatus[];
    /** Data-folder installs with no copy at all. */
    missing: InstallBridgeStatus[];
    /** Connected worlds from manifest installs running an older version. */
    oldWorlds: BridgeClientInfo[];
    bundledVersion: string | null;
  }

  /** True when `a` is an older dotted version than `b`. Empty counts as oldest. */
  export function isOlderVersion(a: string, b: string): boolean {
    if (!b) return false;
    if (!a) return true;
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    if ([...pa, ...pb].some(Number.isNaN)) return false;
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] ?? 0) - (pb[i] ?? 0);
      if (d) return d < 0;
    }
    return false;
  }

  /** Which installs need the bundled bridge module, by how they get it. */
  export function bridgeUpdates(
    statuses: InstallBridgeStatus[],
    clients: BridgeClientInfo[],
  ): BridgeUpdates {
    // Installs sharing a folder share one copy, so list each folder once.
    const byFolder = new Map<string, InstallBridgeStatus>();
    for (const s of statuses)
      if (s.dataPath && !byFolder.has(s.dataPath)) byFolder.set(s.dataPath, s);
    const folders = [...byFolder.values()];

    const bundledVersion =
      statuses.find((s) => s.sourceVersion)?.sourceVersion ?? null;
    const manifestOrigins = new Set(
      statuses
        .filter((s) => !s.dataPath)
        .flatMap((s) => s.urls.map(toOrigin))
        .filter((o): o is string => o !== null),
    );

    return {
      outdated: folders.filter((s) => s.state === 'outdated'),
      missing: folders.filter((s) => s.state === 'missing'),
      oldWorlds: bundledVersion
        ? clients.filter(
            (c) =>
              manifestOrigins.has(c.origin) &&
              isOlderVersion(c.moduleVersion, bundledVersion),
          )
        : [],
      bundledVersion,
    };
  }

  /** An install by its first URL's host, else its data folder. */
  function installName(s: InstallBridgeStatus): string {
    const url = s.urls.find((u) => toOrigin(u));
    return url ? new URL(url).host : s.dataPath;
  }

  /** The deploy row's badges; none when no data-folder install needs it. */
  export function deployBadges({ outdated, missing }: BridgeUpdates): string[] {
    const badges: string[] = [];
    if (outdated.length)
      badges.push(`Out of date in ${outdated.map(installName).join(', ')}`);
    if (missing.length)
      badges.push(`Not installed in ${missing.map(installName).join(', ')}`);
    return badges;
  }
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import { getBridgeDeployStatuses, syncBridgeModule } from '#lib/api/index.ts';
  import { foundry } from '#lib/state/foundry.svelte.ts';
  import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
  import { errorText } from '#lib/util.ts';
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Panel from '#lib/ui/Panel.svelte';
  import RowCard from '#lib/ui/RowCard.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';

  let statuses = $state<InstallBridgeStatus[]>([]);
  let deploying = $state(false);
  let deployError = $state('');
  /** Names of the installs the last deploy reached, until dismissed. */
  let deployed = $state<string[]>([]);

  // A runtime that can't check installs just shows nothing.
  async function load() {
    statuses = await getBridgeDeployStatuses().catch(() => []);
  }

  onMount(() => void load());

  const updates = $derived(bridgeUpdates(statuses, foundry.status.clients));
  const badges = $derived(deployBadges(updates));
  // Every notice so far is about the bridge, so none show with Foundry off.
  const visible = $derived(
    foundryEnabled.on &&
      (badges.length > 0 ||
        updates.oldWorlds.length > 0 ||
        deployed.length > 0),
  );

  async function deploy() {
    deploying = true;
    deployError = '';
    try {
      const results = await syncBridgeModule();
      // Named from the statuses read before the deploy, which list these folders.
      deployed = results
        .filter((r) => r.ok)
        .map((r) => {
          const s = statuses.find((x) => x.dataPath === r.dataPath);
          return s ? installName(s) : r.dataPath;
        });
      deployError = results
        .flatMap((r) => (r.ok ? [] : [`${r.dataPath}: ${r.error}`]))
        .join('; ');
    } catch (e) {
      deployError = errorText(e);
    } finally {
      deploying = false;
      await load();
    }
  }
</script>

{#if visible}
  <h2 id="notifications-heading" class="notifications-heading">
    Notifications
  </h2>
  <Panel flush class="notifications" aria-labelledby="notifications-heading">
    {#if badges.length}
      <RowCard>
        <div class="notifications-text">
          <span class="notifications-title">
            Redeploy the Foundry bridge
            {#each badges as badge (badge)}
              <Badge variant="warning">{badge}</Badge>
            {/each}
          </span>
          {#if deployError}
            <StatusText variant="error">{deployError}</StatusText>
          {/if}
        </div>
        <div class="notifications-actions">
          <Button
            size="small"
            data-action="deploy-bridge"
            disabled={deploying}
            onclick={deploy}
          >
            {deploying ? 'Deploying…' : 'Deploy bridge'}
          </Button>
        </div>
      </RowCard>
    {/if}

    {#each updates.oldWorlds as world (world.clientId)}
      <RowCard>
        <div class="notifications-text">
          <span class="notifications-title">
            Update the bridge in {world.world}
            <Badge variant="warning">v{world.moduleVersion || '?'}</Badge>
          </span>
          <span class="notifications-note">
            This app ships v{updates.bundledVersion}. Update it from Foundry's
            Add-on Modules, then reload the world.
          </span>
        </div>
      </RowCard>
    {/each}

    {#if deployed.length}
      <RowCard>
        <div class="notifications-text">
          <span class="notifications-title">
            Reload your Foundry world to see changes
            <Badge variant="positive">Deployed to {deployed.join(', ')}</Badge>
          </span>
        </div>
        <div class="notifications-actions">
          <Button
            size="small"
            variant="text"
            aria-label="Dismiss"
            title="Dismiss"
            onclick={() => (deployed = [])}
          >
            <i class="fa-sharp-duotone fa-regular fa-xmark" aria-hidden="true"
            ></i>
          </Button>
        </div>
      </RowCard>
    {/if}
  </Panel>
{/if}

<style>
  /* ── Notifications - Heading ───────────────────────────────────────────── */
  /* Above the card, spaced like the Dashboard's Content Overview heading. */
  .notifications-heading {
    margin-block: 0 var(--hm-space-2-5);
  }

  /* ── Notifications - Rows ──────────────────────────────────────────────── */
  /* As tight as Get started's rows, so the two cards read as one set. */
  :global(.notifications) {
    --row-card-padding-block: var(--hm-space-2-5);
  }

  .notifications-text {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
  }

  .notifications-title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    color: var(--text-main);
    font-size: var(--text-base);
    font-weight: var(--font-weight-medium);
  }

  .notifications-note {
    color: var(--text-faint);
    font-size: var(--text-xs);
  }

  .notifications-actions {
    display: flex;
    align-items: center;
    justify-content: end;
    gap: var(--hm-space-1-5);
  }

  @media (max-width: 720px) {
    .notifications-actions {
      justify-content: start;
    }
  }
</style>
