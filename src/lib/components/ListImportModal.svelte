<!--
  ListImportModal - "Import from Foundry" on the Lists page.

  Pick a world and a source (a sheet, container, encounter, folder or
  compendium), and Read asks the bridge what in it can become entries
  (foundry-homebrew-bridge/scripts/list-read.js). The preview suggests a kind;
  then make a new list, or add to the open one by the usual merge rule. A
  Foundry price is kept only where it differs from the catalog
  (engine/list-import.ts).
-->
<script lang="ts">
  import Button from '#lib/ui/Button.svelte';
  import Modal from '#lib/ui/Modal.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import ListTargetTable from './ListTargetTable.svelte';
  import {
    getListTargets,
    importShop,
    openShop,
    readFromFoundry,
    saveShop,
  } from '#lib/api/index.ts';
  import { foundry } from '#lib/state/foundry.svelte.ts';
  import { BRIDGE_FEATURES, type ListTarget } from '#lib/engine/foundry/types.ts';
  import { dropCatalogCosts, entriesFromFoundry } from '#lib/engine/list-import.ts';
  import { oneClientPerWorld } from '#lib/engine/foundry/list-send.ts';
  import {
    addShopEntries,
    cleanShopEntry,
    fileTypeFor,
    LIST_KINDS,
    type ListEntry,
    type ListKind,
    type ShopFile,
  } from '#lib/engine/shop-list.ts';
  import { formatNumber, plural } from '#lib/util.ts';

  interface Props {
    /** The list open on the page, if any; `dirty` stops a merge over unsaved edits. */
    open: { file: string; name: string; kind: ListKind; dirty: boolean } | null;
    onimported: (file: string) => void;
    onclose: () => void;
  }

  let { open, onimported, onclose }: Props = $props();

  const KIND_NAMES: Record<ListKind, string> = {
    items: 'Items',
    spells: 'Spells',
    creatures: 'Creatures',
    table: 'Table',
  };
  /** How many names the preview shows before "and N more". */
  const PREVIEW = 40;

  const worlds = $derived(
    oneClientPerWorld(foundry.status.clients.filter((c) => (c.features ?? []).includes(BRIDGE_FEATURES.listRead))),
  );
  let clientId = $state('');
  let sources = $state<ListTarget[] | null>(null);
  let sourceUuid = $state('');
  let entries = $state<ListEntry[] | null>(null);
  let kind = $state<ListKind>('items');
  let name = $state('');
  let working = $state<'' | 'sources' | 'read' | 'save'>('');
  let error = $state('');

  $effect(() => {
    if (!worlds.some((w) => w.clientId === clientId)) clientId = worlds.length === 1 ? worlds[0].clientId : '';
  });

  $effect(() => {
    const id = clientId;
    sources = null;
    sourceUuid = '';
    if (id) void loadSources(id);
  });


  async function loadSources(id: string) {
    working = 'sources';
    error = '';
    try {
      const found = await getListTargets(id);
      if (id === clientId) sources = found;
    } catch (e) {
      error = (e as Error).message;
    } finally {
      working = '';
    }
  }

  async function read() {
    working = 'read';
    error = '';
    entries = null;
    try {
      const result = await readFromFoundry(clientId, sourceUuid);
      const found = entriesFromFoundry(result.documents);
      entries = found.entries;
      kind = found.kind;
      name = result.name;
    } catch (e) {
      error = (e as Error).message;
    } finally {
      working = '';
    }
  }

  /** What a list of `k` keeps of the read entries; the rest is left out. */
  const fits = (k: ListKind, list: ListEntry[]) => list.filter((e) => cleanShopEntry(e, k) !== null);
  const kept = $derived(entries ? fits(kind, entries) : []);
  const mergeKept = $derived(entries && open ? fits(open.kind, entries) : []);
  const label = (e: ListEntry) => ('text' in e ? e.text : (e.name ?? e.h));

  /** Reopen against the catalog and drop the prices that only repeat it. */
  async function settleCosts(file: string) {
    const opened = await openShop(file);
    const items = dropCatalogCosts(opened.shop.items, opened.rows);
    if (items.some((e, i) => e !== opened.shop.items[i])) await saveShop(file, { ...opened.shop, items });
  }

  async function makeNew() {
    working = 'save';
    error = '';
    try {
      const list: ShopFile = { fileType: fileTypeFor(kind), kind, name: name.trim(), items: kept };
      const made = await importShop(list, name.trim() || 'Imported list');
      await settleCosts(made.file);
      onimported(made.file);
    } catch (e) {
      error = (e as Error).message;
    } finally {
      working = '';
    }
  }

  async function merge() {
    if (!open) return;
    working = 'save';
    error = '';
    try {
      const opened = await openShop(open.file);
      await saveShop(open.file, addShopEntries(opened.shop, mergeKept));
      await settleCosts(open.file);
      onimported(open.file);
    } catch (e) {
      error = (e as Error).message;
    } finally {
      working = '';
    }
  }

  const mergeBlock = $derived.by((): string => {
    if (!open) return 'Open a list to add to it.';
    if (open.dirty) return 'Save or cancel the open list’s changes first.';
    if (!mergeKept.length) return `“${open.name}” can’t take any of these.`;
    return '';
  });
