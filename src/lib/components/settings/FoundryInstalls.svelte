<!--
  FoundryInstalls - the Settings card's install rows. Each install is one or
  more URLs (Dashboard links and bridge allowlist) and a data folder (where the
  bundled bridge module deploys), with that folder's bridge status and a Deploy
  button. When "Data path unavailable" is checked, the folder input is disabled,
  bridge status is skipped, and the row shows the manifest URL with a Copy
  button and whether the bridge has heard from the install's URLs (connected
  now, refused, or last seen; see bridgeLink); saving stores an empty dataPath (which reloads as checked when URLs
  are present). Hidden `foundryInstallUrl` (newline-joined per install) and
  `foundryInstallDataPath` inputs let the form's FormData.getAll() read the
  rows as two parallel lists even when a visible folder input is disabled.
  Blank rows are dropped when saved, and installs sharing a data folder are
  merged into one.
-->
<script lang="ts" module>
  import type { FoundryStatus } from '#lib/api/index.ts';
  import { copyText } from '#lib/clipboard.ts';
  import type { FoundryInstall } from '#lib/data/index.ts';
  import type { SeenWorld } from '#lib/state/bridge-seen.svelte.ts';
  import { toOrigin } from '#lib/engine/foundry/connection-test.ts';

  /**
   * An install loaded with URLs and no data folder shows as "Data path
   * unavailable". A blank row (no URLs, no path) starts unchecked so the user
   * can fill it in normally.
   */
  export function isInitiallyUnavailable(install: FoundryInstall): boolean {
    return (
      install.urls.some((u) => u.trim() !== '') && !install.dataPath.trim()
    );
  }

  /** Value submitted in `foundryInstallDataPath` for a row. */
  export function submittedDataPath(
    install: FoundryInstall,
    unavailable: boolean,
  ): string {
    return unavailable ? '' : install.dataPath;
  }

  /** What the bridge has seen from an install's URLs, most certain first. */
  export type BridgeLink =
    | { state: 'connected'; world: string; moduleVersion: string }
    | { state: 'refused'; world: string }
    | { state: 'seen'; world: string; moduleVersion: string; at: number }
    | { state: 'unseen' };

  /**
   * An install added by manifest has no folder to check, so the bridge
   * itself is the evidence: a world connected now, one the allowlist turned
   * away, or one remembered from an earlier session. Null without a usable URL.
   */
  export function bridgeLink(
    urls: string[],
    status: Pick<FoundryStatus, 'clients' | 'refused'>,
    seen: Readonly<Record<string, SeenWorld>>,
  ): BridgeLink | null {
    const origins = new Set(
      urls.map(toOrigin).filter((o): o is string => o !== null),
    );
    if (!origins.size) return null;

    const client = status.clients.find((c) => origins.has(c.origin));
    if (client)
      return {
        state: 'connected',
        world: client.world,
        moduleVersion: client.moduleVersion,
      };

    const refused = status.refused.find((r) => origins.has(r.origin));
    if (refused) return { state: 'refused', world: refused.world };

    const last = [...origins]
      .map((o) => seen[o])
      .filter(Boolean)
      .sort((a, b) => b.at - a.at)[0];
    return last ? { state: 'seen', ...last } : { state: 'unseen' };
  }
</script>

