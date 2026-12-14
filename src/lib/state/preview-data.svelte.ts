/**
 * state/preview-data.svelte.ts - the site data entity previews read.
 *
 * An item's card names `type: "M"` and `property: ["F"]` from the site's
 * items-base.json; one entity doesn't carry them. Loaded once per session;
 * until then (or offline) items show their codes.
 *
 * A file's embedded site records (a homebrew creature that embeds an
 * official one) and its creatures' site templates come from site data
 * files: `siteFilesFor(doc)` names them (json-renderer/api siteDataPaths,
 * through the site's index files) and loads each once; until they arrive
 * the preview shows "See Name." for those embeds.
 */
import { getPreviewData, getPreviewSiteFiles } from '#lib/api/index.ts';
import {
  blocklistExcluded,
  type Excluded,
  type ItemLookupData,
} from '#lib/engine/preview.ts';
import { siteDataPaths } from '#lib/engine/json-renderer/api/site.ts';

// Raw, not deep: the tables are read-only and go to the item resolver,
// which structuredClones parts of them, and a $state proxy can't be cloned.
let items = $state.raw<ItemLookupData | undefined>(undefined);
let indexes = $state.raw<Record<string, Record<string, unknown>>>({});
// The blocklist, so a generic variant's base items leave out what it hides.
let excluded = $state.raw<Excluded | undefined>(undefined);
let loading: Promise<void> | null = null;
/** Site data files by path; null while loading or when unreadable. */
let siteFiles = $state.raw<Record<string, Record<string, unknown> | null>>({});
const requested = new Set<string>();

export function loadPreviewData(): Promise<void> {
  loading ??= getPreviewData()
    .then((d) => {
      items = d.items;
      indexes = d.indexes ?? {};
      excluded = blocklistExcluded(d.blocklist ?? []);
    })
    .catch(() => {
      // No site checkout yet: previews go without the tables.
    });
  return loading;
}

/**
 * Reactive: the site data files `doc` needs that have loaded. Starts
 * loading the rest (once each); the result grows as they arrive.
 */
export function siteFilesFor(
  doc: Record<string, unknown> | undefined,
): Record<string, unknown>[] {
  if (!doc) return [];
  const paths = siteDataPaths(doc, (p) => indexes[p]);
  const missing = paths.filter((p) => !requested.has(p));
  if (missing.length) {
    for (const p of missing) requested.add(p);
    void getPreviewSiteFiles(missing)
      .then((got) => {
        siteFiles = { ...siteFiles, ...got };
      })
      .catch(() => {
        // Offline or no site checkout: those embeds stay "See Name.".
        for (const p of missing) requested.delete(p);
      });
  }
  return paths
    .map((p) => siteFiles[p])
    .filter((f): f is Record<string, unknown> => !!f);
}

/** Reads the blocklist again, after the Choose Content page saves it. */
export async function refreshPreviewBlocklist(): Promise<void> {
  if (!loading) return; // Not loaded yet: the first load reads it.
  try {
    excluded = blocklistExcluded((await getPreviewData()).blocklist ?? []);
  } catch {
    // Keep the rules previews already have.
  }
}

/** Reactive. */
export const previewData = {
  get items(): ItemLookupData | undefined {
    return items;
  },
  get excluded(): Excluded | undefined {
    return excluded;
  },
};
