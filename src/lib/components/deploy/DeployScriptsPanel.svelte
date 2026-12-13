<!--
  DeployScriptsPanel - "Other deployment options": a dry run, applying the
  customizations on their own, redeploying the Foundry bridge module (or
  listing its manifest JSON link when no Foundry data folder is configured),
  then the user's deploy scripts (run one by hand, edit, delete) and the form
  that adds or edits one, opened from the button beside the heading. Scripts
  are the user's layer on top of the copy; they run after it, in order.
  Shared deploy styles (.deploy-options, .option-text, .action-row,
  .faint-note) come from routes/deploy/+page.svelte.
-->
<script lang="ts">
  import Panel from '#lib/ui/Panel.svelte';
  import { copyText } from '#lib/clipboard.ts';
  import PanelHead from '#lib/ui/PanelHead.svelte';
  import Badge from '#lib/ui/Badge.svelte';
  import Button from '#lib/ui/Button.svelte';
  import RowCard from '#lib/ui/RowCard.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import TextareaInput from '#lib/ui/TextareaInput.svelte';
  import type { DeployScriptKind } from '#lib/api/index.ts';
  import type { DeployPage } from '#lib/state/deploy-page.svelte.ts';
  import { RELEASE_BRIDGE_MANIFEST_URL } from '#lib/services/bridge-deploy.ts';
  import RunLog from './RunLog.svelte';
  import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';

  let { page }: { page: DeployPage } = $props();

  const SCRIPT_KINDS: { value: DeployScriptKind; label: string }[] = [
    { value: 'powershell', label: 'PowerShell (.ps1)' },
    { value: 'shell', label: 'Shell (.sh)' },
    { value: 'node', label: 'Node (.mjs)' },
  ];

  let copiedManifest = $state<string | null>(null);
  let copyTimer: ReturnType<typeof setTimeout> | undefined;

  $effect(() => () => clearTimeout(copyTimer));

  function copyManifestUrl(url: string) {
    void copyText(url).then(() => {
      copiedManifest = url;
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copiedManifest = null;
      }, 2000);
    });
  }

  // This app's own manifest only reaches Foundry on the same network; any
  // other server installs from the GitHub release. The desktop app already
  // resolves to the release, so it lists just that one.
  const manifests = $derived(
    page.bridgeManifestUrl === RELEASE_BRIDGE_MANIFEST_URL
      ? [{ label: 'Manifest URL', url: RELEASE_BRIDGE_MANIFEST_URL }]
      : [
          {
            label: 'Foundry on this machine or network',
            url: page.bridgeManifestUrl,
          },
          {
            label: 'Any other Foundry server',
            url: RELEASE_BRIDGE_MANIFEST_URL,
          },
        ],
  );

  const bridgeBadge = $derived.by(() => {
    const configured = page.bridgeConfiguredInstalls;
    if (!configured.length) return null;
    if (
      configured.some(
        (s) => s.state === 'no-source' || s.state === 'no-foundry',
      )
    ) {
      return { variant: 'danger' as const, text: 'Check folder' };
    }
    if (configured.some((s) => s.state === 'outdated')) {
      return { variant: 'warning' as const, text: 'Out of date' };
    }
    if (configured.some((s) => s.state === 'missing')) {
      return { variant: 'warning' as const, text: 'Not installed' };
    }
    if (page.allBridgeLinked) {
      return { variant: 'positive' as const, text: 'Linked' };
    }
    return { variant: 'positive' as const, text: 'Up to date' };
  });

  const bridgeProblems = $derived([
    ...new Set(
      page.bridgeConfiguredInstalls
        .filter((s) => s.state === 'no-source' || s.state === 'no-foundry')
        .map((s) => s.message)
        .filter(Boolean),
    ),
  ]);

  const unconfiguredSiteUrls = $derived(
    page.bridgeUnconfiguredInstalls.flatMap((s) => s.urls).filter(Boolean),
  );
</script>