<script lang="ts">
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import { foundry, testFoundryConnection } from '#lib/state/foundry.svelte.ts';
  import type { ConnectionVerdict } from '#lib/engine/foundry/connection-test.ts';
  import { bridgeSeen } from '#lib/state/bridge-seen.svelte.ts';
  import {
    pickFolderDialog,
    type BridgeDeployStatus,
    type InstallBridgeStatus,
  } from '#lib/api/index.ts';

  let {
    installs = $bindable([]),
    statuses,
    notes,
    busy,
    desktop = false,
    manifestUrl = '/api/bridge/module.json',
    ondeploy,
  }: {
    installs: FoundryInstall[];
    /** The saved installs' bridge status; null until loaded. */
    statuses: InstallBridgeStatus[] | null;
    /** The last deploy's outcome, by data folder. */
    notes: Record<string, { ok: boolean; text: string }>;
    /** The data folder being deployed to, if any. */
    busy: string | null;
    desktop?: boolean;
    /** Bridge module manifest URL shown when an install's data path is unavailable. */
    manifestUrl?: string;
    ondeploy: (dataPath: string) => void;
  } = $props();

  const BRIDGE_BADGE: Record<
    BridgeDeployStatus['state'],
    { variant: 'default' | 'positive' | 'danger' | 'warning'; text: string }
  > = {
    unset: { variant: 'default', text: 'no data folder' },
    'no-source': { variant: 'danger', text: 'module not found' },
    'no-foundry': { variant: 'danger', text: 'no modules folder' },
    missing: { variant: 'warning', text: 'not installed' },
    outdated: { variant: 'warning', text: 'out of date' },
    current: { variant: 'positive', text: 'up to date' },
    linked: { variant: 'positive', text: 'linked' },
  };

  const initialInstalls = () => installs;
  const initialUnavailable = () => installs.map(isInitiallyUnavailable);
  const initialStashed = () => installs.map(() => '');
  let unavailable = $state<boolean[]>(initialUnavailable());
  let stashedPaths = $state<string[]>(initialStashed());
  let copiedIndex = $state<number | null>(null);
  /** Test connection per row: true while running, then its verdict. */
  let tests = $state<Record<number, true | ConnectionVerdict>>({});
  let copyTimer: ReturnType<typeof setTimeout> | undefined;

  const seenFormat = new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  // Re-sync per-row state when the parent replaces `installs` (e.g. after Save
  // reloads config), without resetting checkboxes on our own add/remove edits.
  let trackedInstalls: FoundryInstall[] = initialInstalls();
  let internalMutation = false;

  $effect.pre(() => {
    const current = installs;
    if (current === trackedInstalls) return;
    trackedInstalls = current;
    if (internalMutation) {
      internalMutation = false;
      return;
    }
    unavailable = current.map(isInitiallyUnavailable);
    stashedPaths = current.map(() => '');
    copiedIndex = null;
    tests = {};
  });

  // Statuses are for saved folders, so an edited or empty folder has none.
  const statusFor = (install: FoundryInstall) => {
    const dataPath = install.dataPath.trim();
    return dataPath
      ? (statuses?.find((s) => s.dataPath === dataPath) ?? null)
      : null;
  };

  function add() {
    internalMutation = true;
    installs = [...installs, { urls: [], dataPath: '' }];
    unavailable = [...unavailable, false];
    stashedPaths = [...stashedPaths, ''];
  }

  function remove(index: number) {
    internalMutation = true;
    installs = installs.filter((_, i) => i !== index);
    unavailable = unavailable.filter((_, i) => i !== index);
    stashedPaths = stashedPaths.filter((_, i) => i !== index);
    copiedIndex = null;
    // Results are kept by row number, which the removal just shifted.
    tests = {};
  }

  async function testConnection(index: number) {
    tests[index] = true;
    try {
      tests[index] = await testFoundryConnection(installs[index].urls);
    } catch (e) {
      tests[index] = { tone: 'error', text: (e as Error).message };
    }
  }

  function setUnavailable(index: number, checked: boolean) {
    unavailable[index] = checked;
    if (checked) {
      if (installs[index].dataPath.trim()) {
        stashedPaths[index] = installs[index].dataPath;
      }
      installs[index].dataPath = '';
    } else if (!installs[index].dataPath && stashedPaths[index]) {
      installs[index].dataPath = stashedPaths[index];
      stashedPaths[index] = '';
    }
  }

  function copyManifest(index: number) {
    void copyText(manifestUrl).then(() => {
      copiedIndex = index;
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        if (copiedIndex === index) copiedIndex = null;
      }, 2000);
    });
  }

  function setUrl(installIndex: number, urlIndex: number, value: string) {
    delete tests[installIndex];
    const urls = installs[installIndex].urls;
    installs[installIndex].urls =
      urlIndex === urls.length
        ? [...urls, value]
        : urls.map((u, j) => (j === urlIndex ? value : u));
  }

  function removeUrl(installIndex: number, urlIndex: number) {
    delete tests[installIndex];
    installs[installIndex].urls = installs[installIndex].urls.filter(
      (_, j) => j !== urlIndex,
    );
  }

  async function browse(index: number) {
    if (unavailable[index]) return;
    const picked = await pickFolderDialog(
      installs[index].dataPath.trim() || undefined,
    );
    if (picked) installs[index].dataPath = picked;
  }
</script>

