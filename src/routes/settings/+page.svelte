<!--
  Settings — edit, validate, and persist the data-source configuration. Each
  source takes a local path OR an https:// URL; saving hot-swaps the running
  DataSource. In the desktop app each path field gets a native folder picker;
  in a plain browser tab paths are typed/pasted.

  The repos and deploy lists match setup's steps, so anything chosen there can
  be changed here. Changing a repo folder moves the sources it feeds. The page
  opens on every configured location (ConfiguredLocations), each a jump to its
  field.

  Foundry installs each pair one or more URLs with a data folder. A save
  deploys the bundled bridge module to every saved data folder where it's
  missing or stale; each install's Deploy bridge button redeploys on demand.
-->
<script lang="ts">
  import type { PageProps } from './$types';
  import { onMount } from 'svelte';
  import { copyText } from '#lib/clipboard.ts';
  import { goto, invalidateAll } from '$app/navigation';
  import { forget } from '#lib/state/page-cache.svelte.ts';
  import { runtime } from '#lib/state/runtime.svelte.ts';
  import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
  import { unreleased } from '#lib/state/unreleased.svelte.ts';
  import { resetSourceDisplay } from '#lib/state/source-display.svelte.ts';
  import Badge from '#lib/ui/Badge.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import Button from '#lib/ui/Button.svelte';
  import Panel from '#lib/ui/Panel.svelte';
  import View from '#lib/ui/View.svelte';
  import ViewHeader from '#lib/ui/ViewHeader.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import FolderList from '#lib/components/FolderList.svelte';
  import ConfiguredLocations from '#lib/components/settings/ConfiguredLocations.svelte';
  import FoundryInstalls from '#lib/components/settings/FoundryInstalls.svelte';
  import { configuredLocations } from '#lib/components/settings/configured-locations.ts';
  import { SOURCE_REPOS, derivedSources } from '#lib/data/index.ts';
  import type { SourceRepoId } from '#lib/data/index.ts';
  import {
    deployBridgeModule,
    getBridgeDeployStatuses,
    openExternalTarget,
    pickFolderDialog,
    saveSettings,
    syncBridgeModule,
    type InstallBridgeStatus,
  } from '#lib/api/index.ts';
  import { resolveBridgeManifestUrl } from '#lib/services/bridge-deploy.ts';

  let { data }: PageProps = $props();

  const SOURCES = [
    {
      key: 'data',
      label: 'Source data',
      hint: 'items.json, spells/, class/, races.json…',
    },
    { key: 'schema', label: 'Brew schema', hint: 'schema/brew folder' },
    {
      key: 'homebrew',
      label: 'Your homebrew files',
      hint: 'folder of homebrew .json',
    },
    {
      key: 'partnered',
      label: 'Partnered brew repo',
      hint: 'optional: a checkout of the public homebrew repo — adds its partnered sources to the blocklist index',
    },
  ] as const;

  // `partnered` is optional, so this may be handed nothing at all.
  const refValue = (r?: { path?: string; url?: string }) =>
    r?.url ?? r?.path ?? '';
  const status = $derived(data.status);
  let saving = $state(false);
  let result = $state<{ saved: true } | { error: string } | null>(null);
  let desktop = $state(false);
  let canRunSetup = $state(false);
  let copiedKey = $state<string | null>(null);
  let bridgeManifestUrl = $state('/api/bridge/module.json');

  function copyPath(key: string, text: string) {
    void copyText(text).then(() => {
      copiedKey = key;
      setTimeout(() => {
        if (copiedKey === key) copiedKey = null;
      }, 2000);
    });
  }

  // Path fields are state so the folder picker can fill them in. A one-time
  // snapshot on purpose: the form holds unsaved edits until Save.
  const initialPaths = () => ({
    data: refValue(data.config.data),
    schema: refValue(data.config.schema),
    homebrew: refValue(data.config.homebrew),
    partnered: refValue(data.config.partnered),
  });
  let paths = $state(initialPaths());
  type PathKey = keyof typeof paths;
  // Snapshots, like the paths above.
  const initialRepos = () => structuredClone(data.repos);
  const initialSite = () => [...data.app.siteDeployFolders];
  const initialHomebrew = () => [...data.app.homebrewDeployFolders];
  let repos = $state(initialRepos());
  let siteFolders = $state(initialSite());
  let homebrewFolders = $state(initialHomebrew());
  // One blank row to start from when none are saved.
  const initialInstalls = () =>
    data.app.foundryInstalls.length
      ? structuredClone(data.app.foundryInstalls)
      : [{ urls: [], dataPath: '' }];
  let foundryInstalls = $state(initialInstalls());
  // Unsaved like the rest of the form; off hides the installs until Save.
  const initialFoundryOn = () => data.app.foundryEnabled;
  let foundryOn = $state(initialFoundryOn());
  const locations = $derived(
    configuredLocations({
      paths,
      repos,
      siteFolders,
      homebrewFolders,
      foundryInstalls: foundryOn ? foundryInstalls : [],
    }),
  );

  const LIST_FIELDS = [
    'siteDeployFolders',
    'homebrewDeployFolders',
    'foundryInstallUrl',
    'foundryInstallDataPath',
  ];

  /** A repo folder moved: point the sources it feeds into the new one. */
  function repoMoved(id: SourceRepoId) {
    const derived = derivedSources({ [id]: repos[id] });
    for (const [key, ref] of Object.entries(derived))
      paths[key as PathKey] = ref.path ?? '';
  }

  async function browseRepo(id: SourceRepoId) {
    const picked = await pickFolderDialog(repos[id].path || undefined);
    if (picked) {
      repos[id].path = picked;
      repoMoved(id);
    }
  }

  let bridgeStatuses = $state<InstallBridgeStatus[] | null>(null);
  let bridgeBusy = $state<string | null>(null);
  // Deploy outcomes by data folder, shown on that install's row.
  let bridgeNotes = $state<Record<string, { ok: boolean; text: string }>>({});
  let bridgeLoadError = $state<string | null>(null);

  const deployedText = (copied: number, target: string) =>
    `Deployed the bridge module (${copied} files) to ${target}. Reload the Foundry world to pick it up.`;

  async function loadBridgeDeploy() {
    try {
      bridgeStatuses = await getBridgeDeployStatuses();
      bridgeLoadError = null;
    } catch (e) {
      bridgeLoadError = (e as Error).message;
    }
  }

  async function deployBridge(dataPath: string) {
    bridgeBusy = dataPath;
    delete bridgeNotes[dataPath];
    try {
      const r = await deployBridgeModule(dataPath);
      bridgeNotes[dataPath] = {
        ok: true,
        text: deployedText(r.copied, r.target),
      };
    } catch (e) {
      bridgeNotes[dataPath] = { ok: false, text: (e as Error).message };
    } finally {
      bridgeBusy = null;
      await loadBridgeDeploy();
    }
  }

  onMount(() => {
    desktop = runtime.tauri;
    if (typeof window !== 'undefined' && window.location?.origin) {
      bridgeManifestUrl = resolveBridgeManifestUrl(window.location.origin);
    }
    const cancel = runtime.whenKnown((caps) => (canRunSetup = caps.repos));
    void loadBridgeDeploy();
    return cancel;
  });

  async function browse(key: PathKey) {
    const current = paths[key].trim();
    // A URL isn't a folder to start from.
    const startDir = current && !/^https?:\/\//i.test(current) ? current : '';
    const picked = await pickFolderDialog(startDir || undefined);
    if (picked) paths[key] = picked;
  }

  async function save(ev: SubmitEvent & { currentTarget: HTMLFormElement }) {
    ev.preventDefault();
    const form = new FormData(ev.currentTarget);
    const fields: Record<string, string | string[]> = {};
    for (const [name, value] of form) fields[name] = String(value);
    for (const name of LIST_FIELDS)
      fields[name] = form.getAll(name).map(String);
    saving = true;
    result = null;
    try {
      await saveSettings(fields);
      // New paths make every remembered view wrong, not just stale.
      forget();
      resetSourceDisplay();
      // Re-read the view so the statuses and stored values show what was saved.
      await invalidateAll();
      foundryInstalls = initialInstalls();
      foundryOn = initialFoundryOn();
      foundryEnabled.set(foundryOn);
      result = { saved: true };
      if (!foundryOn) return;
      // Install or refresh the module in each saved data folder. A failure
      // doesn't undo the save, so it's reported on that install's row.
      bridgeNotes = {};
      bridgeLoadError = null;
      try {
        for (const r of await syncBridgeModule())
          bridgeNotes[r.dataPath] = r.ok
            ? { ok: true, text: deployedText(r.result.copied, r.result.target) }
            : { ok: false, text: r.error };
      } catch (e) {
        bridgeLoadError = (e as Error).message;
      }
      await loadBridgeDeploy();
    } catch (e) {
      result = { error: (e as Error).message };
    } finally {
      saving = false;
    }
  }

  function statusBadge(s: { kind: string; exists: boolean | null }) {
    if (s.kind === 'url') return { variant: 'default' as const, text: 'URL' };
    if (s.kind === 'unset')
      return { variant: 'default' as const, text: 'not set' };
    return s.exists
      ? { variant: 'positive' as const, text: 'folder found' }
      : { variant: 'danger' as const, text: 'not found' };
  }
