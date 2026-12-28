/**
 * state/foundry-icons.svelte.ts — the dev server's index of Foundry's core
 * icons (scripts/lib/foundry-icons.ts), loaded once for the Parser's Image card.
 * Only dev runs have it; a build has no such route.
 */
import type { FoundryIconIndex } from '../../../scripts/lib/foundry-icons.ts';

export type { FoundryIconIndex };

const defaultFetch = async (): Promise<FoundryIconIndex> => {
  const res = await fetch('/__foundry-icons/index.json');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

export class FoundryIcons {
  index = $state.raw<FoundryIconIndex | null>(null);
  #loading: Promise<void> | null = null;

  /**
   * Load the index. A found icons folder is kept; anything else (no install,
   * Foundry off, folder missing, a failed fetch) is asked again next time, so
   * fixing Settings shows the card without a reload.
   */
  load = (
    fetcher: () => Promise<FoundryIconIndex> = defaultFetch,
  ): Promise<void> =>
    (this.#loading ??= fetcher().then(
      (ix) => {
        this.index = ix;
        if (!(ix.configured && ix.root)) this.#loading = null;
      },
      () => {
        this.#loading = null;
      },
    ));
}

export const foundryIcons = new FoundryIcons();
