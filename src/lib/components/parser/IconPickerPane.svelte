<!--
  IconPickerPane — the Parser's Foundry images tab (dev runs only). Lists the
  image slots of the object under the cursor (its `foundryImg`, then the `img`
  of each activity it already has) and a browser of Foundry's core icons,
  served by the dev server (scripts/lib/foundry-icons.ts). Picking an icon
  writes its path into the chosen slot as one undoable edit.
-->
<script lang="ts">
  import { iconSlots } from '#lib/engine/foundry/icon-edit.ts';
  import {
    entityLabel,
    keyOf,
    type ParserController,
  } from '#lib/state/parser-controller.svelte.ts';
  import type { FoundryIconIndex } from '#lib/state/foundry-icons.svelte.ts';
  import Button from '#lib/ui/Button.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import { folderView, parentFolder, searchIcons } from './icon-browse.ts';

  let { ctl, index }: { ctl: ParserController; index: FoundryIconIndex } =
    $props();

  const ROOT = 'icons';
  const src = (path: string): string => `/__foundry-icons/${path}`;

  const node = $derived(ctl.activeNode);
  const slots = $derived(node ? iconSlots(node.entity) : []);
  // The chosen slot belongs to one object; moving the cursor resets it to Image.
  let picked = $state({ key: '', i: 0 });
  const chosen = $derived(
    node && picked.key === keyOf(node) && picked.i < slots.length
      ? picked.i
      : 0,
  );

  let folder = $state(ROOT);
  let query = $state('');
  const icons = $derived(index.configured && index.root ? index.icons : []);
  const view = $derived(
    query.trim()
      ? { folders: [], files: searchIcons(icons, query) }
      : folderView(icons, folder),
  );
  const parent = $derived(parentFolder(folder));
  const crumbs = $derived(
    folder.split('/').map((name, i, all) => ({
      name,
      path: all.slice(0, i + 1).join('/'),
    })),
  );

  let error = $state('');
  async function pick(path: string): Promise<void> {
    const slot = slots[chosen];
    if (!slot) return;
    error = (await ctl.setFoundryIcon(slot.target, path))
      ? ''
      : 'Couldn’t find that object in the editor. Try again after the outline updates.';
  }
</script>

