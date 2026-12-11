/**
 * state/preview-data.svelte.ts - the site tables entity previews read.
 *
 * An item's card names `type: "M"` and `property: ["F"]` from the site's
 * items-base.json; one entity doesn't carry them. Loaded once per session;
 * until then (or offline) items show their codes.
 */
import { getPreviewData } from '#lib/api/index.ts';
import type { ItemLookupData } from '#lib/engine/preview.ts';

// Raw, not deep: the tables are read-only and go to the item resolver,
// which structuredClones parts of them, and a $state proxy can't be cloned.
let items = $state.raw<ItemLookupData | undefined>(undefined);
let loading: Promise<void> | null = null;

export function loadPreviewData(): Promise<void> {
  loading ??= getPreviewData()
    .then((d) => {
      items = d.items;
    })
    .catch(() => {
      // No site checkout yet: previews go without the tables.
    });
  return loading;
}

/** Reactive. */
export const previewData = {
  get items(): ItemLookupData | undefined {
    return items;
  },
};
