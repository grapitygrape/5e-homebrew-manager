<!--
  Lists - the list files in `content/lists/`, one per list.

  Each list has a kind: items (a shop), spells, creatures or a table. Entries
  reach a list from the Site Browser's Items, Spells or Bestiary page (the
  button on an entry or the pinned list), which writes the file at once and
  tells this page to reload. Here a list is renamed, its entries edited or
  removed, and only Save writes those. Export gives a file the site's own Load
  list opens, on the page for the list's kind. Send to Foundry puts a list on
  a sheet, merchant, container, encounter, folder, compendium, roll table, spell list or a
  feature's transform or summon (ListSendModal). The table itself is
  ListEntriesTable; list-rows.ts holds what each kind edits.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import View from '#lib/ui/View.svelte';
  import ViewHeader from '#lib/ui/ViewHeader.svelte';
  import ReskinOffBanner from '#lib/components/ReskinOffBanner.svelte';
  import Banner from '#lib/ui/Banner.svelte';
  import Button from '#lib/ui/Button.svelte';
  import TextInput from '#lib/ui/TextInput.svelte';
  import SelectInput from '#lib/ui/SelectInput.svelte';
  import EmptyState from '#lib/ui/EmptyState.svelte';
  import ListItem from '#lib/ui/ListItem.svelte';
  import Menu, { type MenuItem } from '#lib/ui/Menu.svelte';
  import StatusText from '#lib/ui/StatusText.svelte';
  import { downloadBlob, formatNumber, plural } from '#lib/util.ts';
  import { runtime } from '#lib/state/runtime.svelte.ts';
  import { formatValue } from '#lib/engine/index.ts';
  import ListEntriesTable from './ListEntriesTable.svelte';
  import ListSendModal from '#lib/components/ListSendModal.svelte';
  import ListImportModal from '#lib/components/ListImportModal.svelte';
  import ListSyncModal from '#lib/components/ListSyncModal.svelte';
  import ListRollModal from '#lib/components/ListRollModal.svelte';
  import { assignRanges, defaultFormula, formulaBounds, tableProblems } from '#lib/engine/table-range.ts';
  import { buildTableBrew } from '#lib/engine/table-brew.ts';
  import { foundry } from '#lib/state/foundry.svelte.ts';
  import { foundryEnabled } from '#lib/state/foundry-enabled.svelte.ts';
  import { LIST_SEND_FEATURES, withShownPrices } from '#lib/engine/foundry/list-send.ts';
  import {
    costOf,
    countOf,
    isBad,
    shareOf,
    newTextRow,
    toEditRows,
    toEntry,
    type EditRow,
  } from './list-rows.ts';
  import {
    createShop,
    deleteShop,
    getShops,
    importShop,
    listPagePath,
    onSiteShopsChanged,
    openExternalTarget,
    openShop,
    openSiteBrowser,
    saveShop,
    type ShopFile,
    type ShopSummary,
  } from '#lib/api/index.ts';
  import { emptyShop, LIST_KINDS, siteListExport, type ListKind } from '#lib/engine/shop-list.ts';

  const KIND_LABELS: Record<ListKind, string> = {
    items: 'Items',
    spells: 'Spells',
    creatures: 'Creatures',
    table: 'Table',
  };

  /** Where Export's file opens on the site. */
  const EXPORT_PAGES: Partial<Record<ListKind, string>> = {
    items: 'Items',
    spells: 'Spells',
    creatures: 'Bestiary',
  };

  const EMPTY_HINTS: Record<ListKind, string> = {
    items: "Add from the Site Browser's Items or Spells page.",
    spells: "Add from the Site Browser's Spells page.",
    creatures: "Add from the Site Browser's Bestiary page.",
    table: 'Add from any of the Site Browser’s Items, Spells or Bestiary pages, or add a text row.',
  };

  /** Object keys sorted, so a file Rust wrote compares equal to the same shop edited here. */
  const canon = (value: unknown): string =>
    JSON.stringify(value, (_key, v) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
        : v,
    );

  let shops = $state<ShopSummary[]>([]);
  let folder = $state('');
  let listError = $state('');
  let listed = $state(false);

  let openFile = $state('');
  let shop = $state<ShopFile | null>(null);
  let name = $state('');
  /** A table's dice; blank uses the default, one die as big as the highest roll. */
  let formula = $state('');
  /** Locked: the list can be edited, here or on the site, but not emptied or deleted. */
  let locked = $state(false);
  let rows = $state<EditRow[]>([]);
  let savedJson = $state('');
  let opening = $state(false);
  let openError = $state('');

  /** A list made with Create list that isn't saved yet: it has a kind to pick and no file. */
  let creating = $state(false);
  let newKind = $state<ListKind>('items');
  let kindFilter = $state<ListKind | ''>('');
  let busy = $state(false);
  let banner = $state<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  let fileInput: HTMLInputElement | undefined = $state();
  let sending = $state(false);
  let importing = $state(false);
  let syncing = $state(false);
  let rolling = $state(false);
  let nextId = 0;

  const kind = $derived<ListKind>(creating ? newKind : (shop?.kind ?? 'items'));

  /** What a row charges in copper, or null: blocklisted rows and text rows charge nothing. */
  const chargeCp = (r: EditRow): number | null => {
    if (r.type === 'text' || r.row.unresolvedReason === 'blocklisted') return null;
    const cost = costOf(r);
    return typeof cost === 'number' ? Math.round(cost * 100) : r.row.baseValueCp;
  };

  /** The list as it would be saved, or null while a typed field doesn't parse. */
  const edited = $derived.by((): ShopFile | null => {
    if (!shop || rows.some((r) => isBad(r, kind))) return null;
    const { formula: _formula, locked: _locked, ...rest } = shop;
    const out: ShopFile = { ...rest, name: name.trim() || shop.name, items: rows.map((r) => toEntry(r, kind)) };
    if (kind === 'table' && formula.trim()) out.formula = formula.trim();
    if (locked) out.locked = true;
    return out;
  });
  // What goes to Foundry charges what's shown here, the DM's price list included.
  const toSend = $derived(edited && withShownPrices(edited, rows.map(chargeCp)));
  // A table's rolls against its formula: the problems only warn, so a half-built table still saves.
  const tableRanges = $derived(kind === 'table' ? assignRanges(rows.map((r) => shareOf(r) ?? {})) : []);
  const shownFormula = $derived(formula.trim() || defaultFormula(tableRanges));
  const tableIssues = $derived.by((): string[] => {
    if (kind !== 'table' || !rows.length) return [];
    const bounds = formulaBounds(shownFormula);
    if (!bounds) return [`Can't read the formula “${shownFormula}”. Use dice like 1d100 or 2d6+1.`];
    return tableProblems(tableRanges, bounds);
  });
  const dirty = $derived(!!shop && (!edited || canon(edited) !== savedJson));
  const badRows = $derived(rows.filter((r) => isBad(r, kind)).length);
  // A price only means something in a shop.
  const total = $derived(
    kind === 'items'
      ? rows.reduce((sum, r) => sum + (r.type === 'entry' ? (chargeCp(r) ?? 0) * (countOf(r) ?? 0) : 0), 0)
      : 0,
  );
  const unpriced = $derived(
    kind === 'items'
      ? rows.filter((r) => r.type === 'entry' && chargeCp(r) === null && r.row.unresolvedReason !== 'blocklisted')
          .length
      : 0,
  );
  const spellCount = $derived(rows.filter((r) => r.type === 'entry' && r.row.kind === 'spell').length);
  const shownShops = $derived(kindFilter ? shops.filter((s) => s.kind === kindFilter) : shops);
  /** Why Send to Foundry can't open, or '' when it can. It sends what's shown, saved or not. */
  const sendBlock = $derived.by((): string => {
    const feature = LIST_SEND_FEATURES[kind];
    if (!feature) return "Tables can't go to Foundry yet.";
    if (!edited) return 'Fix the marked rows first.';
    const clients = foundry.status.clients;
    if (!clients.length) return 'Connect a Foundry world first.';
    if (!clients.some((c) => (c.features ?? []).includes(feature)))
      return 'The bridge module in Foundry is too old to take lists. Deploy it from Settings, then reload the world.';
    return '';
  });
  const exportTitle = $derived(
    `For the site's Load list on the ${EXPORT_PAGES[kind]} page` +
      (kind === 'items' && spellCount ? '; spells are left out' : ''),
  );
  /** The open list's ⋮ menu: what's used less than the buttons. */
  const listActions = $derived<MenuItem[]>([
    kind === 'table'
      ? {
          label: 'Export as homebrew',
          action: 'export-table',
          icon: 'fa-file-export',
          title: "A homebrew file with this table, for the site's Manage Homebrew",
          disabled: !edited,
          onselect: exportTable,
        }
      : {
          label: 'Export list',
          action: 'export-list',
          icon: 'fa-file-export',
          title: exportTitle,
          disabled: !edited,
          onselect: exportFile,
        },
    {
      label: 'Delete',
      action: 'delete-list',
      icon: 'fa-trash-can',
      danger: true,
      divider: true,
      disabled: busy,
      onselect: () => void remove(),
    },
  ]);

  async function loadList() {
    try {
      const listing = await getShops();
      shops = listing.shops;
      folder = listing.path;
      listError = '';
    } catch (e) {
      listError = (e as Error).message;
    } finally {
      listed = true;
    }
  }

  async function open(file: string) {
    if (creating ? name.trim() && !confirm(`Drop the new list “${name.trim()}”?`) : dirty && file !== openFile && !confirm(`Drop the unsaved changes to “${shop?.name}”?`)) return;
    opening = true;
    openError = '';
    try {
      const opened = await openShop(file);
      creating = false;
      openFile = file;
      shop = opened.shop;
      name = opened.shop.name;
      formula = typeof opened.shop.formula === 'string' ? opened.shop.formula : '';
      locked = opened.shop.locked === true;
      rows = toEditRows(opened.shop.items, opened.rows, () => nextId++);
      savedJson = canon(opened.shop);
    } catch (e) {
      openError = (e as Error).message;
    } finally {
      opening = false;
    }
  }

  onMount(() => {
    void loadList().then(() => {
      if (shops[0] && !shops[0].error) void open(shops[0].file);
    });
    const unlisten = onSiteShopsChanged((file) => void siteChanged(file));
    return () => void unlisten.then((stop) => stop());
  });

  async function siteChanged(file: string) {
    await loadList();
    if (creating || (file !== openFile && openFile)) return;
    if (!openFile || !dirty) {
      await open(file);
      return;
    }
    banner = {
      tone: 'warn',
      text: `The Site Browser added to “${shop?.name}” while it had unsaved changes. Save keeps yours and drops the site's; Cancel loads the site's.`,
    };
  }

  // ── Actions ────────────────────────────────────────────────────────────
  /** Create list: an empty list in the editor, made into a file on Save. */
  function startCreate() {
    if (dirty && !creating && !confirm(`Drop the unsaved changes to “${shop?.name}”?`)) return;
    creating = true;
    newKind = 'items';
    openFile = '';
    openError = '';
    shop = emptyShop('', newKind);
    name = '';
    formula = '';
    locked = false;
    rows = [];
    savedJson = '';
  }

  const focus = (el: HTMLElement) => el.focus();

  async function createList() {
    if (!name.trim()) return;
    busy = true;
    try {
      const made = await createShop(name, newKind);
      creating = false;
      await loadList();
      await open(made.file);
      banner = { tone: 'ok', text: `Made “${made.name}”.` };
    } catch (e) {
      banner = { tone: 'error', text: `Couldn't make the list: ${(e as Error).message}` };
    } finally {
      busy = false;
    }
  }

  function cancelCreate() {
    creating = false;
    shop = null;
    if (shops[0] && !shops[0].error) void open(shops[0].file);
  }

  async function openFolder() {
    await openExternalTarget(folder);
    if (!runtime.tauri) banner = { tone: 'ok', text: `Copied the folder's path: ${folder}` };
  }

  function viewList() {
    const page = listPagePath(kind, openFile);
    if (!page) return;
    openSiteBrowser(page).catch((e) => {
      banner = { tone: 'error', text: `Couldn't open the Site Browser: ${(e as Error).message}` };
    });
  }

  async function importFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    busy = true;
    try {
      const made = await importShop(JSON.parse(await file.text()), file.name.replace(/\.json$/i, ''));
      await loadList();
      await open(made.file);
      banner = {
        tone: 'ok',
        text: `Imported ${file.name} as “${made.name}”, a ${KIND_LABELS[made.kind].toLowerCase()} list of ${made.count} ${plural(made.count, 'entry', 'entries')}.`,
      };
    } catch (err) {
      banner = { tone: 'error', text: `Couldn't import ${file.name}: ${(err as Error).message}` };
    } finally {
      busy = false;
    }
  }

  function removeRow(id: number) {
    rows = rows.filter((r) => r.id !== id);
  }

  function addTextRow() {
    rows = [...rows, newTextRow(nextId++)];
  }

  async function save() {
    if (!edited) return;
    busy = true;
    try {
      await saveShop(openFile, edited);
      savedJson = canon(edited);
      shop = edited;
      banner = { tone: 'ok', text: `Saved “${edited.name}”.` };
      await loadList();
    } catch (e) {
      banner = { tone: 'error', text: `Couldn't save: ${(e as Error).message}` };
    } finally {
      busy = false;
    }
  }

  const revert = () => open(openFile);

  async function remove() {
    if (!shop || !confirm(`Delete “${shop.name}”? The file is kept as ${openFile}.bak.`)) return;
    busy = true;
    try {
      await deleteShop(openFile);
      banner = { tone: 'ok', text: `Deleted “${shop.name}”. ${openFile}.bak in the lists folder still has it.` };
      openFile = '';
      shop = null;
      rows = [];
      await loadList();
    } catch (e) {
      banner = { tone: 'error', text: `Couldn't delete: ${(e as Error).message}` };
    } finally {
      busy = false;
    }
  }

  function exportFile() {
    if (edited) downloadBlob(siteListExport(edited), openFile);
  }

  /** A table as a homebrew file with one `table`, which the site rolls and shows hovers for. */
  function exportTable() {
    if (!edited) return;
    const resolved = rows.flatMap((r) => (r.type === 'entry' ? [r.row] : []));
    const doc = buildTableBrew(edited, resolved, { now: Math.floor(Date.now() / 1000) });
    downloadBlob(JSON.stringify(doc, null, 2), openFile);
  }