</script>

{#snippet browseButton(key: PathKey)}
  {#if desktop}
    <Button size="small" onclick={() => browse(key)}>Browse…</Button>
  {/if}
{/snippet}

<View>
  <div class="settings-header">
    <ViewHeader>
      <h1>Settings</h1>
      <p>
        Where this install reads its source data. Bring your own data! Nothing
        is included by default. Running v{__APP_VERSION__}.
      </p>
    </ViewHeader>
    <div class="settings-actions">
      {#if result && 'saved' in result}<StatusText variant="ok"
          >Saved – sources updated.</StatusText
        >{/if}
      {#if result && 'error' in result}<StatusText variant="error"
          >{result.error}</StatusText
        >{/if}
      {#if canRunSetup}
        <Button variant="secondary" onclick={() => goto('/setup')}
          >Run setup again</Button
        >
      {/if}
      <Button
        variant="primary"
        type="submit"
        form="settings-form"
        disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button
      >
    </div>
  </div>

  <ConfiguredLocations {locations} />

  <form id="settings-form" method="POST" onsubmit={save}>
    <Panel>
      <div class="settings-card-head"><h2>Links</h2></div>

      <div class="src-row">
        <label for="toolsUrl">Your Hosted Site URL</label>
        <div class="field">
          <TextInput
            id="toolsUrl"
            name="toolsUrl"
            value={data.app.toolsUrl}
            placeholder="https://your-tools-site.example"
            spellcheck="false"
            autocomplete="off"
          />
        </div>
        <p class="hint">
          Where is this site hosted? Items link to <code
            >&lt;url&gt;/items.html#…</code
          >.
        </p>
      </div>

      <div class="src-row">
        <label class="local-only-toggle">
          <input
            type="checkbox"
            name="siteLocalOnly"
            checked={data.app.siteLocalOnly}
          />
          I'm hosting this locally only
        </label>
        <p class="hint">
          Tick this if the site is only reachable on your own network. The Add
          content prompt then links the guides on GitHub, which a chat model
          can open, instead of on your site.
        </p>
      </div>
    </Panel>

    <!-- Build New Source and Export to Foundry are unreleased. Where they
         don't show, their settings are hidden and the saved values go back
         unchanged, because Save writes every field the form holds. -->
    {#if unreleased.on}
    <Panel>
      <div class="settings-card-head"><h2>Converting books</h2></div>

      <div class="src-row">
        <label for="convertedBy">Converted by</label>
        <div class="field">
          <TextInput
            id="convertedBy"
            name="convertedBy"
            value={data.app.convertedBy.join(', ')}
            placeholder="Your name"
            autocomplete="off"
          />
        </div>
        <p class="hint">
          Names a book made with Build New Source credits as its converters,
          separated by commas. Leave it empty to credit only the book's
          authors.
        </p>
      </div>
    </Panel>
    {:else}
      <input
        type="hidden"
        name="convertedBy"
        value={data.app.convertedBy.join(', ')}
      />
    {/if}

    <Panel>
      <div class="settings-card-head" id="foundry-installs">
        <h2>Foundry installs</h2>
      </div>
      <div class="src-row">
        <label class="local-only-toggle">
          <input
            type="checkbox"
            name="foundryEnabled"
            data-action="toggle-foundry"
            bind:checked={foundryOn}
          />
          I use Foundry VTT
        </label>
        <p class="hint">
          Untick to hide every Foundry view in this app and the Send to Foundry
          buttons on the site, and to turn away worlds that try to connect. The
          installs below are kept for when you turn it back on.
        </p>
      </div>
      {#if foundryOn}
      <div class="section-hint">
        <p class="hint">
          Add each Foundry VTT server you use, including your main server and dev server links. For example: <code>https://myfoundryserver.com</code>, <code>http://192.168.1.123:30000</code>, and <code>http://localhost:30000</code> for your hosted server, local network, and dev server. These are the allowlist for the Foundry Bridge to sync homebrew blocklists and replacements in your world, if configured.
        </p>
        <p class="hint">
          The Data folder is used for deploying/updating the optional <code
            >foundry-homebrew-bridge</code
          >
          module into <code>Data/modules</code>. You can also install using the Manifest URL: <code>{bridgeManifestUrl}</code>
          <button
            type="button"
            class="copy-manifest"
            onclick={() => copyPath('bridgeManifest', bridgeManifestUrl)}
            >{copiedKey === 'bridgeManifest'
              ? 'Copied'
              : 'Copy manifest URL'}</button
          >
        </p>
      </div>
      <FoundryInstalls
        bind:installs={foundryInstalls}
        statuses={bridgeStatuses}
        notes={bridgeNotes}
        busy={bridgeBusy}
        {desktop}
        manifestUrl={bridgeManifestUrl}
        ondeploy={deployBridge}
      />
      {#if bridgeLoadError}
        <StatusText as="p" variant="error">{bridgeLoadError}</StatusText>
      {/if}
      {#if unreleased.on}
      <div class="src-row">
        <label for="foundryParentFolder">Export to Foundry: parent folder</label>
        <div class="field">
          <TextInput
            id="foundryParentFolder"
            name="foundryParentFolder"
            value={data.app.foundryParentFolder}
            placeholder="Homebrew Manager"
            spellcheck="false"
            autocomplete="off"
          />
        </div>
        <p class="hint">
          Each exported book gets a folder of its own in Foundry's Compendium
          sidebar. Name a folder here to put every book's folder inside it;
          leave it empty to keep them at the top level.
        </p>
      </div>
      <div class="src-row">
        <label class="local-only-toggle">
          <input
            type="checkbox"
            name="foundryFolderColors"
            checked={data.app.foundryFolderColors}
          />
          Colour exported folders
        </label>
        <p class="hint">
          Gives each book's folder a colour of its own, and the spell levels a
          purple gradient. Unticked, the next export takes the spell levels'
          colours off; a book's folder keeps any colour it already has.
        </p>
      </div>
      {:else}
        <input
          type="hidden"
          name="foundryParentFolder"
          value={data.app.foundryParentFolder}
        />
        {#if data.app.foundryFolderColors}
          <input type="hidden" name="foundryFolderColors" value="on" />
        {/if}
      {/if}
      {/if}
    </Panel>

    <Panel>
      <div class="settings-card-head"><h2>Repos</h2></div>
      {#each SOURCE_REPOS as r (r.id)}
        <div class="src-row">
          <label for="repo-{r.id}-url">
            {r.label}{#if !r.required}<span class="optional">
                (optional)</span
              >{/if}
          </label>
          <div class="field">
            <TextInput
              id="repo-{r.id}-url"
              name="repo.{r.id}.url"
              bind:value={repos[r.id].url}
              placeholder={r.hint}
              spellcheck="false"
              autocomplete="off"
            />
            {#if r.downloadable}
              <label class="download-toggle">
                <input
                  type="checkbox"
                  name="repo.{r.id}.download"
                  bind:checked={repos[r.id].download}
                />
                Download
              </label>
            {/if}
          </div>
          {#if r.downloadable && data.repos[r.id].download !== repos[r.id].download}
            <p class="hint">
              {repos[r.id].download
                ? 'The site will load these images from the folder below.'
                : 'The site will load these images from GitHub.'} Save, then run Prepare
              to apply it.
            </p>
          {/if}
          <div class="field field-second">
            <TextInput
              name="repo.{r.id}.path"
              aria-label="{r.label} folder"
              bind:value={repos[r.id].path}
              placeholder="folder"
              spellcheck="false"
              autocomplete="off"
              onchange={() => repoMoved(r.id)}
            />
            {#if desktop}
              <Button size="small" onclick={() => browseRepo(r.id)}
                >Browse…</Button
              >
            {/if}
          </div>
        </div>
      {/each}
    </Panel>

    <Panel>
      <div class="settings-card-head"><h2>Sources</h2></div>
      {#each SOURCES as s (s.key)}
        {@const b = statusBadge(status[s.key])}
        <div class="src-row">
          {#if s.key === 'homebrew' && data.homebrewFixed}
            <!-- Docker: always the Tools checkout's homebrew/, where Prepare builds from. -->
            <h3 class="list-head" id={s.key}>{s.label}</h3>
            <div class="field">
              <code>{paths.homebrew}</code>
              <Badge variant={b.variant}>{b.text}</Badge>
            </div>
            <p class="hint">
              The Tools source repo's <code>homebrew/</code> folder.
              Prepare builds the site from it, so it can't be moved here.
            </p>
          {:else}
            <label for={s.key}>{s.label}</label>
            <div class="field">
              <TextInput
                id={s.key}
                name={s.key}
                bind:value={paths[s.key]}
                placeholder="local path  or  https://… URL"
                spellcheck="false"
                autocomplete="off"
              />
              {@render browseButton(s.key)}
              <Badge variant={b.variant}>{b.text}</Badge>
            </div>
            <p class="hint">
              {s.hint}
              {#if status[s.key].resolved}· <code>{status[s.key].resolved}</code
                >{/if}
            </p>
          {/if}
        </div>
      {/each}
    </Panel>

    <Panel>
      <div class="settings-card-head"><h2>Deployment</h2></div>
      <p class="hint section-hint">
        This app serves a copy of the site for local testing. Site folders get
        the whole site on deploy; homebrew folders (a Foundry homebrew folder, a
        live site's <code>homebrew/</code>) get each brew the Files page
        deploys.
      </p>

      <div class="src-row" id="site-deploy-folders">
        <h3 class="list-head">Deploy site to</h3>
        <FolderList
          bind:values={siteFolders}
          name="siteDeployFolders"
          label="Site deploy folder"
          {desktop}
        />
      </div>

      <div class="src-row" id="homebrew-deploy-folders">
        <h3 class="list-head">Deploy homebrew files to</h3>
        <FolderList
          bind:values={homebrewFolders}
          name="homebrewDeployFolders"
          label="Homebrew deploy folder"
          {desktop}
        />
      </div>

      <div class="src-row">
        <h3 class="list-head">Data folder</h3>
        <div class="field">
          <code>{data.dataFolder}</code>
          {#if desktop}
            <Button
              size="small"
              onclick={() => openExternalTarget(data.dataFolder)}
              >Open folder</Button
            >
          {:else}
            <Button
              size="small"
              onclick={() => copyPath('dataFolder', data.dataFolder)}
              >{copiedKey === 'dataFolder' ? 'Copied' : 'Copy path'}</Button
            >
          {/if}
        </div>
        <p class="hint">
          Beside these settings: <code>fonts/</code> for the site theme,
          <code>scripts/</code> for deploy scripts, <code>content/</code> for
          your home page and Replace Content's list, and a <code>.env</code>
          with deploy-script tokens. Each folder has a README saying what goes in
          it.
        </p>
      </div>
    </Panel>

    <!-- Dev builds only. Not a saved setting: no name, so Save leaves it out,
         and it takes effect as it's clicked (state/unreleased.svelte.ts). -->
    {#if unreleased.dev}
    <Panel>
      <div class="settings-card-head"><h2>Developer</h2></div>
      <div class="src-row">
        <label class="local-only-toggle">
          <input
            type="checkbox"
            data-action="toggle-unreleased"
            checked={unreleased.hidden}
            onchange={(e) => unreleased.hide(e.currentTarget.checked)}
          />
          Hide unreleased features
        </label>
        <p class="hint">
          Shows the app as a release build draws it: no Build New Source,
          Browse Foundry, Export to Foundry, Prepare for Foundry or Foundry tab
          in the Schema Reference. Takes effect at once, without Save, and is
          remembered in this browser only. This card is in dev builds only.
        </p>
      </div>
    </Panel>
    {/if}
  </form>

  <p class="store">
    Saved to <code>{data.storePath}</code> (git-ignored; overrides env +
    defaults).
    {#if desktop}
      <Button size="small" onclick={() => openExternalTarget(data.storePath)}
        >Open in editor</Button
      >
    {:else}
      <Button size="small" onclick={() => copyPath('storePath', data.storePath)}
        >{copiedKey === 'storePath' ? 'Copied' : 'Copy path'}</Button
      >
    {/if}
  </p>
</View>

<style>
  form {
    max-width: 720px;
  }
  /* ── Settings - Header ────────────────────────────────────────────────── */
  /* Stays at the top of the scrolling page so Save is always in reach. The
     background and the view's top padding, pulled inside, hide what scrolls
     under it. */
  .settings-header {
    position: sticky;
    inset-block-start: 0;
    z-index: 2;
    margin-block-start: -1.75rem;
    padding-block-start: 1.75rem;
    background: var(--bg-app);
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--space-4);
  }

  .settings-actions {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--hm-space-2-5);
  }

  /* ── Settings - Cards ─────────────────────────────────────────────────── */
  .settings-card-head {
    margin-block-end: var(--space-4);

    & h2 {
      margin: 0;
    }
  }

  /* The last row's gap would double up with the card padding. */
  .src-row:last-child {
    margin-block-end: 0;
  }

  .section-hint {
    margin-block: calc(-1 * var(--space-2)) var(--hm-space-3-5);
  }

  /* ── Settings - Fields ────────────────────────────────────────────────── */
  .list-head {
    margin-block: 0 0.25rem;
    font-size: var(--text-sm);
    font-weight: var(--font-weight-normal);
    color: var(--text-muted);
  }
  .optional {
    color: var(--text-faint);
  }
  .field-second {
    margin-block-start: var(--hm-space-1-5);
  }
  /* Overrides the block label above, so it sits beside the URL. */
  .download-toggle {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    gap: var(--hm-space-1-5);
    margin-block-end: 0;
    font-size: var(--text-sm);
    color: var(--text-muted);
  }

  .local-only-toggle {
    display: flex;
    align-items: center;
    gap: var(--hm-space-1-5);
    margin-block-end: 0;
    cursor: pointer;
  }
  /* The Files page links here; keep the field and its label clear of the sticky header. */
  .src-row :global(#homebrew) {
    scroll-margin-block-start: 10rem;
  }
  .src-row {
    margin-bottom: 1.125rem;
  }
  label {
    display: block;
    font-size: var(--text-sm);
    color: var(--text-muted);
    margin-bottom: 0.25rem;
  }
  .field {
    display: flex;
    align-items: center;
    gap: 0.625rem;
  }
  .field :global(.text-input) {
    flex: 1;
    min-width: 0;
    font-family: var(--font-mono);
  }
  .hint {
    margin: 0.25rem 0 0;
    font-size: var(--text-xs);
    color: var(--text-faint);
  }
  .hint code {
    font-size: var(--hm-text-2xs);
  }

  /* ── Settings - Inline actions ────────────────────────────────────────── */
  /* A button that reads as a link inside a hint, like the global `a`. */
  .copy-manifest {
    padding: 0;
    border: 0;
    background: none;
    color: var(--gold-bright);
    font: inherit;
    cursor: pointer;

    &:hover {
      color: var(--gold);
    }
  }
  .store {
    margin: 1.25rem 0 0;
    font-size: var(--text-xs);
    color: var(--text-faint);
  }
  .store :global(.button) {
    margin-inline-start: var(--space-1);
  }
</style>
