/**
 * state/foundry-browser.svelte.ts — Browse Foundry: everything a connected
 * world has, as one tree, and what's ticked in it.
 *
 * The page reads the world by itself the first time. Loading asks the world for its compendiums (`catalogPacks`), then for each
 * one's rows a slice at a time (`catalogRows`), a few at once, so no answer
 * is too big or too slow for the bridge. The compendiums show as soon as
 * they're known. The list is kept for the session: leaving the page and coming
 * back doesn't read the world again; Reload does. Filtering and the filter
 * choices are pure (engine/foundry/catalog.ts), and so is the tree
 * (engine/foundry/catalog-tree.ts).
 */
import {
  getFoundryCatalogPacks,
  getFoundryCatalogRows,
  openInFoundry,
} from '#lib/api/index.ts';
import { foundry } from '#lib/state/foundry.svelte.ts';
import {
  siteCheck,
  textCheck,
  type SiteCheck,
} from '#lib/state/site-check.svelte.ts';
import {
  EMPTY_FILTER,
  facets,
  filterRows,
  type CatalogFilter,
} from '#lib/engine/foundry/catalog.ts';
import {
  buildTree,
  countPicked,
  PAGE_SIZE,
  treeLines,
  type TreeNode,
} from '#lib/engine/foundry/catalog-tree.ts';
import {
  BRIDGE_FEATURES,
  type BridgeClientInfo,
  type CatalogRow,
  type CatalogSource,
} from '#lib/engine/foundry/types.ts';

/** Rows per `catalogRows` answer: about 200 KB, well inside the bridge's limits. */
const SLICE = 1000;
/** Slices asked for at once. */
const PARALLEL = 4;

/** One world, whichever connection it's reached by. */
const worldOf = (c: BridgeClientInfo): string => `${c.origin}|${c.worldId}`;

