/**
 * state/foundry-browser.svelte.ts — Browse Foundry: everything a connected
 * world has, as one list.
 *
 * Loading asks the world for its compendiums (`catalogPacks`), then for each
 * one's rows a slice at a time (`catalogRows`), a few at once, so no answer
 * is too big or too slow for the bridge. The list is kept for the session:
 * leaving the page and coming back doesn't read the world again; Reload does.
 * Grouping, filtering and the filter choices are pure
 * (engine/foundry/catalog.ts).
 */
import {
  getFoundryCatalogPacks,
  getFoundryCatalogRows,
  openInFoundry,
} from '#lib/api/index.ts';
import { foundry } from '#lib/state/foundry.svelte.ts';
import {
  EMPTY_FILTER,
  facets,
  filterGroups,
  groupRows,
  type CatalogFilter,
} from '#lib/engine/foundry/catalog.ts';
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
/** Groups drawn at first, and added by Show more. */
export const PAGE_SIZE = 200;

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
  shown = $state(PAGE_SIZE);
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
  readonly groups = $derived(groupRows(this.rows, this.bySource));
  readonly visible = $derived(
    filterGroups(this.groups, this.filter, this.bySource),
  );
  readonly options = $derived(facets(this.rows, this.filter, this.bySource));

  /** The world to read: the one picked, else the only (or newest) one. */
  get client(): BridgeClientInfo | undefined {
    return (
      this.clients.find((c) => c.clientId === this.clientId) ?? this.clients[0]
    );
  }

  load = async (): Promise<void> => {
    const client = this.client;
    if (!client || this.loading) return;
    this.loading = true;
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
      this.shown = PAGE_SIZE;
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
    this.shown = PAGE_SIZE;
  };
}

/** One per session, so the list survives leaving the page. */
export const browser = new FoundryBrowser();