{#if !node}
  <EmptyState>Put the cursor in an object to set its Foundry images.</EmptyState
  >
{:else}
  <section class="icon-slots" aria-labelledby="icon-slots-label">
    <h3 class="icon-slots-label" id="icon-slots-label">
      {entityLabel(node)}
    </h3>
    {#each slots as slot, i (i)}
      <button
        class="icon-slot"
        class:on={i === chosen}
        data-action="icon-slot"
        aria-pressed={i === chosen}
        title="Pick an icon below to set this image"
        onclick={() => (picked = { key: keyOf(node), i })}
      >
        <span class="icon-slot-thumb">
          {#if slot.value.startsWith(`${ROOT}/`)}
            <img src={src(slot.value)} alt="" />
          {:else}
            <i class="fa-sharp-duotone fa-regular fa-image" aria-hidden="true"
            ></i>
          {/if}
        </span>
        <span class="icon-slot-label">{slot.label}</span>
        <span class="icon-slot-value">{slot.value || 'none'}</span>
      </button>
    {/each}
    {#if error}<p class="icon-error">{error}</p>{/if}
  </section>

  {#if !index.configured}
    <!-- The tab is hidden in this case; kept for completeness. -->
    <EmptyState>No Foundry install is configured in Settings.</EmptyState>
  {:else if index.root === null}
    <EmptyState variant="error">
      Foundry's icons folder wasn't found. Looked in:
      {#each index.tried as dir (dir)}<code class="icon-tried">{dir}</code
        >{/each}
      Set HBM_FOUNDRY_APP to the Foundry app folder (the one holding
      <code>resources</code>) and restart the dev server.
    </EmptyState>
  {:else}
    <section class="icon-browser" aria-label="Foundry core icons">
      <TextInput
        class="icon-filter"
        placeholder="Search all icons…"
        bind:value={query}
        aria-label="Search Foundry's icons"
      />
      {#if !query.trim()}
        <div class="icon-path">
          <Button
            size="small"
            data-action="icon-up"
            title="Up one folder"
            disabled={parent === null}
            onclick={() => parent !== null && (folder = parent)}
          >
            <i class="fa-sharp-duotone fa-regular fa-turn-up" aria-hidden="true"
            ></i>
            Back
          </Button>
          <nav class="icon-crumbs" aria-label="Icon folder">
            {#each crumbs as crumb (crumb.path)}
              <button
                class="icon-crumb"
                data-action="icon-crumb"
                onclick={() => (folder = crumb.path)}>{crumb.name}</button
              >
            {/each}
          </nav>
        </div>
        {#if view.folders.length}
          <ul class="icon-folders">
            {#each view.folders as name (name)}
              <li>
                <button
                  class="icon-folder"
                  data-action="icon-folder"
                  onclick={() => (folder = `${folder}/${name}`)}
                >
                  <i
                    class="fa-sharp-duotone fa-regular fa-folder"
                    aria-hidden="true"
                  ></i>
                  {name}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      {/if}
      <div class="icon-grid">
        {#each view.files as path (path)}
          <button
            class="icon-pick"
            data-action="pick-icon"
            title={path}
            aria-label={path}
            onclick={() => pick(path)}
          >
            <img src={src(path)} alt="" loading="lazy" />
          </button>
        {/each}
      </div>
      {#if query.trim() && !view.files.length}
        <EmptyState>No icons match the search.</EmptyState>
      {/if}
    </section>
  {/if}
{/if}

<style>
  /* ── Icon Picker - Slots ────────────────────────────────────────────────── */
  .icon-slots {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
    padding-block: 0.25rem 0.75rem;
    padding-inline: 0.75rem;
  }
  .icon-slots-label {
    margin: 0;
    padding-block: 0.25rem;
    font-size: var(--text-xs);
    font-weight: normal;
    text-transform: uppercase;
    letter-spacing: var(--tracking-wide);
    color: var(--text-faint);
  }
  .icon-slot {
    display: grid;
    grid-template-columns: 2.25rem auto 1fr;
    align-items: center;
    gap: 0.5rem;
    padding: 0.25rem;
    font: inherit;
    font-size: var(--text-sm);
    color: var(--text-main);
    text-align: start;
    background: transparent;
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    cursor: pointer;
  }
  .icon-slot:hover {
    background: var(--bg-hover);
  }
  .icon-slot.on {
    border-color: var(--color-accent);
    background: var(--bg-hover);
  }
  .icon-slot-thumb {
    display: grid;
    place-items: center;
    inline-size: 2.25rem;
    block-size: 2.25rem;
    color: var(--text-faint);
    background: var(--bg-panel);
    border-radius: var(--radius-sm);
    overflow: hidden;
  }
  .icon-slot-thumb img {
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
  }
  .icon-slot-value {
    overflow: hidden;
    font-size: var(--text-xs);
    color: var(--text-muted);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .icon-error {
    margin: 0;
    font-size: var(--text-xs);
    color: var(--danger);
  }
  .icon-tried {
    display: block;
    margin-block: 0.25rem;
  }

  /* ── Icon Picker - Browser ──────────────────────────────────────────────── */
  .icon-browser {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding-inline: 0.75rem;
  }
  .icon-browser :global(.icon-filter) {
    inline-size: 100%;
  }
  .icon-path {
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }
  .icon-crumbs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.125rem;
    font-size: var(--text-xs);
  }
  .icon-crumb + .icon-crumb::before {
    content: '›';
    margin-inline-end: 0.25rem;
    color: var(--text-faint);
  }
  .icon-folders {
    display: flex;
    flex-direction: column;
    gap: 0.1875rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .icon-crumb,
  .icon-folder {
    padding-block: 0.125rem;
    padding-inline: 0.375rem;
    font: inherit;
    font-size: var(--text-xs);
    color: var(--text-muted);
    background: transparent;
    border: none;
    border-radius: var(--radius-sm);
    cursor: pointer;
  }
  .icon-folder {
    display: flex;
    align-items: center;
    gap: 0.375rem;
    inline-size: 100%;
    padding-block: 0.25rem;
    padding-inline: 0.5rem;
    font-size: var(--text-xs);
    text-align: start;
    background: var(--bg-panel);
    border: 1px solid var(--border-strong);
  }
  .icon-crumb:hover,
  .icon-folder:hover {
    color: var(--text-main);
    background: var(--bg-hover);
  }
  .icon-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(3rem, 1fr));
    gap: 0.25rem;
  }
  .icon-pick {
    aspect-ratio: 1;
    padding: 0;
    background: var(--bg-panel);
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    overflow: hidden;
    cursor: pointer;
  }
  .icon-pick:hover {
    border-color: var(--color-accent);
  }
  .icon-pick img {
    inline-size: 100%;
    block-size: 100%;
    object-fit: cover;
  }
</style>
