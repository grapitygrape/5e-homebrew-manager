/**
 * state/foundry-icons.svelte.ts — the dev server's index of Foundry's core
 * icons (scripts/lib/foundry-icons.ts), loaded once for the Parser's icon tab.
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

  /** Load the index once. A failed fetch leaves it null, which hides the tab. */
  load = (
    fetcher: () => Promise<FoundryIconIndex> = defaultFetch,
  ): Promise<void> =>
    (this.#loading ??= fetcher().then(
      (ix) => void (this.index = ix),
      () => {},
    ));
}

export const foundryIcons = new FoundryIcons();

/** The tab needs a dev run, Foundry on, and an install the index knows of. */
export const showIconsTab = (
  dev: boolean,
  foundryOn: boolean,
  index: FoundryIconIndex | null,
): boolean => dev && foundryOn && index?.configured === true;