</script>

<View width="wide">
  <ViewHeader>
    <div class="lists-head">
      <h1 class="lists-title">Lists, Shops, Tables</h1>
      <div class="lists-actions">
        {#if folder}
          <Button variant="text" title={folder} data-action="open-folder" onclick={() => void openFolder()}
            >{runtime.tauri ? 'Open folder' : 'Copy folder path'}</Button
          >
        {/if}
        <Button disabled={busy} data-action="create-list" onclick={startCreate}
          ><i class="fa-sharp-duotone fa-regular fa-file-plus" aria-hidden="true"></i> Create list</Button
        >
        <input
          bind:this={fileInput}
          class="lists-file-input"
          type="file"
          accept=".json,application/json"
          onchange={importFile}
        />
        <Button
          disabled={busy}
          title="Make a list from one exported from the site (Export list beside a pinned list on the Items, Spells or Bestiary page)"
          data-action="import-list"
          onclick={() => fileInput?.click()}
          >Import list</Button
        >
        {#if foundryEnabled.on}
          <Button
            disabled={busy || !foundry.status.clients.length}
            title={foundry.status.clients.length
              ? 'Make a list from a sheet, container, encounter, folder or compendium in Foundry'
              : 'Connect a Foundry world first.'}
            data-action="import-from-foundry"
            onclick={() => (importing = true)}
            ><i class="fa-sharp-duotone fa-regular fa-cloud-arrow-down" aria-hidden="true"></i> Import from Foundry</Button
          >
        {/if}
        <Button
          title="Keep the site's saved pinned lists in step with these, in any browser"
          data-action="site-sync"
          onclick={() => (syncing = true)}
          ><i class="fa-sharp-duotone fa-regular fa-arrows-rotate" aria-hidden="true"></i> Sync settings</Button
        >
      </div>
      <div class="lists-head-text">
        <p>
          A list of items, spells, or creatures that is saved in the site{foundryEnabled.on
            ? ' and can be synced to Foundry'
            : ''}.
        </p>
      </div>
    </div>
  </ViewHeader>

  <ReskinOffBanner what="lists" />

  {#if syncing}<ListSyncModal onclose={() => (syncing = false)} />{/if}
  {#if importing}
    <ListImportModal
      open={shop ? { file: openFile, name: shop.name, kind, dirty } : null}
      onclose={() => (importing = false)}
      onimported={(file) => {
        importing = false;
        void loadList().then(() => open(file));
      }}
    />
  {/if}

  {#if banner}
    <Banner tone={banner.tone} text={banner.text} ondismiss={() => (banner = null)} />
  {/if}

  {#if listError}
    <EmptyState variant="error">Couldn't read the lists: {listError}</EmptyState>
  {:else if !listed}
    <EmptyState>Reading lists…</EmptyState>
  {:else}
    <div class="lists-layout">
      <nav class="lists-side" aria-label="Lists">
        {#if shops.length}
          <SelectInput bind:value={kindFilter} aria-label="Show lists of one kind" data-field="kind-filter">
            <option value="">All kinds</option>
            {#each LIST_KINDS as k (k)}<option value={k}>{KIND_LABELS[k]}</option>{/each}
          </SelectInput>
        {/if}
        {#each shownShops as s (s.file)}
          <ListItem
            current={s.file === openFile}
            title={s.error ?? s.file}
            onclick={() => void open(s.file)}
          >
            {s.name}
            {#snippet meta()}
              {#if s.error}
                <StatusText variant="warning">Unreadable</StatusText>
              {:else}
                {KIND_LABELS[s.kind]} &middot; {formatNumber(s.count)}
              {/if}
            {/snippet}
          </ListItem>
        {:else}
          <p class="lists-side-empty">{shops.length ? 'No lists of that kind.' : 'No lists yet.'}</p>
        {/each}
      </nav>

      <section class="lists-main">
        {#if openError}
          <EmptyState variant="error">Couldn't open the list: {openError}</EmptyState>
        {:else if opening && !shop}
          <EmptyState>Opening…</EmptyState>
        {:else if !shop}
          <EmptyState>
            {shops.length ? 'Choose a list.' : 'Create a list to start one, or add to one from the Site Browser.'}
          </EmptyState>
        {:else}
          {#if creating}
            <form
              class="lists-shop-head"
              onsubmit={(e) => {
                e.preventDefault();
                void createList();
              }}
            >
              <TextInput
                class="lists-name"
                bind:value={name}
                placeholder="New list name"
                aria-label="New list name"
                data-field="new-list-name"
                {@attach focus}
              />
              <SelectInput bind:value={newKind} aria-label="Kind of the new list" data-field="new-kind">
                {#each LIST_KINDS as k (k)}<option value={k}>{KIND_LABELS[k]}</option>{/each}
              </SelectInput>
              <div class="lists-actions">
                <Button disabled={busy} data-action="cancel-new-list" onclick={cancelCreate}>Cancel</Button>
                <Button type="submit" variant="primary" disabled={busy || !name.trim()} data-action="save-new-list"
                  >{busy ? 'Saving…' : 'Save'}</Button
                >
              </div>
            </form>
            <EmptyState>Name the list and pick its kind, then Save. Add to it from the Site Browser.</EmptyState>
          {:else}
          <div class="lists-shop-head">
            <TextInput class="lists-name" bind:value={name} aria-label="List name" />
            <div class="lists-actions">
              <Menu size="regular" items={listActions} label="More for {shop.name}" />
              <Button
                class="lists-icon-button"
                disabled={!edited || !rows.length}
                title={edited ? 'Roll: pick entries at random, for a restock, an encounter or a roll on the table' : 'Fix the marked rows first.'}
                aria-label="Roll"
                data-action="roll-list"
                onclick={() => (rolling = true)}
                ><i class="fa-sharp-duotone fa-regular fa-dice" aria-hidden="true"></i></Button
              >
              <Button
                class="lists-icon-button"
                aria-pressed={locked}
                aria-label="Lock"
                title={locked
                  ? 'Locked: the site can edit it but not empty or delete it. Click to unlock.'
                  : 'Lock it, so the site can’t empty or delete it'}
                data-action="lock-list"
                onclick={() => (locked = !locked)}
                ><i class="fa-sharp-duotone fa-regular {locked ? 'fa-lock' : 'fa-lock-open'}" aria-hidden="true"></i></Button
              >
              {#if kind === 'table'}
                <Button disabled={busy} data-action="add-text-row" onclick={addTextRow}>Add text row</Button>
              {:else}
                <Button
                  disabled={dirty}
                  title={dirty
                    ? 'Save first: the site shows the saved list.'
                    : `Open it in the Site Browser on the ${EXPORT_PAGES[kind]} page`}
                  data-action="view-list"
                  onclick={viewList}
                  ><i class="fa-sharp-duotone fa-regular fa-eye" aria-hidden="true"></i> View list</Button
                >
              {/if}
              {#if foundryEnabled.on}
                <Button
                  disabled={!!sendBlock}
                  title={sendBlock || 'Put this list in Foundry: on a sheet or merchant, in a folder or compendium, and more'}
                  data-action="send-to-foundry"
                  onclick={() => (sending = true)}
                  ><i class="lists-send-icon fa-sharp-duotone fa-regular fa-paper-plane" aria-hidden="true"></i> Send to Foundry</Button
                >
              {/if}
              <Button disabled={busy || !dirty} onclick={revert}>Cancel</Button>
              <Button
                variant="primary"
                disabled={busy || !dirty || !edited}
                title={badRows ? 'Fix the marked rows first' : undefined}
                onclick={save}>{busy ? 'Saving…' : 'Save'}</Button
              >
            </div>
          </div>
          <p class="lists-meta">
            {KIND_LABELS[kind]} &middot; {formatNumber(rows.length)}
            {plural(rows.length, 'entry', 'entries')}
            {#if kind === 'items'}&middot; {formatValue(total || null)} in all{/if}
            {#if unpriced}&middot; {unpriced} without a cost{/if}
            {#if locked}&middot; locked{/if}
            {#if badRows}&middot;
              <StatusText variant="warning"
                >{badRows} {plural(badRows, 'row needs', 'rows need')} fixing</StatusText
              >{:else if dirty}&middot; <StatusText variant="warning">unsaved changes</StatusText>{/if}
          </p>
          {#if kind === 'table'}
            <div class="lists-table-formula">
              <label>
                Roll
                <TextInput
                  bind:value={formula}
                  placeholder={defaultFormula(tableRanges)}
                  data-field="formula"
                  aria-label="Table formula"
                />
              </label>
              {#if tableIssues.length}
                <ul class="lists-table-issues" data-field="table-issues">
                  {#each tableIssues as issue (issue)}<li><StatusText variant="warning">{issue}</StatusText></li>{/each}
                </ul>
              {/if}
            </div>
          {/if}

          {#if !rows.length}
            <EmptyState>Nothing in this list yet. {EMPTY_HINTS[kind]}</EmptyState>
          {:else}
            <ListEntriesTable {kind} bind:rows onremove={removeRow} />
          {/if}
          {#if rolling && edited}
            <ListRollModal
              list={edited}
              onclose={() => (rolling = false)}
              onsaved={(file) => {
                rolling = false;
                void loadList().then(() => open(file));
              }}
            />
          {/if}
          {#if sending && toSend}
            <ListSendModal file={openFile} list={toSend} onclose={() => (sending = false)} />
          {/if}
          {/if}
        {/if}
      </section>
    </div>
  {/if}
</View>

<style>
  /* ── Lists - Header ───────────────────────────────────────────────────── */
  .lists-head {
    display: grid;
    grid-template-areas:
      'title actions'
      'text text';
    grid-template-columns: 1fr auto;
    align-items: center;
    column-gap: 1rem;
  }

  .lists-title {
    grid-area: title;
  }

  .lists-head .lists-actions {
    grid-area: actions;
    justify-content: flex-end;
  }

  .lists-head-text {
    grid-area: text;
    min-inline-size: 0;
    max-inline-size: 50rem;
  }

  .lists-shop-head {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
  }

  .lists-meta {
    color: var(--text-muted);
    font-size: var(--text-sm);
  }

  /* ── Lists - Table formula ──────────────────────────────────────────────── */
  .lists-table-formula {
    display: flex;
    flex-wrap: wrap;
    align-items: start;
    gap: 0.75rem;
    margin-block-end: 0.75rem;

    label {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
  }

  .lists-table-issues {
    margin: 0;
    padding-inline-start: 1rem;
    font-size: var(--text-sm);
  }

  .lists-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem;
  }

  .lists-file-input {
    display: none;
  }

  @media (max-width: 720px) {
    .lists-head {
      grid-template-areas:
        'title'
        'actions'
        'text';
      grid-template-columns: 1fr;
      row-gap: 0.5rem;
    }

    .lists-head .lists-actions {
      justify-content: flex-start;
    }
  }

  /* ── Lists - Layout ───────────────────────────────────────────────────── */
  .lists-layout {
    display: grid;
    grid-template-columns: minmax(12rem, 16rem) minmax(0, 1fr);
    gap: 1.5rem;
    align-items: start;
  }

  /* ── Lists - Sidebar ──────────────────────────────────────────────────── */
  .lists-side {
    display: flex;
    flex-direction: column;
    gap: 0.125rem;
  }

  .lists-side > :global(select.text-input) {
    margin-block-end: 0.5rem;
  }

  .lists-side-empty {
    color: var(--text-muted);
  }

  .lists-side-empty {
    font-size: var(--text-sm);
  }

  /* ── Lists - Open List ────────────────────────────────────────────────── */
  .lists-main {
    min-inline-size: 0;
  }

  .lists-shop-head :global(.lists-name) {
    flex: 1 1 16rem;
    font-size: var(--text-lg);
    font-weight: var(--font-weight-semibold);
  }

  /* A new list's kind sits beside its name, as wide as its longest kind. */
  .lists-shop-head > :global(select.text-input) {
    inline-size: auto;
  }

  /* ── Lists - Header Buttons ───────────────────────────────────────────── */
  .lists-actions :global(.lists-icon-button) {
    inline-size: var(--control-block-size);
    padding-inline: 0;
  }

  /* Gold like the site's Send to Foundry buttons. */
  .lists-send-icon {
    color: var(--gold);
  }
</style>