</script>

{#snippet footer()}
  <Button onclick={onclose}>Cancel</Button>
  {#if entries}
    <Button
      data-action="import-merge"
      disabled={!!mergeBlock || !!working}
      title={mergeBlock || undefined}
      onclick={() => void merge()}>Add to {open?.name ?? 'the open list'}</Button
    >
    <Button
      variant="primary"
      data-action="import-new"
      disabled={!kept.length || !name.trim() || !!working}
      onclick={() => void makeNew()}>{working === 'save' ? 'Saving…' : 'Make a new list'}</Button
    >
  {:else}
    <Button
      variant="primary"
      data-action="read-foundry"
      disabled={!sourceUuid || !!working}
      onclick={() => void read()}>{working === 'read' ? 'Reading…' : 'Read'}</Button
    >
  {/if}
{/snippet}

<Modal title="Import from Foundry" {onclose} {footer}>
  <div class="list-import">
    {#if !foundry.status.clients.length}
      <p class="list-import-muted">
        No Foundry world is connected. Open a world with the Homebrew Manager Bridge module enabled; this updates on its own.
      </p>
    {:else if !worlds.length}
      <p class="list-import-bad">
        The bridge module in the connected world is too old to read lists. Deploy it from Settings, then reload the world.
      </p>
    {:else}
      {#if worlds.length > 1}
        <label class="list-import-field">
          World
          <SelectInput bind:value={clientId} data-field="world">
            <option value="">Choose a world.</option>
            {#each worlds as w (w.clientId)}
              <option value={w.clientId}>{w.world}</option>
            {/each}
          </SelectInput>
        </label>
      {/if}
      <div class="list-import-field list-import-source">
        <span>Read from</span>
        <ListTargetTable
          targets={sources}
          bind:value={sourceUuid}
          loading={working === 'sources'}
          label="Where to read from"
          onpick={() => (entries = null)}
        />
      </div>
    {/if}

    {#if entries}
      {#if !entries.length}
        <p class="list-import-muted">Nothing there can go in a list.</p>
      {:else}
        <div class="list-import-new">
          <TextInput bind:value={name} aria-label="New list name" />
          <SelectInput bind:value={kind} data-field="kind" aria-label="Kind of list">
            {#each LIST_KINDS as k (k)}<option value={k}>{KIND_NAMES[k]}</option>{/each}
          </SelectInput>
        </div>
        <p class="list-import-muted">
          {formatNumber(kept.length)} {plural(kept.length, 'entry', 'entries')}
          {#if kept.length < entries.length}&middot; {entries.length - kept.length} left out: a {KIND_NAMES[kind].toLowerCase()}
            list can’t take them{/if}
        </p>
        <ul class="list-import-preview" data-field="preview">
          {#each kept.slice(0, PREVIEW) as e, i (i)}
            <li>{label(e)}{#if 'c' in e && e.c > 1}&nbsp;×{e.c}{/if}</li>
          {/each}
          {#if kept.length > PREVIEW}<li class="list-import-muted">and {kept.length - PREVIEW} more</li>{/if}
        </ul>
        <p class="list-import-muted">
          Entries the catalog can’t find still come in, marked, as with any list.
        </p>
      {/if}
    {/if}
    {#if error}<p class="list-import-bad">{error}</p>{/if}
  </div>
</Modal>

<style>
  /* ── List import - Layout ───────────────────────────────────────────────── */
  /* Fills the dialog; scrolls only if the preview and the picker can't both fit. */
  .list-import {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: 0.75rem;
    min-block-size: 0;
    overflow-y: auto;

    p {
      margin: 0;
    }
  }

  .list-import-field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  /* The source picker takes the height the rest doesn't need. */
  .list-import-source {
    flex: 1;
  }

  .list-import-new {
    display: flex;
    gap: 0.5rem;

    /* The kind is as wide as its longest name; the list name takes the rest. */
    & > :global(select.text-input) {
      inline-size: auto;
    }
  }

  /* ── List import - Preview ──────────────────────────────────────────────── */
  .list-import-preview {
    max-block-size: 16rem;
    margin: 0;
    padding-inline-start: 1.25rem;
    overflow-y: auto;
  }

  /* ── List import - Status text ──────────────────────────────────────────── */
  .list-import-muted {
    font-size: var(--text-xs);
    color: var(--text-muted);
  }

  .list-import-bad {
    color: var(--danger);
  }
</style>