export class FoundryBrowser {
  clientId = $state('');
  loading = $state(false);
  progress = $state({ done: 0, total: 0 });
  error = $state('');
  sources = $state.raw<CatalogSource[]>([]);
  rows = $state.raw<CatalogRow[]>([]);
  /** The world the list came from, and when. */
  loaded = $state<{ world: string; at: Date } | null>(null);
  filter = $state<CatalogFilter>({ ...EMPTY_FILTER });
  /** The uuids of the ticked documents. */
  picked = $state.raw<ReadonlySet<string>>(new Set());
  /** What was opened or closed by hand with no filter set. */
  #open = $state.raw<Record<string, boolean>>({});
  /** The same under a filter; another filter starts anew. */
  #openFiltered = $state.raw<{ filter: string; open: Record<string, boolean> }>(
    { filter: '', open: {} },
  );
  /** How many documents a folder draws, when more were asked for. */
  #limits = $state.raw<Record<string, number>>({});
  /** The world last read, or tried. */
  #asked = '';
  /** The uuid being opened, and how the last open went. */
  opening = $state('');
  note = $state<{ ok: boolean; text: string } | null>(null);

  /** Connected worlds whose module can list its catalog. */
  readonly clients: BridgeClientInfo[] = $derived(
    foundry.status.clients.filter((c) =>
      (c.features ?? []).includes(BRIDGE_FEATURES.catalog),
    ),
  );
  /** Connected worlds whose module is too old for this page. */
  readonly outdated: BridgeClientInfo[] = $derived(
    foundry.status.clients.filter(
      (c) => !(c.features ?? []).includes(BRIDGE_FEATURES.catalog),
    ),
  );
  readonly bySource: Record<string, CatalogSource> = $derived(
    Object.fromEntries(this.sources.map((s) => [s.collection, s])),
  );
  readonly #filterKey: string = $derived(JSON.stringify(this.filter));
  /** A filter is set. */
  readonly narrowed: boolean = $derived(
    this.#filterKey !== JSON.stringify(EMPTY_FILTER),
  );
  readonly visible: CatalogRow[] = $derived(
    this.narrowed
      ? filterRows(this.rows, this.filter, this.bySource)
      : this.rows,
  );
  readonly tree: TreeNode[] = $derived(
    buildTree(this.sources, this.visible, this.narrowed),
  );
  readonly #opened: Record<string, boolean> = $derived(
    !this.narrowed
      ? this.#open
      : this.#openFiltered.filter === this.#filterKey
        ? this.#openFiltered.open
        : {},
  );
  /** What to draw. A filter opens what it finds. */
  readonly lines = $derived(
    treeLines(this.tree, {
      open: this.#opened,
      limits: this.#limits,
      auto: this.narrowed,
    }),
  );
  readonly pickedIn = $derived(countPicked(this.tree, this.picked));
  /** The ticked documents, also those a filter hides. */
  readonly pickedRows: CatalogRow[] = $derived(
    this.picked.size ? this.rows.filter((r) => this.picked.has(r.uuid)) : [],
  );
  readonly options = $derived(facets(this.rows, this.filter, this.bySource));

  /** The world to read: the one picked, else the only (or newest) one. */
  get client(): BridgeClientInfo | undefined {
    return (
      this.clients.find((c) => c.clientId === this.clientId) ?? this.clients[0]
    );
  }

  /** Read the world the page is on, once; a failed read waits for Reload. */
  loadOnce = (): void => {
    const client = this.client;
    if (client && !this.loading && worldOf(client) !== this.#asked)
      void this.load();
  };

  load = async (): Promise<void> => {
    const client = this.client;
    if (!client || this.loading) return;
    if (worldOf(client) !== this.#asked) this.#forget();
    this.#asked = worldOf(client);
    this.loading = true;
    this.progress = { done: 0, total: 0 };
    this.error = '';
    this.note = null;
    try {
      const sources = await getFoundryCatalogPacks(client.clientId);
      const slices = sources.flatMap((s) =>
        Array.from({ length: Math.ceil(s.count / SLICE) }, (_, i) => ({
          pack: s.collection,
          offset: i * SLICE,
        })),
      );
      this.progress = { done: 0, total: slices.length };
      // On a reload the old tree stays until the new one is whole.
      if (!this.rows.length) this.sources = sources;
      const rows: CatalogRow[][] = new Array(slices.length);
      let next = 0;
      const worker = async () => {
        while (next < slices.length) {
          const i = next++;
          const { pack, offset } = slices[i];
          rows[i] = (
            await getFoundryCatalogRows(client.clientId, pack, offset, SLICE)
          ).rows;
          this.progress = { ...this.progress, done: this.progress.done + 1 };
        }
      };
      await Promise.all(Array.from({ length: PARALLEL }, worker));
      this.sources = sources;
      this.rows = rows.flat();
      this.loaded = { world: client.world, at: new Date() };
      if (this.picked.size) {
        const there = new Set(this.rows.map((r) => r.uuid));
        this.picked = new Set([...this.picked].filter((u) => there.has(u)));
      }
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
    } finally {
      this.loading = false;
    }
  };

  open = async (row: CatalogRow): Promise<void> => {
    const client = this.client;
    if (!client) return;
    this.opening = row.uuid;
    try {
      await openInFoundry(client.clientId, row.uuid);
      this.note = { ok: true, text: `Opened ${row.name} in ${client.world}.` };
    } catch (err) {
      this.note = {
        ok: false,
        text: err instanceof Error ? err.message : String(err),
      };
    } finally {
      this.opening = '';
    }
  };

  /** Clear every filter. */
  reset = (): void => {
    Object.assign(this.filter, EMPTY_FILTER);
  };

  /** Open or close a folder or compendium. */
  toggle = (key: string, open: boolean): void => {
    const next = { ...this.#opened, [key]: open };
    if (this.narrowed)
      this.#openFiltered = { filter: this.#filterKey, open: next };
    else this.#open = next;
  };

  showMore = (node: TreeNode): void => {
    const shown = this.#limits[node.key] ?? PAGE_SIZE;
    this.#limits = { ...this.#limits, [node.key]: shown + PAGE_SIZE };
  };

  /** Tick or untick these documents. */
  tick = (rows: CatalogRow[], on: boolean): void => {
    const next = new Set(this.picked);
    for (const { uuid } of rows) {
      if (on) next.add(uuid);
      else next.delete(uuid);
    }
    this.picked = next;
  };

  clearPicked = (): void => {
    this.picked = new Set();
  };

  /** Open a comparison on what's ticked. */
  compare = (check: SiteCheck): void => {
    const client = this.client;
    if (client)
      void check.open(
        client.clientId,
        this.pickedRows,
        (r) => this.bySource[r.source]?.packageId ?? '',
      );
  };

  /** Another world: nothing of the last one's is kept. */
  #forget(): void {
    this.sources = [];
    this.rows = [];
    this.loaded = null;
    this.clearPicked();
    this.#open = {};
    this.#limits = {};
    this.reset();
    siteCheck.clear();
    textCheck.clear();
  }
}

/** One per session, so the list survives leaving the page. */
export const browser = new FoundryBrowser();