{#snippet manifestList()}
  <ul class="manifest-list">
    {#each manifests as m (m.url)}
      <li>
        <span class="manifest-label">{m.label}:</span>
        <a class="manifest-link" href={m.url} target="_blank" rel="noreferrer"
          ><code>{m.url}</code></a
        >
        <Button size="small" variant="text" onclick={() => copyManifestUrl(m.url)}>
          {copiedManifest === m.url ? 'Copied' : 'Copy'}
        </Button>
      </li>
    {/each}
  </ul>
{/snippet}

<section class="deploy-options" aria-labelledby="deploy-options-title">
  <div class="deploy-options-head">
    <h2 id="deploy-options-title">Other deployment options</h2>
    <!-- Off while the form is open: it would replace the script being edited. -->
    <Button
      variant="outlined"
      disabled={!!page.busy || !!page.draft}
      onclick={() => page.editScript(null)}
    >
      <span class="add-script-icon" aria-hidden="true">+</span>
      Add a deploy script
    </Button>
  </div>

  <RowCard>
    <div class="option-text">
      <h3>Dry run</h3>
      <p>
        Walks through Prepare and Publish and logs what they would change.
        Nothing is pulled, written or published, and no script runs.
      </p>
    </div>
    <Button
      disabled={!!page.busy}
      onclick={() => page.run('full', 'Dry run', true)}
    >
      Dry run
    </Button>
    <RunLog {page} place="dry-run" />
  </RowCard>

  <RowCard>
    <div class="option-text">
      <h3>Apply customizations</h3>
      <p>
        Resets the files customizations change, so anything you switched off
        comes back, then applies what's switched on in
        <a href="/customize">Customize Site</a> and rebuilds the service worker. Doesn't
        pull or publish.
      </p>
    </div>
    <Button
      disabled={!!page.busy}
      onclick={() => page.run('local', 'Apply customizations')}
    >
      Apply
    </Button>
    <RunLog {page} place="local" />
  </RowCard>

  {#if foundryEnabled.on}
  <RowCard error={!!page.bridgeLoadError}>
    <div class="option-text">
      <h3>
        Deploy Foundry bridge module
        {#if bridgeBadge}
          <Badge variant={bridgeBadge.variant}>{bridgeBadge.text}</Badge>
        {/if}
      </h3>
      {#if page.bridgeLoadError}
        <StatusText as="p" variant="error">
          Couldn't check Foundry installs: {page.bridgeLoadError}
        </StatusText>
      {:else if page.bridgeStatuses === null}
        <p>Checking configured Foundry installs…</p>
      {:else if page.hasBridgeDataFolders}
        {#if page.allBridgeLinked}
          <p>
            All configured Foundry data folders ({page.bridgeDataPaths.join(
              ', ',
            )}) already load <code>foundry-homebrew-bridge</code> through a link,
            so nothing needs to be copied.
          </p>
        {:else}
          <p>
            Redeploys <code>foundry-homebrew-bridge</code> to all configured
            Foundry data folders: {page.bridgeDataPaths.join(', ')}.
          </p>
        {/if}
        {#each bridgeProblems as problem (problem)}
          <StatusText as="p" variant="error">{problem}</StatusText>
        {/each}
        {#if page.bridgeUnconfiguredInstalls.length}
          <p>
            For Foundry {unconfiguredSiteUrls.length
              ? `sites without a data folder (${unconfiguredSiteUrls.join(', ')})`
              : 'sites without a data folder'}, install or update from a
            manifest URL:
          </p>
          {@render manifestList()}
        {/if}
        {#if page.bridgeNote}
          <StatusText as="p" variant={page.bridgeNote.ok ? 'ok' : 'error'}>
            {page.bridgeNote.text}
          </StatusText>
        {/if}
      {:else}
        <p>
          No Foundry data folder is configured in
          <a href="/settings#foundry-installs">Settings → Foundry installs</a>.
          Install or update <code>foundry-homebrew-bridge</code> in Foundry VTT
          from a manifest URL:
        </p>
        {@render manifestList()}
      {/if}
    </div>
    {#if page.bridgeLoadError}
      <Button
        data-action="retry-bridge"
        onclick={() => page.loadBridgeStatuses()}>Retry</Button
      >
    {:else if page.bridgeStatuses === null}
      <Button data-action="deploy-bridge" disabled>Deploy</Button>
    {:else if page.hasBridgeDataFolders}
      <Button
        data-action="deploy-bridge"
        disabled={!!page.busy || page.bridgeDeploying || !page.canDeployBridge}
        onclick={page.deployBridge}
      >
        {page.bridgeDeploying ? 'Deploying…' : 'Deploy'}
      </Button>
    {/if}
  </RowCard>
  {/if}

  {#each page.scripts as script (script.id)}
    <RowCard>
      <div class="option-text">
        <h3>
          {script.title}
          <Badge variant="positive">Your custom script</Badge>
          {#if !script.enabled}<Badge variant="warning">Off</Badge>{/if}
        </h3>
        <p>
          {#if script.enabled}
            Runs after the copy on every publish. Run it on its own here.
          {:else}
            Switched off, so updates and publishes skip it. You can still run it
            here.
          {/if}
        </p>
      </div>
      <div class="action-row action-row-tight">
        <Button
          size="small"
          variant="text"
          disabled={!!page.busy}
          onclick={() => page.editScript(script)}
        >
          Edit
        </Button>
        <Button
          variant={page.armed === `script:${script.id}`
            ? 'primary'
            : 'outlined'}
          disabled={!!page.busy}
          onclick={() =>
            page.confirmed(`script:${script.id}`) &&
            page.run(`script:${script.id}`, script.title)}
        >
          {page.armed === `script:${script.id}` ? 'Click again to run' : 'Run'}
        </Button>
      </div>
      <RunLog {page} place={`script:${script.id}`} />
    </RowCard>
  {/each}

  {#if page.draft}
    <Panel class="script-form">
      <PanelHead>
        <h3 class="script-header">
          {page.draft.id
            ? `Edit ${page.draft.title} script`
            : 'Add a deploy script'}
        </h3>
      </PanelHead>
      <div class="script-fields">
        <div class="script-field">
          <label for="script-title">Title</label>
          <TextInput
            id="script-title"
            bind:value={page.draft.title}
            placeholder="Purge Cloudflare"
          />
        </div>
        <div class="script-field">
          <label for="script-kind">Kind</label>
          <SelectInput id="script-kind" bind:value={page.draft.kind}>
            {#each SCRIPT_KINDS as kind (kind.value)}
              <option value={kind.value}>{kind.label}</option>
            {/each}
          </SelectInput>
        </div>
      </div>
      <div class="script-field">
        <label for="script-content">Script</label>
        <TextareaInput
          id="script-content"
          mono
          rows={14}
          bind:value={page.draft.content}
        />
      </div>
      <p class="faint-note script-help">
        Scripts run against the 5e checkout after the site is copied, with
        <code>HBM_SITE_DIR</code>, <code>HBM_DEPLOY_FOLDERS</code> and
        <code>HBM_CHANGED_FILES</code> (the site paths a cache purge should
        cover, one per line). Don't add tokens to a script, set them as
        environment variables or in a <code>.env</code> beside
        <code>hbm-config.json</code>, and the script will be able to reference
        them.
      </p>
      <label class="check-label script-toggle">
        <input type="checkbox" bind:checked={page.draft.enabled} />
        Run after the copy on every publish
      </label>
      {#if page.draftError}
        <p class="form-error">{page.draftError}</p>
      {/if}
      <div class="action-row">
        <Button variant="primary" onclick={page.saveDraft}>Save script</Button>
        <Button variant="text" onclick={() => (page.draft = null)}
          >Cancel</Button
        >
        {#if page.draft.id}
          {@const saved = page.scripts.find((s) => s.id === page.draft?.id)}
          {#if saved}
            <Button
              variant={page.armed === `delete:${saved.id}` ? 'primary' : 'text'}
              onclick={() => page.removeScript(saved)}
            >
              {page.armed === `delete:${saved.id}`
                ? 'Click again to delete'
                : 'Delete script'}
            </Button>
          {/if}
        {/if}
      </div>
    </Panel>
  {/if}
</section>

<style>
  /* ── Deploy - Options Head ──────────────────────────────────────────────── */
  .deploy-options-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-2);
    margin-block-end: var(--space-1);

    h2 {
      margin: 0;
    }
  }

  /* ── Deploy - Bridge Manifests ──────────────────────────────────────────── */
  .manifest-list {
    display: grid;
    gap: var(--space-1);
    margin-block: var(--space-1) 0;
    padding: 0;
    list-style: none;
    color: var(--text-muted);
    font-size: var(--text-sm);

    li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-1) var(--space-2);
    }

    code {
      font-size: var(--text-xs);
    }
  }

  .manifest-link {
    overflow-wrap: anywhere;
  }

  .form-error {
    margin-block: 0 var(--space-2);
    color: var(--danger);
    font-size: var(--text-sm);
  }

  .check-label {
    display: flex;
    align-items: center;
    gap: var(--hm-space-1-5);
    color: var(--text-muted);
    font-size: var(--text-sm);
    margin-inline-start: -0.1875rem;
  }

  /* ── Deploy - Script Form ───────────────────────────────────────────────── */
  .deploy-options :global(.script-form) {
    margin-block-end: 0;

    .script-header {
      margin: 0;
    }
  }

  .script-fields {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
    gap: var(--space-3);
  }

  .script-field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    margin-block-end: var(--space-3);

    > label {
      color: var(--text-muted);
      font-size: var(--text-sm);
    }
  }

  .add-script-icon {
    font-size: var(--text-base);
    line-height: 1;
  }

  .script-help {
    margin-block: 0 var(--space-3);
    line-height: var(--line-height-normal);

    code {
      font-size: var(--text-xs);
    }
  }

  .script-toggle {
    margin-block-end: var(--space-3);
  }

  /* ── Responsive ─────────────────────────────────────────────────────────── */
  @media (max-width: 720px) {
    .script-fields {
      grid-template-columns: 1fr;
    }
  }
</style>