<div class="foundry-installs">
  {#each installs as install, i (i)}
    {@const isUnavailable = unavailable[i] ?? isInitiallyUnavailable(install)}
    {@const dataPath = isUnavailable ? '' : install.dataPath.trim()}
    {@const status = isUnavailable ? null : statusFor(install)}
    {@const note = dataPath ? notes[dataPath] : undefined}
    {@const urlRows = [...install.urls, '']}
    {@const test = tests[i]}
    {@const hasUrl = install.urls.some((u) => u.trim() !== '')}
    <div class="foundry-install">
      <input
        type="hidden"
        name="foundryInstallUrl"
        value={install.urls.join('\n')}
      />
      <input
        type="hidden"
        name="foundryInstallDataPath"
        value={submittedDataPath(install, isUnavailable)}
      />
      <div class="foundry-install-head">
        <h3 class="foundry-install-title">Install {i + 1}</h3>
        <Button
          size="small"
          variant="text"
          aria-label="Remove install {i + 1}"
          title="Remove"
          onclick={() => remove(i)}
        >
          <i class="fa-sharp-duotone fa-regular fa-trash-can" aria-hidden="true"
          ></i>
        </Button>
      </div>

      <span class="foundry-install-label" id="foundry-install-{i}-urls"
        >URLs</span
      >
      <div
        class="foundry-install-urls"
        role="group"
        aria-labelledby="foundry-install-{i}-urls"
      >
        {#each urlRows as url, j (j)}
          <div class="foundry-install-field">
            <TextInput
              id={j === 0 ? `foundry-install-${i}-url` : undefined}
              value={url}
              aria-label="Install {i + 1} URL {j + 1}"
              placeholder={j === 0
                ? 'http://localhost:30000'
                : 'Add another URL for this install'}
              spellcheck="false"
              autocomplete="off"
              oninput={(e) => setUrl(i, j, e.currentTarget.value)}
            />
            {#if j < install.urls.length}
              <Button
                size="small"
                variant="text"
                aria-label="Remove URL {url || j + 1}"
                title="Remove URL"
                onclick={() => removeUrl(i, j)}
              >
                <i
                  class="fa-sharp-duotone fa-regular fa-trash-can"
                  aria-hidden="true"
                ></i>
              </Button>
            {:else if install.urls.length > 0}
              <span class="foundry-install-spacer" aria-hidden="true"></span>
            {/if}
          </div>
        {/each}
      </div>

      <label for="foundry-install-{i}-data">Data folder</label>
      <div class="foundry-install-field">
        <TextInput
          id="foundry-install-{i}-data"
          bind:value={install.dataPath}
          placeholder="Foundry user data folder, or its Data folder"
          spellcheck="false"
          autocomplete="off"
          disabled={isUnavailable}
        />
        {#if desktop}
          <Button
            size="small"
            data-action="browse-data"
            onclick={() => browse(i)}
            disabled={isUnavailable}>Browse…</Button
          >
        {/if}
        <label class="foundry-install-toggle">
          <input
            type="checkbox"
            checked={isUnavailable}
            onchange={(e) => setUnavailable(i, e.currentTarget.checked)}
          />
          Data path unavailable
        </label>
      </div>

      {#if isUnavailable}
        <div class="foundry-install-manifest">
          <span class="foundry-install-hint">
            Install the bridge module in Foundry with the manifest URL:
            <code>{manifestUrl}</code>
          </span>
          <Button
            size="small"
            data-action="copy-manifest"
            onclick={() => copyManifest(i)}
            >{copiedIndex === i ? 'Copied' : 'Copy'}</Button
          >
        </div>
        {@const link = bridgeLink(
          install.urls,
          foundry.status,
          bridgeSeen.byOrigin,
        )}
        {#if link}
          <div class="foundry-install-bridge">
            {#if link.state === 'connected'}
              <Badge variant="positive">Bridge connected</Badge>
              <span class="foundry-install-versions"
                >{link.world}{#if link.moduleVersion}
                  · module v{link.moduleVersion}{/if}</span
              >
            {:else if link.state === 'seen'}
              <Badge variant="positive">Bridge recognized</Badge>
              <span class="foundry-install-versions"
                >Last connected {seenFormat.format(link.at)} from {link.world}{#if link.moduleVersion}
                  · module v{link.moduleVersion}{/if}</span
              >
            {:else if link.state === 'refused'}
              <Badge variant="warning">Bridge refused</Badge>
              <span class="foundry-install-hint"
                >{link.world || 'A world'} tried to connect from this URL. Save to
                allow it.</span
              >
            {:else if !foundry.loaded}
              <span class="foundry-install-hint">Checking the bridge…</span>
            {:else}
              <Badge>Bridge not seen yet</Badge>
              <span class="foundry-install-hint"
                >Shows as connected once a world with the module enabled is
                open.</span
              >
            {/if}
          </div>
        {/if}
      {:else if dataPath && !status}
        <p class="foundry-install-hint">
          {statuses ? 'Save to check the bridge module here.' : 'Checking…'}
        </p>
      {:else if status}
        {@const b = BRIDGE_BADGE[status.state]}
        <div class="foundry-install-bridge">
          <Badge variant={b.variant}>Bridge module: {b.text}</Badge>
          {#if status.installedVersion || status.sourceVersion}
            <span class="foundry-install-versions">
              {#if status.installedVersion}installed v{status.installedVersion}{/if}
              {#if status.installedVersion && status.sourceVersion}
                ·
              {/if}
              {#if status.sourceVersion}repo v{status.sourceVersion}{/if}
            </span>
          {/if}
          {#if dataPath}
            <Button
              size="small"
              data-action="deploy-bridge"
              onclick={() => ondeploy(dataPath)}
              disabled={busy !== null ||
                !status.sourceDir ||
                !status.target ||
                status.state === 'linked'}
              >{busy === dataPath ? 'Deploying…' : 'Deploy bridge'}</Button
            >
          {/if}
        </div>
        {#if note}
          <StatusText as="p" variant={note.ok ? 'ok' : 'error'}
            >{note.text}</StatusText
          >
        {:else if status.message}
          <p class="foundry-install-hint">{status.message}</p>
        {/if}
      {/if}

      <div class="foundry-install-test">
        <Button
          size="small"
          data-action="test-connection"
          disabled={test === true || !hasUrl}
          title={hasUrl
            ? 'Check the bridge now and ask the world connected from these URLs to answer'
            : 'Add a URL first'}
          onclick={() => testConnection(i)}
          >{test === true ? 'Testing…' : 'Test connection'}</Button
        >
        {#if test && test !== true}
          <StatusText
            as="p"
            class="foundry-install-test-result"
            variant={test.tone}
            role="status">{test.text}</StatusText
          >
        {/if}
      </div>
    </div>
  {/each}

  <div>
    <Button size="small" onclick={add}>Add install</Button>
  </div>
</div>

<style>
  /* ── Foundry installs - Layout ────────────────────────────────────────── */
  .foundry-installs {
    display: grid;
    gap: var(--space-4);
  }

  .foundry-install {
    display: grid;
    gap: var(--hm-space-1-5);
    padding-block-end: var(--space-4);
    border-block-end: 1px solid var(--border);

    & label,
    & .foundry-install-label {
      margin-block: var(--hm-space-1-5) 0;
      font-size: var(--text-sm);
      color: var(--text-muted);
    }

    & .foundry-install-toggle {
      display: flex;
      flex-shrink: 0;
      align-items: center;
      gap: var(--hm-space-1-5);
      margin-block: 0;
      white-space: nowrap;
      cursor: pointer;
    }
  }

  /* ── Foundry installs - Rows ──────────────────────────────────────────── */
  .foundry-install-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .foundry-install-title {
    margin: 0;
    font-size: var(--text-sm);
  }

  .foundry-install-urls {
    display: grid;
    gap: var(--space-2);
  }

  .foundry-install-field {
    display: flex;
    align-items: center;
    gap: var(--hm-space-2-5);

    & :global(.text-input) {
      flex: 1;
      min-inline-size: 0;
      font-family: var(--font-mono);
    }
  }

  /* Keeps the trailing empty URL input as wide as the filled ones. */
  .foundry-install-spacer {
    inline-size: 2rem;
  }

  /* ── Foundry installs - Bridge status ─────────────────────────────────── */
  .foundry-install-bridge,
  .foundry-install-manifest {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .foundry-install-manifest code {
    font-size: var(--hm-text-2xs);
    overflow-wrap: anywhere;
  }

  /* ── Foundry installs - Connection test ───────────────────────────────── */
  .foundry-install-test {
    display: flex;
    align-items: start;
    gap: var(--space-2);

    & :global(.foundry-install-test-result) {
      margin: 0;
      padding-block-start: var(--space-1);
      font-size: var(--text-xs);
    }
  }

  .foundry-install-versions,
  .foundry-install-hint {
    margin: 0;
    font-size: var(--text-xs);
    color: var(--text-faint);
  }
</style>
